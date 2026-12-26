import type { CafeMapLine, CafeMapLineStore } from '../application/CafeChatPorts.js';

export const maxCafeMapLines = 60;

function isLine(value: unknown): value is CafeMapLine {
  return (
    !!value &&
    typeof value === 'object' &&
    'key' in value &&
    typeof value.key === 'string' &&
    !!value.key &&
    'text' in value &&
    typeof value.text === 'string' &&
    !!value.text &&
    'createdAt' in value &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(value.createdAt)
  );
}

export class LocalCafeMapLines implements CafeMapLineStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-map-lines';
  }

  read(): readonly CafeMapLine[] {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      value.version !== 1 ||
      !('lines' in value) ||
      !Array.isArray(value.lines) ||
      !value.lines.every(isLine)
    )
      throw new Error('咖啡屋地图理由格式不正确。');
    return value.lines;
  }

  async save(key: string, text: string): Promise<void> {
    const save = () => {
      const current = this.read();
      const lines = [
        ...current.filter((line) => line.key !== key),
        { key, text, createdAt: Date.now() },
      ].slice(-maxCafeMapLines);
      this.storage.setItem(this.key, JSON.stringify({ version: 1, lines }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}
