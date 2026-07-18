# Testing Strategy

The repository has three automated layers:

- Unit tests isolate parsers, policies, path validation, provider events, budgets, and persistence.
- Functional tests combine project discovery, instruction/skill loading, the agent loop, approvals, and fake HTTP/MCP services.
- End-to-end tests launch the packaged CLI. Model-driven tests use only a manually started local Qwen `llama.cpp` server; cloud behavior is tested with fakes.

Commands:

```bash
bun run test:unit
bun run test:functional
bun run test:e2e
bun run test:coverage
bun run build
```

Tests requiring external services skip with an explicit reason unless their opt-in environment flag is set. `UNREAL_HELPER_LOCAL_LLM_E2E=1` enables local-model tests and `UNREAL_HELPER_REAL_UE_E2E=1` enables live Unreal MCP tests. There is intentionally no live-cloud test flag.

The live Unreal test first audits every available approved nested toolset against the exact UE 5.8 manifest, then routes `SceneTools.get_current_level` through the same policy executor used by the application. Run it only with a disposable editor session or a safely saved project open; the exercised call is read-only.

The exact model, checksum, server flags, and opt-in command are in [LOCAL_MODEL.md](LOCAL_MODEL.md). A passing local-model E2E run must contain an API-level structured `fs_read` call; tool-shaped prose never satisfies the assertion.
