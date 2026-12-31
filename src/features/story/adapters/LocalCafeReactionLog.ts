import type { CafeReactionLogStore, CafeReactionTrace } from '../application/CafeChatPorts.js';

export const maxCafeReactionTraces = 200;

function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isTrace(value: unknown): value is CafeReactionTrace {
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id &&
    'visitId' in value &&
    typeof value.visitId === 'string' &&
    !!value.visitId &&
    'entryId' in value &&
    typeof value.entryId === 'string' &&
    !!value.entryId &&
    'at' in value &&
    typeof value.at === 'number' &&
    Number.isFinite(value.at) &&
    'text' in value &&
    typeof value.text === 'string' &&
    (!('source' in value) ||
      value.source === 'local' ||
      value.source === 'model' ||
      value.source === 'openai-compatible') &&
    (!('reply' in value) || optionalString(value.reply)) &&
    'emotion' in value &&
    typeof value.emotion === 'string' &&
    'emotionScore' in value &&
    typeof value.emotionScore === 'number' &&
    Number.isFinite(value.emotionScore) &&
    'keywords' in value &&
    Array.isArray(value.keywords) &&
    value.keywords.every((keyword: unknown) => typeof keyword === 'string') &&
    'expression' in value &&
    typeof value.expression === 'string' &&
    'emoji' in value &&
    typeof value.emoji === 'string' &&
    (!('matchedMemoryId' in value) || optionalString(value.matchedMemoryId)) &&
    (!('matchedPageId' in value) || optionalString(value.matchedPageId)) &&
    (!('similarity' in value) ||
      (typeof value.similarity === 'number' && Number.isFinite(value.similarity))) &&
    (!('action' in value) || optionalString(value.action))
  );
}

export class LocalCafeReactionLog implements CafeReactionLogStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-reactions';
  }

  read(): readonly CafeReactionTrace[] {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      value.version !== 1 ||
      !('traces' in value) ||
      !Array.isArray(value.traces) ||
      !value.traces.every(isTrace)
    )
      throw new Error('咖啡屋反应记录格式不正确。');
    return value.traces;
  }

  async append(trace: CafeReactionTrace): Promise<void> {
    await this.update((traces) => [...traces, trace].slice(-maxCafeReactionTraces));
  }

  async remove(entryIds: ReadonlySet<string>): Promise<void> {
    await this.update((traces) => traces.filter((trace) => !entryIds.has(trace.entryId)));
  }

  private async update(
    change: (traces: readonly CafeReactionTrace[]) => readonly CafeReactionTrace[],
  ): Promise<void> {
    const save = () => {
      const current = this.read();
      const traces = change(current);
      if (traces !== current)
        this.storage.setItem(this.key, JSON.stringify({ version: 1, traces }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}
