import type { ModelEvent, ModelProvider, ModelUsage, ProviderSession, ToolOutput } from "../providers/types.ts";
import { EMPTY_USAGE } from "../providers/types.ts";
import type { ToolRouter } from "./router.ts";

export interface AgentLoopOptions {
  maxIterations: number;
  maxOutputTokens: number;
  onEvent?: (event: ModelEvent) => void;
}

export interface AgentResult {
  text: string;
  iterations: number;
  usage: ModelUsage;
  state: unknown[];
}

function addUsage(left: ModelUsage, right: ModelUsage): ModelUsage {
  return {
    inputTokens: left.inputTokens + right.inputTokens,
    cachedInputTokens: left.cachedInputTokens + right.cachedInputTokens,
    cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    reasoningTokens: left.reasoningTokens + right.reasoningTokens,
  };
}

export class AgentLoop {
  private readonly session: ProviderSession;

  constructor(
    provider: ModelProvider,
    instructions: string,
    private readonly router: ToolRouter,
    private readonly options: AgentLoopOptions,
  ) {
    this.session = provider.createSession(instructions);
  }

  async run(userInput: string, signal?: AbortSignal): Promise<AgentResult> {
    this.session.addUser(userInput);
    let usage = { ...EMPTY_USAGE };
    let finalText = "";
    for (let iteration = 1; iteration <= this.options.maxIterations; iteration += 1) {
      if (signal?.aborted) throw signal.reason ?? new Error("Cancelled");
      const turn = await this.session.complete({
        tools: this.router.definitions(),
        maxOutputTokens: this.options.maxOutputTokens,
        ...(signal ? { signal } : {}),
        ...(this.options.onEvent ? { onEvent: this.options.onEvent } : {}),
      });
      usage = addUsage(usage, turn.usage);
      finalText += turn.text;
      if (turn.toolCalls.length === 0) {
        return { text: finalText, iterations: iteration, usage, state: this.session.exportState() };
      }
      const outputs: ToolOutput[] = [];
      for (const call of turn.toolCalls) {
        const result = await this.router.execute(call.name, call.argumentsJson);
        outputs.push({ callId: call.id, output: result.output, isError: result.isError });
      }
      this.session.submitToolOutputs(outputs);
    }
    throw new Error(`Agent exceeded ${this.options.maxIterations} model iterations`);
  }
}

