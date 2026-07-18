#!/usr/bin/env bun

import { Command, Option } from "commander";
import { ApprovalCoordinator } from "./app/approvals.ts";
import { runDoctor } from "./app/doctor.ts";
import { ModelEventBus } from "./app/events.ts";
import { projectConfigPath } from "./app/harness.ts";
import { HarnessManager } from "./app/manager.ts";
import { discoverProject } from "./app/project.ts";
import { loadConfig } from "./config/load.ts";
import type { AppConfig } from "./config/schema.ts";
import { KeyringCredentialStore } from "./credentials/store.ts";
import { ManagerTuiBackend } from "./tui/backend.ts";
import { ConsoleApprovalProvider } from "./tui/console-approval.ts";
import { runTui } from "./tui/run.tsx";
import { APP_NAME, APP_VERSION } from "./version.ts";
import type { ModelEvent } from "./providers/types.ts";
import { InstructionConflictError } from "./agent/prompt.ts";
import type { InstructionConflictResolution } from "./instructions/types.ts";
import { createInterface } from "node:readline/promises";

interface CommonOptions {
  profile: "local" | "cloud";
  config?: string;
  acknowledgeStalePricing?: boolean;
  json?: boolean;
}

async function effectiveProjectConfig(project: string, explicit?: string) {
  const selection = await discoverProject(project);
  const automatic = explicit ? undefined : await projectConfigPath(selection.projectRoot);
  const config = await loadConfig(
    explicit ?? automatic,
    process.cwd(),
    explicit ? "trusted" : "project",
  );
  return { selection, config };
}

export function createProgram(): Command {
  const program = new Command()
    .name(APP_NAME)
    .description("A policy-controlled Unreal Engine content agent")
    .version(APP_VERSION)
    .argument("[project]", "A .uproject file or directory", process.cwd())
    .addOption(new Option("--profile <profile>", "Provider profile").choices(["local", "cloud"]).default("local"))
    .option("--config <path>", "Additional JSON configuration file")
    .option("--prompt <text>", "Run one prompt without the full-screen TUI")
    .option("--json", "Emit one machine-readable result for --prompt", false)
    .option("--acknowledge-stale-pricing", "Allow cloud use with a price table older than its configured maximum", false)
    .action(async (project: string, options: CommonOptions & { prompt?: string }) => {
      const { selection, config } = await effectiveProjectConfig(project, options.config);
      const events = new ModelEventBus();
      if (options.prompt !== undefined) {
        const observed: ModelEvent[] = [];
        const manager = await createManagerResolvingConflicts({
          selection,
          config,
          profile: options.profile,
          approvals: new ConsoleApprovalProvider(),
          events,
          acknowledgeStalePricing: options.acknowledgeStalePricing ?? false,
        });
        let streamed = false;
        const unsubscribe = events.subscribe((event) => {
          observed.push(event);
          if (!options.json && event.type === "text_delta") {
            streamed = true;
            process.stdout.write(event.delta);
          }
        });
        try {
          const result = await manager.harness.ask(options.prompt);
          if (options.json) {
            process.stdout.write(`${JSON.stringify({
              version: 1,
              sessionId: manager.harness.session.id,
              profile: manager.harness.profile,
              text: result.text,
              iterations: result.iterations,
              usage: result.usage,
              toolCalls: observed.filter((event) => event.type === "tool_call").map((event) => event.call),
            })}\n`);
          } else {
            if (!streamed) process.stdout.write(result.text);
            process.stdout.write("\n");
          }
        } finally {
          unsubscribe();
          manager.close();
        }
        return;
      }
      if (options.json) throw new Error("--json requires --prompt");
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error("The full-screen TUI requires a terminal; use --prompt for non-interactive operation");
      }
      const approvals = new ApprovalCoordinator();
      const manager = await createManagerResolvingConflicts({
        selection,
        config,
        profile: options.profile,
        approvals,
        events,
        acknowledgeStalePricing: options.acknowledgeStalePricing ?? false,
      });
      await runTui(new ManagerTuiBackend(manager), approvals, events);
    });

  program
    .command("doctor [project]")
    .description("Check project infrastructure, local structured tool calling, and Unreal MCP")
    .option("--config <path>", "Additional JSON configuration file")
    .action(async (project: string | undefined, options: { config?: string }) => {
      let config: AppConfig;
      let selection;
      if (project) {
        const loaded = await effectiveProjectConfig(project, options.config);
        config = loaded.config;
        selection = loaded.selection;
      } else {
        config = await loadConfig(options.config);
      }
      const checks = await runDoctor(config, selection);
      for (const check of checks) {
        process.stdout.write(`${check.ok ? "PASS" : "FAIL"}  ${check.name}: ${check.detail}\n`);
      }
      if (checks.some((check) => !check.ok)) process.exitCode = 1;
    });

  const auth = program.command("auth").description("Manage the cloud OpenAI project key in the OS credential store");
  auth
    .command("login")
    .option("--config <path>", "Additional JSON configuration file")
    .action(async (options: { config?: string }) => {
      const config = await loadConfig(options.config);
      const secret = await readSecret("OpenAI project key: ");
      await new KeyringCredentialStore().set(config.providers.cloud.credentialId, secret);
      process.stdout.write("Credential stored in the operating-system keychain.\n");
    });
  auth
    .command("logout")
    .option("--config <path>", "Additional JSON configuration file")
    .action(async (options: { config?: string }) => {
      const config = await loadConfig(options.config);
      const deleted = await new KeyringCredentialStore().delete(config.providers.cloud.credentialId);
      process.stdout.write(deleted ? "Credential removed.\n" : "No stored credential was found.\n");
    });
  auth
    .command("status")
    .option("--config <path>", "Additional JSON configuration file")
    .action(async (options: { config?: string }) => {
      const config = await loadConfig(options.config);
      const stored = await new KeyringCredentialStore().get(config.providers.cloud.credentialId);
      process.stdout.write(stored ? "A cloud credential is stored in the OS keychain.\n" : "No cloud credential is stored.\n");
      if (!stored) process.exitCode = 1;
    });

  return program;
}

