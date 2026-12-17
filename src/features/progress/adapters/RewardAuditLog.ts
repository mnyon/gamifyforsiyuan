import { JsonFileStore, type FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import type { RewardStatus } from '../domain/types.js';

const actions = {
  reward: ['error', 'reconcile', 'sent', 'uncertain', 'status'],
  connection: [
    'error',
    'connected',
    'connect-failed',
    'reconnect-backoff',
    'shared-credentials-failed',
  ],
} as const;
type AuditKind = keyof typeof actions;
type AuditAction = (typeof actions)[AuditKind][number];
interface AuditEntry {
  at: number;
  kind: AuditKind;
  action: AuditAction;
  rewardId?: string;
  from?: RewardStatus;
  to?: RewardStatus;
  count?: number;
  gold?: number | null;
}
interface AuditDocument {
  version: 1;
  entries: AuditEntry[];
}
const MAX_ENTRIES = 200;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isStatus(status: unknown): status is RewardStatus {
  return status === 'queued' || status === 'sending' || status === 'uncertain' || status === 'sent';
}
function safeEntry(value: unknown): AuditEntry | undefined {
  if (
    !record(value) ||
    typeof value.at !== 'number' ||
    !Number.isFinite(value.at) ||
    (value.kind !== 'reward' && value.kind !== 'connection') ||
    typeof value.action !== 'string' ||
    !actions[value.kind].some((action) => action === value.action)
  )
    return;
  const { at, kind, rewardId, from, to, count, gold } = value;
  const entry: AuditEntry = { at, kind, action: value.action as AuditAction };
  if (kind === 'reward') {
    if (
      typeof rewardId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rewardId)
    )
      entry.rewardId = rewardId;
    if (isStatus(from)) entry.from = from;
    if (isStatus(to)) entry.to = to;
    if (typeof count === 'number' && Number.isFinite(count)) entry.count = count;
    if (gold === null || (typeof gold === 'number' && Number.isFinite(gold))) entry.gold = gold;
  }
  return entry;
}

/**
 * Persists the reward and connection history next to the progress file so a
 * later support request can reconstruct what happened without exposing it in
 * the panel. Best effort: a broken audit write must never block rewards.
 */
export class RewardAuditLog {
  private readonly file: JsonFileStore;
  private entries: AuditEntry[] = [];
  private writes: Promise<void> = Promise.resolve();

  constructor(
    name: string,
    fetcher?: FileFetcher,
    private readonly onError?: (error: unknown, operation: 'load' | 'write') => void,
  ) {
    this.file = new JsonFileStore(name, 'reward-audit.json', fetcher);
  }
  get path(): string {
    return this.file.path;
  }
  async load(): Promise<void> {
    try {
      const value = await this.file.read();
      if (record(value) && value.version === 1 && Array.isArray(value.entries))
        this.entries = value.entries
          .map(safeEntry)
          .filter((entry) => entry !== undefined)
          .slice(-MAX_ENTRIES);
    } catch (error) {
      this.onError?.(error, 'load');
      console.warn('[gamify] 无法读取奖励审计日志，将从新的记录开始');
    }
  }
  record(entry: AuditEntry): void {
    const safe = safeEntry(entry);
    if (!safe) return;
    this.entries = [...this.entries, safe].slice(-MAX_ENTRIES);
    const document: AuditDocument = { version: 1, entries: this.entries };
    this.writes = this.writes
      .then(() => this.file.write(document))
      .catch((error: unknown) => {
        this.onError?.(error, 'write');
        console.warn('[gamify] 无法写入奖励审计日志');
      });
  }
  async flush(): Promise<void> {
    await this.writes;
  }
}
