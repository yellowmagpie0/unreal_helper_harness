import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DenyApprovalProvider } from "../../src/app/approvals.ts";
import { UnrealHelperHarness } from "../../src/app/harness.ts";
import { discoverProject } from "../../src/app/project.ts";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";

const resources: string[] = [];
const servers: Array<ReturnType<typeof Bun.serve>> = [];

afterEach(async () => {
  for (const server of servers.splice(0)) server.stop(true);
  await Promise.all(resources.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("harness controller", () => {
  test("assembles generic project context, persists state, and resumes locally", async () => {
    const root = await mkdtemp(join(tmpdir(), "unreal-helper-harness-"));
    const stateRoot = await mkdtemp(join(tmpdir(), "unreal-helper-state-"));
    resources.push(root);
    resources.push(stateRoot);
    await mkdir(join(root, ".git"));
    await mkdir(join(root, ".agents", "skills", "scene-review"), { recursive: true });
    await writeFile(join(root, "Example.uproject"), "{}");
    await writeFile(join(root, "AGENTS.md"), "Always preserve stable content IDs.\n");
    await writeFile(join(root, ".agents", "skills", "scene-review", "SKILL.md"), "---\nname: scene-review\ndescription: Reviews scene composition.\n---\nInspect silhouettes.\n");

    const requests: Array<Record<string, unknown>> = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        requests.push(await request.json() as Record<string, unknown>);
        const chunks = [
          { id: "chat", object: "chat.completion.chunk", created: 1, model: "local-qwen", choices: [{ index: 0, delta: { role: "assistant", content: "Ready." }, finish_reason: null }] },
          { id: "chat", object: "chat.completion.chunk", created: 1, model: "local-qwen", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
          { id: "chat", object: "chat.completion.chunk", created: 1, model: "local-qwen", choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } },
        ];
        return new Response(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    servers.push(server);
    const config = structuredClone(DEFAULT_CONFIG);
    config.providers.local.baseUrl = `http://127.0.0.1:${server.port}/v1`;
    const selection = await discoverProject(root);
    const harness = await UnrealHelperHarness.create({
      selection,
      config,
      profile: "local",
      approvals: new DenyApprovalProvider(),
      stateDatabasePath: join(stateRoot, "sessions.db"),
    });
    const firstSession = harness.session.id;
    expect((await harness.ask("Review the scene")).text).toBe("Ready.");
    expect(JSON.stringify(requests[0]?.messages)).toContain("preserve stable content IDs");
    expect(JSON.stringify(requests[0]?.messages)).toContain("agents:scene-review");
    expect(harness.store.events(firstSession).map((event) => event.type)).toEqual(["user", "assistant", "provider_state"]);

    harness.newSession();
    const events = harness.resume(firstSession);
    expect(events).toHaveLength(3);
    expect((await harness.ask("Continue")).text).toBe("Ready.");
    harness.close();
  });
});
