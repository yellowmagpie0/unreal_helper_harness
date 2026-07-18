import type { McpClientLike, McpToolResult } from "./types.ts";
import type { UnrealOperation } from "../policy/types.ts";

export class UnrealToolGateway {
  constructor(private readonly client: McpClientLike) {}

  async call(operation: UnrealOperation): Promise<McpToolResult> {
    return this.client.callTool("call_tool", {
      toolset_name: operation.toolset,
      tool_name: operation.tool,
      arguments: operation.arguments,
    });
  }

  async listToolsets(): Promise<McpToolResult> {
    return this.client.callTool("list_toolsets", {});
  }

  async describeToolset(toolset: string): Promise<McpToolResult> {
    return this.client.callTool("describe_toolset", { toolset_name: toolset });
  }
}

