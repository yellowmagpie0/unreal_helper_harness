import type { ToolDefinition } from "../providers/types.ts";

export interface RoutedTool {
  definition: ToolDefinition;
  validate?(value: unknown): Record<string, unknown>;
  execute(argumentsValue: Record<string, unknown>): Promise<unknown>;
}

export interface RoutedResult {
  output: string;
  isError: boolean;
  images: Array<{ data: string; mimeType: string }>;
}

const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024;

function extractImages(value: unknown): { sanitized: unknown; images: Array<{ data: string; mimeType: string }> } {
  const images: Array<{ data: string; mimeType: string }> = [];
  let totalBytes = 0;
  const visit = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(visit);
    if (typeof item !== "object" || item === null) return item;
    const record = item as Record<string, unknown>;
    if (record.type === "image" && typeof record.data === "string" && typeof record.mimeType === "string") {
      const bytes = Math.floor(record.data.length * 3 / 4);
      const allowedMime = /^image\/(?:png|jpeg|webp)$/iu.test(record.mimeType);
      const allowed = allowedMime && images.length < MAX_IMAGES && bytes <= MAX_IMAGE_BYTES && totalBytes + bytes <= MAX_TOTAL_IMAGE_BYTES;
      if (allowed) {
        images.push({ data: record.data, mimeType: record.mimeType });
        totalBytes += bytes;
      }
      return {
        type: "image",
        mimeType: record.mimeType,
        bytes,
        data: allowed ? "[attached separately]" : "[omitted by image policy]",
      };
    }
    return Object.fromEntries(Object.entries(record).map(([key, nested]) => [key, visit(nested)]));
  };
  return { sanitized: visit(value), images };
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
    if (!tool) return { output: JSON.stringify({ error: `Unknown tool: ${name}` }), isError: true, images: [] };
    let argumentsValue: unknown;
    try {
      argumentsValue = JSON.parse(argumentsJson);
    } catch {
      return { output: JSON.stringify({ error: `Invalid JSON arguments for ${name}` }), isError: true, images: [] };
    }
    if (typeof argumentsValue !== "object" || argumentsValue === null || Array.isArray(argumentsValue)) {
      return { output: JSON.stringify({ error: `Arguments for ${name} must be an object` }), isError: true, images: [] };
    }
    try {
      const validated = tool.validate
        ? tool.validate(argumentsValue)
        : argumentsValue as Record<string, unknown>;
      const output = await tool.execute(validated);
      const extracted = extractImages(output);
      return { output: JSON.stringify(extracted.sanitized), isError: false, images: extracted.images };
    } catch (error) {
      return {
        output: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
        isError: true,
        images: [],
      };
    }
  }
}
