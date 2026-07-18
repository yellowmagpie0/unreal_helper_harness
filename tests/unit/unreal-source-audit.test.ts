import { describe, expect, test } from "bun:test";
import { cppToolCalls, pythonToolCalls } from "../../src/policy/source-audit.ts";

describe("UE source policy extraction", () => {
  test("extracts only decorated Python tool calls", () => {
    const source = `
      @toolset_registry.tool_call
      @staticmethod
      def inspect(value: str) -> str: pass
      @staticmethod
      def helper(): pass
    `;
    expect([...pythonToolCalls(source)]).toEqual(["inspect"]);
  });

  test("extracts only AICallable C++ functions", () => {
    const source = `
      UFUNCTION(meta = (AICallable), Category = "Test")
      static FString Inspect(const FString& Value);
      UFUNCTION(BlueprintCallable)
      static void Internal();
    `;
    expect([...cppToolCalls(source)]).toEqual(["Inspect"]);
  });
});
