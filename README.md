# Unreal Helper

`unreal-helper` is a standalone terminal agent for Unreal Engine content teams. It can inspect a selected project and invoke an explicitly approved subset of Epic Unreal MCP tools. It deliberately provides no model-facing shell, process, source-control, or direct filesystem-write capability.

The application understands project-local `AGENTS.md`, `CLAUDE.md`, and Agent Skills without allowing those files to expand its compiled permissions.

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

See [docs/LOCAL_MODEL.md](docs/LOCAL_MODEL.md), [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/TESTING.md](docs/TESTING.md).
