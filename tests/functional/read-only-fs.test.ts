import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ReadOnlyFsService } from "../../src/fs/service.ts";

let root: string;
let outside: string;
let service: ReadOnlyFsService;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "unreal-helper-fs-root-"));
  outside = await mkdtemp(join(tmpdir(), "unreal-helper-fs-outside-"));
  await mkdir(join(root, "Source"));
  await mkdir(join(root, ".git"));
  await writeFile(join(root, "Source", "Player.cpp"), "api_key=dont-send\nclass Player {};\n");
  await writeFile(join(root, ".env"), "SECRET=value\n");
  await writeFile(join(root, "Map.umap"), Buffer.from([0, 1, 2]));
  await writeFile(join(root, "binary.bin"), Buffer.from([65, 0, 66]));
  await writeFile(join(outside, "private.txt"), "outside");
  await symlink(join(outside, "private.txt"), join(root, "escape.txt"));
  service = await ReadOnlyFsService.create({
    roots: [root],
    maxFileBytes: 1024,
    maxResultBytes: 1024,
    maxSearchMatches: 20,
  });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

describe("read-only filesystem service", () => {
  test("reads and searches text while redacting secrets", async () => {
    const content = await service.read("Source/Player.cpp");
    expect(content).toContain("api_key=[REDACTED]");
    expect(content).not.toContain("dont-send");
    const matches = await service.search("class Player");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.line).toBe(2);
  });

  test("reads an explicitly approved source root without widening beyond it", async () => {
    const approved = await ReadOnlyFsService.create({
      roots: [root, outside],
      maxFileBytes: 1024,
      maxResultBytes: 1024,
      maxSearchMatches: 20,
    });
    expect(await approved.read(join(outside, "private.txt"))).toBe("outside");
    expect(approved.stat(tmpdir())).rejects.toThrow("escapes configured read roots");
  });

  test("denies traversal, symlink escapes, secrets, assets, and binary files", async () => {
    expect(service.read(join(outside, "private.txt"))).rejects.toThrow("escapes configured read roots");
    expect(service.read("escape.txt")).rejects.toThrow("escapes configured read roots");
    expect(service.read(".env")).rejects.toThrow("Sensitive filename");
    expect(service.read("Map.umap")).rejects.toThrow("File type is denied");
    expect(service.read("binary.bin")).rejects.toThrow("Binary file is denied");
  });

  test("glob never returns excluded or denied content", async () => {
    const matches = await service.glob("**/*");
    expect(matches.some((path) => path.includes(".git"))).toBeFalse();
    expect(matches.some((path) => path.endsWith(".env"))).toBeFalse();
    expect(matches.some((path) => path.endsWith(".umap"))).toBeFalse();
    expect(() => service.glob("../**/*")).toThrow();
  });
});
