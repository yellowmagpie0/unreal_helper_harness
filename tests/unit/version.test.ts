import { describe, expect, test } from "bun:test";
import { createProgram } from "../../src/cli.ts";
import { APP_NAME, APP_VERSION } from "../../src/version.ts";

describe("CLI scaffold", () => {
  test("exposes a stable name and version", () => {
    expect(APP_NAME).toBe("unreal-helper");
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(createProgram().name()).toBe(APP_NAME);
  });
});
