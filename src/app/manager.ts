import type { AppConfig } from "../config/schema.ts";
import type { CredentialStore } from "../credentials/store.ts";
import type { ApprovalProvider } from "../policy/types.ts";
import type { ProjectSelection } from "./project.ts";
import type { ModelEventBus } from "./events.ts";
import type { InstructionConflictResolution } from "../instructions/types.ts";
import { UnrealHelperHarness } from "./harness.ts";

export interface HarnessManagerOptions {
  selection: ProjectSelection;
  config: AppConfig;
  profile: "local" | "cloud";
  approvals: ApprovalProvider;
  events: ModelEventBus;
  credentials?: CredentialStore;
  acknowledgeStalePricing?: boolean;
  instructionConflictResolutions?: InstructionConflictResolution[];
}

export class HarnessManager {
  private constructor(
    private readonly options: HarnessManagerOptions,
    private harnessValue: UnrealHelperHarness,
  ) {}

  static async create(options: HarnessManagerOptions): Promise<HarnessManager> {
    const harness = await HarnessManager.createHarness(options, options.profile);
    return new HarnessManager(options, harness);
  }

  get harness(): UnrealHelperHarness {
    return this.harnessValue;
  }

  async switchProfile(profile: "local" | "cloud"): Promise<void> {
    if (profile === this.harnessValue.profile) return;
    const replacement = await HarnessManager.createHarness(this.options, profile);
    this.harnessValue.close();
    this.harnessValue = replacement;
  }

  close(): void {
    this.harnessValue.close();
  }

  private static createHarness(options: HarnessManagerOptions, profile: "local" | "cloud") {
    return UnrealHelperHarness.create({
      selection: options.selection,
      config: options.config,
      profile,
      approvals: options.approvals,
      onEvent: options.events.emit,
      ...(options.credentials ? { credentials: options.credentials } : {}),
      ...(options.acknowledgeStalePricing !== undefined ? { acknowledgeStalePricing: options.acknowledgeStalePricing } : {}),
      ...(options.instructionConflictResolutions ? { instructionConflictResolutions: options.instructionConflictResolutions } : {}),
    });
  }
}
