# Unreal Helper

`unreal-helper` is a standalone terminal agent for Unreal Engine content teams. It can inspect a selected project and invoke an explicitly approved subset of Epic Unreal MCP tools. It deliberately provides no model-facing shell, process, source-control, or direct filesystem-write capability.

The application discovers the agent infrastructure belonging to whichever project it is launched against: scoped `AGENTS.md`, `CLAUDE.md`, safe CLAUDE imports, and project Agent Skills. It has no built-in knowledge of a particular game and those files can never expand its compiled permissions.

## Capabilities

- Read, list, glob, and search bounded project text plus owner-approved source roots through a canonical-path read-only layer.
- Load generic project instructions and progressively disclose relevant Skills.
- List and inspect Blueprint assets from Unreal virtual `/Game/...` paths and query other approved Unreal Engine 5.8 MCP operations.
- Preview, approve, execute, and verify Unreal content changes in serial order.
- Use a loopback `llama.cpp` model for private/local testing or the OpenAI Responses API for production-quality reasoning and vision.
- Persist resumable conversations, approvals, provider usage, and optional cost estimates outside the project.

There is no shell tool, Git tool, general HTTP tool, filesystem write tool, or fallback that parses tool-looking prose. See [SECURITY.md](SECURITY.md) for the full boundary.

## Quick start

Use a release binary, or install dependencies and build one:

```bash
bun install --frozen-lockfile --os='*' --cpu='*'
bun run package:release
./dist/unreal-helper-linux-x64 --version
```

Start the loopback model described in [docs/LOCAL_MODEL.md](docs/LOCAL_MODEL.md), then validate the complete local setup:

```bash
./dist/unreal-helper-linux-x64 doctor /path/to/Game.uproject
./dist/unreal-helper-linux-x64 /path/to/Game.uproject
```

For a single non-interactive request:

```bash
./dist/unreal-helper-linux-x64 \
  --prompt "Which materials reference this texture?" \
  /path/to/Game.uproject
```

Cloud credentials are kept in the OS keychain:

```bash
./dist/unreal-helper-linux-x64 auth login
./dist/unreal-helper-linux-x64 --profile cloud /path/to/Game.uproject
```

Before enabling cloud use, an owner should supply an explicit config with an available model and configure provider-side project quotas or alerts. Harness cost estimates are informational and never block a request. Cloud requests send applicable project context and tool results to the configured provider. See [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Development

Requirements:

- Bun 1.2.20 or newer
- A local `llama.cpp` server for end-to-end model tests
- Unreal Engine 5.8 with Epic's experimental Model Context Protocol plugin for live Unreal tests

```bash
bun install --frozen-lockfile
bun run check
bun run start -- doctor
```

Documentation:

- [Rich visual tutorials](docs/presentations/index.html) for content collaborators, project engineers, and an end-to-end Blueprint debugging case study
- [User guide](docs/USAGE.md)
- [Configuration](docs/CONFIGURATION.md)
- [Project instructions and Skills](docs/AGENT_INFRASTRUCTURE.md)
- [Local Qwen setup](docs/LOCAL_MODEL.md)
- [Security model](SECURITY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Engineering backlog](TODO.md)
- [Testing and releases](docs/TESTING.md)
- [Recorded assumptions](docs/ASSUMPTIONS.md)

## License

The original material in this repository is available under the [MIT License](LICENSE), Copyright (c) 2026 yellowmagpie0. Third-party dependencies, Unreal Engine/Epic MCP, and separately obtained model weights remain under their respective terms; see [third-party notices](THIRD_PARTY_NOTICES.md).
