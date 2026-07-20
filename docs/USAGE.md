# User Guide

For a visual, presentation-style walkthrough with real interface captures, open the [designer and artist tutorial](presentations/user-tutorial.html).

## Selecting a project

Pass either one `.uproject` file or a directory containing exactly one project within four directory levels:

```bash
unreal-helper /work/MyGame/MyGame.uproject
unreal-helper /work/MyGame
```

When several `.uproject` files are found, the harness stops and prints the candidates instead of guessing. The nearest containing Git root is the readable project boundary; without Git, the `.uproject` directory is the boundary.

To let the agent inspect an Unreal Engine source checkout outside that boundary, use an explicit owner config:

```json
{
  "version": 1,
  "filesystem": {
    "additionalReadRoots": ["/home/alice/UnrealEngine"]
  }
}
```

Launch with `--config /secure/path/owner.json`. The path must be absolute and contain the checkout's `Engine` directory. It is supplied to the model as an available read-only root; project-controlled `.unreal-helper.json` files cannot add roots.

## Asking about Unreal assets

Content Browser paths such as `/Game/LevelPrototyping/Interactable/JumpPad` are Unreal virtual paths, not local filesystem paths. Ask about them using the path shown in the Content Browser:

```text
Tell me more about Game/LevelPrototyping/Interactable/JumpPad blueprint
```

For a Blueprint, the harness uses its dedicated read-only Unreal inspector. The path may identify the Blueprint asset itself (for example, `/Game/Interactables/BP_Door`) or a containing folder with one unambiguous `BP_*` asset. The inspector resolves the asset in the live Editor and returns its parent class, variables, implemented functions and events, and bounded graph DSL. If several Blueprints match, it reports the candidates instead of guessing.

For a project-wide question such as “tell me more about the Blueprints in this project,” the harness uses `unreal_list_blueprints` with `/Game`. This returns a bounded list of Blueprint-family asset paths—including interfaces, animation Blueprints, UI Blueprints, and other Blueprint-derived asset types—from the live asset registry. You can then ask it to inspect one of those paths in detail.

Filesystem tools cannot decode `.uasset` or `.umap` files and reject virtual paths such as `/Game` before touching the filesystem. The on-disk equivalent of `/Game/Foo/BP_Bar` is normally `Content/Foo/BP_Bar.uasset`, but that mapping is useful only for locating the binary file; asset discovery and semantic inspection still go through Unreal MCP. Keep the correct project open in Unreal Editor while asking content questions.

## Interactive terminal

The full-screen interface streams the assistant response and displays structured tool calls. Enter inserts a newline and Ctrl+S submits the prompt. Ctrl+Enter also submits when the terminal reports modified Enter keys through an enhanced keyboard protocol; some terminals, including Konsole versions affected by its modified-Enter bug, send the same bytes for Ctrl+Enter and Enter. Ctrl+C cancels an active turn; press it while idle to quit.

Commands:

| Command | Effect |
| --- | --- |
| `/new` | Start a new session for the selected project and profile. |
| `/resume` | List saved sessions. `/resume ID` restores one. |
| `/model local` | Switch to the configured loopback model in a new harness session. |
| `/model cloud` | Switch to the configured cloud model in a new harness session. |
| `/tools` | Show the small model-facing tool surface. |
| `/instructions` | Show loaded instruction files and content hashes. |
| `/skills` | Show discovered, source-qualified Skills and compatibility. |
| `/cost` | Show informational cost estimates recorded for this turn and day. These never enforce a limit. |
| `/clear` | Clear only the visible transcript. |
| `/quit` | Exit. |

## Approving Unreal changes

Read-only and ephemeral Unreal queries execute without approval. A content mutation opens an approval panel containing the model's summary and the full structured operations. Each ordinary mutation includes a read-only verification operation and executes serially; execution stops at the first failure.

- Type `yes` for an ordinary mutation.
- Type `DELETE` exactly for a destructive operation.
- Type `RUN PYTHON` exactly for a raw Python operation.
- Any other response denies the batch.

Read the actual operation JSON, not only the summary. Raw Python is deliberately isolated into a one-operation batch, but it is still powerful code running inside Unreal Editor.

## Headless mode

Use `--prompt` for automation or terminals that cannot render the full-screen interface:

```bash
unreal-helper --prompt "Summarize the current level" /work/MyGame/MyGame.uproject
```

`--json` emits one versioned result with the session ID, answer, usage, iteration count, and structured calls:

```bash
unreal-helper --prompt "Find the definition of ItemRow" --json /work/MyGame/MyGame.uproject
```

Headless mode cannot resolve conflicting equal-authority project instructions, and an operation needing approval requires an interactive stdin. It fails closed in unattended use.

## Diagnostics

```bash
unreal-helper doctor /work/MyGame/MyGame.uproject
```

The doctor checks project instruction/Skill discovery, llama.cpp health and tool-template declarations, an actual model-generated structured probe, the Unreal MCP outer protocol, and the live nested catalog against the compiled allowlist. A failed optional service still makes the command exit nonzero so deployment scripts cannot overlook it.

## Sessions and local data

Sessions are scoped to the exact `.uproject` path and provider profile. They cannot be resumed under a different project or profile. Prompts, answers, provider replay state, approval records, operation JSON, token usage, and costs are stored in a per-user SQLite database:

- Linux: `$XDG_STATE_HOME/unreal-helper/sessions.db`, or `~/.local/state/unreal-helper/sessions.db`.
- Windows: `%LOCALAPPDATA%\UnrealHelper\sessions.db`.

Treat that database as project-confidential. Deleting it removes local history and local usage/cost telemetry; it does not undo Unreal changes or provider usage. Provider-side quotas and model controls, rather than this database, control spending.
