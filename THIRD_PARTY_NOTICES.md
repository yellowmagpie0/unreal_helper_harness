# Third-party notices

The MIT License in [LICENSE](LICENSE) applies to the original material in this repository. It does not relicense third-party software, Unreal Engine, Epic's Unreal MCP implementation, external language models, or other separately distributed components.

The pinned direct runtime dependencies currently declare these licenses:

| Dependency | Version | Declared license |
| --- | --- | --- |
| `@modelcontextprotocol/sdk` | 1.29.0 | MIT |
| `@napi-rs/keyring` and platform packages | 1.3.0 | MIT |
| `@opentui/core`, `@opentui/solid`, and platform packages | 0.4.5 | MIT |
| `commander` | 14.0.2 | MIT |
| `openai` | 6.48.0 | Apache-2.0 |
| `solid-js` | 1.9.12 | MIT |
| `yaml` | 2.9.0 | ISC |
| `zod` | 4.4.3 | MIT |

Transitive dependencies remain subject to their own license terms. Their package metadata and license files are installed by `bun install --frozen-lockfile` from the versions pinned in `bun.lock`.

Unreal Engine and Epic's experimental MCP/toolset implementation are not included in this repository. They remain subject to Epic's applicable license terms. Local or cloud model weights are also obtained separately and remain subject to their publishers' licenses.
