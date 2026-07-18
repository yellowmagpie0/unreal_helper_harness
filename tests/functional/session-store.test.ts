import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SessionStore } from "../../src/session/store.ts";

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))));

describe("application-data persistence", () => {
  test("stores sessions, redacted events, approvals, and usage transactionally", async () => {
    const directory = await mkdtemp(join(tmpdir(), "unreal-helper-session-"));
    directories.push(directory);
    const store = await SessionStore.open(join(directory, "state", "sessions.db"));
    const session = store.createSession("/project/Example.uproject", "local", "session-1", new Date("2026-07-18T10:00:00Z"));
    store.appendEvent(session.id, "user", { text: "Inspect the map" }, new Date("2026-07-18T10:01:00Z"));
    store.recordApproval(session.id, {
      risk: "mutate",
      summary: "Place a tree",
      approved: true,
      phraseMatched: true,
      operations: [{ tool: "add_to_scene_from_asset" }],
    });
    store.recordUsage({
      sessionId: session.id,
      turnId: "turn-1",
      localDate: "2026-07-18",
      model: "local-qwen",
      inputTokens: 10,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 5,
      reasoningTokens: 0,
      costUsd: 0,
    });
    expect(store.listSessions()).toHaveLength(1);
    expect(store.events(session.id)[0]?.payload).toEqual({ text: "Inspect the map" });
    expect(store.usageForDay("2026-07-18")).toBe(0);
    store.close();
  });
});
