import { JsonFileStore, type FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import type { ProgressRepository } from '../application/persistence.js';
import type { ProgressState } from '../domain/types.js';
import type { TaskRewardProgress } from '../../task/adapters/TaskRewardQueue.js';
import { parseProgress } from './progressSchema.js';
import {
  createProgressBackup,
  parseProgressBackup,
  progressChecksum,
  ProgressStorageConflictError,
  ProgressStorageCorruptError,
  recoverProgressBackup,
  type ProgressBackup,
} from './progressBackup.js';

type Inspection =
  | { kind: 'empty'; checksum: null; state: null; backup: null }
  | { kind: 'legacy'; checksum: string; state: TaskRewardProgress; backup: null }
  | {
      kind: 'valid' | 'recovered';
      checksum: string;
      state: TaskRewardProgress;
      backup: ProgressBackup;
    };

function syntaxError(error: unknown): boolean {
  if (error instanceof SyntaxError) return true;
  if (typeof error !== 'object' || error === null) return false;
  const name = Reflect.get(error, 'name');
  return name === 'SyntaxError' || name === 'JsonDocumentSyntaxError';
}

/**
 * Version-1 main document plus one bounded, checksummed backup.
 * Reads recover only a syntactically truncated main file; writes preserve a valid prior backup on failure.
 */
export class SiYuanProgressRepository implements ProgressRepository {
  private readonly main: JsonFileStore;
  private readonly backup: JsonFileStore;
  private observed?: string | null;

  constructor(name: string, fetcher?: FileFetcher) {
    const transport = fetcher ?? ((input, init) => fetch(input, init));
    this.main = new JsonFileStore(name, 'progress.json', transport);
    this.backup = new JsonFileStore(name, 'progress.backup.json', transport);
  }

  get path(): string {
    return this.main.path;
  }

  get fetcher(): FileFetcher {
    return this.main.fetcher;
  }

  set fetcher(value: FileFetcher) {
    this.main.fetcher = value;
    this.backup.fetcher = value;
  }

  private async inspect(): Promise<Inspection> {
    let mainValue: unknown | null;
    let backupValue: unknown | null;
    let mainSyntaxDamaged = false;
    let backupSyntaxDamaged = false;

    try {
      mainValue = await this.main.read();
    } catch (error) {
      if (!syntaxError(error)) throw error;
      mainValue = null;
      mainSyntaxDamaged = true;
    }
    try {
      backupValue = await this.backup.read();
    } catch (error) {
      if (!syntaxError(error)) throw error;
      backupValue = null;
      backupSyntaxDamaged = true;
    }

    if (mainValue === null && !mainSyntaxDamaged && backupValue === null && !backupSyntaxDamaged) {
      return { kind: 'empty', checksum: null, state: null, backup: null };
    }
    if (mainValue === null && !mainSyntaxDamaged) {
      throw new ProgressStorageConflictError(
        '主进度文件缺失但备份仍存在，已停止读取以保护已有记录',
      );
    }
    if (mainSyntaxDamaged) {
      if (backupValue === null || backupSyntaxDamaged) throw new ProgressStorageCorruptError();
      const backup = parseProgressBackup(backupValue);
      const state = recoverProgressBackup(backup);
      return {
        kind: 'recovered',
        checksum: progressChecksum(state),
        state,
        backup,
      };
    }

    const state = parseProgress(mainValue);
    const checksum = progressChecksum(state);
    if (backupValue === null && !backupSyntaxDamaged) {
      return { kind: 'legacy', checksum, state, backup: null };
    }
    if (backupSyntaxDamaged) throw new ProgressStorageCorruptError();

    const backup = parseProgressBackup(backupValue);
    if (backup.checksum !== checksum) {
      throw new ProgressStorageConflictError(
        '主进度文件与备份内容不一致，已停止读取以保护已有记录',
      );
    }
    return { kind: 'valid', checksum, state, backup };
  }

  async read(): Promise<ProgressState | null> {
    const current = await this.inspect();
    this.observed = current.checksum;
    return current.state;
  }

  private async restoreBackup(current: Inspection): Promise<void> {
    const fallback =
      current.backup ?? (current.state ? createProgressBackup(current.state, 1) : null);
    if (!fallback) return;
    try {
      await this.backup.write(fallback);
      const value = await this.backup.read();
      if (value === null) return;
      const restored = parseProgressBackup(value);
      if (restored.checksum !== fallback.checksum) return;
    } catch {
      // The primary write/re-read error remains the actionable failure.
    }
  }

  private async verifyBackup(expected: ProgressBackup): Promise<void> {
    const value = await this.backup.read();
    if (value === null) throw new ProgressStorageConflictError('进度备份写入后无法读回');
    const actual = parseProgressBackup(value);
    if (actual.generation !== expected.generation || actual.checksum !== expected.checksum) {
      throw new ProgressStorageConflictError('进度备份写入后校验不一致');
    }
  }

  private async verifyMain(expectedChecksum: string): Promise<void> {
    const value = await this.main.read();
    if (value === null) throw new ProgressStorageConflictError('主进度文件写入后无法读回');
    const actualChecksum = progressChecksum(parseProgress(value));
    if (actualChecksum !== expectedChecksum) {
      throw new ProgressStorageConflictError('主进度文件写入后校验不一致');
    }
  }

  async write(state: ProgressState): Promise<void> {
    const document = parseProgress(state);
    const checksum = progressChecksum(document);
    const current = await this.inspect();

    if (this.observed === undefined && current.kind !== 'empty') {
      throw new ProgressStorageConflictError('写入前未确认现有进度，已停止以保护已有记录');
    }
    if (this.observed !== undefined && this.observed !== current.checksum) {
      throw new ProgressStorageConflictError('其他设备已更新进度文件，已停止本次写入');
    }
    if (current.kind === 'recovered' && this.observed === undefined) {
      throw new ProgressStorageCorruptError();
    }

    const generation = (current.backup?.generation ?? 0) + 1;
    const nextBackup = createProgressBackup(document, generation);
    let backupTouched = false;
    try {
      backupTouched = true;
      await this.backup.write(nextBackup);
      await this.verifyBackup(nextBackup);
      await this.main.write(document);
      await this.verifyMain(nextBackup.checksum);
      this.observed = checksum;
    } catch (error) {
      if (backupTouched) await this.restoreBackup(current);
      throw error;
    }
  }
}
