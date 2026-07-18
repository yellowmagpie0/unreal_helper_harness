import type { McpToolResult } from "../mcp/types.ts";
import type { UnrealToolGateway } from "../mcp/unreal.ts";
import { UnrealPolicyEngine } from "./engine.ts";
import type {
  ApprovalProvider,
  ApprovalRequest,
  RiskClass,
  UnrealChangeOperation,
  UnrealOperation,
} from "./types.ts";

const RISK_ORDER: Record<RiskClass, number> = {
  read: 0,
  ephemeral: 1,
  mutate: 2,
  destructive: 3,
  raw_python: 4,
  deny: 5,
};

export interface ChangeExecutionResult {
  approved: boolean;
  completed: number;
  results: Array<{ call: McpToolResult; verification?: McpToolResult }>;
  error?: string;
}

export class UnrealPolicyExecutor {
  constructor(
    private readonly policy: UnrealPolicyEngine,
    private readonly gateway: UnrealToolGateway,
    private readonly approvals: ApprovalProvider,
    private readonly maxOperations = 20,
  ) {}

  async query(operation: UnrealOperation): Promise<McpToolResult> {
    const decision = this.policy.decide(operation);
    if (!decision.allowed) throw new Error(decision.reason);
    if (decision.risk !== "read" && decision.risk !== "ephemeral") {
      throw new Error(`Mutation must use unreal_change_batch: ${operation.toolset}.${operation.tool}`);
    }
    return this.gateway.call(operation);
  }

  async changeBatch(summary: string, operations: UnrealChangeOperation[]): Promise<ChangeExecutionResult> {
    if (operations.length === 0) throw new Error("A change batch cannot be empty");
    if (operations.length > this.maxOperations) throw new Error(`A change batch is limited to ${this.maxOperations} operations`);

    const decisions = operations.map((operation) => this.policy.decide(operation.call));
    const denied = decisions.find((decision) => !decision.allowed);
    if (denied) throw new Error(denied.reason);
    if (decisions.some((decision) => decision.risk === "read" || decision.risk === "ephemeral")) {
      throw new Error("Read-only and ephemeral calls belong in unreal_query, not a change batch");
    }
    if (decisions.some((decision) => decision.risk === "raw_python") && operations.length !== 1) {
      throw new Error("Raw Python must be the only operation in its batch");
    }
    operations.forEach((operation, index) => {
      const risk = decisions[index]!.risk;
      if (risk !== "raw_python" && !operation.verification) {
        throw new Error(`Operation ${index + 1} requires a read-only verification call`);
      }
      if (operation.verification) {
        const verification = this.policy.decide(operation.verification);
        if (!verification.allowed || verification.risk !== "read") {
          throw new Error(`Operation ${index + 1} verification must be an approved read-only call`);
        }
      }
    });

    const risk = decisions.reduce<RiskClass>(
      (highest, decision) => (RISK_ORDER[decision.risk] > RISK_ORDER[highest] ? decision.risk : highest),
      "read",
    );
    const request: ApprovalRequest = {
      summary,
      risk,
      operations,
      ...(risk === "raw_python"
        ? { requiredPhrase: "RUN PYTHON" as const }
        : risk === "destructive"
          ? { requiredPhrase: "DELETE" as const }
          : {}),
    };
    const response = await this.approvals.requestApproval(request);
    const phraseMatches = !request.requiredPhrase || response.typedPhrase === request.requiredPhrase;
    if (!response.approved || !phraseMatches) return { approved: false, completed: 0, results: [] };

    const results: ChangeExecutionResult["results"] = [];
    for (const operation of operations) {
      try {
        const call = await this.gateway.call(operation.call);
        if (call.isError) throw new Error("Unreal MCP reported a tool error");
        const verification = operation.verification ? await this.gateway.call(operation.verification) : undefined;
        if (verification?.isError) throw new Error("Unreal MCP verification failed");
        results.push({ call, ...(verification ? { verification } : {}) });
      } catch (error) {
        return {
          approved: true,
          completed: results.length,
          results,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
    return { approved: true, completed: results.length, results };
  }
}

