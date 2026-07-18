import { dirname } from "node:path";
import type { InstructionConflict, InstructionDocument } from "./types.ts";

interface Directive {
  path: string;
  scope: string;
  text: string;
  polarity: "positive" | "negative";
  action: string;
  family: "agents" | "claude" | "other";
}

function normalizeAction(line: string): { polarity: Directive["polarity"]; action: string } | undefined {
  const plain = line
    .replace(/^\s*(?:[-*+] |\d+[.)]\s*)/u, "")
    .replace(/[`*_]/gu, "")
    .trim();
  const negative = /^(?:never|must not|do not|don't)\s+(.+)$/iu.exec(plain);
  if (negative?.[1]) {
    return { polarity: "negative", action: negative[1].toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() };
  }
  const positive = /^(?:always|must|required to)\s+(.+)$/iu.exec(plain);
  if (positive?.[1]) {
    return { polarity: "positive", action: positive[1].toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() };
  }
  return undefined;
}

function family(document: InstructionDocument): Directive["family"] {
  if (document.kind === "agents") return "agents";
  if (document.kind === "claude") return "claude";
  return "other";
}

export function detectInstructionConflicts(documents: InstructionDocument[]): InstructionConflict[] {
  const directives: Directive[] = [];
  for (const document of documents) {
    if (document.kind === "import") continue;
    for (const line of document.content.split(/\r?\n/u)) {
      const normalized = normalizeAction(line);
      if (normalized) {
        directives.push({
          path: document.path,
          scope: document.scope || dirname(document.path),
          text: line.trim(),
          family: family(document),
          ...normalized,
        });
      }
    }
  }

  const conflicts: InstructionConflict[] = [];
  for (let leftIndex = 0; leftIndex < directives.length; leftIndex += 1) {
    const left = directives[leftIndex]!;
    for (let rightIndex = leftIndex + 1; rightIndex < directives.length; rightIndex += 1) {
      const right = directives[rightIndex]!;
      if (
        left.scope === right.scope &&
        left.family !== right.family &&
        left.polarity !== right.polarity &&
        left.action === right.action
      ) {
        conflicts.push({
          scope: left.scope,
          left: { path: left.path, directive: left.text },
          right: { path: right.path, directive: right.text },
        });
      }
    }
  }
  return conflicts;
}

