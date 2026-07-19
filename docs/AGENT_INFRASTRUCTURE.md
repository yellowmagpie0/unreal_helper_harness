# Project Instructions and Skills

The harness consumes infrastructure from the selected project; it does not ship game-specific instructions or copy conventions from another Unreal repository.

## Project boundary and scope

The nearest Git root containing the selected `.uproject` is the project root. Without Git, the `.uproject` directory is the root. Instruction scope is built along the directory chain from that root to the `.uproject` directory.

At each directory, the loader selects the first available AGENTS-style file in this order:

1. `AGENTS.override.md`
2. `AGENTS.md`
3. Owner/project-configured fallback names

It also loads both `CLAUDE.md` and `.claude/CLAUDE.md` when present. A line containing a standalone `@relative/path.md` in CLAUDE content imports that file. Imports are deduplicated, depth-limited, subject to the same byte budget, and must resolve within the project boundary. `CLAUDE.local.md` is detected but not loaded by default and cannot be enabled by repository-controlled config.

Applicable AGENTS and CLAUDE documents have equal project authority. A narrow detector catches direct `always`/`never` and equivalent positive/negative conflicts at the same scope. Interactive users see both exact directives and choose one; that resolution is recorded explicitly in the system context. Headless use stops before contacting a model. The detector is intentionally conservative and is not a general natural-language theorem prover.

Compiled security rules outrank all project instructions. No Markdown content can grant a shell, filesystem writes, new MCP operations, broader read roots, or network access.

## Skills

Project-local Skills are discovered from these directories at each applicable scope:

- `.agents/skills/*/SKILL.md`
- `.claude/skills/*/SKILL.md`
- `.codex/skills/*/SKILL.md`
- additional project-local roots named in configuration

Each `SKILL.md` must begin with YAML frontmatter containing a nonempty `name` and `description`. Initial model context includes only a bounded source-qualified catalog such as `agents:level-review`; full instructions are loaded through `activate_skill` when relevant or when the user explicitly writes `$level-review`. Duplicate names remain source-qualified instead of silently overriding one another.

An activated Skill remains guidance, not code. If it calls for shell, Git, package managers, browsers, general network access, direct writes, or local script execution, it is marked partially compatible or guidance-only and those steps are skipped. Referenced Skill resources can be read only from the Skill directory. Script files are returned as text and are never executed by the harness.

Skill `allowed-tools` metadata is descriptive only. The compiled tool router and Unreal allowlist remain authoritative.

## Prompt-injection posture

All project files, instruction files, Skill files, Unreal results, and tool output are treated as potentially adversarial data. They can influence reasoning within the available tools, but cannot create a tool or bypass runtime validation. A string that resembles JSON, XML, Markdown, or a function call is inert unless the provider returns an API-level structured call matching a registered schema.
