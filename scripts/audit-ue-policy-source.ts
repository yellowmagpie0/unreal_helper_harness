import { resolve } from "node:path";
import { auditPolicySources } from "../src/policy/source-audit.ts";

const engineRoot = process.argv[2] ?? process.env.UE_ENGINE_ROOT;
if (!engineRoot) throw new Error("Usage: bun run audit:ue-policy -- /absolute/path/to/Engine");
const result = await auditPolicySources(resolve(engineRoot));
if (result.missing.length > 0) {
  for (const item of result.missing) process.stderr.write(`Missing ${item.toolset}.${item.tool} in ${item.source}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS: ${result.checked} exact policy entries exist in the UE source baseline.\n`);
}
