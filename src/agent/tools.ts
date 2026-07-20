import { z } from "zod";
import type { ReadOnlyFsService } from "../fs/service.ts";
import type { SkillRegistry } from "../instructions/skills.ts";
import type { UnrealPolicyExecutor } from "../policy/executor.ts";
import type { UnrealChangeOperation, UnrealOperation } from "../policy/types.ts";
import type { RoutedTool } from "./router.ts";
import { inspectBlueprint, listBlueprints } from "./unreal-inspector.ts";

const pathValueSchema = z.string().min(1);
const filesystemPathValueSchema = pathValueSchema.refine(
  (value) => !/^\/?Game(?:\/|$)/u.test(value.trim().replaceAll("\\", "/")),
  "Unreal virtual /Game paths must use an Unreal tool, not a filesystem tool",
);
const pathSchema = z.object({ path: pathValueSchema });
const filesystemPathSchema = z.object({ path: filesystemPathValueSchema });
const optionalPathSchema = z.object({ path: filesystemPathValueSchema.default(".") });
const recordSchema = z.record(z.string(), z.unknown());
const unrealOperationSchema = z.object({
  toolset: z.string().min(1),
  tool: z.string().min(1),
  arguments: recordSchema,
});
const unrealChangeSchema = z.object({
  call: unrealOperationSchema,
  verification: unrealOperationSchema.nullable(),
});

function strictObject(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", properties, required, additionalProperties: false };
}

function validator<T extends Record<string, unknown>>(schema: z.ZodType<T>): (value: unknown) => Record<string, unknown> {
  return (value) => schema.parse(value);
}

export function createFilesystemTools(fs: ReadOnlyFsService): RoutedTool[] {
  return [
    {
      definition: {
        name: "fs_list",
        description: "List a real filesystem directory within an approved read-only root. This tool cannot create, modify, or delete files. Never use it for Unreal virtual /Game/... paths or to inspect .uasset/.umap content; use an Unreal tool instead.",
        parameters: strictObject({ path: { type: "string", description: "Project-relative or approved absolute directory" } }, ["path"]),
      },
      validate: validator(optionalPathSchema),
      execute: ({ path }) => fs.list(path as string),
    },
    {
      definition: {
        name: "fs_stat",
        description: "Inspect metadata for a real filesystem path within an approved read-only root. Never use it for Unreal virtual /Game/... paths or to inspect .uasset/.umap content; use an Unreal tool instead.",
        parameters: strictObject({ path: { type: "string" } }, ["path"]),
      },
      validate: validator(filesystemPathSchema),
      execute: ({ path }) => fs.stat(path as string),
    },
    {
      definition: {
        name: "fs_read",
        description: "Read bounded, redacted text from a real file within an approved read-only root. Binary assets, .uasset/.umap content, and secrets are denied. Unreal virtual /Game/... paths must use an Unreal tool.",
        parameters: strictObject({
          path: { type: "string", description: "Project-relative or approved absolute text-file path" },
          offset: { type: ["integer", "null"], minimum: 0, description: "Character offset; use 0 to start at the beginning" },
          length: { type: ["integer", "null"], minimum: 1, description: "Characters to read; use null to read the remainder of the file" },
        }, ["path", "offset", "length"]),
      },
      validate: validator(z.object({ path: filesystemPathValueSchema, offset: z.number().int().nonnegative().nullable(), length: z.number().int().positive().nullable() })),
      execute: ({ path, offset, length }) => fs.read(path as string, (offset as number | null) ?? 0, (length as number | null) ?? undefined),
    },
    {
      definition: {
        name: "fs_glob",
        description: "Find real filesystem paths matching a bounded relative glob under an approved read-only root. Do not use this to find Unreal /Game/... assets or infer that an Unreal asset is absent; use an Unreal tool.",
        parameters: strictObject({ pattern: { type: "string" }, root: { type: "string" } }, ["pattern", "root"]),
      },
      validate: validator(z.object({ pattern: z.string().min(1), root: filesystemPathValueSchema.default(".") })),
      execute: ({ pattern, root }) => fs.glob(pattern as string, root as string),
    },
    {
      definition: {
        name: "fs_search",
        description: "Search text in real files under an approved read-only root without modifying them. Binary Unreal assets are not searchable, so never use this to find or inspect a /Game/... asset; use an Unreal tool.",
        parameters: strictObject({ query: { type: "string" }, root: { type: "string" } }, ["query", "root"]),
      },
      validate: validator(z.object({ query: z.string().min(1), root: filesystemPathValueSchema.default(".") })),
      execute: ({ query, root }) => fs.search(query as string, root as string),
    },
  ];
}

