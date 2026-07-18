import { render } from "@opentui/solid";
import type { ApprovalCoordinator } from "../app/approvals.ts";
import type { ModelEventBus } from "../app/events.ts";
import type { TuiBackend } from "./types.ts";
import { HarnessTui } from "./App.tsx";

export async function runTui(backend: TuiBackend, approvals: ApprovalCoordinator, events: ModelEventBus): Promise<void> {
  await render(() => <HarnessTui backend={backend} approvals={approvals} events={events} />, {
    exitOnCtrlC: false,
    screenMode: "alternate-screen",
    useMouse: true,
  });
}
