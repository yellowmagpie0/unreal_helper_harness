import { describe, expect, test } from "bun:test";
import { ToolRouter } from "../../src/agent/router.ts";
import { createUnrealTools } from "../../src/agent/tools.ts";
import type { McpClientLike, McpToolResult } from "../../src/mcp/types.ts";
import { UnrealToolGateway } from "../../src/mcp/unreal.ts";
import { UnrealPolicyEngine } from "../../src/policy/engine.ts";
import { UnrealPolicyExecutor } from "../../src/policy/executor.ts";
import { POLICY_TOOLSETS } from "../../src/policy/manifest.ts";
import type { ApprovalProvider, ApprovalRequest, ApprovalResponse } from "../../src/policy/types.ts";

class FakeMcp implements McpClientLike {
  calls: Array<{ name: string; argumentsValue: Record<string, unknown> }> = [];
  failAt?: number;
  async connect(): Promise<void> {}
  async close(): Promise<void> {}
  async listTools() { return []; }
  async callTool(name: string, argumentsValue: Record<string, unknown>): Promise<McpToolResult> {
    this.calls.push({ name, argumentsValue });
    if (this.failAt === this.calls.length) return { content: [], isError: true };
    return { content: [{ type: "text", text: "ok" }], isError: false };
  }
}

