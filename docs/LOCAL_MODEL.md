# Local Qwen Test Model

The supported local test profile is `bartowski/Qwen2.5-7B-Instruct-GGUF`, file `Qwen2.5-7B-Instruct-Q4_K_M.gguf`. It fits comfortably on an 11 GB GTX 1080 Ti and, unlike the Coder 7B build tested during implementation, emits llama.cpp's structured OpenAI-compatible `tool_calls` reliably.

Download the pinned artifact outside any Unreal project:

```bash
curl -fL --continue-at - \
  --output Qwen2.5-7B-Instruct-Q4_K_M.gguf \
  https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf
sha256sum Qwen2.5-7B-Instruct-Q4_K_M.gguf
```

Expected SHA-256:

```text
65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423
```

Start a recent Vulkan-enabled llama.cpp server:

```bash
llama-server \
  --model /absolute/path/Qwen2.5-7B-Instruct-Q4_K_M.gguf \
  --gpu-layers 99 \
  --host 127.0.0.1 \
  --port 8080 \
  --ctx-size 8192 \
  --jinja \
  --flash-attn on \
  --alias local-qwen \
  --no-webui
```

The server must remain loopback-only. Do not enable llama.cpp built-in filesystem, shell, or agent tools; the harness supplies its own smaller policy-controlled tool set.

For a server started with `--ctx-size 8192`, set `agent.maxContextTokens` to `8192` in an owner config or the restricted project config. The harness uses a deliberately conservative byte-based upper estimate, so projects with large instruction catalogs may need a larger llama.cpp context or smaller instruction/catalog bounds.

Validate the setup with:

```bash
unreal-helper doctor /path/to/Game.uproject
```

For the opt-in packaged end-to-end test on port 18080:

```bash
UNREAL_HELPER_LOCAL_LLM_E2E=1 \
UNREAL_HELPER_LOCAL_BASE_URL=http://127.0.0.1:18080/v1 \
bun run test:e2e
```

The test creates a generic temporary Unreal project, places an unpredictable evidence token in a text file, launches the packaged CLI, and requires Qwen to issue a structured `fs_read` call before reproducing that token. No cloud model is used.
