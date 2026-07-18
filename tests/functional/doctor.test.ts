import { afterEach, describe, expect, test } from "bun:test";
import { runDoctor } from "../../src/app/doctor.ts";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";

const servers: Array<ReturnType<typeof Bun.serve>> = [];
afterEach(() => servers.splice(0).forEach((server) => server.stop(true)));

describe("doctor", () => {
  test("requires an actual structured local tool call", async () => {
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/health") return Response.json({ status: "ok" });
        if (path === "/props") return Response.json({ chat_template_caps: { supports_tools: true, supports_tool_calls: true } });
        const chunks = [
          { id: "chat", object: "chat.completion.chunk", created: 1, model: "local-qwen", choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "probe-1", type: "function", function: { name: "doctor_probe", arguments: "{}" } }] }, finish_reason: "tool_calls" }] },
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
    config.mcp.url = "http://127.0.0.1:1/mcp";
    const checks = await runDoctor(config);
    expect(checks.find((check) => check.name === "local-structured-call")?.ok).toBeTrue();
    expect(checks.find((check) => check.name === "unreal-mcp")?.ok).toBeFalse();
  });
});
