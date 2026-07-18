export type InstructionKind = "agents" | "claude" | "fallback" | "import";

export interface InstructionDocument {
  path: string;
  scope: string;
  kind: InstructionKind;
  content: string;
  sha256: string;
  importedBy?: string;
}

export interface InstructionConflict {
  scope: string;
  left: { path: string; directive: string };
  right: { path: string; directive: string };
}

export interface InstructionBundle {
  documents: InstructionDocument[];
  conflicts: InstructionConflict[];
  diagnostics: string[];
  combinedContent: string;
}

export interface InstructionConflictResolution {
  conflictIndex: number;
  chosen: "left" | "right";
}

export type SkillCompatibility = "compatible" | "partially-compatible" | "guidance-only";

export interface ProjectSkill {
  id: string;
  name: string;
  description: string;
  path: string;
  root: string;
  source: "agents" | "claude" | "codex" | "configured";
  compatibility: SkillCompatibility;
  compatibilityReason?: string;
  allowedTools?: string;
  metadata?: Record<string, string>;
}

export interface SkillCatalog {
  skills: ProjectSkill[];
  modelCatalog: string;
  omitted: number;
  diagnostics: string[];
}

export interface ActivatedSkill {
  skill: ProjectSkill;
  instructions: string;
  sha256: string;
  capabilityNotice: string;
}
