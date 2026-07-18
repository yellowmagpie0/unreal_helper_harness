import solidPlugin from "@opentui/solid/bun-plugin";
import { mkdir } from "node:fs/promises";

type BuildTarget = "linux" | "windows";

const requested = process.argv[2] ?? "all";
if (!new Set(["linux", "windows", "all"]).has(requested)) {
  throw new Error("Usage: bun scripts/build.ts [linux|windows|all]");
}

await mkdir("dist", { recursive: true });
const targets: BuildTarget[] = requested === "all" ? ["linux", "windows"] : [requested as BuildTarget];
for (const target of targets) {
  const windows = target === "windows";
  const result = await Bun.build({
    entrypoints: ["src/cli.ts"],
    target: "bun",
    minify: false,
    sourcemap: "linked",
    plugins: [solidPlugin],
    compile: {
      target: windows ? "bun-windows-x64-baseline" : "bun-linux-x64-baseline",
      outfile: windows ? "dist/unreal-helper-windows-x64.exe" : "dist/unreal-helper-linux-x64",
    },
  });
  if (!result.success) {
    for (const log of result.logs) process.stderr.write(`${log.message}\n`);
    process.exitCode = 1;
    break;
  }
}

