import { z } from "zod";

const loopbackUrl = z.string().url().refine((value) => {
  const host = new URL(value).hostname;
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
}, "URL must use a loopback host");

const providerBase = z.object({
  baseUrl: loopbackUrl,
  model: z.string().min(1),
});

export const appConfigSchema = z.object({
  version: z.literal(1),
  mcp: z.object({
    url: loopbackUrl,
    timeoutMs: z.number().int().min(1_000).max(120_000),
  }),
  providers: z.object({
    local: providerBase.extend({
      kind: z.literal("openai-chat"),
      apiKey: z.string().min(1),
    }),
    cloud: z.object({
      baseUrl: z.literal("https://api.openai.com/v1"),
      model: z.string().min(1),
      kind: z.literal("openai-responses"),
      credentialId: z.string().min(1),
      reasoningEffort: z.literal("high"),
      store: z.literal(false),
    }),
  }),
  agent: z.object({
    maxIterations: z.number().int().min(1).max(16),
    maxOperationsPerBatch: z.number().int().min(1).max(20),
    maxOutputTokens: z.number().int().min(256).max(8_192),
    maxContextTokens: z.number().int().min(4_096).max(131_072),
  }),
  budgets: z.object({
    maxTurnUsd: z.number().positive().max(2),
    maxDayUsd: z.number().positive().max(10),
    priceMaxAgeDays: z.number().int().min(1).max(30),
  }),
  pricing: z.object({
    asOf: z.string().date(),
    models: z.record(z.string(), z.object({
      inputPerMillion: z.number().nonnegative(),
      cachedInputPerMillion: z.number().nonnegative(),
      cacheWritePerMillion: z.number().nonnegative(),
      outputPerMillion: z.number().nonnegative(),
    })),
  }),
  filesystem: z.object({
    maxFileBytes: z.number().int().min(1).max(2 * 1024 * 1024),
    maxResultBytes: z.number().int().min(1).max(256 * 1024),
    maxSearchMatches: z.number().int().min(1).max(200),
    // Kept in version 1 so old configuration files receive an explicit error
    // instead of silently widening the filesystem boundary.
    additionalReadRoots: z.array(z.never()).length(0),
  }),
  infrastructure: z.object({
    maxInitialInstructionBytes: z.number().int().min(1_024).max(64 * 1024),
    maxImportDepth: z.number().int().min(1).max(8),
    maxSkillCatalogChars: z.number().int().min(1_024).max(8_000),
    includeClaudeLocal: z.boolean(),
    instructionFallbackNames: z.array(z.string().min(1)).max(8),
    additionalSkillRoots: z.array(z.string()).max(8),
  }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;

export const DEFAULT_CONFIG: AppConfig = {
  version: 1,
  mcp: {
    url: "http://127.0.0.1:8000/mcp",
    timeoutMs: 30_000,
  },
  providers: {
    local: {
      kind: "openai-chat",
      baseUrl: "http://127.0.0.1:8080/v1",
      model: "local-qwen",
      apiKey: "local-no-secret",
    },
    cloud: {
      kind: "openai-responses",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-5.6-terra",
      credentialId: "openai-project-key",
      reasoningEffort: "high",
      store: false,
    },
  },
  agent: {
    maxIterations: 16,
    maxOperationsPerBatch: 20,
    maxOutputTokens: 8_192,
    maxContextTokens: 131_072,
  },
  budgets: {
    maxTurnUsd: 2,
    maxDayUsd: 10,
    priceMaxAgeDays: 30,
  },
  pricing: {
    asOf: "2026-07-18",
    models: {
      "gpt-5.6-terra": {
        inputPerMillion: 2.5,
        cachedInputPerMillion: 0.25,
        cacheWritePerMillion: 3.125,
        outputPerMillion: 15,
      },
      "local-qwen": {
        inputPerMillion: 0,
        cachedInputPerMillion: 0,
        cacheWritePerMillion: 0,
        outputPerMillion: 0,
      },
    },
  },
  filesystem: {
    maxFileBytes: 2 * 1024 * 1024,
    maxResultBytes: 256 * 1024,
    maxSearchMatches: 200,
    additionalReadRoots: [],
  },
  infrastructure: {
    maxInitialInstructionBytes: 64 * 1024,
    maxImportDepth: 8,
    maxSkillCatalogChars: 8_000,
    includeClaudeLocal: false,
    instructionFallbackNames: [],
    additionalSkillRoots: [],
  },
};
