import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";
import { SessionStore } from "../../src/session/store.ts";
import { BudgetManager, calculateCost } from "../../src/usage/budget.ts";

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))));

describe("cloud budget enforcement", () => {
  test("prices cached, cache-write, regular input, and all output tokens", () => {
    const cost = calculateCost({
      inputTokens: 1_000_000,
      cachedInputTokens: 200_000,
      cacheWriteTokens: 100_000,
      outputTokens: 10_000,
      reasoningTokens: 5_000,
    }, DEFAULT_CONFIG.pricing.models["gpt-5.6-terra"]!);
    expect(cost).toBeCloseTo(2.2625, 6);
  });

  test("reserves worst-case input class and output, then stops before limits", async () => {
    const directory = await mkdtemp(join(tmpdir(), "unreal-helper-budget-"));
    directories.push(directory);
    const store = await SessionStore.open(join(directory, "state.db"));
    const session = store.createSession("/project", "cloud", "session-1");
    const now = new Date("2026-07-20T12:00:00-06:00");
    const config = structuredClone(DEFAULT_CONFIG);
    config.budgets.maxTurnUsd = 0.01;
    config.budgets.maxDayUsd = 0.02;
    const manager = new BudgetManager(store, session.id, "gpt-5.6-terra", config, () => now, true);
    manager.beginTurn();
    const allowed = manager.reserve(1_000, 8_192);
    const expected = Math.floor((0.01 - 1_000 * 3.125 / 1_000_000) * 1_000_000 / 15);
    expect(allowed).toBe(expected);
    expect(allowed).toBeLessThan(8_192);
    manager.record({ inputTokens: 1_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: allowed, reasoningTokens: allowed });
    expect(manager.status().turnSpentUsd).toBeLessThanOrEqual(0.01);
    expect(() => manager.reserve(1_000, 8_192)).toThrow("insufficient room");
    store.close();
  });
});
