import OpenAI from "openai";
import type {
  FunctionTool,
  ResponseInputItem,
} from "openai/resources/responses/responses";
import type {
  CompleteOptions,
  ModelProvider,
  ModelTurn,
  ProviderSession,
  ToolDefinition,
  ToolOutput,
} from "./types.ts";
import { EMPTY_USAGE } from "./types.ts";
import { conservativeContextTokenEstimate } from "./types.ts";

export interface OpenAIResponsesProviderOptions {
  apiKey: string;
  baseUrl?: string;
  model: string;
}

function responseTool(tool: ToolDefinition): FunctionTool {
  return {
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    strict: true,
  };
}

class ResponsesSession implements ProviderSession {
  readonly providerName = "openai-responses";
  private readonly input: ResponseInputItem[] = [];

  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    private readonly instructions: string,
    state?: unknown[],
  ) {
    if (state) this.input.push(...state as ResponseInputItem[]);
  }

  addUser(content: string): void {
    this.input.push({ role: "user", content });
  }

  estimateContextTokens(tools: ToolDefinition[]): number {
    return conservativeContextTokenEstimate({ instructions: this.instructions, input: this.input, tools: tools.map(responseTool) });
  }

  async complete(options: CompleteOptions): Promise<ModelTurn> {
    const stream = this.client.responses.stream(
      {
        model: this.model,
        instructions: this.instructions,
        input: this.input,
        tools: options.tools.map(responseTool),
        tool_choice: "auto",
        parallel_tool_calls: false,
        max_output_tokens: options.maxOutputTokens,
        reasoning: { effort: "high", context: "all_turns", summary: "auto" },
        include: ["reasoning.encrypted_content"],
        store: false,
      },
      { signal: options.signal },
    );
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        options.onEvent?.({ type: "text_delta", delta: event.delta });
      } else if (event.type === "response.reasoning_summary_text.delta") {
        options.onEvent?.({ type: "reasoning_delta", delta: event.delta });
      }
    }
    const response = await stream.finalResponse();
    const toolCalls = response.output.flatMap((item) =>
      item.type === "function_call"
        ? [{ id: item.call_id, name: item.name, argumentsJson: item.arguments }]
        : [],
    );
    for (const call of toolCalls) options.onEvent?.({ type: "tool_call", call });
    const usage = response.usage
      ? {
          inputTokens: response.usage.input_tokens,
          cachedInputTokens: response.usage.input_tokens_details.cached_tokens,
          cacheWriteTokens: response.usage.input_tokens_details.cache_write_tokens,
          outputTokens: response.usage.output_tokens,
          reasoningTokens: response.usage.output_tokens_details.reasoning_tokens,
        }
      : { ...EMPTY_USAGE };
    options.onEvent?.({ type: "usage", usage });
    // Preserve all output items, including encrypted reasoning, for stateless replay.
    this.input.push(...(response.output as ResponseInputItem[]));
    return { text: response.output_text, toolCalls, usage };
  }

  submitToolOutputs(outputs: ToolOutput[]): void {
    for (const output of outputs) {
      this.input.push({
        type: "function_call_output",
        call_id: output.callId,
        output: output.images?.length
          ? [
              { type: "input_text", text: output.output },
              ...output.images.map((image) => ({
                type: "input_image" as const,
                detail: "auto" as const,
                image_url: `data:${image.mimeType};base64,${image.data}`,
              })),
            ]
          : output.output,
      });
    }
  }

  exportState(): unknown[] {
    return structuredClone(this.input);
  }
}

export class OpenAIResponsesProvider implements ModelProvider {
  readonly name = "openai-responses";
  private readonly client: OpenAI;

  constructor(private readonly options: OpenAIResponsesProviderOptions) {
    this.client = new OpenAI({ apiKey: options.apiKey, ...(options.baseUrl ? { baseURL: options.baseUrl } : {}) });
  }

  createSession(instructions: string, state?: unknown[]): ProviderSession {
    return new ResponsesSession(this.client, this.options.model, instructions, state);
  }
}
