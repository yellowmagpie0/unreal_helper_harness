import { describe, expect, test } from "bun:test";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dir, "..", "..");

async function markdownFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist") continue;
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...await markdownFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(path);
  }
  return files;
}

describe("operator documentation", () => {
  test("all relative Markdown links resolve to tracked documentation", async () => {
    const missing: string[] = [];
    for (const file of await markdownFiles(repositoryRoot)) {
      const content = await readFile(file, "utf8");
      for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)) {
        const target = match[1]!;
        if (/^(?:https?:|#)/u.test(target)) continue;
        const withoutAnchor = decodeURIComponent(target.split("#", 1)[0]!);
        if (!withoutAnchor) continue;
        const path = resolve(dirname(file), withoutAnchor);
        if (!(await stat(path).catch(() => undefined))) missing.push(`${file}: ${target}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("states the generic-project and no-capability-expansion contract", async () => {
    const infrastructure = await readFile(join(repositoryRoot, "docs", "AGENT_INFRASTRUCTURE.md"), "utf8");
    const security = await readFile(join(repositoryRoot, "SECURITY.md"), "utf8");
    expect(infrastructure).toContain("does not ship game-specific instructions");
    expect(infrastructure).toContain("No Markdown content can grant a shell");
    expect(security).toContain("No registered direct-write tool");
    expect(security).toContain("Owner-approved roots are canonicalized");
    expect(security).toContain("Missing or stale pricing never blocks or resizes a request");
  });
});
