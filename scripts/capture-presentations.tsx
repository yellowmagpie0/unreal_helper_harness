import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { CapturedFrame } from "@opentui/core";
import { testRender } from "@opentui/solid";
import { ApprovalCoordinator } from "../src/app/approvals.ts";
import { ModelEventBus } from "../src/app/events.ts";
import type { TuiBackend } from "../src/tui/types.ts";
import { HarnessTui } from "../src/tui/App.tsx";

const outputDirectory = resolve(import.meta.dir, "..", "docs", "presentations", "assets", "screenshots");
const temporaryDirectory = resolve(outputDirectory, ".capture-work");
const terminalWidth = 122;
const terminalHeight = 38;

function demoBackend(events: ModelEventBus): TuiBackend {
  return {
    profile: "local",
    projectFile: "/projects/DemoGame/DemoGame.uproject",
    instructions: {
      documents: [
        { path: "/projects/DemoGame/AGENTS.md", scope: "/projects/DemoGame", kind: "agents", content: "Use project naming conventions.", sha256: "a72f93d2e641cfe0" },
        { path: "/projects/DemoGame/CLAUDE.md", scope: "/projects/DemoGame", kind: "claude", content: "Explain content changes clearly.", sha256: "04bc782fad039211" },
      ],
      conflicts: [],
      diagnostics: [],
      combinedContent: "Use project naming conventions.\nExplain content changes clearly.",
    },
    skills: {
      skills: [
        {
          id: "agents:material-review",
          name: "material-review",
          description: "Inspect material usage and report risky parameter changes.",
          path: "/projects/DemoGame/.agents/skills/material-review/SKILL.md",
          root: "/projects/DemoGame/.agents/skills/material-review",
          source: "agents",
          compatibility: "compatible",
        },
        {
          id: "claude:level-audit",
          name: "level-audit",
          description: "Review a level for content organization and naming issues.",
          path: "/projects/DemoGame/.claude/skills/level-audit/SKILL.md",
          root: "/projects/DemoGame/.claude/skills/level-audit",
          source: "claude",
          compatibility: "partially-compatible",
        },
      ],
      modelCatalog: "",
      omitted: 0,
      diagnostics: [],
    },
    toolNames: ["fs_list", "fs_stat", "fs_read", "fs_glob", "fs_search", "activate_skill", "load_skill_resource", "unreal_query", "unreal_change_batch"],
    async ask() {
      events.emit({ type: "tool_call", call: { id: "demo-1", name: "unreal_query", argumentsJson: '{"toolset":"editor_toolset.toolsets.asset.AssetTools","tool":"get_referencers","arguments":{"asset":"/Game/Art/Materials/M_Glow"}}' } });
      events.emit({ type: "text_delta", delta: "M_Glow is referenced by 3 assets:\n\n• MI_Glow_Blue\n• BP_Sign_Large\n• L_Downtown_Persistent\n\nNo project files were modified." });
      return {
        text: "M_Glow is referenced by 3 assets:\n\n• MI_Glow_Blue\n• BP_Sign_Large\n• L_Downtown_Persistent\n\nNo project files were modified.",
        iterations: 2,
        usage: { inputTokens: 1_284, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 82, reasoningTokens: 0 },
        state: [],
      };
    },
    newSession() {
      return { id: "demo-new", projectPath: "/projects/DemoGame/DemoGame.uproject", provider: "local", createdAt: "now", updatedAt: "now" };
    },
    resume() { return []; },
    listSessions() {
      return [{ id: "d9cb9fd4-demo", projectPath: "/projects/DemoGame/DemoGame.uproject", provider: "local", createdAt: "today", updatedAt: "2 minutes ago" }];
    },
    budgetStatus() {
      return { turnId: "demo-turn", turnSpentUsd: 0, daySpentUsd: 0, turnRemainingUsd: 2, dayRemainingUsd: 10 };
    },
    async switchProfile() {},
    close() {},
  };
}

