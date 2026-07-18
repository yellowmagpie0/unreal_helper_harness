import type { ToolDefinition } from "../providers/types.ts";

export interface RoutedTool {
  definition: ToolDefinition;
  validate?(value: unknown): Record<string, unknown>;
  execute(argumentsValue: Record<string, unknown>): Promise<unknown>;
}

export interface RoutedResult {
  output: string;
  isError: boolean;
}

export class ToolRouter {
  private readonly tools: Map<string, RoutedTool>;

  constructor(tools: RoutedTool[]) {
    this.tools = new Map();
    for (const tool of tools) {
      if (this.tools.has(tool.definition.name)) throw new Error(`Duplicate tool: ${tool.definition.name}`);
      this.tools.set(tool.definition.name, tool);
    }
  }

  definitions(): ToolDefinition[] {
    return [...this.tools.values()].map((tool) => tool.definition);
  }

  async execute(name: string, argumentsJson: string): Promise<RoutedResult> {
    const tool = this.tools.get(name);
    if (!tool) return { output: JSON.stringify({ error: `Unknown tool: ${name}` }), isError: true };
    let argumentsValue: unknown;
    try {
      argumentsValue = JSON.parse(argumentsJson);
    } catch {
      return { output: JSON.stringify({ error: `Invalid JSON arguments for ${name}` }), isError: true };
    }
    if (typeof argumentsValue !== "object" || argumentsValue === null || Array.isArray(argumentsValue)) {
      return { output: JSON.stringify({ error: `Arguments for ${name} must be an object` }), isError: true };
    }
    try {
      const validated = tool.validate
        ? tool.validate(argumentsValue)
        : argumentsValue as Record<string, unknown>;
      const output = await tool.execute(validated);
      return { output: JSON.stringify(output), isError: false };
    } catch (error) {
      return {
        output: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
        isError: true,
      };
    }
  }
}
