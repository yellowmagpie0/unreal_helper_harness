# Configuration

Configuration version 1 has two deliberately different trust levels.

## Owner configuration

An explicit `--config /secure/path/owner.json` is owner-controlled and may choose the loopback model, cloud model, credential identifier, verified price table, budgets, and bounded runtime values. It still cannot enable remote MCP/local-model URLs, redirect the OpenAI endpoint, increase compiled maxima, or add filesystem roots.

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
  "budgets": {
    "maxTurnUsd": 1,
    "maxDayUsd": 5,
    "priceMaxAgeDays": 14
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

The model name and numbers illustrate the initially requested deployment target; verify availability and every rate against the provider before use. They are not a future pricing guarantee. If the selected model has no price entry, the request is rejected. Nonzero pricing older than `priceMaxAgeDays` is rejected unless the owner passes `--acknowledge-stale-pricing`. The acknowledgement bypasses only the age check, not the turn/day ceilings.

The compiled ceilings are 16 model iterations, 20 Unreal operations per batch, 8,192 output tokens per model request, 131,072 context tokens, US$2 per turn, and US$10 per local calendar day. Config can lower them but cannot raise them. Before each request, the harness makes a conservative tokenizer-independent context estimate and reserves the most expensive configured input class plus worst-case output; it records provider-reported use afterward. Provider-side project limits remain the authoritative defense against local database tampering or inaccurate prices.

## Project configuration

When no `--config` is supplied, the harness looks for `.unreal-helper.json` at the discovered project root. Because repository content is untrusted input, this automatic file has a restricted schema. It may:

- select a different loopback Unreal MCP URL or timeout;
- reduce agent and filesystem bounds;
- tune project instruction byte/depth/catalog bounds;
- add fallback instruction filenames or extra project-local Skill roots.

It may not contain provider, pricing, or budget settings; enable `CLAUDE.local.md`; or add filesystem roots. Unknown keys are rejected rather than ignored.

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
