import { describe, expect, test } from "bun:test";
import { ToolRouter } from "../../src/agent/router.ts";
import { createFilesystemTools } from "../../src/agent/tools.ts";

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

  test("unknown tools fail without dynamic dispatch", async () => {
    const result = await new ToolRouter([]).execute("shell", "{\"command\":\"rm -rf project\"}");
    expect(result.isError).toBeTrue();
    expect(result.output).toContain("Unknown tool");
  });
});

