import { describe, expect, test } from "bun:test";
import { redactSecrets, truncateUtf8 } from "../../src/fs/redact.ts";

describe("filesystem output protection", () => {
  test("redacts common credential forms", () => {
    expect(redactSecrets("api_key=very-secret-value")).toBe("api_key=[REDACTED]");
    expect(redactSecrets("token sk-abcdefghijklmnopqrstuvwxyz123456")).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });

  test("truncates by bytes with an explicit marker", () => {
    const result = truncateUtf8("🙂".repeat(100), 40);
    expect(Buffer.byteLength(result)).toBeLessThanOrEqual(40);
    expect(result).toEndWith("[TRUNCATED]");
  });
});

