export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelToolCall {
  id: string;
  name: string;
  argumentsJson: string;
}

export interface ModelUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export type ModelEvent =
  | { type: "text_delta"; delta: string }
  | { type: "reasoning_delta"; delta: string }
  | { type: "tool_call"; call: ModelToolCall }
  | { type: "usage"; usage: ModelUsage };

export interface ModelTurn {
  text: string;
  toolCalls: ModelToolCall[];
  usage: ModelUsage;
}

export interface ToolOutput {
  callId: string;
  output: string;
  isError: boolean;
  images?: Array<{ data: string; mimeType: string }>;
}

export interface CompleteOptions {
  tools: ToolDefinition[];
  maxOutputTokens: number;
  signal?: AbortSignal;
  onEvent?: (event: ModelEvent) => void;
}

export interface ProviderSession {
  readonly providerName: string;
  addUser(content: string): void;
  estimateContextTokens(tools: ToolDefinition[]): number;
  complete(options: CompleteOptions): Promise<ModelTurn>;
  submitToolOutputs(outputs: ToolOutput[]): void;
  exportState(): unknown[];
}

export interface ModelProvider {
  readonly name: string;
  createSession(instructions: string, state?: unknown[]): ProviderSession;
}

/**
 * A fail-safe tokenizer-independent upper estimate. Byte-level tokenizers
 * cannot produce more content tokens than UTF-8 bytes; the fixed allowance
 * covers provider message framing and special tokens not present in JSON.
 */
export function conservativeContextTokenEstimate(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8") + 256;
}

export const EMPTY_USAGE: ModelUsage = {
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
};
