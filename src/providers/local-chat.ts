import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import type {
  CompleteOptions,
  ModelProvider,
  ModelToolCall,
  ModelTurn,
  ProviderSession,
  ToolDefinition,
  ToolOutput,
} from "./types.ts";
import { EMPTY_USAGE } from "./types.ts";
import { conservativeContextTokenEstimate } from "./types.ts";

export interface LocalChatProviderOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
}

function chatTool(tool: ToolDefinition): ChatCompletionTool {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      strict: true,
    },
  };
}

class LocalChatSession implements ProviderSession {
  readonly providerName = "local-llama-chat";
  private readonly messages: ChatCompletionMessageParam[];

  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    instructions: string,
    state?: unknown[],
  ) {
    this.messages = state
      ? structuredClone(state) as ChatCompletionMessageParam[]
      : [{ role: "system", content: instructions }];
  }

  addUser(content: string): void {
    this.messages.push({ role: "user", content });
  }

  estimateContextTokens(tools: ToolDefinition[]): number {
    return conservativeContextTokenEstimate({ messages: this.messages, tools: tools.map(chatTool) });
  }

  async complete(options: CompleteOptions): Promise<ModelTurn> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: this.messages,
        tools: options.tools.map(chatTool),
        tool_choice: "auto",
        parallel_tool_calls: false,
        temperature: 0,
        top_p: 1,
        max_completion_tokens: options.maxOutputTokens,
        stream: true,
        stream_options: { include_usage: true },
      },
      { signal: options.signal },
    );
    let text = "";
    const calls = new Map<number, ModelToolCall>();
    let usage = { ...EMPTY_USAGE };
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (delta?.content) {
        text += delta.content;
        options.onEvent?.({ type: "text_delta", delta: delta.content });
      }
      for (const partial of delta?.tool_calls ?? []) {
        const current = calls.get(partial.index) ?? {
          id: partial.id ?? `local-call-${partial.index}`,
          name: partial.function?.name ?? "",
          argumentsJson: "",
        };
        if (partial.id) current.id = partial.id;
        if (partial.function?.name) {
          current.name = partial.function.name.startsWith(current.name)
            ? partial.function.name
            : current.name + partial.function.name;
        }
        if (partial.function?.arguments) {
          current.argumentsJson = partial.function.arguments.startsWith(current.argumentsJson)
            ? partial.function.arguments
            : current.argumentsJson + partial.function.arguments;
        }
        calls.set(partial.index, current);
      }
      if (chunk.usage) {
        usage = {
          inputTokens: chunk.usage.prompt_tokens,
          cachedInputTokens: chunk.usage.prompt_tokens_details?.cached_tokens ?? 0,
          cacheWriteTokens: 0,
          outputTokens: chunk.usage.completion_tokens,
          reasoningTokens: chunk.usage.completion_tokens_details?.reasoning_tokens ?? 0,
        };
      }
    }
    const toolCalls = [...calls.entries()].sort(([left], [right]) => left - right).map(([, call]) => call);
    for (const call of toolCalls) options.onEvent?.({ type: "tool_call", call });
    options.onEvent?.({ type: "usage", usage });
    this.messages.push({
      role: "assistant",
      content: text || null,
      ...(toolCalls.length > 0
        ? {
            tool_calls: toolCalls.map((call) => ({
              id: call.id,
              type: "function" as const,
              function: { name: call.name, arguments: call.argumentsJson },
            })),
          }
        : {}),
    });
    return { text, toolCalls, usage };
  }

  submitToolOutputs(outputs: ToolOutput[]): void {
    for (const output of outputs) {
      const imageNotice = output.images?.length
        ? `\n[${output.images.length} image attachment(s) are unavailable to this text-only local model. Switch to the cloud profile for vision.]`
        : "";
      this.messages.push({ role: "tool", tool_call_id: output.callId, content: output.output + imageNotice });
    }
  }

  exportState(): unknown[] {
    return structuredClone(this.messages);
  }
}

export class LocalChatProvider implements ModelProvider {
  readonly name = "local-llama-chat";
  private readonly client: OpenAI;

  constructor(private readonly options: LocalChatProviderOptions) {
    this.client = new OpenAI({ baseURL: options.baseUrl, apiKey: options.apiKey });
  }

  createSession(instructions: string, state?: unknown[]): ProviderSession {
    return new LocalChatSession(this.client, this.options.model, instructions, state);
  }
}
