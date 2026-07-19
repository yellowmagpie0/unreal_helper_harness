import type { AppConfig } from "../config/schema.ts";
import { ReadOnlyFsService } from "../fs/service.ts";
import { InstructionLoader } from "../instructions/loader.ts";
import { SkillRegistry } from "../instructions/skills.ts";
import { UnrealMcpClient } from "../mcp/client.ts";
import { inspectNestedCatalog } from "../policy/catalog.ts";
import { UnrealPolicyEngine } from "../policy/engine.ts";
import { LocalChatProvider } from "../providers/local-chat.ts";
import type { ProjectSelection } from "./project.ts";

export interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export async function runDoctor(config: AppConfig, selection?: ProjectSelection): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  if (selection) {
    try {
      const { additionalReadRoots, ...filesystemOptions } = config.filesystem;
      const fs = await ReadOnlyFsService.create({ ...filesystemOptions, roots: [selection.projectRoot, ...additionalReadRoots] });
      const instructions = await new InstructionLoader(selection.projectRoot, fs, config.infrastructure).load(selection.projectDirectory);
      const skills = await new SkillRegistry(selection.projectRoot, fs, config.infrastructure).discover(selection.projectDirectory);
      checks.push({
        name: "project-infrastructure",
        ok: instructions.conflicts.length === 0,
        detail: `${instructions.documents.length} instruction files, ${skills.skills.length} Skills, ${instructions.conflicts.length} conflicts, ${fs.roots.length} read roots`,
      });
    } catch (error) {
      checks.push({ name: "project-infrastructure", ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    const healthUrl = new URL(config.providers.local.baseUrl);
    healthUrl.pathname = healthUrl.pathname.replace(/\/v1\/?$/u, "/health");
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(5_000) });
    checks.push({ name: "local-llm-health", ok: response.ok, detail: `${response.status} ${response.statusText}` });
    const propsUrl = new URL(healthUrl);
    propsUrl.pathname = "/props";
    const props = await fetch(propsUrl, { signal: AbortSignal.timeout(5_000) }).then((value) => value.json()) as Record<string, unknown>;
    const caps = props.chat_template_caps as Record<string, unknown> | undefined;
    const capable = caps?.supports_tools === true && caps.supports_tool_calls === true;
    checks.push({ name: "local-tool-template", ok: capable, detail: capable ? "structured tools and tool calls supported" : "chat template does not report structured tool support" });

    const provider = new LocalChatProvider({
      baseUrl: config.providers.local.baseUrl,
      apiKey: config.providers.local.apiKey,
      model: config.providers.local.model,
    });
    const session = provider.createSession("Call doctor_probe exactly once. Do not answer in prose.");
    session.addUser("Run the harmless probe now.");
    const turn = await session.complete({
      tools: [{
        name: "doctor_probe",
        description: "A harmless structured tool-call probe",
        parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
      }],
      maxOutputTokens: 256,
    });
    const forced = turn.toolCalls.some((call) => call.name === "doctor_probe");
    checks.push({ name: "local-structured-call", ok: forced, detail: forced ? "received structured doctor_probe call" : "model did not emit a structured tool call" });
  } catch (error) {
    checks.push({ name: "local-llm", ok: false, detail: error instanceof Error ? error.message : String(error) });
  }

  const mcp = new UnrealMcpClient(config.mcp.url, Math.min(config.mcp.timeoutMs, 5_000));
  try {
    const tools = await mcp.listTools();
    const names = new Set(tools.map((tool) => tool.name));
    const expected = ["list_toolsets", "describe_toolset", "call_tool"];
    const missing = expected.filter((name) => !names.has(name));
    checks.push({ name: "unreal-mcp", ok: missing.length === 0, detail: missing.length === 0 ? `${tools.length} outer tools available` : `missing ${missing.join(", ")}` });
    if (missing.length === 0) {
      const policy = new UnrealPolicyEngine();
      const catalog = await inspectNestedCatalog(mcp, policy.toolsetNames());
      const audit = policy.auditCatalog(catalog.operations, new Set(catalog.inspectedToolsets));
      checks.push({
        name: "unreal-policy-catalog",
        ok: catalog.inspectedToolsets.length > 0 && audit.unknown.length === 0 && audit.missing.length === 0,
        detail: `${catalog.inspectedToolsets.length} approved toolsets inspected, ${catalog.operations.length} operations, ${audit.denied.length} explicitly denied, ${audit.unknown.length} unknown, ${audit.missing.length} missing`,
      });
    }
  } catch (error) {
    checks.push({ name: "unreal-mcp", ok: false, detail: error instanceof Error ? error.message : String(error) });
  } finally {
    await mcp.close();
  }
  return checks;
}
