export type RiskClass = "read" | "ephemeral" | "mutate" | "destructive" | "raw_python" | "deny";

export interface UnrealOperation {
  toolset: string;
  tool: string;
  arguments: Record<string, unknown>;
}

export interface UnrealChangeOperation {
  call: UnrealOperation;
  verification?: UnrealOperation;
}

export interface PolicyEntry {
  toolset: string;
  tool: string;
  risk: Exclude<RiskClass, "deny">;
  description: string;
}

export interface PolicyDecision {
  allowed: boolean;
  risk: RiskClass;
  reason: string;
  entry?: PolicyEntry;
}

export interface ApprovalRequest {
  summary: string;
  risk: RiskClass;
  operations: UnrealChangeOperation[];
  requiredPhrase?: "DELETE" | "RUN PYTHON";
}

export interface ApprovalResponse {
  approved: boolean;
  typedPhrase?: string;
}

export interface ApprovalProvider {
  requestApproval(request: ApprovalRequest): Promise<ApprovalResponse>;
}

