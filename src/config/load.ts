import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { appConfigSchema, DEFAULT_CONFIG, type AppConfig } from "./schema.ts";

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

export async function loadConfig(path?: string, cwd = process.cwd()): Promise<AppConfig> {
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
  return mergeConfig(DEFAULT_CONFIG, parsed);
}

