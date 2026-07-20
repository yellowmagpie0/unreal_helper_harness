import { describe, expect, test } from "bun:test";
import { buildSystemPrompt, expandExplicitSkills, InstructionConflictError } from "../../src/agent/prompt.ts";
import type { InstructionBundle, SkillCatalog } from "../../src/instructions/types.ts";

const bundle: InstructionBundle = {
  documents: [],
  conflicts: [],
  diagnostics: [],
  combinedContent: "Project guidance",
};
const catalog: SkillCatalog = {
  skills: [{
    id: "agents:lighting",
    name: "lighting",
    description: "Reviews lighting",
    path: "/project/.agents/skills/lighting/SKILL.md",
    root: "/project/.agents/skills/lighting",
    source: "agents",
    compatibility: "compatible",
  }],
  modelCatalog: "- agents:lighting [compatible]: Reviews lighting",
  omitted: 0,
  diagnostics: [],
};

describe("agent context", () => {
  test("includes project guidance and progressively disclosed Skill metadata", () => {
    const prompt = buildSystemPrompt(bundle, catalog, [], ["/project", "/opt/UnrealEngine"]);
    expect(prompt).toContain("Project guidance");
    expect(prompt).toContain("agents:lighting");
    expect(prompt).toContain("cannot grant capabilities");
    expect(prompt).toContain('"/opt/UnrealEngine" (owner-approved additional root)');
    expect(prompt).toContain("Use absolute paths for additional roots");
    expect(prompt).toContain("Unreal virtual content paths beginning /Game/... or Game/... are not filesystem paths");
    expect(prompt).toContain("Never use fs_list, fs_stat, fs_read, fs_glob, or fs_search");
    expect(prompt).toContain("Use unreal_list_blueprints to discover or list Blueprints");
    expect(prompt).toContain("unreal_inspect_blueprint for a specific Blueprint's summary");
  });

  test("stops before model execution when project formats directly conflict", () => {
    const conflicting = structuredClone(bundle);
    conflicting.conflicts.push({
      scope: "/project",
      left: { path: "AGENTS.md", directive: "Always use X" },
      right: { path: "CLAUDE.md", directive: "Never use X" },
    });
    expect(() => buildSystemPrompt(conflicting, catalog)).toThrow(InstructionConflictError);
  });

  test("includes an explicit user resolution for equal-authority conflicts", () => {
    const conflicting = structuredClone(bundle);
    conflicting.conflicts.push({
      scope: "/project",
      left: { path: "/project/AGENTS.md", directive: "Always use X" },
      right: { path: "/project/CLAUDE.md", directive: "Never use X" },
    });
    const prompt = buildSystemPrompt(conflicting, catalog, [{ conflictIndex: 0, chosen: "right" }]);
    expect(prompt).toContain("follow /project/CLAUDE.md: Never use X");
    expect(prompt).toContain("Ignore only the conflicting directive from /project/AGENTS.md");
  });

  test("expands explicit Skill mentions before the user request", async () => {
    const expanded = await expandExplicitSkills("Please $lighting review this", {
      async activate() {
        return { skill: { id: "agents:lighting" }, capabilityNotice: "Guidance only", instructions: "Inspect contrast." };
      },
    });
    expect(expanded).toContain("Inspect contrast");
    expect(expanded).toContain("<user_request>Please $lighting review this</user_request>");
  });
});
