# Assumptions and Deliberate Limits

This file records implementation assumptions made without interrupting the user for clarification.

1. The product name and executable are `unreal-helper` until branding is supplied.
2. The selected `.uproject` and its nearest containing Git root define the project boundary. If no Git root exists, the `.uproject` directory is the boundary.
3. Project infrastructure is generic. No behavior, fixture, default, or policy is derived from Uesaurug or another particular game.
4. Only project-local instruction files and skills are discovered automatically. Personal and machine-global skills are excluded so collaborators receive a reproducible project-owned configuration.
5. `AGENTS.md` and `CLAUDE.md` have equal project authority. When the harness identifies a direct conflict, the affected operation stops for user resolution.
6. Skills are guidance-only when they request unavailable capabilities. They never grant tools. Bundled scripts are readable references and are never executed as local processes.
7. `CLAUDE.local.md` is detected but disabled by default because local memory commonly contains machine-specific paths or secrets.
8. Local Qwen is the only model used by automated end-to-end tests. Cloud-provider tests use deterministic HTTP fakes and never spend API credit.
9. The application targets Epic Unreal Engine 5.8's experimental MCP implementation. A changed tool catalog fails closed until an owner updates the compiled policy manifest.
10. Collaborators are not assumed to be malicious local administrators. OS-level tampering with binaries or local usage databases is outside the threat model; provider-side quotas remain authoritative.
11. Raw Epic programmatic Python is intentionally available only behind typed high-risk confirmation. It weakens per-tool isolation because a script can invoke registered Unreal tools internally.
12. The harness may write its own per-user application state and may ask Unreal Editor to save approved content. It never directly writes project files.
13. The local compatibility model is general Qwen2.5-7B-Instruct Q4_K_M. Qwen2.5-Coder-7B-Instruct Q4_K_M was evaluated first but repeatedly returned Markdown or XML-like tool prose instead of API `tool_calls`; accepting or parsing that prose would violate the structured-call security boundary.
14. A repository's automatic `.unreal-helper.json` is untrusted. It may describe project-local infrastructure and a loopback MCP endpoint, but provider selection, optional price telemetry, private local instructions, and any broader filesystem scope require owner-controlled code or explicit configuration.
15. The initial cloud model name and price entry are deployment placeholders matching the requested intended model family, not a claim that a given account can use that model or that its price will remain current. Cost estimates are informational; provider-side quotas and model controls are the spending authority.
16. Session/audit state is allowed outside the project and may contain confidential prompts, operation arguments, and provider replay data. Collaborators' OS accounts and disks are assumed to protect it.
17. Unreal changes have no automatic rollback. Source control, content backups, and the Editor's own transaction behavior are the recovery mechanisms for an approved operation.
18. Tutorial screenshots use deterministic, fictional project data rendered by the production OpenTUI component. This keeps documentation reproducible and prevents a real project's content or paths from being published.
19. The Blueprint debugging tutorial presents one illustrative, deterministic agent trace. A production model may choose a different valid sequence of read operations; tool schemas, policy admission, approval requirements, and project-context selection remain deterministic harness behavior.
20. The MIT copyright holder is identified as `yellowmagpie0`, matching both the configured Git author and the owner of the configured GitHub repository, because no separate legal name or organization was supplied.
