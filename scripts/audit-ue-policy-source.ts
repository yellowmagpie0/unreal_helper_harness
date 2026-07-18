import { resolve } from "node:path";
import { auditPolicySources, configuredEngineRoot } from "../src/policy/source-audit.ts";

const engineRoot = configuredEngineRoot(process.argv.slice(2), process.env);
if (!engineRoot) throw new Error("Usage: bun run audit:ue-policy -- /absolute/path/to/Engine");
const result = await auditPolicySources(resolve(engineRoot));
if (result.missing.length > 0 || result.unclassified.length > 0) {
  for (const item of result.missing) process.stderr.write(`Missing ${item.toolset}.${item.tool} in ${item.source}\n`);
  for (const item of result.unclassified) process.stderr.write(`Unclassified ${item.toolset}.${item.tool} in ${item.source}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS: ${result.checked} allowed and ${result.denied} explicitly denied policy entries classify the UE source baseline.\n`);
}
