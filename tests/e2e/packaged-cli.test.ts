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
  localModelTest("uses Qwen structured tool calling to read project evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-llm-e2e-"));
    temporaryPaths.push(root);
    const projectFile = join(root, "SyntheticGame.uproject");
    const configFile = join(root, "test-config.json");
    const evidenceToken = `UE_HELPER_EVIDENCE_${crypto.randomUUID().replaceAll("-", "").toUpperCase()}`;
    await Bun.write(projectFile, "{}\n");
    await Bun.write(join(root, "FACT.txt"), `${evidenceToken}\n`);
    await Bun.write(join(root, "AGENTS.md"), "For factual project questions, inspect project files with a read-only tool before answering.\n");
    await Bun.write(configFile, JSON.stringify({
      providers: {
        local: {
          baseUrl: process.env.UNREAL_HELPER_LOCAL_BASE_URL ?? "http://127.0.0.1:18080/v1",
          model: process.env.UNREAL_HELPER_LOCAL_MODEL ?? "local-qwen",
        },
      },
      agent: { maxOutputTokens: 1_024 },
    }));

    const child = Bun.spawn([
      binary,
      "--config", configFile,
      "--prompt", "You must call fs_read on FACT.txt with offset 0 and length 1024, then reply with only the exact token found in that file.",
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
});
