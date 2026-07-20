# Security Model

`unreal-helper` is designed for trusted collaborators operating a game project, with strong prevention of accidental code/filesystem modification and explicit control over Unreal content mutation. It is not a sandbox against a malicious local administrator.

## Capability matrix

| Capability | Model access | Enforcement |
| --- | --- | --- |
| Read project/owner-approved source text | Yes | Canonical roots, size/result bounds, exclusions, secret redaction. |
| Read raw `.uasset`, `.umap`, binaries, keys, `.env` | No | Name/type and binary denial. Blueprint semantics are inspected separately through allowlisted live Editor APIs. |
| Write/delete/rename local files | No | No registered direct-write tool. |
| Shell/process/build/Git | No | No registered tool or subprocess bridge. |
| General web/network | No | Only configured provider transport and loopback MCP transport exist. |
| Read/ephemeral Unreal operations | Allowlisted | Exact nested `toolset.tool` identity and runtime catalog validation. |
| Unreal content mutation | Allowlisted + approval | Full preview, explicit `yes`, serial execution, readback verification. |
| Destructive Unreal operation | Allowlisted + typed approval | Exact `DELETE` phrase. |
| Raw Unreal Python | Allowlisted + typed approval | Exact `RUN PYTHON`, one-operation isolated batch. |
| Slate screenshots/observation | Selected calls only | Bounded images; Slate click/type/input operations are denied. |
| MCP filesystem helpers | No | Epic AssetTools `read_file`/`write_file` are absent from the allowlist. |

The outer Epic `call_tool` mechanism is never a wildcard. The harness validates the nested toolset and operation against a compiled Unreal Engine 5.8 manifest. Unknown or missing catalog entries fail closed. Read calls cannot be smuggled through the mutation route or vice versa.

`/Game/...` identifiers belong to Unreal's virtual content namespace and are rejected by filesystem tool validation. The dedicated Blueprint listing and inspection tools do not decode package files or bypass policy: they compose only individually allowlisted reads, bound lists and graph output, and never request mutation approval. Filesystem search results are not evidence that a virtual asset exists or is absent.

## Filesystem boundary

The discovered project root is always readable. An explicit owner config may add absolute read-only roots such as an Unreal Engine source checkout. Absolute and relative paths resolve to canonical realpaths; relative paths use the project root, and parent traversal or symlink escapes outside every approved root are denied. `.git`, `Binaries`, `Intermediate`, `DerivedDataCache`, `node_modules`, and `.cache` are excluded. Common credentials and private-key formats, Unreal binary assets, and binary-looking text are denied. Returned text is bounded and common credential patterns are redacted.

Repository-controlled config cannot add read roots. Owner-approved roots are canonicalized and explicitly listed in model context; they do not change the absence of filesystem write tools. The harness itself writes only per-user application state outside the project. Unreal Editor may write project content after an approved operation.

## Configuration and instruction trust

An explicit `--config` file is an owner trust decision. An automatically discovered `.unreal-helper.json` is repository-controlled and cannot change providers, pricing telemetry, private instruction opt-in, or filesystem roots. All project instructions and Skills are untrusted prompt context and cannot expand registered capabilities.

The local model and Unreal MCP endpoints must be loopback. The cloud API base is fixed to the official OpenAI endpoint. Switching to cloud means applicable project instructions, prompts, selected project text, and Unreal tool results may be transmitted to OpenAI. `store: false` is requested, but provider account and retention policies remain an owner responsibility.

## Approvals and auditing

Mutation approval shows exact operation arguments; Python source is shown in full. Approval decisions, phrase matching, operation JSON, prompts, responses, provider replay state, and usage are recorded in a per-user SQLite database outside the repository. This is useful for audit and resume, but it may contain confidential project information. OS account permissions and disk protection must protect it.

The local usage/cost ledger is informational only. Missing or stale pricing never blocks or resizes a request, and the ledger can be modified or deleted by a local administrator. Use provider-side project limits, alerts, and local inference controls for spending control.

## High-risk boundary

Raw Python is the intentional escape hatch for content operations not represented by a narrower approved Unreal tool. Once the user types `RUN PYTHON`, code runs inside the Editor and may invoke registered Unreal facilities in ways the harness cannot individually classify or verify. Approve it only after reviewing every line and with source control or content backups available.

An approved asset import may read the source file named in its visible arguments through Unreal. Do not approve imports from sensitive paths. A compromised loopback MCP server can lie about results or operation effects; use only Epic's expected plugin in a trusted Editor process.

## Out of scope

- Malicious OS administrators, debugger/injection attacks, replaced binaries, compromised model runtimes, or a compromised Unreal Editor/plugin.
- Semantic correctness of model-authored content or Python.
- Undoing an approved Unreal operation.
- Guaranteed secret detection in arbitrary natural-language or encoded data.
- Provider-side availability, billing accuracy, or retention.

Report suspected vulnerabilities privately to the repository owner. Include the version, platform, affected boundary, and a minimal reproduction; do not include project secrets.
