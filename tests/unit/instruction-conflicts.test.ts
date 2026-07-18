import { describe, expect, test } from "bun:test";
import { detectInstructionConflicts } from "../../src/instructions/conflicts.ts";
import type { InstructionDocument } from "../../src/instructions/types.ts";

const document = (path: string, kind: "agents" | "claude", content: string): InstructionDocument => ({
  path,
  kind,
  content,
  scope: "/project",
  sha256: "test",
});

describe("instruction conflicts", () => {
  test("blocks equal-scope opposite directives across formats", () => {
    const conflicts = detectInstructionConflicts([
      document("/project/AGENTS.md", "agents", "Always use dynamic lighting."),
      document("/project/CLAUDE.md", "claude", "Never use dynamic lighting."),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.left.path).toEndWith("AGENTS.md");
  });

  test("does not invent conflicts for different scopes or instructions", () => {
    const second = document("/project/CLAUDE.md", "claude", "Never use baked lighting.");
    second.scope = "/project/Other";
    expect(detectInstructionConflicts([
      document("/project/AGENTS.md", "agents", "Always use dynamic lighting."),
      second,
    ])).toHaveLength(0);
  });
});

