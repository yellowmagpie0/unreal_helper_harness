import { For, Show, createSignal, onCleanup } from "solid-js";
import { useKeyboard, useRenderer } from "@opentui/solid";
import type { TextareaRenderable } from "@opentui/core";
import type { ApprovalCoordinator } from "../app/approvals.ts";
import type { ModelEventBus } from "../app/events.ts";
import type { ApprovalRequest } from "../policy/types.ts";
import type { StoredEvent } from "../session/store.ts";
import type { TuiBackend } from "./types.ts";

interface TranscriptItem {
  id: number;
  role: "user" | "assistant" | "tool" | "system" | "reasoning" | "error";
  text: string;
}

export interface HarnessTuiProps {
  backend: TuiBackend;
  approvals: ApprovalCoordinator;
  events: ModelEventBus;
}

export function HarnessTui(props: HarnessTuiProps) {
  const renderer = useRenderer();
  const [items, setItems] = createSignal<TranscriptItem[]>([
    { id: 1, role: "system", text: "Unreal Helper is ready. Local files are read-only; Unreal changes require approval." },
  ]);
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal("ready");
  const [pending, setPending] = createSignal<ApprovalRequest | undefined>();
  let nextId = 2;
  let inputRef: TextareaRenderable | undefined;
  let activeAssistantId: number | undefined;
  let abortController: AbortController | undefined;

  const append = (role: TranscriptItem["role"], text: string): number => {
    const id = nextId++;
    setItems((current) => [...current, { id, role, text }]);
    return id;
  };
  const update = (id: number, delta: string) => {
    setItems((current) => current.map((item) => item.id === id ? { ...item, text: item.text + delta } : item));
  };

  const unsubscribeApproval = props.approvals.subscribe(setPending);
  const unsubscribeEvents = props.events.subscribe((event) => {
    if (event.type === "text_delta" && activeAssistantId !== undefined) update(activeAssistantId, event.delta);
    else if (event.type === "reasoning_delta") append("reasoning", event.delta);
    else if (event.type === "tool_call") append("tool", `${event.call.name} ${event.call.argumentsJson}`);
  });
  onCleanup(() => {
    unsubscribeApproval();
    unsubscribeEvents();
  });

  const quit = () => {
    abortController?.abort(new Error("Cancelled"));
    props.approvals.cancel();
    props.backend.close();
    renderer.destroy();
  };

  useKeyboard((key) => {
    if (key.ctrl && key.name === "c") {
      key.preventDefault();
      if (busy()) {
        abortController?.abort(new Error("Cancelled by user"));
        setStatus("cancelled");
      } else quit();
    }
  });

  const restoreTranscript = (events: StoredEvent[]) => {
    setItems(events.flatMap((event): TranscriptItem[] => {
      if (event.type !== "user" && event.type !== "assistant" && event.type !== "error") return [];
      const payload = event.payload as { text?: string; message?: string };
      return [{
        id: nextId++,
        role: event.type === "error" ? "error" : event.type,
        text: payload.text ?? payload.message ?? "",
      }];
    }));
  };

  const command = async (value: string): Promise<boolean> => {
    if (!value.startsWith("/")) return false;
    const [name, argument] = value.slice(1).trim().split(/\s+/, 2);
    switch (name) {
      case "quit": quit(); return true;
      case "clear": setItems([]); return true;
      case "new": props.backend.newSession(); setItems([]); append("system", "Started a new session."); return true;
      case "resume": {
        if (!argument) {
          append("system", props.backend.listSessions().map((session) => `${session.id}  ${session.updatedAt}`).join("\n") || "No sessions.");
        } else restoreTranscript(props.backend.resume(argument));
        return true;
      }
      case "model": {
        if (argument === "local" || argument === "cloud") {
          setStatus(`switching to ${argument}`);
          await props.backend.switchProfile(argument);
          setStatus("ready");
        } else append("system", `Current model profile: ${props.backend.profile}. Use /model local or /model cloud.`);
        return true;
      }
      case "tools": append("system", props.backend.toolNames.join("\n")); return true;
      case "instructions": append("system", props.backend.instructions.documents.map((document) => `${document.kind} ${document.path} ${document.sha256.slice(0, 12)}`).join("\n") || "No project instructions."); return true;
      case "skills": append("system", props.backend.skills.skills.map((skill) => `${skill.id} [${skill.compatibility}] ${skill.description}`).join("\n") || "No project Skills."); return true;
      case "cost": {
        const usage = props.backend.usageStatus();
        append("system", `Recorded estimate: turn $${usage.turnCostUsd.toFixed(4)} / day $${usage.dayCostUsd.toFixed(4)}. Informational only; no harness spending limit is enforced.`);
        return true;
      }
      case "doctor": append("system", "Run `unreal-helper doctor <project>` for connectivity and structured-tool diagnostics."); return true;
      default: append("error", `Unknown command: /${name}`); return true;
    }
  };

  const submit = async () => {
    const value = inputRef?.plainText.trim() ?? "";
    if (!value) return;
    inputRef?.setText("");
    if (pending()) {
      props.approvals.respond(value);
      return;
    }
    if (busy()) return;
    try {
      if (await command(value)) return;
      append("user", value);
      activeAssistantId = append("assistant", "");
      setBusy(true);
      setStatus("thinking");
      abortController = new AbortController();
      const result = await props.backend.ask(value, abortController.signal);
      const assistant = items().find((item) => item.id === activeAssistantId);
      if (assistant && !assistant.text && result.text) update(activeAssistantId, result.text);
      setStatus("ready");
    } catch (error) {
      append("error", error instanceof Error ? error.message : String(error));
      setStatus("error");
    } finally {
      activeAssistantId = undefined;
      abortController = undefined;
      setBusy(false);
    }
  };

  const approvalPreview = (request: ApprovalRequest): string => {
    const scripts = request.operations.flatMap((operation) => {
      const script = operation.call.arguments.script;
      return typeof script === "string" ? [script] : [];
    });
    return scripts.length > 0
      ? `SCRIPT\n${scripts.join("\n\n")}\n\nOPERATIONS\n${JSON.stringify(request.operations, null, 2)}`
      : JSON.stringify(request.operations, null, 2);
  };

  return (
    <box style={{ flexDirection: "column", height: "100%", width: "100%", backgroundColor: "#111318" }}>
      <box title=" Unreal Helper " border style={{ height: 3, paddingX: 1, borderColor: "#6ba5ff", flexDirection: "row", justifyContent: "space-between" }}>
        <text fg="#d8e6ff">{props.backend.projectFile}</text>
        <text fg={status() === "error" ? "#ff6b6b" : "#8bd49c"}>{props.backend.profile} · {status()}</text>
      </box>
      <scrollbox stickyScroll stickyStart="bottom" style={{ flexGrow: 1, minHeight: 3, paddingX: 1 }}>
        <For each={items()}>{(item) => (
          <box style={{ flexDirection: "column", marginBottom: 1 }}>
            <text fg={item.role === "user" ? "#78b7ff" : item.role === "assistant" ? "#f2f2f2" : item.role === "error" ? "#ff6b6b" : item.role === "tool" ? "#d5a6ff" : "#9aa4b2"}>
              {item.role.toUpperCase()}
            </text>
            <text>{item.text || (item.role === "assistant" && busy() ? "…" : "")}</text>
          </box>
        )}</For>
      </scrollbox>
      <Show when={pending()} fallback={<box style={{ height: 0 }} />}>{(request) => (
        <box title={` APPROVAL: ${request().risk} `} border style={{ height: 13, flexShrink: 0, paddingX: 1, borderColor: request().requiredPhrase ? "#ff6b6b" : "#f5c16c", flexDirection: "column" }}>
          <text>{request().summary}</text>
          <scrollbox style={{ height: 7, flexShrink: 0 }}>
            <text>{approvalPreview(request())}</text>
          </scrollbox>
          <text fg="#f5c16c">{request().requiredPhrase ? `Type ${request().requiredPhrase} exactly to approve.` : "Type yes to approve; anything else denies."}</text>
        </box>
      )}</Show>
      <box title=" Prompt " border style={{ height: 5, borderColor: pending() ? "#f5c16c" : "#596579", paddingX: 1 }}>
        <textarea
          ref={(value) => { inputRef = value; }}
          focused={!busy() || Boolean(pending())}
          placeholder={pending() ? "Approval response" : "Ask about the project…"}
          keyBindings={[
            { name: "s", ctrl: true, action: "submit" },
            { name: "return", ctrl: true, action: "submit" },
            { name: "kpenter", ctrl: true, action: "submit" },
          ]}
          onSubmit={submit}
        />
      </box>
      <text fg="#7f8997">Ctrl+S send · Enter newline · Ctrl+C cancel/quit · /new /resume /model /tools /instructions /skills /cost /clear /quit</text>
    </box>
  );
}
