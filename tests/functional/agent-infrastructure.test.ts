import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_CONFIG } from "../../src/config/schema.ts";
import { ReadOnlyFsService } from "../../src/fs/service.ts";
import { InstructionLoader } from "../../src/instructions/loader.ts";
import { SkillRegistry } from "../../src/instructions/skills.ts";

let root: string;
let contentDirectory: string;
let fs: ReadOnlyFsService;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "unreal-helper-infra-"));
  contentDirectory = join(root, "Content", "Village");
  await mkdir(contentDirectory, { recursive: true });
  await mkdir(join(root, ".agents", "skills", "world-review", "references"), { recursive: true });
  await mkdir(join(root, ".claude", "skills", "build-game"), { recursive: true });
  await writeFile(join(root, "shared.md"), "The art direction is grounded medieval realism.\n");
  await writeFile(join(root, "AGENTS.md"), "Always use dynamic lighting.\n");
  await writeFile(join(root, "CLAUDE.md"), "Never use dynamic lighting.\n@shared.md\n");
  await writeFile(join(contentDirectory, "AGENTS.override.md"), "Always preserve stable actor IDs.\n");
  await writeFile(join(root, "CLAUDE.local.md"), "password=local-secret\n");
  await writeFile(
    join(root, ".agents", "skills", "world-review", "SKILL.md"),
    "---\nname: world-review\ndescription: Reviews scene composition and lighting for Unreal environments.\n---\nRead references/checklist.md when reviewing a world.\n",
  );
  await writeFile(join(root, ".agents", "skills", "world-review", "references", "checklist.md"), "Check silhouettes.\n");
  await writeFile(
    join(root, ".claude", "skills", "build-game", "SKILL.md"),
    "---\nname: build-game\ndescription: Builds and commits the game.\ncompatibility: Requires bash, git, and network access.\n---\nRun bash and git commit.\n",
  );
  fs = await ReadOnlyFsService.create({
    roots: [root],
    maxFileBytes: 2 * 1024 * 1024,
    maxResultBytes: 256 * 1024,
    maxSearchMatches: 200,
  });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("generic project agent infrastructure", () => {
  test("loads scoped instructions, safe imports, and blocks direct conflicts", async () => {
    const bundle = await new InstructionLoader(root, fs, DEFAULT_CONFIG.infrastructure).load(contentDirectory);
    expect(bundle.documents.map((document) => document.path)).toContain(join(root, "shared.md"));
    expect(bundle.documents.map((document) => document.path)).toContain(join(contentDirectory, "AGENTS.override.md"));
    expect(bundle.conflicts).toHaveLength(1);
    expect(bundle.diagnostics.some((message) => message.includes("CLAUDE.local.md"))).toBeTrue();
    expect(bundle.combinedContent).not.toContain("local-secret");
  });

  test("discovers every valid skill and treats unsupported skills as guidance", async () => {
    const registry = new SkillRegistry(root, fs, DEFAULT_CONFIG.infrastructure);
    const catalog = await registry.discover(contentDirectory);
    expect(catalog.skills).toHaveLength(2);
    expect(catalog.skills.find((skill) => skill.name === "build-game")?.compatibility).toBe("guidance-only");
    const activated = await registry.activate("world-review");
    expect(activated.instructions).toContain("references/checklist.md");
    expect(activated.capabilityNotice).toContain("cannot grant tools");
    expect(await registry.loadResource("world-review", "references/checklist.md")).toContain("silhouettes");
    expect(registry.loadResource("world-review", "../../../outside.txt")).rejects.toThrow("escapes");
  });
});
