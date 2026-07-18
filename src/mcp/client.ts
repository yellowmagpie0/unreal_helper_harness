import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpClientLike, McpContent, McpToolDescriptor, McpToolResult } from "./types.ts";
import { APP_NAME, APP_VERSION } from "../version.ts";

type TransportMode = "streamable-http" | "sse";

export class UnrealMcpClient implements McpClientLike {
  private client: Client | undefined;
  private mode: TransportMode | undefined;

  constructor(
    private readonly url: string,
    private readonly timeoutMs = 30_000,
  ) {}

  get transportMode(): TransportMode | undefined {
    return this.mode;
  }

  async connect(): Promise<void> {
    await this.close();
    const endpoint = new URL(this.url);
    const attempts: Array<{ mode: TransportMode; transport: StreamableHTTPClientTransport | SSEClientTransport }> = [
      { mode: "streamable-http", transport: new StreamableHTTPClientTransport(endpoint) },
      { mode: "sse", transport: new SSEClientTransport(endpoint) },
    ];
    const errors: string[] = [];
    for (const attempt of attempts) {
      const candidate = new Client({ name: APP_NAME, version: APP_VERSION });
      try {
        // The SDK's transport declarations currently conflict with exactOptionalPropertyTypes.
        await candidate.connect(attempt.transport as Transport, { signal: AbortSignal.timeout(this.timeoutMs) });
        this.client = candidate;
        this.mode = attempt.mode;
        return;
      } catch (error) {
        errors.push(`${attempt.mode}: ${error instanceof Error ? error.message : String(error)}`);
        await candidate.close().catch(() => undefined);
      }
    }
    throw new Error(`Unable to connect to Unreal MCP at ${this.url}: ${errors.join("; ")}`);
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    this.mode = undefined;
    if (client) await client.close().catch(() => undefined);
  }

  private connected(): Client {
    if (!this.client) throw new Error("Unreal MCP is not connected");
    return this.client;
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    if (!this.client) await this.connect();
    const result = await this.connected().listTools(undefined, { signal: AbortSignal.timeout(this.timeoutMs) });
    return result.tools.map((tool) => ({
      name: tool.name,
      inputSchema: tool.inputSchema as Record<string, unknown>,
      ...(tool.description ? { description: tool.description } : {}),
      ...(tool.annotations ? { annotations: tool.annotations as Record<string, unknown> } : {}),
    }));
  }

  async callTool(name: string, argumentsValue: Record<string, unknown>): Promise<McpToolResult> {
    if (!this.client) await this.connect();
    const result = (await this.connected().callTool(
      { name, arguments: argumentsValue },
      undefined,
      { signal: AbortSignal.timeout(this.timeoutMs) },
    )) as CallToolResult;
    const content: McpContent[] = result.content.map((item) => {
      if (item.type === "text") return { type: "text", text: item.text };
      if (item.type === "image") return { type: "image", data: item.data, mimeType: item.mimeType };
      if (item.type === "resource") {
        return "text" in item.resource
          ? {
              type: "resource",
              uri: item.resource.uri,
              text: item.resource.text,
              ...(item.resource.mimeType ? { mimeType: item.resource.mimeType } : {}),
            }
          : { type: "other", value: item };
      }
      return { type: "other", value: item };
    });
    return {
      content,
      isError: result.isError === true,
      ...(result.structuredContent && typeof result.structuredContent === "object"
        ? { structuredContent: result.structuredContent as Record<string, unknown> }
        : {}),
    };
  }
}
