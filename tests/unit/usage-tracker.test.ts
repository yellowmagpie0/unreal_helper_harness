import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";
import { SessionStore } from "../../src/session/store.ts";
import { UsageTracker, calculateCost } from "../../src/usage/tracker.ts";

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))));

describe("non-blocking usage telemetry", () => {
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

  test("records estimates without reserving or limiting requests", async () => {
    const directory = await mkdtemp(join(tmpdir(), "unreal-helper-usage-"));
    directories.push(directory);
    const store = await SessionStore.open(join(directory, "state.db"));
    const session = store.createSession("/project", "cloud", "session-1");
    const now = new Date("2026-07-20T12:00:00-06:00");
    const tracker = new UsageTracker(store, session.id, "gpt-5.6-terra", DEFAULT_CONFIG.pricing, () => now);
    tracker.beginTurn();
    tracker.record({ inputTokens: 1_000_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 100_000, reasoningTokens: 50_000 });
    expect(tracker.status().turnCostUsd).toBeCloseTo(4, 6);
    expect(tracker.status().dayCostUsd).toBeCloseTo(4, 6);
    store.close();
  });

  test("unknown model pricing records usage at zero cost instead of blocking", async () => {
    const directory = await mkdtemp(join(tmpdir(), "unreal-helper-usage-"));
    directories.push(directory);
    const store = await SessionStore.open(join(directory, "state.db"));
    const session = store.createSession("/project", "cloud", "session-2");
    const tracker = new UsageTracker(store, session.id, "provider-priced-model", DEFAULT_CONFIG.pricing);
    tracker.beginTurn();
    expect(() => tracker.record({ inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1, reasoningTokens: 0 })).not.toThrow();
    expect(tracker.status().turnCostUsd).toBe(0);
    store.close();
  });
});
