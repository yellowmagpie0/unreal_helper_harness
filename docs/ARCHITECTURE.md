# Architecture

## Trust boundary

The model can request only registered structured tools. Every request passes through schema validation, canonical path validation, a compiled Unreal policy, resource checks, and approval checks. Prompts, project files, instruction files, skills, and MCP results are data; printing tool-shaped text never invokes a tool.

```text
CLI/TUI -> controller -> bounded serial agent loop -> provider adapter
                           |                         |
                           v                         v
                      tool router <---------- structured calls only
                       /   |   \
                      v    v    v
              read-only FS Skills Unreal policy -> approval -> Epic MCP
```

## Modules

- `config`: versioned owner configuration, restricted repository configuration, and immutable maxima.
- `instructions`: project-root discovery, scoped instruction loading, imports, conflicts, and Agent Skills.
- `fs`: canonicalized, bounded, redacted read-only operations.
- `mcp`: Streamable HTTP/SSE client and normalized Unreal content results.
- `policy`: exact tool catalog, risk classification, previews, and typed confirmations.
- `providers`: local Chat Completions and cloud Responses adapters normalized into one event stream.
- `agent`: bounded serial tool loop, plus policy-controlled Blueprint listing and inspection composites for reliable `/Game/...` routing; textual imitations of calls remain inert.
- `session`, `usage`, and `credentials`: SQLite audit/session state, non-blocking usage telemetry, and OS keychain access.
- `tui`: transcript, prompt, status, tool cards, and approval dialogs.

## Provider boundary

The local adapter targets a loopback OpenAI-compatible Chat Completions server and accepts only API-level `tool_calls`. The cloud adapter targets the official OpenAI Responses endpoint, disables provider storage, uses strict serial function tools, and preserves response output—including encrypted reasoning material—for stateless session replay. Both normalize streaming, calls, usage, and tool outputs into the same loop.

The loop performs one model request at a time. It validates and executes returned calls serially, submits structured results, and continues up to the configured iteration ceiling. A tokenizer-independent UTF-8 byte upper estimate includes instructions, conversation state, tool schemas, and provider framing before choosing an output allowance. Local text that merely resembles a call is retained as text and never parsed as authority. Provider-reported usage and optional cost estimates are recorded after each call but never authorize, resize, or block a request.

The selected project root is always readable. An explicit owner configuration may add absolute read-only roots, such as an Unreal Engine source checkout. Those canonical roots are listed in the system prompt so the model knows where it may inspect engine code. Automatically loaded project configuration cannot add roots, and all roots retain the same secret, binary, size, symlink, and no-write protections.

Unreal virtual paths are a separate namespace from the filesystem, and filesystem tool validation rejects `/Game` inputs. Project-wide discovery routes to `unreal_list_blueprints`, which performs a bounded Blueprint-class asset-registry query. A specific Blueprint question routes to `unreal_inspect_blueprint`, which accepts an exact asset or containing folder and composes allowlisted `AssetTools` and `BlueprintTools` reads. It resolves the asset, constructs Epic's reference objects, filters inherited unimplemented members, and bounds graph count and DSL size before returning evidence to the model. Every nested call still passes independently through the same compiled policy executor. The generic `unreal_query` remains available for advanced reads that need an exact nested operation.

## Unreal policy compilation

Epic's MCP exposes generic outer calls which dispatch into many nested toolsets. The application converts that dynamic surface into an exact, compiled list of allowed `toolset.tool` identities and risk classes. A source-audit tool extracts decorated Python and `AICallable` C++ functions from an Unreal Engine 5.8 checkout; tests compare the source and runtime catalogs to the manifest. Catalog drift is a deployment failure, not an implicit permission grant.

Mutation operations require an explicit preview. Non-Python mutations require read-only verification. Batches are sequential, stop on error, and never roll back automatically.

## Instruction hierarchy

1. Compiled harness security, tool, and resource rules.
2. Applicable project instruction files.
3. Activated skill instructions.
4. Model suggestions.

No lower layer can expand the capabilities of a higher layer.

## Persistent state

The controller writes session events, provider replay state, approval audit records, and usage to SQLite in the user's application-state directory. Credentials use the OS keychain, with `OPENAI_API_KEY` as a process-only fallback. No state or credential is written into the selected Unreal project.
