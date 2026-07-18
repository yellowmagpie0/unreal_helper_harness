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
