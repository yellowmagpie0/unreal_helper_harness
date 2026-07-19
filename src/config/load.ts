import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { appConfigSchema, DEFAULT_CONFIG, type AppConfig } from "./schema.ts";

export type ConfigTrust = "trusted" | "project";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function mergeConfig(base: AppConfig, override: unknown): AppConfig {
  if (!isObject(override)) {
    throw new Error("Configuration must be a JSON object");
  }

  const merge = (left: unknown, right: unknown): unknown => {
    if (isObject(left) && isObject(right)) {
      const result: JsonObject = { ...left };
      for (const [key, value] of Object.entries(right)) {
        result[key] = key in result ? merge(result[key], value) : value;
      }
      return result;
    }
    return right;
  };

  return appConfigSchema.parse(merge(base, override));
}

const projectConfigSchema = z.object({
  version: z.literal(1).optional(),
  mcp: appConfigSchema.shape.mcp.partial().strict().optional(),
  agent: appConfigSchema.shape.agent.partial().strict().optional(),
  filesystem: appConfigSchema.shape.filesystem.omit({ additionalReadRoots: true }).partial().strict().optional(),
  infrastructure: appConfigSchema.shape.infrastructure.partial().extend({
    includeClaudeLocal: z.literal(false).optional(),
  }).strict().optional(),
}).strict();

/**
 * Merge automatically discovered, repository-controlled configuration.
 *
 * Project files may select a loopback MCP endpoint and reduce bounded work or
 * result sizes. They cannot select model endpoints, alter price telemetry,
 * expose CLAUDE.local.md, or add filesystem roots. Those settings require an
 * owner-supplied --config file.
 */
export function mergeProjectConfig(base: AppConfig, override: unknown): AppConfig {
  return mergeConfig(base, projectConfigSchema.parse(override));
}

export async function loadConfig(
  path?: string,
  cwd = process.cwd(),
  trust: ConfigTrust = "trusted",
): Promise<AppConfig> {
  if (!path) {
    return structuredClone(DEFAULT_CONFIG);
  }
  const absolute = isAbsolute(path) ? path : resolve(cwd, path);
  const source = await readFile(absolute, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new Error(`Invalid JSON configuration at ${absolute}`, { cause: error });
  }
  return trust === "project"
    ? mergeProjectConfig(DEFAULT_CONFIG, parsed)
    : mergeConfig(DEFAULT_CONFIG, parsed);
}
