import { z } from "zod";
import type { ReadOnlyFsService } from "../fs/service.ts";
import type { SkillRegistry } from "../instructions/skills.ts";
import type { UnrealPolicyExecutor } from "../policy/executor.ts";
import type { UnrealChangeOperation, UnrealOperation } from "../policy/types.ts";
import type { RoutedTool } from "./router.ts";

const pathSchema = z.object({ path: z.string().min(1) });
const optionalPathSchema = z.object({ path: z.string().default(".") });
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
        description: "List a directory within an approved read-only root. This tool cannot create, modify, or delete files.",
        parameters: strictObject({ path: { type: "string", description: "Project-relative or approved absolute directory" } }, ["path"]),
      },
      validate: validator(optionalPathSchema),
      execute: ({ path }) => fs.list(path as string),
    },
    {
      definition: {
        name: "fs_stat",
        description: "Inspect metadata for a path within an approved read-only root.",
        parameters: strictObject({ path: { type: "string" } }, ["path"]),
      },
      validate: validator(pathSchema),
      execute: ({ path }) => fs.stat(path as string),
    },
    {
      definition: {
        name: "fs_read",
        description: "Read bounded, redacted text from a file within an approved read-only root. Binary assets and secrets are denied.",
        parameters: strictObject({
          path: { type: "string", description: "Project-relative or approved absolute text-file path" },
          offset: { type: ["integer", "null"], minimum: 0, description: "Character offset; use 0 to start at the beginning" },
          length: { type: ["integer", "null"], minimum: 1, description: "Characters to read; use null to read the remainder of the file" },
        }, ["path", "offset", "length"]),
      },
      validate: validator(z.object({ path: z.string().min(1), offset: z.number().int().nonnegative().nullable(), length: z.number().int().positive().nullable() })),
      execute: ({ path, offset, length }) => fs.read(path as string, (offset as number | null) ?? 0, (length as number | null) ?? undefined),
    },
    {
      definition: {
        name: "fs_glob",
        description: "Find paths matching a bounded relative glob under an approved read-only root.",
        parameters: strictObject({ pattern: { type: "string" }, root: { type: "string" } }, ["pattern", "root"]),
      },
      validate: validator(z.object({ pattern: z.string().min(1), root: z.string().default(".") })),
      execute: ({ pattern, root }) => fs.glob(pattern as string, root as string),
    },
    {
      definition: {
        name: "fs_search",
        description: "Search text under an approved read-only root without modifying files.",
        parameters: strictObject({ query: { type: "string" }, root: { type: "string" } }, ["query", "root"]),
      },
      validate: validator(z.object({ query: z.string().min(1), root: z.string().default(".") })),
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
        name: "unreal_query",
        description: "Run one exact read-only or ephemeral Unreal MCP operation through the compiled policy.",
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
