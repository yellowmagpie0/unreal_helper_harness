import { describe, expect, test } from "bun:test";
import { parseToolsetList, parseToolsetSchema } from "../../src/policy/catalog.ts";

describe("Unreal nested catalog parser", () => {
  test("parses the UE text catalog and full tool names exactly", () => {
    expect(parseToolsetList("- Module.Tools: useful\n- python.module.OtherTools\nnoise\n")).toEqual([
      "Module.Tools",
      "python.module.OtherTools",
    ]);
    expect(parseToolsetSchema("Module.Tools", JSON.stringify({ tools: [
      { name: "Module.Tools.Read" },
      { name: "Module.Tools.Change" },
    ] }))).toEqual([
      { toolset: "Module.Tools", tool: "Read" },
      { toolset: "Module.Tools", tool: "Change" },
    ]);
  });

  test("rejects malformed or cross-toolset schema entries", () => {
    expect(() => parseToolsetSchema("Module.Tools", "not json")).toThrow("Invalid JSON schema");
    expect(() => parseToolsetSchema("Module.Tools", JSON.stringify({ tools: [{ name: "Other.Tools.Read" }] }))).toThrow("Unexpected tool name");
  });
});
