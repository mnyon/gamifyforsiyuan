import { createUuid } from '../features/progress/domain/uuid.js';
import type { ActivityProgress } from '../features/progress/domain/ActivityProgress.js';
import {
  createLocalShard,
  localActivitySnapshot,
  mergeActivityShards,
  type ActivityLedgerSnapshot,
} from '../features/progress/domain/ActivityLedger.js';
import { SiYuanActivityLedger } from '../features/progress/adapters/SiYuanActivityLedger.js';
import type { ActivityShard } from '../features/progress/domain/ActivityLedger.js';
import type { Diagnostics } from './Diagnostics.js';
import { diagnosticErrorKind } from './errorReporting.js';

const HOUR_MS = 3600000;
const DEVICE_ID_KEY = ':activity-device';

export interface ActivityLedgerHost {
  name: string;
  storeKey: string;
  testMode: boolean;
  disposed: boolean;
  active: boolean;
  activity: ActivityProgress;
  activityLedger?: ActivityLedgerSnapshot;
  diagnostics?: Diagnostics;
  render(): void;
}

export interface ActivityLedgerPort {
  readAll(): Promise<ActivityShard[]>;
  write(shard: ActivityShard): Promise<void>;
}

/**
 * Low-frequency multi-device activity sync. Each device owns one shard; reads
 * merge shards by day. Activity failures never pause rewards and always leave
 * the local snapshot usable.
 */
export class ActivityLedgerFlow {
  private adapter?: ActivityLedgerPort;
  private deviceId = '';
  private timer?: ReturnType<typeof setTimeout>;
  private dirty = false;
  private refreshing = false;
  constructor(
    private readonly host: ActivityLedgerHost,
    private readonly createAdapter: (name: string, deviceId: string) => ActivityLedgerPort = (
      name,
      deviceId,
    ) => new SiYuanActivityLedger(name, deviceId),
  ) {}

  async initialize() {
    if (this.host.testMode) {
      this.host.activityLedger = localActivitySnapshot(this.host.activity.state);
      return;
    }
    this.deviceId = this.readDeviceId();
    this.adapter = this.createAdapter(this.host.name, this.deviceId);
    this.host.activityLedger = localActivitySnapshot(this.host.activity.state);
    this.dirty = true;
    this.schedule();
    await this.refresh();
    await this.flush();
  }

  noteLocalActivity() {
    if (this.host.disposed || this.host.testMode || !this.adapter) return;
    this.dirty = true;
    this.schedule();
  }

  async refresh() {
    if (this.host.disposed || !this.host.active || !this.adapter || this.refreshing) return;
    this.refreshing = true;
    const startedAt = Date.now();
    try {
      const shards = await this.adapter.readAll();
      const local = createLocalShard(this.deviceId, this.host.activity.state);
      this.host.activityLedger = shards.length
        ? mergeActivityShards([...shards, local])
        : localActivitySnapshot(this.host.activity.state);
      this.host.render();
    } catch (error) {
      this.host.activityLedger = localActivitySnapshot(this.host.activity.state);
      this.host.diagnostics?.record({
        event: 'activity.refresh',
        outcome: 'failed',
        durationMs: Date.now() - startedAt,
        kind: diagnosticErrorKind(error),
      });
      this.host.render();
    } finally {
      this.refreshing = false;
    }
  }

  async flush() {
    if (this.host.disposed || !this.host.active || !this.adapter) return;
    const startedAt = Date.now();
    try {
      await this.adapter.write(createLocalShard(this.deviceId, this.host.activity.state));
      this.dirty = false;
      await this.refresh();
    } catch (error) {
      this.host.diagnostics?.record({
        event: 'activity.flush',
        outcome: 'failed',
        durationMs: Date.now() - startedAt,
        kind: diagnosticErrorKind(error),
      });
      // Keep the local snapshot and retry at the next hourly check.
    }
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.dirty) void this.flush();
  }

  private schedule() {
    if (this.timer || this.host.testMode || !this.adapter) return;
    const delay = HOUR_MS - (Date.now() % HOUR_MS) + 250;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void (this.dirty ? this.flush() : this.refresh()).finally(() => this.schedule());
    }, delay);
    (this.timer as unknown as { unref?: () => void }).unref?.();
  }

  private readDeviceId() {
    const key = this.host.storeKey + DEVICE_ID_KEY;
    try {
      const saved = localStorage.getItem(key);
      if (saved && /^[a-z0-9-]{8,80}$/i.test(saved)) return saved;
    } catch {
      // Local storage is optional; an ephemeral id still keeps shards distinct.
    }
    const value = createUuid();
    try {
      localStorage.setItem(key, value);
    } catch {
      /* no-op */
    }
    return value;
  }
}
