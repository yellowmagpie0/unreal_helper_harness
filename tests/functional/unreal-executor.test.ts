import { describe, expect, test } from "bun:test";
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
