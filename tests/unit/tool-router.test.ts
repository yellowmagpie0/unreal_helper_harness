import { describe, expect, test } from "bun:test";
import { ToolRouter } from "../../src/agent/router.ts";
import { createFilesystemTools, createUnrealTools } from "../../src/agent/tools.ts";

describe("model-facing tool schemas", () => {
  test("runtime validation rejects malformed calls before a handler", async () => {
    let invoked = false;
    const fakeFs = {
      async list() { invoked = true; return []; },
    };
    const listTool = createFilesystemTools(fakeFs as never).find((tool) => tool.definition.name === "fs_list")!;
    const router = new ToolRouter([listTool]);
    const result = await router.execute("fs_list", "{\"path\":42}");
    expect(result.isError).toBeTrue();
    expect(invoked).toBeFalse();
  });

  test("rejects Unreal virtual paths before a filesystem handler", async () => {
    let invoked = false;
    const fakeFs = {
      async list() { invoked = true; return []; },
    };
    const listTool = createFilesystemTools(fakeFs as never).find((tool) => tool.definition.name === "fs_list")!;
    const result = await new ToolRouter([listTool]).execute("fs_list", JSON.stringify({ path: "/Game" }));
    expect(result.isError).toBeTrue();
    expect(result.output).toContain("must use an Unreal tool");
    expect(invoked).toBeFalse();
  });

  test("unknown tools fail without dynamic dispatch", async () => {
    const result = await new ToolRouter([]).execute("shell", "{\"command\":\"rm -rf project\"}");
    expect(result.isError).toBeTrue();
    expect(result.output).toContain("Unknown tool");
  });

  test("separates bounded MCP images from model-visible JSON", async () => {
    const router = new ToolRouter([{
      definition: { name: "shot", description: "shot", parameters: { type: "object" } },
      async execute() {
        return { content: [{ type: "image", mimeType: "image/png", data: "aGVsbG8=" }] };
      },
    }]);
    const result = await router.execute("shot", "{}");
    expect(result.images).toEqual([{ mimeType: "image/png", data: "aGVsbG8=" }]);
    expect(result.output).toContain("[attached separately]");
    expect(result.output).not.toContain("aGVsbG8=");
  });

  test("advertises Blueprint virtual-path inspection as a dedicated Unreal tool", () => {
    const definitions = new ToolRouter(createUnrealTools({} as never)).definitions();
    const listing = definitions.find((tool) => tool.name === "unreal_list_blueprints");
    const blueprint = definitions.find((tool) => tool.name === "unreal_inspect_blueprint");
    expect(listing?.description).toContain("listing or discovering Blueprints");
    expect(listing?.description).toContain("/Game");
    expect(blueprint?.description).toContain("Primary read-only tool");
    expect(blueprint?.description).toContain("/Game/...");
    expect(blueprint?.parameters).toMatchObject({ required: ["path"], additionalProperties: false });
  });
});
