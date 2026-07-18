import type { ApprovalProvider, ApprovalRequest, ApprovalResponse } from "../policy/types.ts";
import type { SessionStore } from "../session/store.ts";

export class ApprovalCoordinator implements ApprovalProvider {
  private pendingValue: {
    request: ApprovalRequest;
    resolve: (response: ApprovalResponse) => void;
  } | undefined;
  private listeners = new Set<(request: ApprovalRequest | undefined) => void>();

  get pending(): ApprovalRequest | undefined {
    return this.pendingValue?.request;
  }

  subscribe(listener: (request: ApprovalRequest | undefined) => void): () => void {
    this.listeners.add(listener);
    listener(this.pending);
    return () => this.listeners.delete(listener);
  }

  requestApproval(request: ApprovalRequest): Promise<ApprovalResponse> {
    if (this.pendingValue) throw new Error("Only one approval can be pending at a time");
    return new Promise((resolve) => {
      this.pendingValue = { request, resolve };
      this.notify();
    });
  }

  respond(input: string): void {
    const pending = this.pendingValue;
    if (!pending) throw new Error("No approval is pending");
    const value = input.trim();
    const approved = pending.request.requiredPhrase
      ? value === pending.request.requiredPhrase
      : /^(?:y|yes)$/iu.test(value);
    this.pendingValue = undefined;
    pending.resolve({
      approved,
      ...(pending.request.requiredPhrase ? { typedPhrase: value } : {}),
    });
    this.notify();
  }

  cancel(): void {
    if (this.pendingValue) this.respond("");
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this.pending);
  }
}

export class AuditedApprovalProvider implements ApprovalProvider {
  constructor(
    private readonly delegate: ApprovalProvider,
    private readonly store: SessionStore,
    private readonly sessionId: () => string,
  ) {}

  async requestApproval(request: ApprovalRequest): Promise<ApprovalResponse> {
    const response = await this.delegate.requestApproval(request);
    const phraseMatched = !request.requiredPhrase || response.typedPhrase === request.requiredPhrase;
    this.store.recordApproval(this.sessionId(), {
      risk: request.risk,
      summary: request.summary,
      approved: response.approved,
      phraseMatched,
      operations: request.operations,
    });
    return response;
  }
}

export class DenyApprovalProvider implements ApprovalProvider {
  async requestApproval(): Promise<ApprovalResponse> {
    return { approved: false };
  }
}
