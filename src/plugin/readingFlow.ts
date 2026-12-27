import type { ReadingStateStore } from '../features/story/application/ReadingPorts.js';
import { recordReadingVisit } from '../features/story/domain/ReadingWindow.js';

export type ReadingProtyleEventName =
  'loaded-protyle-static' | 'loaded-protyle-dynamic' | 'switch-protyle';

export type ReadingProtyleEvent = CustomEvent<{
  protyle?: { block?: { rootID?: string } };
}>;

export interface ReadingEventBus {
  on(name: ReadingProtyleEventName, listener: (event: ReadingProtyleEvent) => void): void;
  off(name: ReadingProtyleEventName, listener: (event: ReadingProtyleEvent) => void): void;
}

export interface ReadingFlowHost {
  disposed: boolean;
  eventBus: ReadingEventBus;
  now(): number;
  report(error: unknown): void;
}

/**
 * Records the active document in a bounded, local reading window. The window
 * only becomes selection input when the cafe or map asks for a frozen presence.
 */
export class ReadingFlow {
  private readonly listener = (event: ReadingProtyleEvent) => this.record(event);
  private listening = false;
  private lastPageId = '';
  private lastAt = 0;

  constructor(
    private readonly host: ReadingFlowHost,
    private readonly store: ReadingStateStore,
  ) {}

  start(): void {
    if (this.listening || this.host.disposed) return;
    this.listening = true;
    const events: ReadingProtyleEventName[] = ['loaded-protyle-static', 'switch-protyle'];
    for (const name of events) this.host.eventBus.on(name, this.listener);
  }

  stop(): void {
    if (!this.listening) return;
    this.listening = false;
    const events: ReadingProtyleEventName[] = ['loaded-protyle-static', 'switch-protyle'];
    for (const name of events) this.host.eventBus.off(name, this.listener);
    this.lastPageId = '';
    this.lastAt = 0;
  }

  recordPage(pageId: string, source: 'open' | 'edit' | 'map-open' = 'open'): void {
    if (this.host.disposed || !pageId) return;
    const now = this.host.now();
    if (source === 'open' && this.lastPageId === pageId && now - this.lastAt < 5000) return;
    this.lastPageId = pageId;
    this.lastAt = now;
    void this.store
      .update((current) => ({
        ...current,
        readingWindow: recordReadingVisit(current.readingWindow, { pageId, at: now, source }, now),
      }))
      .catch((error) => this.host.report(error));
  }

  recordEdit(): string {
    if (this.lastPageId) this.recordPage(this.lastPageId, 'edit');
    return this.lastPageId;
  }

  private record(event: ReadingProtyleEvent): void {
    const pageId = event.detail?.protyle?.block?.rootID;
    if (pageId) this.recordPage(pageId);
  }
}