class FakeBlueprintMcp implements McpClientLike {
  calls: Array<{ name: string; argumentsValue: Record<string, unknown> }> = [];
  async connect(): Promise<void> {}
  async close(): Promise<void> {}
  async listTools() { return []; }
  async callTool(name: string, argumentsValue: Record<string, unknown>): Promise<McpToolResult> {
    this.calls.push({ name, argumentsValue });
    const tool = argumentsValue.tool_name;
    const args = argumentsValue.arguments as Record<string, unknown>;
    const success = (returnValue: unknown): McpToolResult => ({
      content: [{ type: "text", text: JSON.stringify({ returnValue }) }],
      isError: false,
    });
    if (tool === "get_asset_class") {
      return args.asset_path === "/Game/Interactables/JumpPad/BP_JumpPad"
        ? success("BP_JumpPad_C")
        : { content: [{ type: "text", text: "Asset does not exist" }], isError: true };
    }
    if (tool === "find_assets") return success(["/Game/Interactables/JumpPad/BP_JumpPad"]);
    if (tool === "load_asset") return success({ refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad" });
    if (tool === "get_parent") return success({ refPath: "/Script/Engine.Actor" });
    if (tool === "list_variables") return success(["Velocity"]);
    if (tool === "list_functions") return success([]);
    if (tool === "list_events") return success([{ name: "ReceiveActorBeginOverlap", bIsImplemented: true }]);
    if (tool === "list_graphs") return success([{ refPath: "/Game/Interactables/JumpPad/BP_JumpPad.BP_JumpPad:EventGraph" }]);
    if (tool === "read_graph_dsl") return success("(event Collision|EventActorBeginOverlap (OtherActor))\n");
    throw new Error(`Unexpected nested tool ${String(tool)}`);
  }
}

class FakeApproval implements ApprovalProvider {
  last?: ApprovalRequest;
  constructor(private readonly response: ApprovalResponse) {}
  async requestApproval(request: ApprovalRequest): Promise<ApprovalResponse> {
    this.last = request;
    return this.response;
  }
}

const findActors = { toolset: POLICY_TOOLSETS.SCENE, tool: "find_actors", arguments: {} };

describe("Unreal policy executor", () => {
  test("lists Blueprints through the policy-controlled asset query", async () => {
    const mcp = new FakeBlueprintMcp();
    const approval = new FakeApproval({ approved: false });
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), approval);
    const result = await new ToolRouter(createUnrealTools(executor)).execute(
      "unreal_list_blueprints",
      JSON.stringify({ folder: "/Game" }),
    );
    expect(result.isError).toBeFalse();
    expect(JSON.parse(result.output)).toMatchObject({
      folder: "/Game",
      total: 1,
      blueprints: ["/Game/Interactables/JumpPad/BP_JumpPad"],
    });
    expect(mcp.calls).toEqual([{
      name: "call_tool",
      argumentsValue: {
        toolset_name: POLICY_TOOLSETS.ASSET,
        tool_name: "find_assets",
        arguments: {
          folder_path: "/Game",
          name: "",
          asset_type: { refPath: "/Script/Engine.Blueprint" },
          recursive: true,
        },
      },
    }]);
    expect(approval.last).toBeUndefined();
  });

  test("runs composite Blueprint inspection only through policy-controlled reads", async () => {
    const mcp = new FakeBlueprintMcp();
    const approval = new FakeApproval({ approved: false });
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), approval);
    const router = new ToolRouter(createUnrealTools(executor));
    const result = await router.execute("unreal_inspect_blueprint", JSON.stringify({
      path: "Game/Interactables/JumpPad",
    }));

    expect(result.isError).toBeFalse();
    expect(JSON.parse(result.output)).toMatchObject({
      resolvedFrom: "folder",
      assetPath: "/Game/Interactables/JumpPad/BP_JumpPad",
      variables: ["Velocity"],
      implementedEvents: [{ name: "ReceiveActorBeginOverlap" }],
    });
    expect(mcp.calls.length).toBeGreaterThan(5);
    expect(mcp.calls.every((call) => call.name === "call_tool")).toBeTrue();
    expect(mcp.calls.map((call) => call.argumentsValue.tool_name)).not.toContain("write_graph_dsl");
    expect(approval.last).toBeUndefined();
  });

  test("rejected approval never reaches generic call_tool", async () => {
    const mcp = new FakeMcp();
    const approval = new FakeApproval({ approved: false });
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), approval);
    const result = await executor.changeBatch("Place an actor", [{
      call: { toolset: POLICY_TOOLSETS.SCENE, tool: "add_to_scene_from_asset", arguments: { name: "Tree" } },
      verification: findActors,
    }]);
    expect(result.approved).toBeFalse();
    expect(mcp.calls).toHaveLength(0);
    expect(approval.last?.risk).toBe("mutate");
  });

  test("destructive and Python operations require exact typed phrases", async () => {
    const mcp = new FakeMcp();
    const wrongPhrase = new FakeApproval({ approved: true, typedPhrase: "delete" });
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), wrongPhrase);
    const deleted = await executor.changeBatch("Delete a folder", [{
      call: { toolset: POLICY_TOOLSETS.SCENE, tool: "delete_folder", arguments: { folder_path: "Old" } },
      verification: findActors,
    }]);
    expect(deleted.approved).toBeFalse();
    expect(wrongPhrase.last?.requiredPhrase).toBe("DELETE");

    const pythonApproval = new FakeApproval({ approved: true, typedPhrase: "RUN PYTHON" });
    const pythonExecutor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), pythonApproval);
    const python = await pythonExecutor.changeBatch("Run script", [{
      call: {
        toolset: POLICY_TOOLSETS.PROGRAMMATIC,
        tool: "execute_tool_script",
        arguments: { script: "return_value = 1" },
      },
    }]);
    expect(python.approved).toBeTrue();
    expect(pythonApproval.last?.requiredPhrase).toBe("RUN PYTHON");
  });

  test("executes sequentially, verifies, and stops on first error", async () => {
    const mcp = new FakeMcp();
    mcp.failAt = 3;
    const approval = new FakeApproval({ approved: true });
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(mcp), approval);
    const operation = {
      call: { toolset: POLICY_TOOLSETS.ACTOR, tool: "set_label", arguments: { label: "Tree" } },
      verification: { toolset: POLICY_TOOLSETS.ACTOR, tool: "get_label", arguments: {} },
    };
    const result = await executor.changeBatch("Rename actors", [operation, operation]);
    expect(result.completed).toBe(1);
    expect(result.error).toContain("tool error");
    expect(mcp.calls).toHaveLength(3);
    expect(mcp.calls[0]?.name).toBe("call_tool");
    expect(mcp.calls[0]?.argumentsValue).toMatchObject({ tool_name: "set_label" });
  });
});
