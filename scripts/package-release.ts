import { access, chmod, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { checksumManifest } from "../src/release/checksum.ts";

const requested = process.argv[2] ?? "all";
if (!new Set(["linux", "windows", "all"]).has(requested)) {
  throw new Error("Usage: bun run scripts/package-release.ts [linux|windows|all]");
}

const candidates = [
  ...(requested === "linux" || requested === "all" ? [join("dist", "unreal-helper-linux-x64")] : []),
  ...(requested === "windows" || requested === "all" ? [join("dist", "unreal-helper-windows-x64.exe")] : []),
];
for (const path of candidates) await access(path);
if (candidates.some((path) => path.endsWith("linux-x64"))) await chmod(join("dist", "unreal-helper-linux-x64"), 0o755);
await mkdir("dist", { recursive: true });
await Bun.write(join("dist", `SHA256SUMS-${requested}.txt`), await checksumManifest(candidates));
process.stdout.write(`Packaged ${candidates.length} standalone executable(s).\n`);
