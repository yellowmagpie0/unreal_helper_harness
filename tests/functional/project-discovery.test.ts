import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { discoverProject, projectName } from "../../src/app/project.ts";

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "unreal-helper-project-"));
  temporary.push(root);
  await mkdir(join(root, ".git"));
  await mkdir(join(root, "Game"));
  await writeFile(join(root, "Game", "Example.uproject"), "{}");
  return root;
}

describe("project discovery", () => {
  test("uses the VCS root without relying on a game-specific layout", async () => {
    const root = await fixture();
    const selection = await discoverProject(root);
    expect(selection.projectRoot).toBe(root);
    expect(selection.projectDirectory).toBe(join(root, "Game"));
    expect(projectName(selection)).toBe("Example");
  });

  test("requires explicit selection when a directory has multiple projects", async () => {
    const root = await fixture();
    await writeFile(join(root, "Other.uproject"), "{}");
    expect(discoverProject(root)).rejects.toThrow("Multiple .uproject files");
  });
});
