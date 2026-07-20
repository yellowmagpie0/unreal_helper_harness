import type { McpToolResult } from "../mcp/types.ts";
import type { UnrealPolicyExecutor } from "../policy/executor.ts";
import { POLICY_TOOLSETS } from "../policy/manifest.ts";
import type { UnrealOperation } from "../policy/types.ts";

const MAX_FOLDER_CANDIDATES = 25;
const MAX_GRAPHS = 12;
const MAX_VARIABLES = 64;
const MAX_IMPLEMENTED_MEMBERS = 32;
const MAX_GRAPH_CHARACTERS = 4_000;
const MAX_TOTAL_GRAPH_CHARACTERS = 6_000;
const MAX_LISTED_BLUEPRINTS = 50;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textContent(result: McpToolResult): string {
  return result.content
    .filter((item): item is Extract<typeof item, { type: "text" }> => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

function resultError(result: McpToolResult, operation: UnrealOperation): Error {
  const detail = textContent(result).trim();
  return new Error(
    `Unreal MCP failed ${operation.toolset}.${operation.tool}${detail ? `: ${detail}` : ""}`,
  );
}

function returnValue(result: McpToolResult, operation: UnrealOperation): unknown {
  if (result.isError) throw resultError(result, operation);
  if (result.structuredContent && "returnValue" in result.structuredContent) {
    return result.structuredContent.returnValue;
  }
  const source = textContent(result);
  try {
    const parsed: unknown = JSON.parse(source);
    if (!isRecord(parsed) || !("returnValue" in parsed)) {
      throw new Error("response has no returnValue");
    }
    return parsed.returnValue;
  } catch (error) {
    throw new Error(`Unreal MCP returned an invalid result for ${operation.toolset}.${operation.tool}`, { cause: error });
  }
}

async function query(
  executor: UnrealPolicyExecutor,
  toolset: string,
  tool: string,
  argumentsValue: JsonRecord,
): Promise<unknown> {
  const operation: UnrealOperation = { toolset, tool, arguments: argumentsValue };
  return returnValue(await executor.query(operation), operation);
}

function normalizeUnrealContentPath(value: string, allowGameRoot: boolean): string {
  let path = value.trim().replaceAll("\\", "/");
  if (/^Game(?:\/|$)/u.test(path)) path = `/${path}`;
  path = path.replace(/\/{2,}/gu, "/").replace(/\/$/u, "");
  if (path.toLowerCase().endsWith(".uasset")) path = path.slice(0, -".uasset".length);
  const slash = path.lastIndexOf("/");
  const objectSeparator = path.indexOf(".", slash + 1);
  if (objectSeparator !== -1) path = path.slice(0, objectSeparator);

  if (!path.startsWith("/Game/") && !(allowGameRoot && path === "/Game")) {
    throw new Error("Path must be an Unreal virtual content path beginning /Game or Game");
  }
  if (path.length > 1_024 || path.split("/").some((part) => part === "." || part === "..")) {
    throw new Error("Blueprint path is invalid");
  }
  return path;
}

function normalizeBlueprintPath(value: string): string {
  return normalizeUnrealContentPath(value, false);
}

function pathName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) throw new Error(`Unreal MCP returned no ${label}`);
  return value;
}

function asText(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`Unreal MCP returned invalid ${label}`);
  return value;
}

function asStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Unreal MCP returned an invalid ${label} list`);
  }
  return value as string[];
}

function asRecordArray(value: unknown, label: string): JsonRecord[] {
  if (!Array.isArray(value) || value.some((item) => !isRecord(item))) {
    throw new Error(`Unreal MCP returned an invalid ${label} list`);
  }
  return value as JsonRecord[];
}

function refPath(value: unknown, label: string): string {
  if (!isRecord(value)) throw new Error(`Unreal MCP returned no ${label} reference`);
  return asString(value.refPath, `${label} refPath`);
}

function looksLikeBlueprintClass(assetClass: string): boolean {
  return assetClass.endsWith("_C") || assetClass.toLowerCase().includes("blueprint");
}

async function getAssetClass(executor: UnrealPolicyExecutor, assetPath: string): Promise<{
  operation: UnrealOperation;
  result: McpToolResult;
}> {
  const operation: UnrealOperation = {
    toolset: POLICY_TOOLSETS.ASSET,
    tool: "get_asset_class",
    arguments: { asset_path: assetPath },
  };
  return { operation, result: await executor.query(operation) };
}

async function resolveBlueprint(executor: UnrealPolicyExecutor, requestedPath: string): Promise<{
  assetPath: string;
  assetClass: string;
  resolvedFrom: "asset" | "folder";
}> {
  const direct = await getAssetClass(executor, requestedPath);
  if (!direct.result.isError) {
    const assetClass = asString(returnValue(direct.result, direct.operation), "asset class");
    if (!looksLikeBlueprintClass(assetClass)) {
      throw new Error(`${requestedPath} exists, but its Unreal class ${assetClass} is not a Blueprint`);
    }
    return { assetPath: requestedPath, assetClass, resolvedFrom: "asset" };
  }

  const nameHint = pathName(requestedPath).replace(/^BP_/u, "");
  const hinted = asStringArray(await query(executor, POLICY_TOOLSETS.ASSET, "find_assets", {
    folder_path: requestedPath,
    name: nameHint,
    recursive: true,
  }), "asset");
  const directChildren = hinted.some((path) => pathName(path).startsWith("BP_"))
    ? []
    : asStringArray(await query(executor, POLICY_TOOLSETS.ASSET, "find_assets", {
        folder_path: requestedPath,
        name: "",
        recursive: false,
      }), "asset");
  const allUnique = [...new Set([...hinted, ...directChildren])];
  const conventional = allUnique.filter((path) => pathName(path).startsWith("BP_"));
  if (conventional.length > 1) {
    const shown = conventional.slice(0, 10);
    const omitted = conventional.length - shown.length;
    throw new Error(`Blueprint folder is ambiguous; candidates: ${shown.join(", ")}${omitted > 0 ? `, and ${omitted} more` : ""}`);
  }

  const unique = allUnique.slice(0, MAX_FOLDER_CANDIDATES);
  let candidate = conventional[0];
  let candidateClass: string | undefined;
  if (!candidate) {
    const blueprintCandidates: Array<{ path: string; assetClass: string }> = [];
    for (const path of unique) {
      const inspected = await getAssetClass(executor, path);
      if (inspected.result.isError) continue;
      const assetClass = asString(returnValue(inspected.result, inspected.operation), "asset class");
      if (looksLikeBlueprintClass(assetClass)) blueprintCandidates.push({ path, assetClass });
    }
    if (blueprintCandidates.length > 1) {
      throw new Error(`Blueprint folder is ambiguous; candidates: ${blueprintCandidates.map((item) => item.path).join(", ")}`);
    }
    candidate = blueprintCandidates[0]?.path;
    candidateClass = blueprintCandidates[0]?.assetClass;
  }
  if (!candidate) {
    const suffix = allUnique.length > MAX_FOLDER_CANDIDATES ? ` (only the first ${MAX_FOLDER_CANDIDATES} matches were inspected)` : "";
    throw new Error(`No Blueprint asset was found at or below ${requestedPath}${suffix}`);
  }

  if (!candidateClass) {
    const inspected = await getAssetClass(executor, candidate);
    candidateClass = asString(returnValue(inspected.result, inspected.operation), "asset class");
  }
  if (!looksLikeBlueprintClass(candidateClass)) {
    throw new Error(`${candidate} has Unreal class ${candidateClass}, not a Blueprint`);
  }
  return { assetPath: candidate, assetClass: candidateClass, resolvedFrom: "folder" };
}

function implementedMembers(value: unknown, label: string): {
  values: Array<{ name: string }>;
  omitted: number;
} {
  const implemented = asRecordArray(value, label)
    .filter((member) => member.bIsImplemented === true && typeof member.name === "string")
    .map((member) => ({ name: member.name as string }));
  return {
    values: implemented.slice(0, MAX_IMPLEMENTED_MEMBERS),
    omitted: Math.max(0, implemented.length - MAX_IMPLEMENTED_MEMBERS),
  };
}

function truncateGraph(source: string, remaining: number): { source: string; truncated: boolean } {
  const length = Math.min(MAX_GRAPH_CHARACTERS, remaining);
  if (source.length <= length) return { source, truncated: false };
  const marker = "\n[DSL truncated]";
  return {
    source: length <= marker.length ? marker.slice(0, length) : `${source.slice(0, length - marker.length)}${marker}`,
    truncated: true,
  };
}

/**
 * Resolve and summarize one Blueprint exclusively through policy-controlled,
 * read-only Unreal MCP operations. This is intentionally a composite tool:
 * small local models should not need to invent Epic's nested reference shapes.
 */
export async function inspectBlueprint(executor: UnrealPolicyExecutor, rawPath: string): Promise<JsonRecord> {
  const requestedPath = rawPath;
  const normalizedPath = normalizeBlueprintPath(rawPath);
  const resolved = await resolveBlueprint(executor, normalizedPath);
  const loaded = await query(executor, POLICY_TOOLSETS.ASSET, "load_asset", { asset_path: resolved.assetPath });
  const blueprintRefPath = refPath(loaded, "Blueprint");
  const blueprint = { refPath: blueprintRefPath };

  const parent = refPath(await query(executor, POLICY_TOOLSETS.BLUEPRINT, "get_parent", { blueprint }), "parent");
  const allVariables = asStringArray(
    await query(executor, POLICY_TOOLSETS.BLUEPRINT, "list_variables", { blueprint }),
    "variable",
  );
  const functions = implementedMembers(
    await query(executor, POLICY_TOOLSETS.BLUEPRINT, "list_functions", { blueprint }),
    "function",
  );
  const events = implementedMembers(
    await query(executor, POLICY_TOOLSETS.BLUEPRINT, "list_events", { blueprint }),
    "event",
  );
  const graphRefs = asRecordArray(
    await query(executor, POLICY_TOOLSETS.BLUEPRINT, "list_graphs", { blueprint }),
    "graph",
  ).map((graph) => refPath(graph, "graph"));

  const graphs: Array<JsonRecord> = [];
  let remainingCharacters = MAX_TOTAL_GRAPH_CHARACTERS;
  for (const graphRefPath of graphRefs.slice(0, MAX_GRAPHS)) {
    const dsl = asText(await query(executor, POLICY_TOOLSETS.BLUEPRINT, "read_graph_dsl", {
      graph: { refPath: graphRefPath },
    }), "graph DSL");
    const bounded = truncateGraph(dsl, remainingCharacters);
    graphs.push({
      name: graphRefPath.slice(graphRefPath.lastIndexOf(":") + 1),
      refPath: graphRefPath,
      dsl: bounded.source,
      truncated: bounded.truncated,
    });
    remainingCharacters = Math.max(0, remainingCharacters - bounded.source.length);
    if (remainingCharacters === 0) break;
  }

  return {
    requestedPath,
    normalizedPath,
    resolvedFrom: resolved.resolvedFrom,
    assetPath: resolved.assetPath,
    assetClass: resolved.assetClass,
    refPath: blueprintRefPath,
    parent,
    variables: allVariables.slice(0, MAX_VARIABLES),
    omittedVariables: Math.max(0, allVariables.length - MAX_VARIABLES),
    implementedFunctions: functions.values,
    omittedImplementedFunctions: functions.omitted,
    implementedEvents: events.values,
    omittedImplementedEvents: events.omitted,
    graphs,
    omittedGraphs: Math.max(0, graphRefs.length - graphs.length),
  };
}

/** List Blueprint-family assets under one Unreal virtual content folder. */
export async function listBlueprints(executor: UnrealPolicyExecutor, rawFolder: string): Promise<JsonRecord> {
  const folder = normalizeUnrealContentPath(rawFolder, true);
  const found = asStringArray(await query(executor, POLICY_TOOLSETS.ASSET, "find_assets", {
    folder_path: folder,
    name: "",
    asset_type: { refPath: "/Script/Engine.Blueprint" },
    recursive: true,
  }), "Blueprint asset");
  const unique = [...new Set(found)].sort();
  return {
    requestedFolder: rawFolder,
    folder,
    total: unique.length,
    blueprints: unique.slice(0, MAX_LISTED_BLUEPRINTS),
    omitted: Math.max(0, unique.length - MAX_LISTED_BLUEPRINTS),
  };
}
