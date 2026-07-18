import type { AppConfig } from "../config/schema.ts";
import type { ModelUsage } from "../providers/types.ts";
import type { SessionStore } from "../session/store.ts";

export interface ModelPrice {
  inputPerMillion: number;
  cachedInputPerMillion: number;
  cacheWritePerMillion: number;
  outputPerMillion: number;
}

export interface BudgetStatus {
  turnId: string;
  turnSpentUsd: number;
  daySpentUsd: number;
  turnRemainingUsd: number;
  dayRemainingUsd: number;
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

export class BudgetManager {
  private turnId = crypto.randomUUID();

  constructor(
    private readonly store: SessionStore,
    private readonly sessionId: string,
    private readonly model: string,
    private readonly config: Pick<AppConfig, "budgets" | "pricing">,
    private readonly clock: () => Date = () => new Date(),
    private readonly acknowledgeStalePricing = false,
  ) {}

  beginTurn(): string {
    this.turnId = crypto.randomUUID();
    return this.turnId;
  }

  private price(): ModelPrice {
    const price = this.config.pricing.models[this.model];
    if (!price) throw new Error(`No pricing is configured for model ${this.model}`);
    const ageMs = this.clock().getTime() - new Date(`${this.config.pricing.asOf}T00:00:00Z`).getTime();
    const maxAgeMs = this.config.budgets.priceMaxAgeDays * 86_400_000;
    if (price.outputPerMillion > 0 && ageMs > maxAgeMs && !this.acknowledgeStalePricing) {
      throw new Error(`Cloud pricing dated ${this.config.pricing.asOf} is stale; owner acknowledgement is required`);
    }
    return price;
  }

  status(): BudgetStatus {
    const date = localDate(this.clock());
    const turnSpentUsd = this.store.usageForTurn(this.turnId);
    const daySpentUsd = this.store.usageForDay(date);
    return {
      turnId: this.turnId,
      turnSpentUsd,
      daySpentUsd,
      turnRemainingUsd: Math.max(0, this.config.budgets.maxTurnUsd - turnSpentUsd),
      dayRemainingUsd: Math.max(0, this.config.budgets.maxDayUsd - daySpentUsd),
    };
  }

  reserve(estimatedInputTokens: number, requestedOutputTokens: number): number {
    const price = this.price();
    const status = this.status();
    const remaining = Math.min(status.turnRemainingUsd, status.dayRemainingUsd);
    const worstInputRate = Math.max(
      price.inputPerMillion,
      price.cachedInputPerMillion,
      price.cacheWritePerMillion,
    );
    const inputCost = estimatedInputTokens * worstInputRate / 1_000_000;
    const affordableOutput = price.outputPerMillion === 0
      ? requestedOutputTokens
      : Math.floor(Math.max(0, remaining - inputCost) * 1_000_000 / price.outputPerMillion);
    const allowed = Math.min(requestedOutputTokens, affordableOutput);
    if (allowed < 256) throw new Error("The turn or daily cloud budget has insufficient room for another safe request");
    return allowed;
  }

  record(usage: ModelUsage): number {
    const price = this.price();
    const costUsd = calculateCost(usage, price);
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
