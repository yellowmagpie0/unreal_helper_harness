import { createHash } from "node:crypto";
import { access, readdir } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import YAML from "yaml";
import type { AppConfig } from "../config/schema.ts";
import type { ReadOnlyFsService } from "../fs/service.ts";
import { canonicalWithin, directoryChain } from "./path-utils.ts";
import type { ActivatedSkill, ProjectSkill, SkillCatalog, SkillCompatibility } from "./types.ts";

interface SkillFrontmatter {
  name?: unknown;
  description?: unknown;
  compatibility?: unknown;
  metadata?: unknown;
  "allowed-tools"?: unknown;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function parseSkill(content: string): { frontmatter: SkillFrontmatter; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/u.exec(content);
  if (!match?.[1]) throw new Error("SKILL.md must begin with YAML frontmatter");
  return { frontmatter: YAML.parse(match[1]) as SkillFrontmatter, body: match[2] ?? "" };
}

function classify(frontmatter: SkillFrontmatter, body: string): { status: SkillCompatibility; reason?: string } {
  const compatibility = typeof frontmatter.compatibility === "string" ? frontmatter.compatibility : "";
  const combined = `${compatibility}\n${body}`;
  const unavailable = /\b(?:requires?|run|execute|use)\b[^\n]{0,80}\b(?:bash|shell|git|docker|npm|pnpm|yarn|internet|network|browser|write files?|edit code|commit)\b/iu;
  if (compatibility && unavailable.test(compatibility)) {
    return { status: "guidance-only", reason: `Declared compatibility requires unavailable capabilities: ${compatibility}` };
  }
  if (unavailable.test(combined)) {
    return { status: "partially-compatible", reason: "Some documented steps require capabilities this harness does not expose" };
  }
  return { status: "compatible" };
}

function metadata(value: unknown): Record<string, string> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function sourceFor(path: string): ProjectSkill["source"] {
  if (path.includes(`${join(".agents", "skills")}`)) return "agents";
  if (path.includes(`${join(".claude", "skills")}`)) return "claude";
  if (path.includes(`${join(".codex", "skills")}`)) return "codex";
  return "configured";
}

export class SkillRegistry {
  private byId = new Map<string, ProjectSkill>();

  constructor(
    private readonly projectRoot: string,
    private readonly fs: ReadOnlyFsService,
    private readonly config: AppConfig["infrastructure"],
  ) {}

  async discover(targetDirectory: string): Promise<SkillCatalog> {
    const root = await canonicalWithin(this.projectRoot, this.projectRoot);
    const target = await canonicalWithin(root, targetDirectory);
    const diagnostics: string[] = [];
    const discovered: ProjectSkill[] = [];
    const searchRoots = new Set<string>();
    for (const directory of directoryChain(root, target)) {
      searchRoots.add(join(directory, ".agents", "skills"));
      searchRoots.add(join(directory, ".claude", "skills"));
      searchRoots.add(join(directory, ".codex", "skills"));
    }
    for (const configured of this.config.additionalSkillRoots) {
      searchRoots.add(resolve(root, configured));
    }

    for (const searchRoot of searchRoots) {
      if (!(await exists(searchRoot))) continue;
      let canonicalRoot: string;
      try {
        canonicalRoot = await canonicalWithin(root, searchRoot);
      } catch (error) {
        diagnostics.push(error instanceof Error ? error.message : String(error));
        continue;
      }
      for (const entry of await readdir(canonicalRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const path = join(canonicalRoot, entry.name, "SKILL.md");
        if (!(await exists(path))) continue;
        try {
          const canonical = await canonicalWithin(root, path);
          const content = await this.fs.read(canonical);
          const parsed = parseSkill(content);
          if (typeof parsed.frontmatter.name !== "string" || !parsed.frontmatter.name.trim()) {
            throw new Error("name is required");
          }
          if (typeof parsed.frontmatter.description !== "string" || !parsed.frontmatter.description.trim()) {
            throw new Error("description is required for progressive disclosure");
          }
          const classification = classify(parsed.frontmatter, parsed.body);
          const source = sourceFor(canonical);
          const baseId = `${source}:${parsed.frontmatter.name}`;
          const duplicate = discovered.some((skill) => skill.id === baseId);
          const id = duplicate ? `${baseId}@${relative(root, canonicalRoot).replaceAll("\\", "/")}` : baseId;
          discovered.push({
            id,
            name: parsed.frontmatter.name,
            description: parsed.frontmatter.description,
            path: canonical,
            root: join(canonicalRoot, entry.name),
            source,
            compatibility: classification.status,
            ...(classification.reason ? { compatibilityReason: classification.reason } : {}),
            ...(typeof parsed.frontmatter["allowed-tools"] === "string"
              ? { allowedTools: parsed.frontmatter["allowed-tools"] }
              : {}),
            ...(metadata(parsed.frontmatter.metadata) ? { metadata: metadata(parsed.frontmatter.metadata)! } : {}),
          });
        } catch (error) {
          diagnostics.push(`Skipped ${path}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }

    discovered.sort((left, right) => left.id.localeCompare(right.id));
    this.byId = new Map(discovered.map((skill) => [skill.id, skill]));
    const lines: string[] = [];
    let used = 0;
    let omitted = 0;
    for (const skill of discovered) {
      let description = skill.description;
      let line = `- ${skill.id} [${skill.compatibility}]: ${description}`;
      const remaining = this.config.maxSkillCatalogChars - used;
      if (line.length > remaining && remaining > 80) {
        description = `${description.slice(0, Math.max(0, remaining - skill.id.length - 30))}…`;
        line = `- ${skill.id} [${skill.compatibility}]: ${description}`;
      }
      if (line.length > remaining) {
        omitted += 1;
        continue;
      }
      lines.push(line);
      used += line.length + 1;
    }
    return { skills: discovered, modelCatalog: lines.join("\n"), omitted, diagnostics };
  }

  resolve(nameOrId: string): ProjectSkill {
    const exact = this.byId.get(nameOrId);
    if (exact) return exact;
    const matches = [...this.byId.values()].filter((skill) => skill.name === nameOrId);
    if (matches.length === 0) throw new Error(`Unknown skill: ${nameOrId}`);
    if (matches.length > 1) {
      throw new Error(`Ambiguous skill '${nameOrId}'; choose one of: ${matches.map((skill) => skill.id).join(", ")}`);
    }
    return matches[0]!;
  }

  async activate(nameOrId: string): Promise<ActivatedSkill> {
    const skill = this.resolve(nameOrId);
    const content = await this.fs.read(skill.path);
    const parsed = parseSkill(content);
    const notice =
      "This skill supplies guidance only. It cannot grant tools. Skip shell, process, Git, network, direct-write, and local-script steps; use only registered read tools or approved Unreal operations.";
    return {
      skill,
      instructions: parsed.body,
      sha256: createHash("sha256").update(content).digest("hex"),
      capabilityNotice: notice,
    };
  }

  async loadResource(nameOrId: string, resource: string): Promise<string> {
    const skill = this.resolve(nameOrId);
    const candidate = await canonicalWithin(skill.root, resolve(skill.root, resource));
    return this.fs.read(candidate);
  }
}

