import type { ModelEvent, ModelProvider, ModelUsage, ProviderSession, ToolOutput } from "../providers/types.ts";
import { EMPTY_USAGE } from "../providers/types.ts";
import type { ToolRouter } from "./router.ts";

export interface AgentLoopOptions {
  maxIterations: number;
  maxOutputTokens: number;
  maxContextTokens: number;
  onEvent?: (event: ModelEvent) => void;
  budget?: {
    beginTurn(): string;
    reserve(estimatedInputTokens: number, requestedOutputTokens: number): number;
    record(usage: ModelUsage): number;
  };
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
    state?: unknown[],
  ) {
    this.session = provider.createSession(instructions, state);
  }

  async run(userInput: string, signal?: AbortSignal): Promise<AgentResult> {
    this.options.budget?.beginTurn();
    this.session.addUser(userInput);
    let usage = { ...EMPTY_USAGE };
    let finalText = "";
    for (let iteration = 1; iteration <= this.options.maxIterations; iteration += 1) {
      if (signal?.aborted) throw signal.reason ?? new Error("Cancelled");
      const tools = this.router.definitions();
      const estimatedInputTokens = this.session.estimateContextTokens(tools);
      const contextOutputCapacity = this.options.maxContextTokens - estimatedInputTokens;
      if (contextOutputCapacity < 256) {
        throw new Error(
          `Estimated context (${estimatedInputTokens} input tokens) leaves fewer than 256 output tokens within the ${this.options.maxContextTokens} token limit`,
        );
      }
      const requestedOutputTokens = Math.min(this.options.maxOutputTokens, contextOutputCapacity);
      const allowedOutputTokens = this.options.budget?.reserve(estimatedInputTokens, requestedOutputTokens)
        ?? requestedOutputTokens;
      const turn = await this.session.complete({
        tools,
        maxOutputTokens: allowedOutputTokens,
        ...(signal ? { signal } : {}),
        ...(this.options.onEvent ? { onEvent: this.options.onEvent } : {}),
      });
      usage = addUsage(usage, turn.usage);
      this.options.budget?.record(turn.usage);
      finalText += turn.text;
      if (turn.toolCalls.length === 0) {
        return { text: finalText, iterations: iteration, usage, state: this.session.exportState() };
      }
      const outputs: ToolOutput[] = [];
      for (const call of turn.toolCalls) {
        const result = await this.router.execute(call.name, call.argumentsJson);
        outputs.push({ callId: call.id, output: result.output, isError: result.isError, ...(result.images.length > 0 ? { images: result.images } : {}) });
      }
      this.session.submitToolOutputs(outputs);
    }
    throw new Error(`Agent exceeded ${this.options.maxIterations} model iterations`);
  }
}
