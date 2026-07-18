import { afterEach, describe, expect, test } from "bun:test";
import { LocalChatProvider } from "../../src/providers/local-chat.ts";
import { OpenAIResponsesProvider } from "../../src/providers/openai-responses.ts";
import type { ToolDefinition } from "../../src/providers/types.ts";

const servers: Array<ReturnType<typeof Bun.serve>> = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

const tool: ToolDefinition = {
  name: "fs_stat",
  description: "Inspect a path",
  parameters: {
    type: "object",
    properties: { path: { type: "string" } },
    required: ["path"],
    additionalProperties: false,
  },
};

function sse(events: unknown[], done = true): string {
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return done ? `${payload}data: [DONE]\n\n` : payload;
}

function baseResponse(id: string, output: unknown[], status: "in_progress" | "completed", usage: unknown = null) {
  return {
    id,
    object: "response",
    created_at: 1,
    status,
    error: null,
    incomplete_details: null,
    instructions: "policy",
    max_output_tokens: 100,
    model: "gpt-test",
    output,
    parallel_tool_calls: false,
    previous_response_id: null,
    reasoning: { effort: "high", summary: "auto" },
    store: false,
    temperature: null,
    text: { format: { type: "text" } },
    tool_choice: "auto",
    tools: [],
    top_p: null,
    truncation: "disabled",
    usage,
    user: null,
    metadata: {},
  };
}

describe("provider adapters", () => {
  test("parses llama.cpp OpenAI-compatible streamed tool calls", async () => {
    let requestBody: Record<string, unknown> | undefined;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        requestBody = await request.json() as Record<string, unknown>;
        const events = [
          {
            id: "chat-1",
            object: "chat.completion.chunk",
            created: 1,
            model: "local-qwen",
            choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "call-1", type: "function", function: { name: "fs_", arguments: "{\"path\":" } }] }, finish_reason: null }],
          },
          {
            id: "chat-1",
            object: "chat.completion.chunk",
            created: 1,
            model: "local-qwen",
            choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: "stat", arguments: "\"README.md\"}" } }] }, finish_reason: "tool_calls" }],
          },
          {
            id: "chat-1",
            object: "chat.completion.chunk",
            created: 1,
            model: "local-qwen",
            choices: [],
            usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 1 } },
          },
        ];
        return new Response(sse(events), { headers: { "content-type": "text/event-stream" } });
      },
    });
    servers.push(server);
    const provider = new LocalChatProvider({ baseUrl: `http://127.0.0.1:${server.port}/v1`, apiKey: "test", model: "local-qwen" });
    const session = provider.createSession("policy");
    session.addUser("Inspect the readme");
    const turn = await session.complete({ tools: [tool], maxOutputTokens: 100 });
    expect(turn.toolCalls).toEqual([{ id: "call-1", name: "fs_stat", argumentsJson: "{\"path\":\"README.md\"}" }]);
    expect(turn.usage).toMatchObject({ inputTokens: 20, cachedInputTokens: 4, outputTokens: 5, reasoningTokens: 1 });
    expect(requestBody).toMatchObject({ parallel_tool_calls: false, stream: true, model: "local-qwen" });
    session.submitToolOutputs([{
      callId: "call-1",
      output: "{\"image\":\"attached\"}",
      isError: false,
      images: [{ mimeType: "image/png", data: "aGVsbG8=" }],
    }]);
    expect(JSON.stringify(session.exportState())).toContain("unavailable to this text-only local model");
    expect(JSON.stringify(session.exportState())).not.toContain("aGVsbG8=");
  });

  test("streams Responses output and replays all output items with tool results", async () => {
    const received: Array<Record<string, unknown>> = [];
    let requestIndex = 0;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        received.push(await request.json() as Record<string, unknown>);
        requestIndex += 1;
        if (requestIndex === 1) {
          const output = [
            { id: "reason-1", type: "reasoning", encrypted_content: "encrypted", summary: [], status: "completed" },
            { id: "fc-1", type: "function_call", call_id: "call-1", name: "fs_stat", arguments: "{\"path\":\"README.md\"}", status: "completed" },
          ];
          return new Response(sse([
            { type: "response.created", sequence_number: 0, response: baseResponse("resp-1", [], "in_progress") },
            { type: "response.completed", sequence_number: 1, response: baseResponse("resp-1", output, "completed", {
              input_tokens: 30,
              input_tokens_details: { cached_tokens: 10, cache_write_tokens: 2 },
              output_tokens: 8,
              output_tokens_details: { reasoning_tokens: 3 },
              total_tokens: 38,
            }) },
          ]), { headers: { "content-type": "text/event-stream" } });
        }
        const message = { id: "msg-1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "It exists.", annotations: [] }] };
        return new Response(sse([
          { type: "response.created", sequence_number: 0, response: baseResponse("resp-2", [], "in_progress") },
          { type: "response.completed", sequence_number: 1, response: baseResponse("resp-2", [message], "completed", {
            input_tokens: 40,
            input_tokens_details: { cached_tokens: 20, cache_write_tokens: 0 },
            output_tokens: 3,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: 43,
          }) },
        ]), { headers: { "content-type": "text/event-stream" } });
      },
    });
    servers.push(server);
    const provider = new OpenAIResponsesProvider({ apiKey: "test", baseUrl: `http://127.0.0.1:${server.port}/v1`, model: "gpt-test" });
    const session = provider.createSession("policy");
    session.addUser("Inspect the readme");
    const first = await session.complete({ tools: [tool], maxOutputTokens: 100 });
    expect(first.toolCalls[0]).toMatchObject({ id: "call-1", name: "fs_stat" });
    expect(first.usage).toMatchObject({ cachedInputTokens: 10, cacheWriteTokens: 2, reasoningTokens: 3 });
    session.submitToolOutputs([{
      callId: "call-1",
      output: "{\"size\":42}",
      isError: false,
      images: [{ mimeType: "image/png", data: "aGVsbG8=" }],
    }]);
    const second = await session.complete({ tools: [tool], maxOutputTokens: 100 });
    expect(second.text).toBe("It exists.");
    expect(JSON.stringify(received[1]?.input)).toContain("encrypted");
    expect(JSON.stringify(received[1]?.input)).toContain("function_call_output");
    expect(JSON.stringify(received[1]?.input)).toContain("data:image/png;base64,aGVsbG8=");
    expect(received[0]).toMatchObject({ store: false, parallel_tool_calls: false });
  });
});
