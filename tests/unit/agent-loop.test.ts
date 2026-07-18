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
  index = 0;
  constructor(private readonly turns: ModelTurn[]) {}
  addUser(content: string) { this.users.push(content); }
  estimateContextTokens() { return JSON.stringify([this.users, this.outputs]).length; }
  async complete(_options: CompleteOptions) { return this.turns[this.index++]!; }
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
