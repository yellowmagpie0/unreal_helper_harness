import type { McpClientLike, McpToolResult } from "../mcp/types.ts";

export interface UnrealNestedCatalog {
  toolsets: string[];
  inspectedToolsets: string[];
  operations: Array<{ toolset: string; tool: string }>;
}

function text(result: McpToolResult): string {
  if (result.isError) throw new Error("Unreal MCP catalog operation failed");
  return result.content.filter((item) => item.type === "text").map((item) => item.text).join("\n");
}

export function parseToolsetList(source: string): string[] {
  return [...new Set(source.split(/\r?\n/u).flatMap((line) => {
    const match = /^-\s+([^:]+?)(?::\s.*)?$/u.exec(line.trim());
    return match?.[1] ? [match[1].trim()] : [];
  }))].sort();
}

export function parseToolsetSchema(toolset: string, source: string): Array<{ toolset: string; tool: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new Error(`Invalid JSON schema returned for Unreal toolset ${toolset}`, { cause: error });
  }
  if (typeof parsed !== "object" || parsed === null || !("tools" in parsed) || !Array.isArray(parsed.tools)) {
    throw new Error(`Unreal toolset ${toolset} schema has no tools array`);
  }
  const prefix = `${toolset}.`;
  return parsed.tools.flatMap((value) => {
    if (typeof value !== "object" || value === null || !("name" in value) || typeof value.name !== "string") return [];
    if (!value.name.startsWith(prefix) || value.name.length === prefix.length) {
      throw new Error(`Unexpected tool name ${value.name} in Unreal toolset ${toolset}`);
    }
    return [{ toolset, tool: value.name.slice(prefix.length) }];
  });
}

export async function inspectNestedCatalog(client: McpClientLike, selectedToolsets: ReadonlySet<string>): Promise<UnrealNestedCatalog> {
  const toolsets = parseToolsetList(text(await client.callTool("list_toolsets", {})));
  const inspectedToolsets = toolsets.filter((name) => selectedToolsets.has(name));
  const operations: UnrealNestedCatalog["operations"] = [];
  for (const toolset of inspectedToolsets) {
    const schema = text(await client.callTool("describe_toolset", { toolset_name: toolset }));
    operations.push(...parseToolsetSchema(toolset, schema));
  }
  return { toolsets, inspectedToolsets, operations };
}
