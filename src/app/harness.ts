import { access } from "node:fs/promises";
import { join } from "node:path";
import { AgentLoop } from "../agent/loop.ts";
import { buildSystemPrompt, expandExplicitSkills } from "../agent/prompt.ts";
import { ToolRouter } from "../agent/router.ts";
import { createFilesystemTools, createSkillTools, createUnrealTools } from "../agent/tools.ts";
import type { AppConfig } from "../config/schema.ts";
import { resolveAppPaths } from "../config/app-paths.ts";
import type { CredentialStore } from "../credentials/store.ts";
import { EnvironmentCredentialStore, KeyringCredentialStore } from "../credentials/store.ts";
import { ReadOnlyFsService } from "../fs/service.ts";
import { InstructionLoader } from "../instructions/loader.ts";
import { SkillRegistry } from "../instructions/skills.ts";
import type { InstructionBundle, InstructionConflictResolution, SkillCatalog } from "../instructions/types.ts";
import { UnrealMcpClient } from "../mcp/client.ts";
import { UnrealToolGateway } from "../mcp/unreal.ts";
import { UnrealPolicyEngine } from "../policy/engine.ts";
import { UnrealPolicyExecutor } from "../policy/executor.ts";
import type { ApprovalProvider } from "../policy/types.ts";
import { LocalChatProvider } from "../providers/local-chat.ts";
import { OpenAIResponsesProvider } from "../providers/openai-responses.ts";
import type { ModelEvent, ModelProvider } from "../providers/types.ts";
import { SessionStore, type StoredEvent, type StoredSession } from "../session/store.ts";
import { UsageTracker } from "../usage/tracker.ts";
import type { ProjectSelection } from "./project.ts";
import { AuditedApprovalProvider } from "./approvals.ts";

export interface HarnessOptions {
  selection: ProjectSelection;
  config: AppConfig;
  profile: "local" | "cloud";
  approvals: ApprovalProvider;
  credentials?: CredentialStore;
  onEvent?: (event: ModelEvent) => void;
  stateDatabasePath?: string;
  instructionConflictResolutions?: InstructionConflictResolution[];
}

export class UnrealHelperHarness {
  readonly instructions: InstructionBundle;
  readonly skills: SkillCatalog;
  readonly registry: SkillRegistry;
  readonly store: SessionStore;
  private current: StoredSession;
  private loop: AgentLoop;
  private usage: UsageTracker;
  private readonly provider: ModelProvider;
  private readonly router: ToolRouter;
  private readonly prompt: string;
  private readonly options: HarnessOptions;
  private readonly auditSessionRef: { value: string };

  private constructor(value: {
    options: HarnessOptions;
    instructions: InstructionBundle;
    skills: SkillCatalog;
    registry: SkillRegistry;
    store: SessionStore;
    current: StoredSession;
    provider: ModelProvider;
    router: ToolRouter;
    prompt: string;
    usage: UsageTracker;
    loop: AgentLoop;
    auditSessionRef: { value: string };
  }) {
    this.options = value.options;
    this.instructions = value.instructions;
    this.skills = value.skills;
    this.registry = value.registry;
    this.store = value.store;
    this.current = value.current;
    this.provider = value.provider;
    this.router = value.router;
    this.prompt = value.prompt;
    this.usage = value.usage;
    this.loop = value.loop;
    this.auditSessionRef = value.auditSessionRef;
  }

  static async create(options: HarnessOptions): Promise<UnrealHelperHarness> {
    const { additionalReadRoots, ...filesystemOptions } = options.config.filesystem;
    const fs = await ReadOnlyFsService.create({
      ...filesystemOptions,
      roots: [options.selection.projectRoot, ...additionalReadRoots],
    });
    const instructionLoader = new InstructionLoader(options.selection.projectRoot, fs, options.config.infrastructure);
    const instructions = await instructionLoader.load(options.selection.projectDirectory);
    const registry = new SkillRegistry(options.selection.projectRoot, fs, options.config.infrastructure);
    const skills = await registry.discover(options.selection.projectDirectory);
    const prompt = buildSystemPrompt(instructions, skills, options.instructionConflictResolutions, fs.roots);
    const appPaths = resolveAppPaths();
    const databasePath = options.stateDatabasePath ?? join(appPaths.stateDir, "sessions.db");
    const store = await SessionStore.open(databasePath);
    const provider = await createProvider(options);
    const current = store.createSession(options.selection.projectFile, options.profile);
    const auditSessionRef = { value: current.id };
    const approvals = new AuditedApprovalProvider(options.approvals, store, () => auditSessionRef.value);
    const mcp = new UnrealMcpClient(options.config.mcp.url, options.config.mcp.timeoutMs);
    const executor = new UnrealPolicyExecutor(
      new UnrealPolicyEngine(),
      new UnrealToolGateway(mcp),
      approvals,
      options.config.agent.maxOperationsPerBatch,
    );
    const router = new ToolRouter([
      ...createFilesystemTools(fs),
      ...createSkillTools(registry),
      ...createUnrealTools(executor),
    ]);
    const usage = new UsageTracker(
      store,
      current.id,
      options.config.providers[options.profile].model,
      options.config.pricing,
      () => new Date(),
    );
    const loop = new AgentLoop(provider, prompt, router, {
      maxIterations: options.config.agent.maxIterations,
      maxOutputTokens: options.config.agent.maxOutputTokens,
      maxContextTokens: options.config.agent.maxContextTokens,
      usage,
      ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    });
    return new UnrealHelperHarness({ options, instructions, skills, registry, store, current, provider, router, prompt, usage, loop, auditSessionRef });
  }

