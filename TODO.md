# Engineering TODO

This backlog records consequential findings from the systems-architecture review performed on 2026-07-18. It is ordered by release risk rather than implementation difficulty.

The installed Unreal Engine 5.8 source audit passed at the time of review with 300 allowed and 10 explicitly denied identities. The items below concern enforcement gaps, failure semantics, and production hardening that are not disproved by that successful audit or by the existing automated test suite.

## P0 — Complete before collaborator-facing mutations

### [ ] Prevent programmatic scripts from tunneling around the Unreal policy

`ProgrammaticToolset.execute_tool_script` is currently classified as one `raw_python` operation in [the manifest](src/policy/manifest.ts), but Epic's script environment can internally call any registered Unreal tool. That includes operations which this harness explicitly denies, such as `AssetTools.write_file` and Slate input operations. A single `RUN PYTHON` approval can therefore bypass nested risk classification, the `DELETE` phrase, per-operation verification, and the no-project-file-write boundary.

Implementation direction:

- Prefer removing `execute_tool_script` from the collaborator build and policy.
- If orchestration must remain, implement an Editor-side restricted executor whose nested calls are admitted by the same exact manifest and argument validation as top-level calls.
- Do not rely on parsing Python source to recover authority; enforce policy at the nested dispatch point.
- Consider a separately packaged, owner-only capability profile if unrestricted programmatic execution remains necessary for engineers.

Acceptance criteria:

- A script cannot invoke any identity in `UE_5_8_DENIED`.
- A script cannot write `.py`, `.md`, `.json`, or other local project text through `AssetTools.write_file`.
- Destructive nested calls cannot execute without the same destructive policy and confirmation used by direct calls.
- Automated tests cover denied filesystem, denied Slate, destructive, mutate, and read nested operations.
- A disposable live-Editor test confirms enforcement at the actual programmatic dispatch boundary.

### [ ] Replace syntactic readback with operation-specific postconditions

[The executor](src/policy/executor.ts) currently accepts any allowlisted read operation as verification and treats a non-error MCP response as success. It does not prove that the read targets the mutated resource or that the requested state was achieved.

Implementation direction:

- Add policy-defined verifier construction or typed postcondition schemas for every mutable identity.
- Bind verification arguments to the same actor, asset, graph, node, or property targeted by the mutation.
- Compare normalized returned state with an explicit expected value.
- Treat an absent, malformed, unrelated, or inconclusive result as verification failure.
- Show the expected postcondition in the approval preview.

Acceptance criteria:

- An unrelated read cannot satisfy verification.
- Representative actor, asset, Blueprint, material, table, PCG, UMG, and destructive workflows have positive and negative verification tests.
- Tests cover a mutation that reports success while leaving the requested state unchanged.
- Documentation no longer uses “verified” for operations that only produced a successful read response.

### [ ] Journal mutation execution and report partial outcomes truthfully

If a mutation succeeds and verification fails, the current result can report `completed: 0` because it records an operation only after verification. Approval records persist proposed operations but not normalized execution attempts or verification outcomes. A crash or later provider failure can therefore leave changed content without an authoritative recovery record.

Implementation direction:

- Introduce durable operation/batch records in [the session store](src/session/store.ts).
- Record state transitions such as `approved`, `started`, `call_succeeded`, `verification_succeeded`, `failed`, and `outcome_unknown`.
- Persist each transition before beginning the next irreversible step.
- Track `attempted`, `mutated`, and `verified` counts separately.
- Store bounded result/error details and stable digests instead of relying on opaque provider replay state.
- Surface partial success prominently in the TUI and headless JSON result.

Acceptance criteria:

- A successful call followed by failed verification is reported as mutated but unverified, never as untouched.
- Restart/crash simulations leave enough durable state to determine the last known outcome.
- Resuming a session does not silently retry an operation with an unknown outcome.
- Batch tests cover failure before the call, during the call, after the call, during verification, and between consecutive operations.

