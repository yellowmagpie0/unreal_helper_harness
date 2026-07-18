import type { ModelEvent } from "../providers/types.ts";

export class ModelEventBus {
  private listeners = new Set<(event: ModelEvent) => void>();

  emit = (event: ModelEvent): void => {
    for (const listener of this.listeners) listener(event);
  };

  subscribe(listener: (event: ModelEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

