import { expect, test } from "bun:test";
import { ToolRouter } from "../../src/agent/router.ts";
import { createUnrealTools } from "../../src/agent/tools.ts";
import { UnrealMcpClient } from "../../src/mcp/client.ts";
import { UnrealToolGateway } from "../../src/mcp/unreal.ts";
import { inspectNestedCatalog } from "../../src/policy/catalog.ts";
import { UnrealPolicyEngine } from "../../src/policy/engine.ts";
import { UnrealPolicyExecutor } from "../../src/policy/executor.ts";
import { POLICY_TOOLSETS } from "../../src/policy/manifest.ts";

const liveTest = process.env.UNREAL_HELPER_REAL_UE_E2E === "1" ? test : test.skip;
const liveBlueprintPath = process.env.UNREAL_HELPER_REAL_UE_BLUEPRINT;
const liveBlueprintTest = process.env.UNREAL_HELPER_REAL_UE_E2E === "1" && liveBlueprintPath ? test : test.skip;

liveTest("audits the live nested UE catalog and executes one policy-controlled read", async () => {
  const client = new UnrealMcpClient(process.env.UNREAL_HELPER_MCP_URL ?? "http://127.0.0.1:8000/mcp", 30_000);
  try {
    const outer = await client.listTools();
    expect(outer.map((tool) => tool.name)).toEqual(expect.arrayContaining(["list_toolsets", "describe_toolset", "call_tool"]));
    const policy = new UnrealPolicyEngine();
    const catalog = await inspectNestedCatalog(client, policy.toolsetNames());
    expect(catalog.inspectedToolsets).toContain(POLICY_TOOLSETS.SCENE);
    const audit = policy.auditCatalog(catalog.operations, new Set(catalog.inspectedToolsets));
    expect(audit.unknown).toEqual([]);
    expect(audit.missing).toEqual([]);

    const executor = new UnrealPolicyExecutor(policy, new UnrealToolGateway(client), {
      async requestApproval() {
        throw new Error("A read-only E2E query must never request approval");
      },
    });
    const result = await executor.query({ toolset: POLICY_TOOLSETS.SCENE, tool: "get_current_level", arguments: {} });
    expect(result.isError).toBeFalse();
    expect(result.content.length).toBeGreaterThan(0);
  } finally {
    await client.close();
  }
}, 120_000);

liveBlueprintTest("resolves and inspects a real Blueprint from its Unreal virtual path", async () => {
  const client = new UnrealMcpClient(process.env.UNREAL_HELPER_MCP_URL ?? "http://127.0.0.1:8000/mcp", 30_000);
  try {
    const executor = new UnrealPolicyExecutor(new UnrealPolicyEngine(), new UnrealToolGateway(client), {
      async requestApproval() {
        throw new Error("Blueprint inspection must never request approval");
      },
    });
    const router = new ToolRouter(createUnrealTools(executor));
    const listing = await router.execute("unreal_list_blueprints", JSON.stringify({ folder: "/Game" }));
    expect(listing.isError, listing.output).toBeFalse();
    const listed = JSON.parse(listing.output) as { blueprints: string[] };
    expect(listed.blueprints.some((path) => path.includes("BP_"))).toBeTrue();

    const result = await router.execute(
      "unreal_inspect_blueprint",
      JSON.stringify({ path: liveBlueprintPath }),
    );
    expect(result.isError, result.output).toBeFalse();
    const output = JSON.parse(result.output) as Record<string, unknown>;
    expect(output.assetPath).toMatch(/^\/Game\//u);
    expect(output.refPath).toMatch(/^\/Game\//u);
    expect(output.graphs).toBeArray();
  } finally {
    await client.close();
  }
}, 120_000);
