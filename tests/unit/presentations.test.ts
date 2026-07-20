import { describe, expect, test } from "bun:test";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dir, "..", "..");
const presentationRoot = join(repositoryRoot, "docs", "presentations");
const pages = ["index.html", "user-tutorial.html", "engineer-tutorial.html", "blueprint-debugging-tutorial.html"];
const screenshots = [
  "tui-welcome.png",
  "tui-query-result.png",
  "tui-skills.png",
  "tui-approval.png",
  "tui-blueprint-instructions.png",
  "tui-blueprint-debug.png",
  "tui-blueprint-fix-approval.png",
];

function sectionIds(source: string): string[] {
  return [...source.matchAll(/<section\b[^>]*\bid="([^"]+)"/gu)].map((match) => match[1]!);
}

function localReferences(source: string): string[] {
  return [...source.matchAll(/\b(?:href|src)="([^"]+)"/gu)]
    .map((match) => match[1]!)
    .filter((value) => !/^(?:#|https?:|mailto:|data:)/u.test(value));
}

function pngDimensions(buffer: Buffer): { width: number; height: number } {
  expect(buffer.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(buffer.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

describe("rich HTML presentations", () => {
  test("ship distinct, substantial tutorials for collaborators, engineers, and a Blueprint case study", async () => {
    const user = await readFile(join(presentationRoot, "user-tutorial.html"), "utf8");
    const engineer = await readFile(join(presentationRoot, "engineer-tutorial.html"), "utf8");
    const blueprint = await readFile(join(presentationRoot, "blueprint-debugging-tutorial.html"), "utf8");
    const userIds = sectionIds(user);
    const engineerIds = sectionIds(engineer);
    const blueprintIds = sectionIds(blueprint);
    expect(userIds).toHaveLength(12);
    expect(engineerIds).toHaveLength(14);
    expect(blueprintIds).toHaveLength(16);
    expect(new Set(userIds).size).toBe(userIds.length);
    expect(new Set(engineerIds).size).toBe(engineerIds.length);
    expect(new Set(blueprintIds).size).toBe(blueprintIds.length);
    expect(user).toContain("Designer &amp; artist tutorial");
    expect(user).toContain("RUN PYTHON");
    expect(user).toContain("AGENTS.md");
    expect(user).toContain("project context is staying local or going to the cloud");
    expect(engineer).toContain("Structured calls only");
    expect(engineer).toContain("300</strong><span>allowed identities");
    expect(engineer).toContain("10</strong><span>explicitly denied");
    expect(engineer).toContain("Extension workflow");
    expect(engineer).toContain("Informational; never gates a call");
    expect(engineer).toContain("Absolute read-only paths");
    expect(engineer).toContain("unreal_list_blueprints");
    expect(blueprint).toContain("One bug · two model turns · zero hidden writes");
    expect(blueprint).toContain("/workspace/Studio/Game/AGENTS.override.md");
    expect(blueprint).toContain("/workspace/Studio/Game/DemoGame/.claude/CLAUDE.md");
    expect(blueprint).toContain("CLAUDE.local.md");
    expect(blueprint).toContain("Use $blueprint-debug");
    expect(blueprint).toContain("read_graph_dsl");
    expect(blueprint).toContain("unreal_inspect_blueprint");
    expect(blueprint).toContain("OccupantCount == 0");
    expect(blueprint).toContain("No changes made.");
    expect(blueprint).toContain("fit_output");
  });

  test("all presentation links and assets resolve locally", async () => {
    const missing: string[] = [];
    for (const page of pages) {
      const path = join(presentationRoot, page);
      const source = await readFile(path, "utf8");
      expect(source).not.toMatch(/https?:\/\//u);
      for (const reference of localReferences(source)) {
        const target = resolve(dirname(path), decodeURIComponent(reference.split(/[?#]/u, 1)[0]!));
        if (!(await stat(target).catch(() => undefined))) missing.push(`${page}: ${reference}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("uses authentic, legible, reproducible terminal screenshots", async () => {
    for (const screenshot of screenshots) {
      const buffer = await readFile(join(presentationRoot, "assets", "screenshots", screenshot));
      const dimensions = pngDimensions(buffer);
      expect(dimensions.width).toBeGreaterThanOrEqual(1_100);
      expect(dimensions.height).toBeGreaterThanOrEqual(750);
    }
    const capture = await readFile(join(repositoryRoot, "scripts", "capture-presentations.tsx"), "utf8");
    expect(capture).toContain("testRender");
    expect(capture).toContain("captureSpans");
    expect(capture).toContain("chromium-browser");
    for (const screenshot of screenshots) {
      expect(capture).toContain(screenshot.replace(".png", ""));
    }
  });

  test("provides offline interaction, accessibility, deck, scroll, and print modes", async () => {
    const css = await readFile(join(presentationRoot, "assets", "presentation.css"), "utf8");
    const script = await readFile(join(presentationRoot, "assets", "presentation.js"), "utf8");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("@media print");
    expect(css).toContain("body.deck-mode");
    expect(script).toContain("IntersectionObserver");
    expect(script).toContain("ArrowRight");
    expect(script).toContain("navigator.clipboard");
    expect(script).toContain("localStorage");
    expect(() => new Function(script)).not.toThrow();
  });
});
