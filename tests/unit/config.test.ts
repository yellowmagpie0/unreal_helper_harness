import { describe, expect, test } from "bun:test";
import { resolveAppPaths } from "../../src/config/app-paths.ts";
import { mergeConfig } from "../../src/config/load.ts";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";

describe("configuration", () => {
  test("allows collaborators to reduce but not expand hard limits", () => {
    const reduced = mergeConfig(DEFAULT_CONFIG, {
      budgets: { maxTurnUsd: 1, maxDayUsd: 5 },
      agent: { maxIterations: 4 },
    });
    expect(reduced.budgets.maxTurnUsd).toBe(1);
    expect(reduced.agent.maxIterations).toBe(4);
    expect(() => mergeConfig(DEFAULT_CONFIG, { budgets: { maxTurnUsd: 3 } })).toThrow();
    expect(() => mergeConfig(DEFAULT_CONFIG, { agent: { maxIterations: 17 } })).toThrow();
    expect(() => mergeConfig(DEFAULT_CONFIG, { mcp: { url: "https://remote.example/mcp" } })).toThrow("loopback");
    expect(() => mergeConfig(DEFAULT_CONFIG, { providers: { cloud: { baseUrl: "https://proxy.example/v1" } } })).toThrow();
  });

  test("uses platform-specific application data rather than the project", () => {
    expect(resolveAppPaths("linux", {}, "/home/alice").stateDir).toBe(
      "/home/alice/.local/state/unreal-helper",
    );
    expect(resolveAppPaths("win32", { APPDATA: "C:\\Roaming", LOCALAPPDATA: "C:\\Local" }, "C:\\Users\\Alice").configDir).toBe(
      "C:\\Roaming/UnrealHelper",
    );
  });
});
