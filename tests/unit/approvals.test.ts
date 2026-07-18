import { describe, expect, test } from "bun:test";
import { ApprovalCoordinator } from "../../src/app/approvals.ts";
import type { ApprovalRequest } from "../../src/policy/types.ts";

const request = (requiredPhrase?: "DELETE" | "RUN PYTHON"): ApprovalRequest => ({
  summary: "Change content",
  risk: requiredPhrase === "RUN PYTHON" ? "raw_python" : requiredPhrase === "DELETE" ? "destructive" : "mutate",
  operations: [],
  ...(requiredPhrase ? { requiredPhrase } : {}),
});

describe("approval coordinator", () => {
  test("ordinary changes accept an explicit yes and expose the pending preview", async () => {
    const approvals = new ApprovalCoordinator();
    const observed: string[] = [];
    approvals.subscribe((pending) => observed.push(pending?.summary ?? "none"));
    const result = approvals.requestApproval(request());
    expect(approvals.pending?.summary).toBe("Change content");
    approvals.respond("yes");
    expect(await result).toEqual({ approved: true });
    expect(observed).toEqual(["none", "Change content", "none"]);
  });

  test("typed confirmations are exact and case-sensitive", async () => {
    const approvals = new ApprovalCoordinator();
    const result = approvals.requestApproval(request("DELETE"));
    approvals.respond("delete");
    expect(await result).toEqual({ approved: false, typedPhrase: "delete" });
  });
});

