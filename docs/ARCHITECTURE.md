# Architecture

## Trust boundary

The model can request only registered structured tools. Every request passes through schema validation, canonical path validation, a compiled Unreal policy, budget checks, and approval checks. Prompts, project files, instruction files, skills, and MCP results are data; printing tool-shaped text never invokes a tool.

```text
TUI -> Agent loop -> Provider adapter
          |              |
          v              v
     Tool router <--- structured calls only
       |      |
       v      v
 read-only FS  Unreal policy -> approval -> Epic MCP
```

## Modules

- `config`: versioned user/project configuration and immutable maxima.
- `instructions`: project-root discovery, scoped instruction loading, imports, conflicts, and Agent Skills.
- `fs`: canonicalized, bounded, redacted read-only operations.
- `mcp`: Streamable HTTP/SSE client and normalized Unreal content results.
- `policy`: exact tool catalog, risk classification, previews, and typed confirmations.
- `providers`: local Chat Completions and cloud Responses adapters normalized into one event stream.
- `agent`: bounded serial tool loop; textual imitations of calls remain inert.
- `session`, `usage`, and `credentials`: SQLite audit/session state, cost enforcement, and OS keychain access.
- `tui`: transcript, prompt, status, tool cards, and approval dialogs.

## Instruction hierarchy

1. Compiled harness security, tool, and budget rules.
2. Applicable project instruction files.
3. Activated skill instructions.
4. Model suggestions.

No lower layer can expand the capabilities of a higher layer.