  get session(): StoredSession {
    return this.current;
  }

  get profile(): "local" | "cloud" {
    return this.options.profile;
  }

  get toolNames(): string[] {
    return this.router.definitions().map((tool) => tool.name);
  }

  async ask(input: string, signal?: AbortSignal) {
    const expanded = await expandExplicitSkills(input, this.registry);
    this.store.appendEvent(this.current.id, "user", { text: input });
    try {
      const result = await this.loop.run(expanded, signal);
      this.store.appendEvent(this.current.id, "assistant", { text: result.text, usage: result.usage });
      this.store.appendEvent(this.current.id, "provider_state", result.state);
      return result;
    } catch (error) {
      this.store.appendEvent(this.current.id, "error", { message: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  newSession(): StoredSession {
    this.current = this.store.createSession(this.options.selection.projectFile, this.options.profile);
    this.auditSessionRef.value = this.current.id;
    this.usage = this.createUsageTracker(this.current.id);
    this.loop = this.createLoop();
    return this.current;
  }

  resume(sessionId: string): StoredEvent[] {
    const session = this.store.getSession(sessionId);
    if (!session) throw new Error(`Unknown session: ${sessionId}`);
    if (session.projectPath !== this.options.selection.projectFile) throw new Error("Session belongs to another Unreal project");
    if (session.provider !== this.options.profile) throw new Error(`Session uses provider profile ${session.provider}`);
    const events = this.store.events(sessionId);
    const state = [...events].reverse().find((event) => event.type === "provider_state")?.payload;
    this.current = session;
    this.auditSessionRef.value = session.id;
    this.usage = this.createUsageTracker(session.id);
    this.loop = this.createLoop(Array.isArray(state) ? state : undefined);
    return events;
  }

  listSessions(): StoredSession[] {
    return this.store.listSessions(this.options.selection.projectFile);
  }

  usageStatus() {
    return this.usage.status();
  }

  close(): void {
    this.store.close();
  }

  private createUsageTracker(sessionId: string): UsageTracker {
    return new UsageTracker(
      this.store,
      sessionId,
      this.options.config.providers[this.options.profile].model,
      this.options.config.pricing,
      () => new Date(),
    );
  }

  private createLoop(state?: unknown[]): AgentLoop {
    return new AgentLoop(this.provider, this.prompt, this.router, {
      maxIterations: this.options.config.agent.maxIterations,
      maxOutputTokens: this.options.config.agent.maxOutputTokens,
      maxContextTokens: this.options.config.agent.maxContextTokens,
      usage: this.usage,
      ...(this.options.onEvent ? { onEvent: this.options.onEvent } : {}),
    }, state);
  }
}

async function createProvider(options: HarnessOptions): Promise<ModelProvider> {
  if (options.profile === "local") {
    const local = options.config.providers.local;
    return new LocalChatProvider({ baseUrl: local.baseUrl, apiKey: local.apiKey, model: local.model });
  }
  const cloud = options.config.providers.cloud;
  const credentials = options.credentials ?? new KeyringCredentialStore();
  let apiKey = await credentials.get(cloud.credentialId).catch(() => undefined);
  if (!apiKey) apiKey = await new EnvironmentCredentialStore().get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("No OpenAI project key is available in the OS keychain or OPENAI_API_KEY");
  return new OpenAIResponsesProvider({ apiKey, baseUrl: cloud.baseUrl, model: cloud.model });
}

export async function projectConfigPath(projectRoot: string): Promise<string | undefined> {
  const path = join(projectRoot, ".unreal-helper.json");
  try {
    await access(path);
    return path;
  } catch {
    return undefined;
  }
}
