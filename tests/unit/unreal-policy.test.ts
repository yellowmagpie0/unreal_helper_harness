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
      { toolset: POLICY_TOOLSETS.ASSET, tool: "write_file" },
      { toolset: POLICY_TOOLSETS.SCENE, tool: "surprise" },
    ]);
    expect(audit.unknown).toEqual([{ toolset: POLICY_TOOLSETS.SCENE, tool: "surprise" }]);
    expect(audit.denied).toEqual([{ toolset: POLICY_TOOLSETS.ASSET, tool: "write_file" }]);
    expect(audit.missing.length).toBeGreaterThan(0);
  });

  test("covers representative artist workflows without filesystem or UI bypasses", () => {
    expect(policy.decide({ toolset: POLICY_TOOLSETS.BLUEPRINT, tool: "read_graph_dsl", arguments: {} }).risk).toBe("read");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.UMG, tool: "AddWidget", arguments: {} }).risk).toBe("mutate");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.PCG, tool: "RemoveNode", arguments: {} }).risk).toBe("destructive");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.ASSET, tool: "write_file", arguments: {} }).allowed).toBeFalse();
    expect(policy.decide({ toolset: POLICY_TOOLSETS.ASSET, tool: "write_file", arguments: {} }).reason).toContain("explicitly denied");
    expect(policy.decide({ toolset: POLICY_TOOLSETS.SLATE, tool: "Click", arguments: {} }).allowed).toBeFalse();
  });

  test("has no duplicate exact identities", async () => {
    const { UE_5_8_DENIED, UE_5_8_POLICY } = await import("../../src/policy/manifest.ts");
    const identities = UE_5_8_POLICY.map((entry) => `${entry.toolset}\u0000${entry.tool}`);
    expect(new Set(identities).size).toBe(identities.length);
    const denied = UE_5_8_DENIED.map((entry) => `${entry.toolset}\u0000${entry.tool}`);
    expect(new Set(denied).size).toBe(denied.length);
    expect(denied.some((identity) => identities.includes(identity))).toBeFalse();
  });
});