function blueprintDebugBackend(events: ModelEventBus): TuiBackend {
  const base = demoBackend(events);
  return {
    ...base,
    projectFile: "/workspace/Studio/Game/DemoGame/DemoGame.uproject",
    instructions: {
      documents: [
        { path: "/workspace/Studio/AGENTS.md", scope: "/workspace/Studio", kind: "agents", content: "Diagnose before proposing fixes.", sha256: "139b1c274091a3d2" },
        { path: "/workspace/Studio/CLAUDE.md", scope: "/workspace/Studio", kind: "claude", content: "Separate evidence from inference.", sha256: "849a8ef52db677c1" },
        { path: "/workspace/Studio/docs/BlueprintDebugging.md", scope: "/workspace/Studio", kind: "import", content: "Inspect event chains and pin defaults.", sha256: "5c0a93dc4e2b914f", importedBy: "/workspace/Studio/CLAUDE.md" },
        { path: "/workspace/Studio/Game/AGENTS.override.md", scope: "/workspace/Studio/Game", kind: "agents", content: "Debug requests are report-only.", sha256: "20fabc07ca0c381e" },
        { path: "/workspace/Studio/Game/DemoGame/AGENTS.md", scope: "/workspace/Studio/Game/DemoGame", kind: "agents", content: "Door Blueprints use OccupantCount.", sha256: "6b0dc763e98af31c" },
        { path: "/workspace/Studio/Game/DemoGame/.claude/CLAUDE.md", scope: "/workspace/Studio/Game/DemoGame", kind: "claude", content: "Name Blueprint graphs and nodes.", sha256: "f85dc105bc551a72" },
      ],
      conflicts: [],
      diagnostics: ["Detected but did not load /workspace/Studio/Game/DemoGame/CLAUDE.local.md"],
      combinedContent: "Diagnose before proposing fixes. Separate evidence from inference. Inspect event chains and pin defaults. Debug requests are report-only. Door Blueprints use OccupantCount. Name Blueprint graphs and nodes.",
    },
    skills: {
      skills: [{
        id: "agents:blueprint-debug",
        name: "blueprint-debug",
        description: "Trace Blueprint event chains and distinguish evidence from hypotheses.",
        path: "/workspace/Studio/Game/DemoGame/.agents/skills/blueprint-debug/SKILL.md",
        root: "/workspace/Studio/Game/DemoGame/.agents/skills/blueprint-debug",
        source: "agents",
        compatibility: "compatible",
      }],
      modelCatalog: "- agents:blueprint-debug [compatible]: Trace Blueprint event chains and distinguish evidence from hypotheses.",
      omitted: 0,
      diagnostics: [],
    },
    async ask() {
      const blueprintToolset = "editor_toolset.toolsets.blueprint.BlueprintTools";
      events.emit({ type: "tool_call", call: { id: "bp-1", name: "unreal_query", argumentsJson: '{"toolset":"editor_toolset.toolsets.asset.AssetTools","tool":"load_asset","arguments":{"asset_path":"/Game/Blueprints/BP_AutoDoor"}}' } });
      events.emit({ type: "tool_call", call: { id: "bp-2", name: "unreal_query", argumentsJson: JSON.stringify({ toolset: blueprintToolset, tool: "list_graphs", arguments: { blueprint: "/Game/Blueprints/BP_AutoDoor" } }) } });
      events.emit({ type: "tool_call", call: { id: "bp-3", name: "unreal_query", argumentsJson: JSON.stringify({ toolset: blueprintToolset, tool: "get_graph", arguments: { blueprint: "/Game/Blueprints/BP_AutoDoor", graph_name: "EventGraph" } }) } });
      events.emit({ type: "tool_call", call: { id: "bp-4", name: "unreal_query", argumentsJson: JSON.stringify({ toolset: blueprintToolset, tool: "read_graph_dsl", arguments: { graph: "BP_AutoDoor:EventGraph" } }) } });
      const answer = "Root cause found in BP_AutoDoor → EventGraph.\n\nAfter OnComponentEndOverlap decrements OccupantCount, CloseDoor is wired to the TRUE output of OccupantCount > 0. When the last actor leaves, the count is 0, so that path never runs.\n\nExpected: close when OccupantCount == 0. No changes made.";
      events.emit({ type: "text_delta", delta: answer });
      return {
        text: answer,
        iterations: 5,
        usage: { inputTokens: 5_412, cachedInputTokens: 2_180, cacheWriteTokens: 0, outputTokens: 214, reasoningTokens: 0 },
        state: [],
      };
    },
  };
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function color(value: { toInts(): [number, number, number, number] }): string {
  const [red, green, blue, alpha] = value.toInts();
  return `rgba(${red},${green},${blue},${alpha / 255})`;
}

function frameSvg(frame: CapturedFrame, title: string): { source: string; width: number; height: number } {
  const cellWidth = 9.35;
  const lineHeight = 19;
  const padding = 24;
  const titleHeight = 38;
  const width = Math.ceil(frame.cols * cellWidth + padding * 2);
  const height = Math.ceil(frame.rows * lineHeight + padding * 2 + titleHeight);
  const contentTop = padding + titleHeight;
  const lines: string[] = [];
  for (const [row, line] of frame.lines.entries()) {
    let column = 0;
    for (const span of line.spans) {
      const x = padding + column * cellWidth;
      const y = contentTop + row * lineHeight;
      const background = color(span.bg);
      const foreground = color(span.fg);
      if (span.bg.toInts()[3] > 0) {
        lines.push(`<rect x="${x}" y="${y}" width="${span.width * cellWidth}" height="${lineHeight}" fill="${background}"/>`);
      }
      if (span.text.trim().length > 0) {
        lines.push(`<text x="${x}" y="${y + 14.2}" fill="${foreground}">${escapeXml(span.text)}</text>`);
      }
      column += span.width;
    }
  }
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" rx="18" fill="#090b10"/>
  <rect x="0" y="0" width="100%" height="${titleHeight + 12}" rx="18" fill="#1b1f28"/>
  <rect x="0" y="${titleHeight}" width="100%" height="20" fill="#1b1f28"/>
  <circle cx="22" cy="24" r="6" fill="#ff6b68"/><circle cx="42" cy="24" r="6" fill="#f7c65f"/><circle cx="62" cy="24" r="6" fill="#62d68b"/>
  <text x="${width / 2}" y="29" fill="#9ea8ba" text-anchor="middle" font-family="Inter, sans-serif" font-size="13" font-weight="600">${escapeXml(title)}</text>
  <g font-family="DejaVu Sans Mono, Consolas, monospace" font-size="14.5" xml:space="preserve">${lines.join("\n")}</g>
</svg>`;
  return { source, width, height };
}

async function writePng(name: string, frame: CapturedFrame, title: string): Promise<void> {
  const rendered = frameSvg(frame, title);
  const svgPath = join(temporaryDirectory, `${name}.svg`);
  const pngPath = join(outputDirectory, `${name}.png`);
  await Bun.write(svgPath, rendered.source);
  const child = Bun.spawn([
    "chromium-browser",
    "--headless",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    `--window-size=${rendered.width},${rendered.height}`,
    `--screenshot=${pngPath}`,
    `file://${svgPath}`,
  ], { stdout: "pipe", stderr: "pipe" });
  const exitCode = await child.exited;
  if (exitCode !== 0) {
    throw new Error(`Chromium failed to render ${name}: ${await new Response(child.stderr).text()}`);
  }
}

