import { describe, expect, test } from "bun:test";
import { inspectBlueprint, listBlueprints } from "../../src/agent/unreal-inspector.ts";
import type { McpToolResult } from "../../src/mcp/types.ts";
import { POLICY_TOOLSETS } from "../../src/policy/manifest.ts";
import type { UnrealOperation } from "../../src/policy/types.ts";

function success(returnValue: unknown): McpToolResult {
  return { content: [{ type: "text", text: JSON.stringify({ returnValue }) }], isError: false };
}

class FakeBlueprintExecutor {
  readonly calls: UnrealOperation[] = [];
  constructor(private readonly graphDsl = "(event Collision|EventActorBeginOverlap (OtherActor))\n") {}

  async query(operation: UnrealOperation): Promise<McpToolResult> {
    this.calls.push(operation);
    const { tool, arguments: args } = operation;
    if (tool === "get_asset_class") {
      return args.asset_path === "/Game/Interactables/JumpPad"
        ? { content: [{ type: "text", text: "Asset does not exist" }], isError: true }
        : success("BP_JumpPad_C");
    }
    if (tool === "find_assets") return args.asset_type
      ? success(["/Game/Interactables/JumpPad/BP_JumpPad"])
      : success([
          "/Game/Interactables/JumpPad/NS_JumpPad",
          "/Game/Interactables/JumpPad/BP_JumpPad",
        ]);
    if (tool === "load_asset") return success({ refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad" });
    if (tool === "get_parent") return success({ refPath: "/Script/Engine.Actor" });
    if (tool === "list_variables") return success(["Velocity", "Exclusion Tag"]);
    if (tool === "list_functions") return success([
      { name: "UserConstructionScript", description: "", bIsImplemented: true },
      { name: "Unused", description: "", bIsImplemented: false },
    ]);
    if (tool === "list_events") return success([
      { name: "ReceiveTick", description: "Every frame", bIsImplemented: false },
      { name: "ReceiveActorBeginOverlap", description: "On overlap", bIsImplemented: true },
    ]);
    if (tool === "list_graphs") return success([
      { refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad:EventGraph" },
    ]);
    if (tool === "read_graph_dsl") return success(this.graphDsl);
    throw new Error(`Unexpected operation ${operation.toolset}.${tool}`);
  }
}

describe("Blueprint inspector", () => {
  test("lists Blueprint-family assets through the Blueprint class filter", async () => {
    const executor = new FakeBlueprintExecutor();
    const result = await listBlueprints(executor as never, "Game");
    expect(result).toEqual({
      requestedFolder: "Game",
      folder: "/Game",
      total: 1,
      blueprints: ["/Game/Interactables/JumpPad/BP_JumpPad"],
      omitted: 0,
    });
    expect(executor.calls).toEqual([{
      toolset: POLICY_TOOLSETS.ASSET,
      tool: "find_assets",
      arguments: {
        folder_path: "/Game",
        name: "",
        asset_type: { refPath: "/Script/Engine.Blueprint" },
        recursive: true,
      },
    }]);
  });

  test("sorts, deduplicates, and bounds project-wide Blueprint listings", async () => {
    const assets = Array.from({ length: 75 }, (_, index) => `/Game/BP_${String(74 - index).padStart(2, "0")}`);
    const executor = {
      async query() {
        return success([...assets, assets[0]]);
      },
    };
    const result = await listBlueprints(executor as never, "/Game");
    expect(result.total).toBe(75);
    expect(result.omitted).toBe(25);
    expect(result.blueprints).toHaveLength(50);
    expect((result.blueprints as string[]).slice(0, 2)).toEqual(["/Game/BP_00", "/Game/BP_01"]);
  });

  test("resolves a Game folder and reads Blueprint structure through Unreal references", async () => {
    const executor = new FakeBlueprintExecutor();
    const result = await inspectBlueprint(executor as never, "Game/Interactables/JumpPad");

    expect(result).toMatchObject({
      normalizedPath: "/Game/Interactables/JumpPad",
      resolvedFrom: "folder",
      assetPath: "/Game/Interactables/JumpPad/BP_JumpPad",
      assetClass: "BP_JumpPad_C",
      parent: "/Script/Engine.Actor",
      variables: ["Velocity", "Exclusion Tag"],
      implementedFunctions: [{ name: "UserConstructionScript" }],
      omittedVariables: 0,
      implementedEvents: [{ name: "ReceiveActorBeginOverlap" }],
      omittedImplementedEvents: 0,
      graphs: [{
        name: "EventGraph",
        dsl: "(event Collision|EventActorBeginOverlap (OtherActor))\n",
        truncated: false,
      }],
      omittedGraphs: 0,
    });
    expect(executor.calls.find((call) => call.tool === "find_assets")?.arguments).toEqual({
      folder_path: "/Game/Interactables/JumpPad",
      name: "JumpPad",
      recursive: true,
    });
    expect(executor.calls.find((call) => call.tool === "get_parent")?.arguments).toEqual({
      blueprint: { refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad" },
    });
    expect(executor.calls.find((call) => call.tool === "read_graph_dsl")?.arguments).toEqual({
      graph: { refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad:EventGraph" },
    });
    const expectedToolsets = new Set<string>([POLICY_TOOLSETS.ASSET, POLICY_TOOLSETS.BLUEPRINT]);
    expect(executor.calls.every((call) => expectedToolsets.has(call.toolset))).toBeTrue();
  });

  test("rejects real filesystem paths before reaching Unreal MCP", async () => {
    const executor = new FakeBlueprintExecutor();
    await expect(inspectBlueprint(executor as never, "/tmp/Game/BP_JumpPad.uasset")).rejects.toThrow(
      "Unreal virtual content path",
    );
    expect(executor.calls).toEqual([]);
  });

  test("visibly bounds graph evidence before returning it to the model", async () => {
    const executor = new FakeBlueprintExecutor("x".repeat(20_000));
    const result = await inspectBlueprint(executor as never, "Game/Interactables/JumpPad");
    const graphs = result.graphs as Array<{ dsl: string; truncated: boolean }>;
    expect(graphs[0]?.dsl.length).toBeLessThanOrEqual(4_000);
    expect(graphs[0]?.dsl).toEndWith("[DSL truncated]");
    expect(graphs[0]?.truncated).toBeTrue();
  });

  test("accepts an empty Blueprint graph as valid evidence", async () => {
    const result = await inspectBlueprint(new FakeBlueprintExecutor("") as never, "Game/Interactables/JumpPad");
    expect(result.graphs).toEqual([{
      name: "EventGraph",
      refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad:EventGraph",
      dsl: "",
      truncated: false,
    }]);
  });
});
