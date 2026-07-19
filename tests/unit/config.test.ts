import { describe, expect, test } from "bun:test";
import { resolveAppPaths } from "../../src/config/app-paths.ts";
import { mergeConfig, mergeProjectConfig } from "../../src/config/load.ts";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";

describe("configuration", () => {
  test("allows trusted owners to add absolute read roots and reduce hard resource limits", () => {
    const reduced = mergeConfig(DEFAULT_CONFIG, {
      agent: { maxIterations: 4 },
      filesystem: { additionalReadRoots: ["/opt/UnrealEngine"] },
    });
    expect(reduced.agent.maxIterations).toBe(4);
    expect(reduced.filesystem.additionalReadRoots).toEqual(["/opt/UnrealEngine"]);
    expect(() => mergeConfig(DEFAULT_CONFIG, { filesystem: { additionalReadRoots: ["../engine"] } })).toThrow("absolute");
    expect(() => mergeConfig(DEFAULT_CONFIG, { agent: { maxIterations: 17 } })).toThrow();
    expect(() => mergeConfig(DEFAULT_CONFIG, { mcp: { url: "https://remote.example/mcp" } })).toThrow("loopback");
    expect(() => mergeConfig(DEFAULT_CONFIG, { providers: { cloud: { baseUrl: "https://proxy.example/v1" } } })).toThrow();
  });

  test("repository-controlled config cannot widen trust or alter provider telemetry", () => {
    const reduced = mergeProjectConfig(DEFAULT_CONFIG, {
      mcp: { url: "http://127.0.0.1:9000/mcp" },
      agent: { maxIterations: 4 },
      filesystem: { maxFileBytes: 1024 },
      infrastructure: { additionalSkillRoots: ["ProjectSkills"] },
    });
    expect(reduced.mcp.url).toBe("http://127.0.0.1:9000/mcp");
    expect(reduced.agent.maxIterations).toBe(4);
    expect(reduced.filesystem.maxFileBytes).toBe(1024);
    expect(() => mergeProjectConfig(DEFAULT_CONFIG, { providers: { local: { baseUrl: "http://127.0.0.1:9999/v1" } } })).toThrow();
    expect(() => mergeProjectConfig(DEFAULT_CONFIG, { pricing: { models: {} } })).toThrow();
    expect(() => mergeProjectConfig(DEFAULT_CONFIG, { budgets: { maxTurnUsd: 0.01 } })).toThrow();
    expect(() => mergeProjectConfig(DEFAULT_CONFIG, { infrastructure: { includeClaudeLocal: true } })).toThrow();
    expect(() => mergeProjectConfig(DEFAULT_CONFIG, { filesystem: { additionalReadRoots: ["/opt/UnrealEngine"] } })).toThrow();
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
