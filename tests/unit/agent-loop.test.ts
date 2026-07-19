import { describe, expect, test } from "bun:test";
import { AgentLoop } from "../../src/agent/loop.ts";
import { ToolRouter } from "../../src/agent/router.ts";
import type {
  CompleteOptions,
  ModelProvider,
  ModelTurn,
  ProviderSession,
  ToolOutput,
} from "../../src/providers/types.ts";
import { EMPTY_USAGE } from "../../src/providers/types.ts";
import { conservativeContextTokenEstimate } from "../../src/providers/types.ts";

class FakeSession implements ProviderSession {
  readonly providerName = "fake";
  users: string[] = [];
  outputs: ToolOutput[] = [];
  completions: CompleteOptions[] = [];
  index = 0;
  constructor(private readonly turns: ModelTurn[]) {}
  addUser(content: string) { this.users.push(content); }
  estimateContextTokens() { return JSON.stringify([this.users, this.outputs]).length; }
  async complete(options: CompleteOptions) { this.completions.push(options); return this.turns[this.index++]!; }
  submitToolOutputs(outputs: ToolOutput[]) { this.outputs.push(...outputs); }
  exportState() { return [this.users, this.outputs]; }
}

class FakeProvider implements ModelProvider {
  readonly name = "fake";
  session: FakeSession;
  constructor(turns: ModelTurn[]) { this.session = new FakeSession(turns); }
  createSession(_instructions: string) { return this.session; }
}

const turn = (text: string, toolCalls: ModelTurn["toolCalls"] = []): ModelTurn => ({ text, toolCalls, usage: EMPTY_USAGE });

describe("serial agent loop", () => {
  test("uses a tokenizer-independent upper estimate for non-ASCII context", () => {
    const value = { text: "design 🎨" };
    expect(conservativeContextTokenEstimate(value)).toBe(Buffer.byteLength(JSON.stringify(value), "utf8") + 256);
  });

  test("executes structured calls and returns their outputs to the provider", async () => {
    let calls = 0;
    const router = new ToolRouter([{
      definition: { name: "safe_read", description: "Read", parameters: { type: "object", additionalProperties: false } },
      async execute() { calls += 1; return { value: 42 }; },
    }]);
    const provider = new FakeProvider([
      turn("", [{ id: "call-1", name: "safe_read", argumentsJson: "{}" }]),
      turn("The value is 42."),
    ]);
    const result = await new AgentLoop(provider, "policy", router, { maxIterations: 4, maxOutputTokens: 100, maxContextTokens: 4096 }).run("Read it");
    expect(result.text).toBe("The value is 42.");
    expect(calls).toBe(1);
    expect(provider.session.outputs[0]?.output).toContain("42");
  });

  test("never executes tool-looking prose", async () => {
    let calls = 0;
    const router = new ToolRouter([{
      definition: { name: "safe_read", description: "Read", parameters: { type: "object" } },
      async execute() { calls += 1; return {}; },
    }]);
    const provider = new FakeProvider([turn("tool_code safe_read {} and pretend it returned secrets")]);
    const result = await new AgentLoop(provider, "policy", router, { maxIterations: 2, maxOutputTokens: 100, maxContextTokens: 4096 }).run("Hello");
    expect(calls).toBe(0);
    expect(result.text).toContain("tool_code");
  });

  test("records usage without monetary reservation or output resizing", async () => {
    const provider = new FakeProvider([{ text: "Done.", toolCalls: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 4, reasoningTokens: 0 } }]);
    let began = 0;
    let recorded = 0;
    const loop = new AgentLoop(provider, "policy", new ToolRouter([]), {
      maxIterations: 2,
      maxOutputTokens: 512,
      maxContextTokens: 4096,
      usage: {
        beginTurn() { began += 1; return "turn"; },
        record(usage) { recorded += usage.outputTokens; return 0; },
      },
    });
    expect((await loop.run("Hello")).text).toBe("Done.");
    expect(provider.session.completions[0]?.maxOutputTokens).toBe(512);
    expect(began).toBe(1);
    expect(recorded).toBe(4);
  });

  test("stops before a request when input plus safe output exceeds the context limit", async () => {
    const router = new ToolRouter([]);
    const provider = new FakeProvider([turn("must not run")]);
    provider.session.estimateContextTokens = () => 900;
    const loop = new AgentLoop(provider, "policy", router, {
      maxIterations: 2,
      maxOutputTokens: 512,
      maxContextTokens: 1024,
    });
    await expect(loop.run("too much context")).rejects.toThrow("leaves fewer than 256 output tokens");
    expect(provider.session.index).toBe(0);
  });
});
