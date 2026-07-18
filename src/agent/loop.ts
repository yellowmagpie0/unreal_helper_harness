import type { ModelEvent, ModelProvider, ModelUsage, ProviderSession, ToolOutput } from "../providers/types.ts";
import { EMPTY_USAGE } from "../providers/types.ts";
import type { ToolRouter } from "./router.ts";

export interface AgentLoopOptions {
  maxIterations: number;
  maxOutputTokens: number;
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
      const estimatedInputTokens = Math.ceil(JSON.stringify(this.session.exportState()).length / 4);
      const allowedOutputTokens = this.options.budget?.reserve(estimatedInputTokens, this.options.maxOutputTokens)
        ?? this.options.maxOutputTokens;
      const turn = await this.session.complete({
        tools: this.router.definitions(),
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