async function captureWelcome(): Promise<void> {
  const events = new ModelEventBus();
  const setup = await testRender(() => <HarnessTui backend={demoBackend(events)} approvals={new ApprovalCoordinator()} events={events} />, { width: terminalWidth, height: terminalHeight, otherModifiersMode: true });
  await setup.flush();
  await writePng("tui-welcome", setup.captureSpans(), "Unreal Helper — ready");
  setup.renderer.destroy();
}

async function captureConversation(): Promise<void> {
  const events = new ModelEventBus();
  const setup = await testRender(() => <HarnessTui backend={demoBackend(events)} approvals={new ApprovalCoordinator()} events={events} />, { width: terminalWidth, height: terminalHeight, otherModifiersMode: true });
  await setup.flush();
  await setup.mockInput.typeText("Which assets reference /Game/Art/Materials/M_Glow?");
  setup.mockInput.pressEnter({ ctrl: true });
  await setup.waitForFrame((frame) => frame.includes("L_Downtown_Persistent"));
  await writePng("tui-query-result", setup.captureSpans(), "Unreal Helper — evidence-backed query");
  setup.renderer.destroy();
}

async function captureInfrastructure(): Promise<void> {
  const events = new ModelEventBus();
  const setup = await testRender(() => <HarnessTui backend={demoBackend(events)} approvals={new ApprovalCoordinator()} events={events} />, { width: terminalWidth, height: terminalHeight, otherModifiersMode: true });
  await setup.flush();
  await setup.mockInput.typeText("/skills");
  setup.mockInput.pressEnter({ ctrl: true });
  await setup.waitForFrame((frame) => frame.includes("agents:material-review"));
  await writePng("tui-skills", setup.captureSpans(), "Unreal Helper — project Skills");
  setup.renderer.destroy();
}

