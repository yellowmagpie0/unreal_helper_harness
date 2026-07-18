import type { PolicyDecision, PolicyEntry, UnrealOperation } from "./types.ts";
import { UE_5_8_DENIED, UE_5_8_POLICY, type DeniedPolicyEntry } from "./manifest.ts";

function key(toolset: string, tool: string): string {
  return `${toolset}\u0000${tool}`;
}

export interface CatalogAudit {
  unknown: Array<{ toolset: string; tool: string }>;
  missing: Array<{ toolset: string; tool: string }>;
  denied: Array<{ toolset: string; tool: string }>;
}

export class UnrealPolicyEngine {
  private readonly entries: Map<string, PolicyEntry>;
  private readonly deniedEntries: Map<string, DeniedPolicyEntry>;

  constructor(
    policy: readonly PolicyEntry[] = UE_5_8_POLICY,
    denied: readonly DeniedPolicyEntry[] = UE_5_8_DENIED,
  ) {
    this.entries = new Map(policy.map((entry) => [key(entry.toolset, entry.tool), entry]));
    this.deniedEntries = new Map(denied.map((entry) => [key(entry.toolset, entry.tool), entry]));
  }

  decide(operation: UnrealOperation): PolicyDecision {
    const entry = this.entries.get(key(operation.toolset, operation.tool));
    if (!entry) {
      const denied = this.deniedEntries.get(key(operation.toolset, operation.tool));
      return {
        allowed: false,
        risk: "deny",
        reason: denied
          ? `Unreal MCP operation is explicitly denied: ${operation.toolset}.${operation.tool}: ${denied.reason}`
          : `Unknown Unreal MCP operation is denied: ${operation.toolset}.${operation.tool}`,
      };
    }
    return { allowed: true, risk: entry.risk, reason: entry.description, entry };
  }

  toolsetNames(): Set<string> {
    return new Set([...this.entries.values()].map((entry) => entry.toolset));
  }

  auditCatalog(catalog: Array<{ toolset: string; tool: string }>, auditedToolsets = this.toolsetNames()): CatalogAudit {
    const actual = new Set(catalog.map((item) => key(item.toolset, item.tool)));
    const unknown = catalog.filter((item) =>
      !this.entries.has(key(item.toolset, item.tool)) && !this.deniedEntries.has(key(item.toolset, item.tool)),
    );
    const denied = catalog.filter((item) => this.deniedEntries.has(key(item.toolset, item.tool)));
    const missing = [...this.entries.values()]
      .filter((entry) => auditedToolsets.has(entry.toolset))
      .filter((entry) => !actual.has(key(entry.toolset, entry.tool)))
      .map(({ toolset, tool }) => ({ toolset, tool }));
    return { unknown, missing, denied };
  }
}
