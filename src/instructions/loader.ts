import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { AppConfig } from "../config/schema.ts";
import type { ReadOnlyFsService } from "../fs/service.ts";
import { truncateUtf8 } from "../fs/redact.ts";
import { detectInstructionConflicts } from "./conflicts.ts";
import { canonicalWithin, directoryChain } from "./path-utils.ts";
import type { InstructionBundle, InstructionDocument, InstructionKind } from "./types.ts";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function hash(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

export class InstructionLoader {
  constructor(
    private readonly projectRoot: string,
    private readonly fs: ReadOnlyFsService,
    private readonly config: AppConfig["infrastructure"],
  ) {}

  async load(targetDirectory: string): Promise<InstructionBundle> {
    const root = await canonicalWithin(this.projectRoot, this.projectRoot);
    const target = await canonicalWithin(root, targetDirectory);
    const documents: InstructionDocument[] = [];
    const diagnostics: string[] = [];
    const seen = new Set<string>();
    let remaining = this.config.maxInitialInstructionBytes;

    const add = async (
      path: string,
      scope: string,
      kind: InstructionKind,
      importedBy?: string,
      depth = 0,
    ): Promise<void> => {
      if (depth > this.config.maxImportDepth) {
        diagnostics.push(`Import depth exceeded at ${path}`);
        return;
      }
      let canonical: string;
      try {
        canonical = await canonicalWithin(root, path);
      } catch (error) {
        diagnostics.push(error instanceof Error ? error.message : String(error));
        return;
      }
      if (seen.has(canonical)) return;
      seen.add(canonical);
      let content: string;
      try {
        content = await this.fs.read(canonical);
      } catch (error) {
        diagnostics.push(`Unable to load ${canonical}: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      if (Buffer.byteLength(content) > remaining) {
        content = truncateUtf8(content, Math.max(0, remaining));
        diagnostics.push(`Instruction budget truncated ${canonical}`);
      }
      remaining -= Math.min(remaining, Buffer.byteLength(content));
      documents.push({
        path: canonical,
        scope,
        kind,
        content,
        sha256: hash(content),
        ...(importedBy ? { importedBy } : {}),
      });
      if (remaining <= 0) return;

      if (kind === "claude" || kind === "import") {
        for (const line of content.split(/\r?\n/u)) {
          const match = /^\s*@([^\s`]+)\s*$/u.exec(line);
          if (!match?.[1]) continue;
          const imported = resolve(dirname(canonical), match[1]);
          await add(imported, scope, "import", canonical, depth + 1);
        }
      }
    };

    for (const directory of directoryChain(root, target)) {
      const agentsCandidates = [
        join(directory, "AGENTS.override.md"),
        join(directory, "AGENTS.md"),
        ...this.config.instructionFallbackNames.map((name) => join(directory, name)),
      ];
      for (const [index, candidate] of agentsCandidates.entries()) {
        if (await exists(candidate)) {
          await add(candidate, directory, index < 2 ? "agents" : "fallback");
          break;
        }
      }

      for (const candidate of [join(directory, "CLAUDE.md"), join(directory, ".claude", "CLAUDE.md")]) {
        if (await exists(candidate)) await add(candidate, directory, "claude");
      }
      const local = join(directory, "CLAUDE.local.md");
      if (await exists(local)) {
        if (this.config.includeClaudeLocal) await add(local, directory, "claude");
        else diagnostics.push(`Detected but did not load ${local}`);
      }
    }

    const conflicts = detectInstructionConflicts(documents);
    const combinedContent = documents
      .map((document) => `<project_instruction path="${document.path}" scope="${document.scope}" kind="${document.kind}">\n${document.content}\n</project_instruction>`)
      .join("\n\n");
    return { documents, conflicts, diagnostics, combinedContent };
  }
}

