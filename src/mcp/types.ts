export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export type McpContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource"; uri: string; text?: string; mimeType?: string }
  | { type: "other"; value: unknown };

export interface McpToolResult {
  content: McpContent[];
  structuredContent?: Record<string, unknown>;
  isError: boolean;
}

export interface McpClientLike {
  connect(): Promise<void>;
  close(): Promise<void>;
  listTools(): Promise<McpToolDescriptor[]>;
  callTool(name: string, argumentsValue: Record<string, unknown>): Promise<McpToolResult>;
}

