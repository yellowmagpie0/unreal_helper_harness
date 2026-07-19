import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/solid";
import { ApprovalCoordinator } from "../../src/app/approvals.ts";
import { ModelEventBus } from "../../src/app/events.ts";
import { HarnessTui } from "../../src/tui/App.tsx";
import type { TuiBackend } from "../../src/tui/types.ts";

function backend(): TuiBackend {
  return {
    profile: "local",
    projectFile: "/project/Example.uproject",
    instructions: {
      documents: [{ path: "/project/AGENTS.md", scope: "/project", kind: "agents", content: "Guidance", sha256: "abcdef1234567890" }],
      conflicts: [],
      diagnostics: [],
      combinedContent: "Guidance",
    },
    skills: { skills: [], modelCatalog: "", omitted: 0, diagnostics: [] },
    toolNames: ["fs_read", "unreal_query"],
    async ask() { return { text: "answer", iterations: 1, usage: { inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1, reasoningTokens: 0 }, state: [] }; },
    newSession() { return { id: "new", projectPath: "/project/Example.uproject", provider: "local", createdAt: "now", updatedAt: "now" }; },
    resume() { return []; },
    listSessions() { return []; },
    budgetStatus() { return { turnId: "turn", turnSpentUsd: 0, daySpentUsd: 0, turnRemainingUsd: 2, dayRemainingUsd: 10 }; },
    async switchProfile() {},
    close() {},
  };
}

describe("OpenTUI interface", () => {
  test("submits multiline prompts with Ctrl+S on a legacy terminal", async () => {
    const source = backend();
    let received = "";
    source.ask = async (input) => {
      received = input;
      return { text: "submitted", iterations: 1, usage: { inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1, reasoningTokens: 0 }, state: [] };
    };
    const setup = await testRender(() => (
      <HarnessTui backend={source} approvals={new ApprovalCoordinator()} events={new ModelEventBus()} />
    ), { width: 110, height: 32 });
    await setup.flush();
    await setup.mockInput.typeText("Inspect this");
    setup.mockInput.pressEnter();
    await setup.mockInput.typeText("level");
    setup.mockInput.pressKey("s", { ctrl: true });
    await setup.waitFor(() => received.length > 0);
    expect(received).toBe("Inspect this\nlevel");
    setup.renderer.destroy();
  });

  test("retains Ctrl+Enter submit on terminals with enhanced keyboard reporting", async () => {
    const source = backend();
    let received = "";
    source.ask = async (input) => {
      received = input;
      return { text: "submitted", iterations: 1, usage: { inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1, reasoningTokens: 0 }, state: [] };
    };
    const setup = await testRender(() => (
      <HarnessTui backend={source} approvals={new ApprovalCoordinator()} events={new ModelEventBus()} />
    ), { width: 110, height: 32, kittyKeyboard: true });
    await setup.flush();
    await setup.mockInput.typeText("Inspect this level");
    setup.mockInput.pressEnter({ ctrl: true });
    await setup.waitFor(() => received.length > 0);
    expect(received).toBe("Inspect this level");
    setup.renderer.destroy();
  });

  test("renders project status and a complete high-risk approval preview", async () => {
    const approvals = new ApprovalCoordinator();
    const response = approvals.requestApproval({
      summary: "Run an Unreal script",
      risk: "raw_python",
      requiredPhrase: "RUN PYTHON",
      operations: [{
        call: { toolset: "ProgrammaticToolset", tool: "execute_tool_script", arguments: { script: "return_value = 1" } },
      }],
    });
    const setup = await testRender(() => (
      <HarnessTui backend={backend()} approvals={approvals} events={new ModelEventBus()} />
    ), { width: 110, height: 32 });
    await setup.flush();
    expect(setup.captureCharFrame()).toContain("Example.uproject");
    expect(setup.captureCharFrame()).toContain("Local files are read-only");

    const frame = setup.captureCharFrame();
    expect(frame).toContain("APPROVAL: raw_python");
    expect(frame).toContain("return_value = 1");
    expect(frame).toContain("Type RUN PYTHON exactly");
    approvals.respond("RUN PYTHON");
    expect((await response).approved).toBeTrue();
    setup.renderer.destroy();
  });
});
