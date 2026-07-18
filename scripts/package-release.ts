import { access, chmod, copyFile, mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { checksumManifest } from "../src/release/checksum.ts";

const requested = process.argv[2] ?? "all";
if (!new Set(["linux", "windows", "all"]).has(requested)) {
  throw new Error("Usage: bun run scripts/package-release.ts [linux|windows|all]");
}

const executables = [
  ...(requested === "linux" || requested === "all" ? [join("dist", "unreal-helper-linux-x64")] : []),
  ...(requested === "windows" || requested === "all" ? [join("dist", "unreal-helper-windows-x64.exe")] : []),
];
await mkdir("dist", { recursive: true });
for (const path of executables) await access(path);
if (executables.some((path) => path.endsWith("linux-x64"))) await chmod(join("dist", "unreal-helper-linux-x64"), 0o755);

const legalSources = ["LICENSE", "THIRD_PARTY_NOTICES.md"];
const legalFiles = legalSources.map((path) => join("dist", basename(path)));
for (const [index, source] of legalSources.entries()) await copyFile(source, legalFiles[index]!);

const releaseFiles = [...executables, ...legalFiles];
await Bun.write(join("dist", `SHA256SUMS-${requested}.txt`), await checksumManifest(releaseFiles));
process.stdout.write(`Packaged ${executables.length} standalone executable(s) with license notices.\n`);
