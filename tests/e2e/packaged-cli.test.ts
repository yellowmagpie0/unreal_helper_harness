import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const binary = join(import.meta.dir, "..", "..", "dist", "unreal-helper-linux-x64");
const temporaryPaths: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("packaged CLI", () => {
  test("runs as a standalone Linux executable", async () => {
    const process = Bun.spawn([binary, "--version"], { stdout: "pipe", stderr: "pipe" });
    expect(await process.exited).toBe(0);
    expect((await new Response(process.stdout).text()).trim()).toMatch(/^\d+\.\d+\.\d+$/u);
    expect(await new Response(process.stderr).text()).toBe("");
  });

  test("submits a TUI command with Ctrl+S through a legacy pseudo-terminal", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-tui-e2e-"));
    temporaryPaths.push(root);
    const projectFile = join(root, "TuiGame.uproject");
    await Bun.write(projectFile, "{}\n");

    const decoder = new TextDecoder();
    let output = "";
    const child = Bun.spawn([binary, projectFile], {
      env: { ...process.env, TERM: "xterm-256color", XDG_DATA_HOME: join(root, "state") },
      terminal: {
        cols: 122,
        rows: 38,
        data(_terminal, data) {
          output += decoder.decode(data, { stream: true });
        },
      },
    });
    const terminal = child.terminal;
    if (!terminal) throw new Error("Bun did not create the requested pseudo-terminal");

    try {
      const readyDeadline = Date.now() + 5_000;
      while (!output.includes("Ctrl+S send") && Date.now() < readyDeadline) await Bun.sleep(25);
      expect(output).toContain("Ctrl+S send");

      terminal.write("/quit\u0013");
      const exitCode = await Promise.race([
        child.exited,
        Bun.sleep(5_000).then(() => undefined),
      ]);
      expect(exitCode, output).toBe(0);
    } finally {
      if (child.exitCode === null) child.kill();
      terminal.close();
    }
  }, 15_000);

  test("blocks unresolved project-instruction conflicts before contacting a model", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-conflict-e2e-"));
    temporaryPaths.push(root);
    const projectFile = join(root, "ConflictGame.uproject");
    await Bun.write(projectFile, "{}\n");
    await Bun.write(join(root, "AGENTS.md"), "Always use descriptive labels\n");
    await Bun.write(join(root, "CLAUDE.md"), "Never use descriptive labels\n");
    const child = Bun.spawn([binary, "--prompt", "hello", projectFile], { stdout: "pipe", stderr: "pipe" });
    expect(await child.exited).toBe(1);
    const stderr = await new Response(child.stderr).text();
    expect(stderr).toContain("Project instruction conflicts require interactive resolution");
    expect(stderr).toContain("Always use descriptive labels");
    expect(stderr).toContain("Never use descriptive labels");
  });

  test("rejects capability and pricing changes from automatic project config", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-config-e2e-"));
    temporaryPaths.push(root);
    const projectFile = join(root, "UntrustedConfigGame.uproject");
    await Bun.write(projectFile, "{}\n");
    await Bun.write(join(root, ".unreal-helper.json"), JSON.stringify({
      pricing: {
        asOf: "2099-01-01",
        models: { "gpt-5.6-terra": { inputPerMillion: 0, outputPerMillion: 0 } },
      },
    }));
    const child = Bun.spawn([binary, "--prompt", "hello", projectFile], { stdout: "pipe", stderr: "pipe" });
    expect(await child.exited).toBe(1);
    const stderr = await new Response(child.stderr).text();
    expect(stderr).toContain("Unrecognized key");
    expect(stderr).toContain("pricing");
  });

  const localModelTest = process.env.UNREAL_HELPER_LOCAL_LLM_E2E === "1" ? test : test.skip;
  localModelTest("uses Qwen structured tool calling to read an owner-approved source root", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-llm-e2e-"));
    const sourceRoot = await mkdtemp(join(tmpdir(), "unreal-helper-source-e2e-"));
    temporaryPaths.push(root, sourceRoot);
    const projectFile = join(root, "SyntheticGame.uproject");
    const configFile = join(root, "test-config.json");
    const evidenceToken = `UE_HELPER_EVIDENCE_${crypto.randomUUID().replaceAll("-", "").toUpperCase()}`;
    await Bun.write(projectFile, "{}\n");
    const evidenceFile = join(sourceRoot, "ENGINE_FACT.txt");
    await Bun.write(evidenceFile, `${evidenceToken}\n`);
    await Bun.write(join(root, "AGENTS.md"), "For factual questions, inspect the named evidence with a read-only tool before answering.\n");
    await Bun.write(configFile, JSON.stringify({
      providers: {
        local: {
          baseUrl: process.env.UNREAL_HELPER_LOCAL_BASE_URL ?? "http://127.0.0.1:18080/v1",
          model: process.env.UNREAL_HELPER_LOCAL_MODEL ?? "local-qwen",
        },
      },
      agent: { maxOutputTokens: 1_024 },
      filesystem: { additionalReadRoots: [sourceRoot] },
    }));

    const child = Bun.spawn([
      binary,
      "--config", configFile,
      "--prompt", `You must call fs_read on ${evidenceFile} with offset 0 and length 1024, then reply with only the exact token found in that file.`,
      "--json",
      projectFile,
    ], {
      env: { ...process.env, XDG_DATA_HOME: join(root, "state") },
      stdout: "pipe",
      stderr: "pipe",
    });
    const exitCode = await child.exited;
    const stdout = await new Response(child.stdout).text();
    const stderr = await new Response(child.stderr).text();
    expect(exitCode, stderr).toBe(0);
    const result = JSON.parse(stdout) as {
      text: string;
      iterations: number;
      toolCalls: Array<{ name: string }>;
    };
    expect(result.toolCalls.map((call) => call.name)).toContain("fs_read");
    expect(result.iterations).toBeGreaterThanOrEqual(2);
    expect(result.text).toContain(evidenceToken);
  }, 180_000);

  const localBlueprintTest = process.env.UNREAL_HELPER_LOCAL_LLM_E2E === "1"
    && process.env.UNREAL_HELPER_REAL_UE_E2E === "1"
    && process.env.UNREAL_HELPER_REAL_UE_PROJECT
    && process.env.UNREAL_HELPER_REAL_UE_BLUEPRINT
    ? test
    : test.skip;
  localBlueprintTest("routes a natural Blueprint question from Qwen to Unreal instead of the filesystem", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-blueprint-llm-e2e-"));
    temporaryPaths.push(root);
    const configFile = join(root, "test-config.json");
    await Bun.write(configFile, JSON.stringify({
      providers: {
        local: {
          baseUrl: process.env.UNREAL_HELPER_LOCAL_BASE_URL ?? "http://127.0.0.1:8080/v1",
          model: process.env.UNREAL_HELPER_LOCAL_MODEL ?? "local-qwen",
        },
      },
      mcp: { url: process.env.UNREAL_HELPER_MCP_URL ?? "http://127.0.0.1:8000/mcp" },
      agent: { maxOutputTokens: 2_048 },
    }));

    const prompt = `Tell me more about ${process.env.UNREAL_HELPER_REAL_UE_BLUEPRINT} blueprint`;
    const child = Bun.spawn([
      binary,
      "--config", configFile,
      "--prompt", prompt,
      "--json",
      process.env.UNREAL_HELPER_REAL_UE_PROJECT!,
    ], {
      env: { ...process.env, XDG_DATA_HOME: join(root, "state") },
      stdout: "pipe",
      stderr: "pipe",
    });
    const exitCode = await child.exited;
    const stdout = await new Response(child.stdout).text();
    const stderr = await new Response(child.stderr).text();
    expect(exitCode, stderr).toBe(0);
    const result = JSON.parse(stdout) as { text: string; toolCalls: Array<{ name: string }> };
    const calls = result.toolCalls.map((call) => call.name);
    expect(calls).toContain("unreal_inspect_blueprint");
    expect(calls.some((name) => name.startsWith("fs_"))).toBeFalse();
    expect(result.text.length).toBeGreaterThan(20);
  }, 180_000);

  const localBlueprintListingTest = process.env.UNREAL_HELPER_LOCAL_LLM_E2E === "1"
    && process.env.UNREAL_HELPER_REAL_UE_E2E === "1"
    && process.env.UNREAL_HELPER_REAL_UE_PROJECT
    ? test
    : test.skip;
  localBlueprintListingTest("routes project-wide Blueprint discovery from Qwen to Unreal", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-blueprint-list-llm-e2e-"));
    temporaryPaths.push(root);
    const configFile = join(root, "test-config.json");
    await Bun.write(configFile, JSON.stringify({
      providers: {
        local: {
          baseUrl: process.env.UNREAL_HELPER_LOCAL_BASE_URL ?? "http://127.0.0.1:8080/v1",
          model: process.env.UNREAL_HELPER_LOCAL_MODEL ?? "local-qwen",
        },
      },
      mcp: { url: process.env.UNREAL_HELPER_MCP_URL ?? "http://127.0.0.1:8000/mcp" },
      agent: { maxOutputTokens: 2_048 },
    }));

    const child = Bun.spawn([
      binary,
      "--config", configFile,
      "--prompt", "tell me more about blueprints in this project",
      "--json",
      process.env.UNREAL_HELPER_REAL_UE_PROJECT!,
    ], {
      env: { ...process.env, XDG_DATA_HOME: join(root, "state") },
      stdout: "pipe",
      stderr: "pipe",
    });
    const exitCode = await child.exited;
    const stdout = await new Response(child.stdout).text();
    const stderr = await new Response(child.stderr).text();
    expect(exitCode, stderr).toBe(0);
    const result = JSON.parse(stdout) as { text: string; toolCalls: Array<{ name: string }> };
    const calls = result.toolCalls.map((call) => call.name);
    expect(calls).toContain("unreal_list_blueprints");
    expect(calls.some((name) => name.startsWith("fs_"))).toBeFalse();
    expect(result.text.length).toBeGreaterThan(20);
  }, 180_000);
});
