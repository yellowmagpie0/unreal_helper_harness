# Testing Strategy

The repository has three automated layers:

- Unit tests isolate parsers, policies, path validation, provider events, non-blocking usage telemetry, and persistence.
- Functional tests combine project discovery, instruction/skill loading, the agent loop, approvals, and fake HTTP/MCP services.
- End-to-end tests launch the packaged CLI. Model-driven tests use only a manually started local Qwen `llama.cpp` server; cloud behavior is tested with fakes.

Commands:

```bash
bun run test:unit
bun run test:functional
bun run test:e2e
bun run test:coverage
bun run build
bun run package:release
bun run capture:presentations
```

`bun run check` runs type checking plus all tests. CI installs native packages for all target OS/CPU combinations, runs unit and functional suites, runs packaged E2E tests, cross-compiles Linux ELF and Windows PE executables, checks the Linux binary, and publishes a SHA-256 manifest with release artifacts. A Windows job smoke-tests the Windows executable.

Tests requiring external services skip with an explicit reason unless their opt-in environment flag is set. `UNREAL_HELPER_LOCAL_LLM_E2E=1` enables local-model tests and `UNREAL_HELPER_REAL_UE_E2E=1` enables live Unreal MCP tests. Set `UNREAL_HELPER_REAL_UE_BLUEPRINT` to an exact Blueprint or containing `/Game/...` folder to exercise the read-only composite against the open Editor. Adding `UNREAL_HELPER_REAL_UE_PROJECT` runs the packaged local-Qwen routing regression as well. There is intentionally no live-cloud test flag.

The live Unreal test first audits every available approved nested toolset against the exact UE 5.8 manifest, then routes `SceneTools.get_current_level` through the same policy executor used by the application. When a Blueprint path is supplied, it also resolves and reads that Blueprint's structure through the production composite. Run it only with a disposable editor session or a safely saved project open; the exercised calls are read-only.

The exact model, checksum, server flags, and opt-in command are in [LOCAL_MODEL.md](LOCAL_MODEL.md). A passing local-model E2E run must contain an API-level structured `fs_read` call against an owner-approved source root outside the synthetic project; tool-shaped prose never satisfies the assertion. With live Unreal variables set, natural project-wide and specific Blueprint questions must call `unreal_list_blueprints` and `unreal_inspect_blueprint` respectively, without calling any `fs_*` tool.

## Unreal policy source audit

Point `UNREAL_ENGINE_ROOT` at the checkout's `Engine` directory (the directory that directly contains `Plugins`) and run:

```bash
UNREAL_ENGINE_ROOT=/absolute/path/to/UnrealEngine/Engine bun run audit:ue-policy
```

The audit extracts Epic MCP Python decorators and C++ `AICallable` declarations and compares exact nested identities with the compiled policy. Deliberately denied tools are reported as denied; unclassified source additions or missing approved entries fail the command.

## Release verification

```bash
bun install --frozen-lockfile --os='*' --cpu='*'
bun run package:release
cd dist
sha256sum -c SHA256SUMS-all.txt
./unreal-helper-linux-x64 --version
```

`dist/` is ignored by Git. Tagged `v*` builds attach both standalone binaries, the project license, third-party notices, and the checksum manifest to a GitHub release. The checksum manifest covers the legal files as well as the executables.

## Visual tutorial captures

The rich tutorials in `docs/presentations/` use screenshots generated from the production OpenTUI component with a deterministic generic demo backend. Regenerate them on a machine with `chromium-browser` installed:

```bash
bun run capture:presentations
```

The capture script renders OpenTUI color spans into browser-rasterized PNGs. Unit tests verify that all three audience/case-study HTML tutorials remain offline, link-complete, interactive, printable, accessible, substantial, and backed by seven reproducible screenshots with minimum dimensions.
