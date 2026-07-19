# Configuration

Configuration version 1 has two deliberately different trust levels.

## Owner configuration

An explicit `--config /secure/path/owner.json` is owner-controlled and may choose the loopback model, cloud model, credential identifier, optional price telemetry, absolute read-only source roots, and bounded runtime values. It still cannot enable remote MCP/local-model URLs, redirect the OpenAI endpoint, or increase compiled resource maxima.

Example:

```json
{
  "version": 1,
  "providers": {
    "local": {
      "baseUrl": "http://127.0.0.1:8080/v1",
      "model": "local-qwen"
    },
    "cloud": {
      "model": "gpt-5.6-terra"
    }
  },
  "filesystem": {
    "additionalReadRoots": [
      "/opt/UnrealEngine"
    ]
  },
  "pricing": {
    "asOf": "2026-07-18",
    "models": {
      "gpt-5.6-terra": {
        "inputPerMillion": 2.5,
        "cachedInputPerMillion": 0.25,
        "cacheWritePerMillion": 3.125,
        "outputPerMillion": 15
      }
    }
  }
}
```

The model name and numbers illustrate the initially requested deployment target; they are not a future availability or pricing guarantee. Pricing is optional telemetry for `/cost` and the local usage ledger. Missing or stale pricing never rejects, resizes, or otherwise changes a model request; an unknown model records a zero-dollar estimate. Configure spending limits, quotas, and alerts with the model provider or local inference service.

The compiled resource ceilings are 16 model iterations, 20 Unreal operations per batch, 8,192 output tokens per model request, and 131,072 context tokens. Config can lower them but cannot raise them. Before each request, the harness makes a conservative tokenizer-independent context estimate and selects an output allowance that fits. It records provider-reported use afterward without enforcing a monetary ceiling.

Each `filesystem.additionalReadRoots` entry must be an absolute existing path. The harness canonicalizes it, advertises it to the model as an owner-approved read-only root, and applies the same no-write, secret, binary, size, and symlink restrictions used for project files. For an Unreal source checkout, point at the checkout containing `Engine`, for example `/home/alice/UnrealEngine`.

## Project configuration

When no `--config` is supplied, the harness looks for `.unreal-helper.json` at the discovered project root. Because repository content is untrusted input, this automatic file has a restricted schema. It may:

- select a different loopback Unreal MCP URL or timeout;
- reduce agent and filesystem bounds;
- tune project instruction byte/depth/catalog bounds;
- add fallback instruction filenames or extra project-local Skill roots.

It may not contain provider or pricing settings; enable `CLAUDE.local.md`; or add filesystem roots. Unknown keys are rejected rather than ignored.

Example:

```json
{
  "version": 1,
  "mcp": {
    "url": "http://127.0.0.1:8000/mcp",
    "timeoutMs": 30000
  },
  "agent": {
    "maxIterations": 8,
    "maxOperationsPerBatch": 10
  },
  "infrastructure": {
    "instructionFallbackNames": ["PROJECT_GUIDANCE.md"],
    "additionalSkillRoots": ["AgentSkills"]
  }
}
```

All configured instruction and Skill paths are canonicalized and must remain within the project boundary.

## Provider rules

The local profile must use an OpenAI-compatible endpoint on `localhost`, `127.0.0.1`, or `::1`. The default is `http://127.0.0.1:8080/v1`, model alias `local-qwen`. It uses streamed Chat Completions with serial structured calls. MCP is also loopback-only.

The cloud profile is fixed to the official OpenAI API base URL and uses streamed Responses with strict function tools, serial calls, `store: false`, high reasoning effort, and encrypted reasoning replay. The selected cloud model must support the configured features. Screenshots returned by an approved MCP call are sent to the vision-capable cloud profile as bounded data URLs; the text-only local profile receives only a notice.

Store the cloud project key with:

```bash
unreal-helper auth login --config /secure/path/owner.json
unreal-helper auth status --config /secure/path/owner.json
unreal-helper auth logout --config /secure/path/owner.json
```

`OPENAI_API_KEY` is an in-memory environment fallback. The harness never writes a plaintext credential file.

## Resource limits

- File read: 2 MiB maximum file, 256 KiB maximum returned result.
- Search/glob: 200 results.
- Initial project instructions: 64 KiB.
- CLAUDE import depth: 8.
- Skill catalog supplied initially: 8,000 characters.
- MCP images: PNG/JPEG/WebP only; 4 images, 10 MiB each, 20 MiB total.

These are upper limits. Smaller values can be configured where the schema permits.
