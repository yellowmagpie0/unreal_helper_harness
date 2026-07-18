import type { PolicyDecision, PolicyEntry, UnrealOperation } from "./types.ts";
import { UE_5_8_POLICY } from "./manifest.ts";

function key(toolset: string, tool: string): string {
  return `${toolset}\u0000${tool}`;
}

export interface CatalogAudit {
  unknown: Array<{ toolset: string; tool: string }>;
  missing: Array<{ toolset: string; tool: string }>;
}

export class UnrealPolicyEngine {
  private readonly entries: Map<string, PolicyEntry>;

  constructor(policy: readonly PolicyEntry[] = UE_5_8_POLICY) {
    this.entries = new Map(policy.map((entry) => [key(entry.toolset, entry.tool), entry]));
  }

  decide(operation: UnrealOperation): PolicyDecision {
    const entry = this.entries.get(key(operation.toolset, operation.tool));
    if (!entry) {
      return {
        allowed: false,
        risk: "deny",
        reason: `Unknown Unreal MCP operation is denied: ${operation.toolset}.${operation.tool}`,
      };
    }
    return { allowed: true, risk: entry.risk, reason: entry.description, entry };
  }

  toolsetNames(): Set<string> {
    return new Set([...this.entries.values()].map((entry) => entry.toolset));
  }

  auditCatalog(catalog: Array<{ toolset: string; tool: string }>, auditedToolsets = this.toolsetNames()): CatalogAudit {
    const actual = new Set(catalog.map((item) => key(item.toolset, item.tool)));
    const unknown = catalog.filter((item) => !this.entries.has(key(item.toolset, item.tool)));
    const missing = [...this.entries.values()]
      .filter((entry) => auditedToolsets.has(entry.toolset))
      .filter((entry) => !actual.has(key(entry.toolset, entry.tool)))
      .map(({ toolset, tool }) => ({ toolset, tool }));
    return { unknown, missing };
  }
}
