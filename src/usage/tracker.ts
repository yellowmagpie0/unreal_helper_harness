import type { AppConfig } from "../config/schema.ts";
import type { ModelUsage } from "../providers/types.ts";
import type { SessionStore } from "../session/store.ts";

export interface ModelPrice {
  inputPerMillion: number;
  cachedInputPerMillion: number;
  cacheWritePerMillion: number;
  outputPerMillion: number;
}

export interface UsageStatus {
  turnId: string;
  turnCostUsd: number;
  dayCostUsd: number;
}

function localDate(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function calculateCost(usage: ModelUsage, price: ModelPrice): number {
  const uncachedInput = Math.max(0, usage.inputTokens - usage.cachedInputTokens - usage.cacheWriteTokens);
  return (
    uncachedInput * price.inputPerMillion +
    usage.cachedInputTokens * price.cachedInputPerMillion +
    usage.cacheWriteTokens * price.cacheWritePerMillion +
    usage.outputTokens * price.outputPerMillion
  ) / 1_000_000;
}

/** Records provider-reported usage without authorizing, limiting, or blocking requests. */
export class UsageTracker {
  private turnId = crypto.randomUUID();

  constructor(
    private readonly store: SessionStore,
    private readonly sessionId: string,
    private readonly model: string,
    private readonly pricing: AppConfig["pricing"],
    private readonly clock: () => Date = () => new Date(),
  ) {}

  beginTurn(): string {
    this.turnId = crypto.randomUUID();
    return this.turnId;
  }

  status(): UsageStatus {
    const date = localDate(this.clock());
    return {
      turnId: this.turnId,
      turnCostUsd: this.store.usageForTurn(this.turnId),
      dayCostUsd: this.store.usageForDay(date),
    };
  }

  record(usage: ModelUsage): number {
    const price = this.pricing.models[this.model];
    const costUsd = price ? calculateCost(usage, price) : 0;
    this.store.recordUsage({
      sessionId: this.sessionId,
      turnId: this.turnId,
      localDate: localDate(this.clock()),
      model: this.model,
      inputTokens: usage.inputTokens,
      cachedInputTokens: usage.cachedInputTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      outputTokens: usage.outputTokens,
      reasoningTokens: usage.reasoningTokens,
      costUsd,
    }, this.clock());
    return costUsd;
  }
}
