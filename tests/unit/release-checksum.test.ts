import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checksumManifest, sha256File } from "../../src/release/checksum.ts";

let root: string | undefined;
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = undefined; });

describe("release checksums", () => {
  test("creates a deterministic basename-only SHA-256 manifest", async () => {
    root = await mkdtemp(join(tmpdir(), "unreal-helper-release-"));
    const path = join(root, "binary");
    await Bun.write(path, "hello");
    expect(await sha256File(path)).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    expect(await checksumManifest([path])).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824  binary\n");
  });
});
