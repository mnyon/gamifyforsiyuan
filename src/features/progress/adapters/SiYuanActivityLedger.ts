import { JsonDirectoryStore } from '../../../adapters/siyuan/JsonDirectoryStore.js';
import { JsonFileStore, type FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import type { ActivityShard } from '../domain/ActivityLedger.js';
import { parseActivityShard } from './activityShardSchema.js';

const SHARD_NAME = /^([a-z0-9-]{8,80})\.json$/i;

export class SiYuanActivityLedger {
  private readonly directory: JsonDirectoryStore;
  private directoryReady = false;
  constructor(
    private readonly name: string,
    private readonly deviceId: string,
    private readonly fetcher: FileFetcher = (input, init) => fetch(input, init),
  ) {
    if (!/^[a-z0-9-]{8,80}$/i.test(deviceId)) throw new Error('活动设备标识不正确');
    this.directory = new JsonDirectoryStore(name, 'activity', fetcher);
  }
  async readAll(): Promise<ActivityShard[]> {
    const entries = await this.directory.list();
    this.directoryReady = true;
    const shards: ActivityShard[] = [];
    for (const entry of entries) {
      if (entry.isDir || entry.isSymlink) continue;
      const match = SHARD_NAME.exec(entry.name);
      if (!match) continue;
      try {
        const value = await new JsonFileStore(
          this.name,
          entry.name,
          this.fetcher,
          'activity',
        ).read();
        if (value === null) continue;
        const shard = parseActivityShard(value);
        if (shard.deviceId === match[1]) shards.push(shard);
      } catch {
        // Activity is display telemetry. One bad shard must not hide the rest.
      }
    }
    return shards;
  }
  async write(shard: ActivityShard): Promise<void> {
    if (shard.deviceId !== this.deviceId) throw new Error('活动分片设备不匹配');
    try {
      if (!this.directoryReady) {
        await this.directory.ensure();
        this.directoryReady = true;
      }
      await new JsonFileStore(this.name, this.deviceId + '.json', this.fetcher, 'activity').write(
        parseActivityShard(shard),
      );
    } catch (error) {
      this.directoryReady = false;
      throw error;
    }
  }
}
