import { describe, expect, test } from "bun:test";
import { UnrealPolicyEngine } from "../../src/policy/engine.ts";
import { POLICY_TOOLSETS } from "../../src/policy/manifest.ts";

describe("compiled Unreal policy", () => {
  const policy = new UnrealPolicyEngine();

  test("validates the nested tool identity and fails closed", () => {
    expect(policy.decide({ toolset: POLICY_TOOLSETS.SCENE, tool: "find_actors", arguments: {} }).risk).toBe("read");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.SCENE, tool: "delete_folder", arguments: {} }).risk).toBe("destructive");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.SCENE, tool: "new_future_tool", arguments: {} })).toMatchObject({
      allowed: false,
      risk: "deny",
    });
  });

  test("reports tool catalog drift", () => {
    const audit = policy.auditCatalog([
      { toolset: POLICY_TOOLSETS.SCENE, tool: "find_actors" },
      { toolset: POLICY_TOOLSETS.SCENE, tool: "surprise" },
    ]);
    expect(audit.unknown).toEqual([{ toolset: POLICY_TOOLSETS.SCENE, tool: "surprise" }]);
    expect(audit.missing.length).toBeGreaterThan(0);
  });
});