export function createSkillTools(registry: SkillRegistry): RoutedTool[] {
  return [
    {
      definition: {
        name: "activate_skill",
        description: "Load the full instructions for a relevant project Skill. A Skill supplies guidance but cannot grant tools.",
        parameters: strictObject({ id: { type: "string", description: "Source-qualified skill ID from the catalog" } }, ["id"]),
      },
      validate: validator(z.object({ id: z.string().min(1) })),
      execute: ({ id }) => registry.activate(id as string),
    },
    {
      definition: {
        name: "load_skill_resource",
        description: "Read a referenced file within an activated Skill directory. Scripts are returned as text and are never run locally.",
        parameters: strictObject({ id: { type: "string" }, resource: { type: "string" } }, ["id", "resource"]),
      },
      validate: validator(z.object({ id: z.string().min(1), resource: z.string().min(1) })),
      execute: ({ id, resource }) => registry.loadResource(id as string, resource as string),
    },
  ];
}

export function createUnrealTools(executor: UnrealPolicyExecutor): RoutedTool[] {
  return [
    {
      definition: {
        name: "unreal_list_blueprints",
        description: "Primary read-only tool for listing or discovering Blueprints in the project or below an Unreal virtual content folder. Use folder /Game for the whole project. Never use fs_list or fs_glob to enumerate Unreal assets.",
        parameters: strictObject({
          folder: {
            type: "string",
            description: "Unreal virtual content folder; use /Game to list project Blueprints",
          },
        }, ["folder"]),
      },
      validate: validator(z.object({ folder: pathValueSchema })),
      execute: ({ folder }) => listBlueprints(executor, folder as string),
    },
    {
      definition: {
        name: "unreal_inspect_blueprint",
        description: "Primary read-only tool for explaining or debugging a Blueprint identified by an Unreal virtual /Game/... or Game/... path. Accepts either an exact Blueprint asset path or its containing folder, resolves it inside the live Unreal Editor, and returns parent, variables, implemented events/functions, and graph DSL. Do not use filesystem tools for this task.",
        parameters: strictObject({
          path: {
            type: "string",
            description: "Unreal virtual asset or folder path, for example /Game/Interactables/JumpPad/BP_JumpPad or Game/Interactables/JumpPad",
          },
        }, ["path"]),
      },
      validate: validator(pathSchema),
      execute: ({ path }) => inspectBlueprint(executor, path as string),
    },
    {
      definition: {
        name: "unreal_query",
        description: "Run one advanced, exact read-only or ephemeral Unreal MCP operation through the compiled policy. Prefer unreal_inspect_blueprint for natural-language questions about a Blueprint or /Game/... Blueprint path.",
        parameters: strictObject({
          toolset: { type: "string" },
          tool: { type: "string" },
          arguments: { type: "object", additionalProperties: true },
        }, ["toolset", "tool", "arguments"]),
      },
      validate: validator(unrealOperationSchema),
      execute: (value) => executor.query(value as unknown as UnrealOperation),
    },
    {
      definition: {
        name: "unreal_change_batch",
        description: "Preview and request approval for sequential Unreal content changes. Direct mutations require readback verification.",
        parameters: strictObject({
          summary: { type: "string" },
          operations: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: strictObject({
              call: strictObject({
                toolset: { type: "string" },
                tool: { type: "string" },
                arguments: { type: "object", additionalProperties: true },
              }, ["toolset", "tool", "arguments"]),
              verification: {
                anyOf: [
                  strictObject({
                    toolset: { type: "string" },
                    tool: { type: "string" },
                    arguments: { type: "object", additionalProperties: true },
                  }, ["toolset", "tool", "arguments"]),
                  { type: "null" },
                ],
              },
            }, ["call", "verification"]),
          },
        }, ["summary", "operations"]),
      },
      validate: validator(z.object({ summary: z.string().min(1), operations: z.array(unrealChangeSchema).min(1).max(20) })),
      execute: ({ summary, operations }) => executor.changeBatch(
        summary as string,
        (operations as Array<{ call: UnrealOperation; verification: UnrealOperation | null }>).map((operation) => ({
          call: operation.call,
          ...(operation.verification ? { verification: operation.verification } : {}),
        })) as UnrealChangeOperation[],
      ),
    },
  ];
}