async function captureApproval(): Promise<void> {
  const events = new ModelEventBus();
  const approvals = new ApprovalCoordinator();
  const response = approvals.requestApproval({
    summary: "Run a reviewed Unreal content script",
    risk: "raw_python",
    requiredPhrase: "RUN PYTHON",
    operations: [{
      call: {
        toolset: "editor_toolset.toolsets.programmatic.ProgrammaticToolset",
        tool: "execute_tool_script",
        arguments: { script: "asset = unreal.load_asset('/Game/Art/MI_Sign')\nreturn_value = asset.get_name()" },
      },
    }],
  });
  const setup = await testRender(() => <HarnessTui backend={demoBackend(events)} approvals={approvals} events={events} />, { width: terminalWidth, height: terminalHeight });
  await setup.flush();
  await writePng("tui-approval", setup.captureSpans(), "Unreal Helper — high-risk approval");
  approvals.respond("");
  await response;
  setup.renderer.destroy();
}

async function captureBlueprintInstructions(): Promise<void> {
  const events = new ModelEventBus();
  const setup = await testRender(() => <HarnessTui backend={blueprintDebugBackend(events)} approvals={new ApprovalCoordinator()} events={events} />, { width: terminalWidth, height: terminalHeight, otherModifiersMode: true });
  await setup.flush();
  await setup.mockInput.typeText("/instructions");
  setup.mockInput.pressEnter({ ctrl: true });
  await setup.waitForFrame((frame) => frame.includes("BlueprintDebugging.md"));
  await writePng("tui-blueprint-instructions", setup.captureSpans(), "Unreal Helper — assembled project instructions");
  setup.renderer.destroy();
}

async function captureBlueprintDebug(): Promise<void> {
  const events = new ModelEventBus();
  const setup = await testRender(() => <HarnessTui backend={blueprintDebugBackend(events)} approvals={new ApprovalCoordinator()} events={events} />, { width: terminalWidth, height: terminalHeight, otherModifiersMode: true });
  await setup.flush();
  await setup.mockInput.typeText("Use $blueprint-debug. BP_AutoDoor opens, but stays open when the last player leaves. Diagnose only; do not modify.");
  setup.mockInput.pressEnter({ ctrl: true });
  await setup.waitForFrame((frame) => frame.includes("Expected: close when OccupantCount == 0"));
  await writePng("tui-blueprint-debug", setup.captureSpans(), "Unreal Helper — Blueprint diagnosis");
  setup.renderer.destroy();
}

async function captureBlueprintFixApproval(): Promise<void> {
  const events = new ModelEventBus();
  const approvals = new ApprovalCoordinator();
  const blueprintToolset = "editor_toolset.toolsets.blueprint.BlueprintTools";
  const response = approvals.requestApproval({
    summary: "Rewire BP_AutoDoor to close when OccupantCount reaches zero",
    risk: "mutate",
    operations: [{
      call: {
        toolset: blueprintToolset,
        tool: "write_graph_dsl",
        arguments: { graph: "BP_AutoDoor:EventGraph", code: "(branch (= OccupantCount 0) (then CloseDoor))" },
      },
      verification: {
        toolset: blueprintToolset,
        tool: "read_graph_dsl",
        arguments: { graph: "BP_AutoDoor:EventGraph" },
      },
    }],
  });
  const setup = await testRender(() => <HarnessTui backend={blueprintDebugBackend(events)} approvals={approvals} events={events} />, { width: terminalWidth, height: terminalHeight });
  await setup.flush();
  await writePng("tui-blueprint-fix-approval", setup.captureSpans(), "Unreal Helper — proposed Blueprint fix");
  approvals.respond("");
  await response;
  setup.renderer.destroy();
}

await mkdir(outputDirectory, { recursive: true });
await rm(temporaryDirectory, { recursive: true, force: true });
await mkdir(temporaryDirectory, { recursive: true });
try {
  await captureWelcome();
  await captureConversation();
  await captureInfrastructure();
  await captureApproval();
  await captureBlueprintInstructions();
  await captureBlueprintDebug();
  await captureBlueprintFixApproval();
  process.stdout.write(`Captured 7 presentation screenshots in ${outputDirectory}\n`);
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