## P1 — Complete before general cloud/production rollout

### [ ] Enforce live Unreal catalog and schema compatibility before calls

Runtime catalog inspection currently lives in `doctor` and opt-in tests, while normal harness creation proceeds without it. The catalog audit also compares identities but not argument schemas or an Engine/plugin version fingerprint.

Implementation direction:

- Lazily validate the outer MCP surface and nested catalog before the first Unreal operation, so code-only sessions can still start without an Editor.
- Compare reviewed tool identities plus canonicalized input-schema fingerprints.
- Include the Unreal Engine/plugin compatibility version in the fingerprint where available.
- Cache the successful audit for the life of that MCP connection and invalidate it after reconnect.
- Fail every Unreal route closed on unknown, missing, or changed reviewed entries.

Acceptance criteria:

- Direct application use—not only `doctor`—refuses catalog drift.
- Tests cover unknown tools, missing tools, changed schemas, malformed descriptions, a missing outer `call_tool`, and reconnect invalidation.
- [The security model](SECURITY.md) accurately describes what runtime validation enforces.

### [ ] Make context accounting image-aware

The cloud adapter stores base64 image data in provider input, while the conservative estimator counts each encoded byte as a token. A 125,277-byte PNG from this repository produces an estimate of 167,363 tokens before instructions or tool schemas, exceeding the maximum configurable 131,072-token context. Typical Editor screenshots therefore fail the context gate before reaching the cloud model.

Implementation direction:

- Keep encoded transport-byte limits separate from model-context estimates.
- Parse supported image dimensions and estimate provider image tokens conservatively by dimensions and requested detail.
- Reject malformed image data before it reaches the provider.
- Preserve conservative text and framing estimates.

Acceptance criteria:

- A representative 1080p Editor screenshot passes under a correctly sized cloud context.
- Oversized dimensions, excessive image counts, malformed base64, unsupported MIME types, and transport-byte excesses fail before provider contact.
- Provider-adapter and full-loop tests cover text-only, one-image, and multi-image tool results.

### [ ] Add session compatibility fingerprints and migration rules

Local replay currently restores the old message list wholesale and ignores newly compiled system instructions. Resume checks only the exact `.uproject` path and broad provider profile, not the model, project-instruction snapshot, tool schema, policy, or application version.

Implementation direction:

- Persist a session fingerprint containing at least the system-prompt hash, instruction-document hashes, Skill catalog hash, provider kind, model, tool-schema hash, policy version, and application version.
- Refuse incompatible resume by default.
- Offer an explicit “fork with transcript” path that starts with current instructions instead of replaying stale system state.
- Define migration behavior for cloud replay state and encrypted reasoning material when the model changes.

Acceptance criteria:

- Changing AGENTS/CLAUDE instructions prevents stale local-system-prompt replay.
- Changing model, policy, or registered tools produces a clear compatibility failure or explicit fork.
- Compatible sessions still resume with provider-native replay.
- Tests restart the harness between session creation and resume rather than exercising only same-process replay.

### [ ] Bound all MCP text and structured results

[The tool router](src/agent/router.ts) limits recognized images but does not bound other arrays, objects, text content, nesting depth, or serialized output size. Large asset listings and graph dumps can exhaust memory before the next context check.

Implementation direction:

- Add configurable per-call text bytes, structured-result bytes, item count, and nesting-depth ceilings.
- Serialize through a bounded walker rather than building an unbounded intermediate JSON string.
- Return explicit truncation metadata and continuation guidance.
- Prefer pagination for toolsets which support it.
- Apply bounds before provider state, audit state, or TUI rendering receives the result.

Acceptance criteria:

- Oversized MCP text, structured arrays, deeply nested objects, and unrecognized resource payloads remain within deterministic memory/output limits.
- Truncation is visible to the model and user.
- Tests cover limits both before and after image extraction.

### [ ] Make filesystem search complete within explicit scan limits