type ManagerCreateOptions = Parameters<typeof HarnessManager.create>[0];

async function createManagerResolvingConflicts(options: ManagerCreateOptions): Promise<HarnessManager> {
  try {
    return await HarnessManager.create(options);
  } catch (error) {
    if (!(error instanceof InstructionConflictError)) throw error;
    const detail = error.bundle.conflicts.map((conflict, index) =>
      `${index + 1}. ${conflict.left.path}: ${conflict.left.directive}\n   ${conflict.right.path}: ${conflict.right.directive}`,
    ).join("\n");
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
      throw new Error(`Project instruction conflicts require interactive resolution:\n${detail}`);
    }
    const input = createInterface({ input: process.stdin, output: process.stderr });
    const resolutions: InstructionConflictResolution[] = [];
    try {
      process.stderr.write(`\nProject instruction conflicts must be resolved before the model can run.\n${detail}\n`);
      for (const [index, conflict] of error.bundle.conflicts.entries()) {
        while (true) {
          process.stderr.write(`\nConflict ${index + 1}\n[left]  ${conflict.left.path}: ${conflict.left.directive}\n[right] ${conflict.right.path}: ${conflict.right.directive}\n`);
          const chosen = (await input.question("Choose left or right: ")).trim().toLocaleLowerCase();
          if (chosen === "left" || chosen === "right") {
            resolutions.push({ conflictIndex: index, chosen });
            break;
          }
          process.stderr.write("Please type left or right.\n");
        }
      }
    } finally {
      input.close();
    }
    return HarnessManager.create({ ...options, instructionConflictResolutions: resolutions });
  }
}

async function readSecret(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const value = (await Bun.stdin.text()).trim();
    if (!value) throw new Error("No credential was supplied on stdin");
    return value;
  }
  const stdin = process.stdin;
  process.stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  let value = "";
  try {
    return await new Promise<string>((resolve, reject) => {
      const onData = (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        if (text === "\u0003") {
          cleanup();
          reject(new Error("Credential entry cancelled"));
        } else if (text === "\r" || text === "\n") {
          cleanup();
          process.stdout.write("\n");
          if (!value) reject(new Error("Credential cannot be empty"));
          else resolve(value);
        } else if (text === "\u007f" || text === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else if (!text.startsWith("\u001b")) {
          value += text;
          process.stdout.write("*");
        }
      };
      const cleanup = () => {
        stdin.off("data", onData);
        stdin.setRawMode(false);
        stdin.pause();
      };
      stdin.on("data", onData);
    });
  } finally {
    if (stdin.isRaw) stdin.setRawMode(false);
  }
}

if (import.meta.main) {
  await createProgram().parseAsync(process.argv).catch((error: unknown) => {
    process.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
