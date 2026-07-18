import type { HarnessManager } from "../app/manager.ts";
import type { TuiBackend } from "./types.ts";

export class ManagerTuiBackend implements TuiBackend {
  constructor(private readonly manager: HarnessManager) {}
  get profile() { return this.manager.harness.profile; }
  get projectFile() { return this.manager.harness.session.projectPath; }
  get instructions() { return this.manager.harness.instructions; }
  get skills() { return this.manager.harness.skills; }
  get toolNames() { return this.manager.harness.toolNames; }
  ask(input: string, signal?: AbortSignal) { return this.manager.harness.ask(input, signal); }
  newSession() { return this.manager.harness.newSession(); }
  resume(id: string) { return this.manager.harness.resume(id); }
  listSessions() { return this.manager.harness.listSessions(); }
  budgetStatus() { return this.manager.harness.budgetStatus(); }
  switchProfile(profile: "local" | "cloud") { return this.manager.switchProfile(profile); }
  close() { this.manager.close(); }
}

