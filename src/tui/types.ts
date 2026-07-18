import type { InstructionBundle, SkillCatalog } from "../instructions/types.ts";
import type { AgentResult } from "../agent/loop.ts";
import type { StoredEvent, StoredSession } from "../session/store.ts";
import type { BudgetStatus } from "../usage/budget.ts";

export interface TuiBackend {
  readonly profile: "local" | "cloud";
  readonly projectFile: string;
  readonly instructions: InstructionBundle;
  readonly skills: SkillCatalog;
  readonly toolNames: string[];
  ask(input: string, signal?: AbortSignal): Promise<AgentResult>;
  newSession(): StoredSession;
  resume(id: string): StoredEvent[];
  listSessions(): StoredSession[];
  budgetStatus(): BudgetStatus;
  switchProfile(profile: "local" | "cloud"): Promise<void>;
  close(): void;
}

