import type { ApprovalProvider, ApprovalRequest, ApprovalResponse } from "../policy/types.ts";
import { createInterface } from "node:readline/promises";

export class ConsoleApprovalProvider implements ApprovalProvider {
  async requestApproval(request: ApprovalRequest): Promise<ApprovalResponse> {
    process.stderr.write(`\nUnreal change request [${request.risk}]\n${request.summary}\n${JSON.stringify(request.operations, null, 2)}\n`);
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      process.stderr.write("Approval denied because no interactive terminal is available.\n");
      return { approved: false };
    }
    const expected = request.requiredPhrase ?? "yes";
    process.stderr.write(`Type ${expected} to approve: `);
    const input = await readLine();
    const approved = request.requiredPhrase ? input === request.requiredPhrase : /^(?:y|yes)$/iu.test(input);
    return { approved, ...(request.requiredPhrase ? { typedPhrase: input } : {}) };
  }
}

async function readLine(): Promise<string> {
  const input = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await input.question("")).trim();
  } finally {
    input.close();
  }
}