`fs_search` currently calls `glob("**/*")`, whose `maxSearchMatches` limit stops candidate discovery after the first bounded set of paths. The tool therefore searches only those early paths rather than returning up to the configured number of matches across the project, and it does not report incomplete coverage.

Implementation direction:

- Separate limits for visited entries, scanned files, scanned bytes, elapsed time, and returned matches.
- Continue traversal until a scan limit or result limit is reached.
- Return `truncated`, scan counters, and a continuation cursor or narrower-search recommendation.
- Make traversal order deterministic.

Acceptance criteria:

- A match beyond the first 200 filesystem entries is discoverable when scan limits permit it.
- Directories do not consume the returned-match budget.
- Every incomplete search reports that it was incomplete.
- Large-project functional tests cover deterministic traversal and continuation.

## P2 — Production hardening

### [ ] Support Git worktrees and submodules during project-root discovery

[Project discovery](src/app/project.ts) recognizes `.git` only when it is a directory. Worktrees and many submodules use a `.git` file, causing the boundary to fall back to the `.uproject` directory and omitting repository-level instructions and Skills.

Acceptance criteria:

- `.git` files and directories both identify a repository boundary.
- Worktree and submodule fixtures load the correct root-level AGENTS, CLAUDE, and Skills.
- Malformed `.git` markers fail predictably without widening the boundary.

### [ ] Give the harness explicit asynchronous ownership of MCP resources

The MCP client is currently local to harness construction, while `close()` closes only SQLite. Profile switches after Unreal use can leak Streamable HTTP/SSE transports.

Acceptance criteria:

- The harness retains and asynchronously closes the MCP client.
- Normal quit, cancellation, startup failure, profile switching, and repeated reconnects release every transport.
- Lifecycle tests assert connection/transport closure.

### [ ] Make local budget reservation atomic across processes

The local budget manager reads aggregate spend, computes allowance, contacts the provider, and records actual use later. Concurrent harness processes can reserve against the same remaining daily budget.

Implementation direction:

- Add durable reservations with SQLite transactions and expiry/reconciliation.
- Use a uniqueness/idempotency key for provider requests where possible.
- Preserve provider-side project quotas as the authoritative ceiling.

Acceptance criteria:

- Concurrent reservation tests cannot collectively reserve beyond the configured local ceiling.
- Failed/cancelled requests release or reconcile reservations safely.
- Actual usage replaces rather than double-counts its reservation.

### [ ] Serialize public harness turns internally

The TUI prevents overlapping submissions, but `UnrealHelperHarness.ask()` itself has no mutex. Concurrent programmatic callers can interleave provider messages, change the active budget turn ID, and contend for approvals.

Acceptance criteria:

- The harness serializes turns or explicitly rejects a second concurrent turn.
- Cancellation cannot release another turn's approval or budget state.
- Concurrency tests cover two reads, two mutations, and cancellation during approval.

### [ ] Harden state-file confidentiality

Session state may contain project prompts, MCP results, operation arguments, and provider replay material. Creation currently relies on ambient directory permissions and `umask`.

Acceptance criteria:

- POSIX application-state directories are created with owner-only permissions and database/WAL files are not group/world readable.
- Windows relies on a verified per-user ACL location and documents the assumption.
- Startup detects and warns about unexpectedly permissive existing state paths.

## Recommended implementation order

1. Disable programmatic execution in the collaborator policy.
2. Add the durable execution journal and correct partial-outcome semantics.
3. Introduce operation-specific postcondition verification.
4. Gate Unreal calls on runtime catalog/schema compatibility.
5. Fix image-aware context accounting and bound all MCP results.
6. Add session fingerprints and safe fork behavior.
7. Correct filesystem search and project-root discovery.
8. Finish lifecycle, concurrency, budget, and filesystem-permission hardening.

Each completed item should include unit tests for validation and failure semantics, functional tests across the affected components, and a packaged local-model end-to-end test when model behavior is involved. Live Unreal tests must remain opt-in and use a disposable or safely saved Editor session.
