import {
  JsonDocumentSyntaxError,
  JsonFileStore,
  type FileFetcher,
} from '../../../adapters/siyuan/JsonFileStore.js';
import type { ProgressRepository } from '../application/persistence.js';
import {
  ProgressStorageRecoveryRequiredError,
  type ProgressRecovery,
  type ProgressRecoveryCandidate,
  type ProgressRecoveryChoice,
} from '../application/ProgressRecovery.js';
import type { ProgressState, RewardStatus } from '../domain/types.js';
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

interface CandidateData extends ProgressRecoveryCandidate {
  text: string | null;
  state?: TaskRewardProgress;
  envelope?: ProgressBackup;
}
interface RecoveryData {
  recovery: ProgressRecovery;
  main: CandidateData;
  backup: CandidateData;
}
type Inspection =
  | { kind: 'empty'; checksum: null; state: null; backup: null }
  | { kind: 'legacy'; checksum: string; state: TaskRewardProgress; backup: null }
  | {
      kind: 'valid';
      checksum: string;
      state: TaskRewardProgress;
      backup: ProgressBackup;
    }
  | { kind: 'recovery'; data: RecoveryData };
type Reading =
  | { kind: 'missing'; text: null }
  | { kind: 'ok'; value: unknown; text: string }
  | { kind: 'syntax'; text: string | null };

function summary(
  source: 'main' | 'backup',
  state: TaskRewardProgress | undefined,
  generation: number | null,
  checksum: string | null,
  problem?: ProgressRecoveryCandidate['problem'],
): CandidateData {
  const rewards: Record<RewardStatus, number> = {
    queued: 0,
    sending: 0,
    uncertain: 0,
    sent: 0,
  };
  for (const reward of state?.rewards ?? []) rewards[reward.status]++;
  return {
    source,
    available: state !== undefined,
    ...(problem && { problem }),
    target: state?.target ?? null,
    total: state?.total ?? 0,
    rewards,
    activityDays: Object.keys(state?.activity?.days ?? {}).length,
    generation,
    checksum,
    text: null,
    ...(state && { state }),
  };
}
function damaged(
  source: 'main' | 'backup',
  problem: ProgressRecoveryCandidate['problem'],
  text: string | null,
): CandidateData {
  return { ...summary(source, undefined, null, null, problem), text };
}
function fingerprint(text: string | null): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text ?? '<missing>')) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}
function recoveryReason(main: CandidateData, backup: CandidateData): ProgressRecovery['reason'] {
  if (!main.available) return main.problem === 'missing' ? 'missing-main' : 'main-damaged';
  if (!backup.available) return 'backup-damaged';
  return 'checksum-mismatch';
}
function publicCandidate(candidate: CandidateData): ProgressRecoveryCandidate {
  return {
    source: candidate.source,
    available: candidate.available,
    ...(candidate.problem && { problem: candidate.problem }),
    target: candidate.target,
    total: candidate.total,
    rewards: candidate.rewards,
    activityDays: candidate.activityDays,
    generation: candidate.generation,
    checksum: candidate.checksum,
  };
}

/** Version-1 main document plus one checksummed backup with explicit, archived recovery. */
export class SiYuanProgressRepository implements ProgressRepository {
  private readonly main: JsonFileStore;
  private readonly backup: JsonFileStore;
  private observed?: string | null;
  private mutations = 0;
  private mutationEpoch = 0;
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
  private async reading(store: JsonFileStore): Promise<Reading> {
    try {
      const document = await store.readDocument();
      return document
        ? { kind: 'ok', value: document.value, text: document.text }
        : { kind: 'missing', text: null };
    } catch (error) {
      if (error instanceof JsonDocumentSyntaxError)
        return { kind: 'syntax', text: error.sourceText ?? null };
      throw error;
    }
  }
  private async inspect(): Promise<Inspection> {
    const [main, backup] = await Promise.all([this.reading(this.main), this.reading(this.backup)]);
    let mainCandidate: CandidateData;
    if (main.kind === 'missing') mainCandidate = damaged('main', 'missing', null);
    else if (main.kind === 'syntax') mainCandidate = damaged('main', 'syntax', main.text);
    else {
      try {
        const state = parseProgress(main.value);
        mainCandidate = {
          ...summary('main', state, null, progressChecksum(state)),
          text: main.text,
        };
      } catch {
        mainCandidate = damaged('main', 'schema', main.text);
      }
    }
    let backupCandidate: CandidateData;
    if (backup.kind === 'missing') backupCandidate = damaged('backup', 'missing', null);
    else if (backup.kind === 'syntax') backupCandidate = damaged('backup', 'syntax', backup.text);
    else {
      try {
        const envelope = parseProgressBackup(backup.value);
        const state = envelope.state;
        backupCandidate = {
          ...summary('backup', state, envelope.generation, envelope.checksum),
          text: backup.text,
          envelope,
        };
      } catch {
        backupCandidate = damaged('backup', 'backup-invalid', backup.text);
      }
    }
    if (!mainCandidate.available && !backupCandidate.available) {
      if (mainCandidate.problem === 'missing' && backupCandidate.problem === 'missing')
        return { kind: 'empty', checksum: null, state: null, backup: null };
      throw new ProgressStorageCorruptError();
    }
    if (mainCandidate.available && backupCandidate.available) {
      if (mainCandidate.checksum === backupCandidate.checksum) {
        return {
          kind: 'valid',
          checksum: mainCandidate.checksum!,
          state: mainCandidate.state!,
          backup: backupCandidate.envelope!,
        };
      }
    } else if (mainCandidate.available && backupCandidate.problem === 'missing') {
      return {
        kind: 'legacy',
        checksum: mainCandidate.checksum!,
        state: mainCandidate.state!,
        backup: null,
      };
    }
    const token = fingerprint(mainCandidate.text) + fingerprint(backupCandidate.text);
    const data: RecoveryData = {
      recovery: {
        token,
        reason: recoveryReason(mainCandidate, backupCandidate),
        candidates: {
          main: publicCandidate(mainCandidate),
          backup: publicCandidate(backupCandidate),
        },
      },
      main: mainCandidate,
      backup: backupCandidate,
    };
    return { kind: 'recovery', data };
  }
  async read(): Promise<ProgressState | null> {
    const current = await this.inspect();
    if (current.kind === 'recovery')
      throw new ProgressStorageRecoveryRequiredError(current.data.recovery);
    this.observed = current.checksum;
    return current.state;
  }
  private async mutate<T>(operation: () => Promise<T>): Promise<T> {
    this.mutations++;
    this.mutationEpoch++;
    try {
      return await operation();
    } finally {
      this.mutations--;
      this.mutationEpoch++;
    }
  }
  /** A host storage notification is only actionable when progress itself changed. */
  async hasExternalProgressChange(): Promise<boolean> {
    if (this.observed === undefined || this.mutations > 0) return false;
    const epoch = this.mutationEpoch;
    let current: Inspection;
    try {
      current = await this.inspect();
    } catch (error) {
      if (error instanceof ProgressStorageCorruptError) return true;
      throw error;
    }
    if (this.mutations > 0 || epoch !== this.mutationEpoch) return false;
    if (current.kind === 'recovery') return true;
    if (current.kind === 'empty') return this.observed !== null;
    return current.checksum !== this.observed;
  }
  private async verifyBackup(expected: ProgressBackup): Promise<void> {
    const value = await this.backup.read();
    if (value === null) throw new ProgressStorageConflictError('进度备份写入后无法读回');
    const actual = parseProgressBackup(value);
    if (actual.generation !== expected.generation || actual.checksum !== expected.checksum)
      throw new ProgressStorageConflictError('进度备份写入后校验不一致');
  }
  private async mainChecksum(): Promise<string | null> {
    const value = await this.main.readDocument();
    return value === null ? null : progressChecksum(parseProgress(value.value));
  }
  private async verifyPair(expected: ProgressBackup): Promise<void> {
    const [mainChecksum] = await Promise.all([this.mainChecksum(), this.verifyBackup(expected)]);
    if (mainChecksum !== expected.checksum)
      throw new ProgressStorageConflictError('主进度文件写入后校验不一致');
  }
  private async restoreBackup(
    current: Exclude<Inspection, { kind: 'recovery' }>,
    attempted: ProgressBackup,
  ): Promise<void> {
    const fallback =
      current.kind === 'legacy'
        ? createProgressBackup(current.state, 1)
        : current.kind === 'valid'
          ? current.backup
          : null;
    if (!fallback) return;
    try {
      const [mainChecksum] = await Promise.all([this.mainChecksum(), this.verifyBackup(attempted)]);
      if (mainChecksum !== current.checksum) return;
      await this.backup.write(fallback);
      await this.verifyBackup(fallback);
    } catch {
      // The primary write error remains actionable; the archive/recovery path owns conflicts.
    }
  }
  private async archive(data: RecoveryData, choice: ProgressRecoveryChoice): Promise<void> {
    const archive = {
      format: 'gamify-progress-recovery-archive',
      formatVersion: 1,
      archivedAt: new Date().toISOString(),
      token: data.recovery.token,
      reason: data.recovery.reason,
      choice,
      paths: { main: this.main.path, backup: this.backup.path },
      candidates: {
        main: { summary: publicCandidate(data.main), rawText: data.main.text },
        backup: { summary: publicCandidate(data.backup), rawText: data.backup.text },
      },
    };
    const suffix = Date.now() + '-' + data.recovery.token.slice(0, 8);
    const name = this.path.split('/')[4];
    const archiveStore = new JsonFileStore(
      name,
      'progress.recovery-' + suffix + '.json',
      this.fetcher,
    );
    await archiveStore.write(archive);
    const readBack = await archiveStore.read();
    if (JSON.stringify(readBack) !== JSON.stringify(archive))
      throw new ProgressStorageConflictError('恢复归档写入后校验不一致');
  }
  async recover(choice: ProgressRecoveryChoice, expectedToken: string): Promise<ProgressState> {
    return this.mutate(async () => {
      const current = await this.inspect();
      if (current.kind !== 'recovery')
        throw new ProgressStorageConflictError('进度文件已变化，请重新读取后再确认');
      if (current.data.recovery.token !== expectedToken)
        throw new ProgressStorageRecoveryRequiredError(current.data.recovery);
      const selected = choice === 'main' ? current.data.main : current.data.backup;
      if (!selected.available || !selected.state)
        throw new ProgressStorageConflictError('所选进度文件不可用，请选择另一份');
      await this.archive(current.data, choice);
      const state =
        choice === 'backup'
          ? structuredClone(recoverProgressBackup(selected.envelope!))
          : structuredClone(selected.state);
      const generation = (current.data.backup.generation ?? 0) + 1;
      const nextBackup = createProgressBackup(state, generation);
      const latest = await this.inspect();
      if (latest.kind !== 'recovery' || latest.data.recovery.token !== expectedToken)
        throw new ProgressStorageConflictError('进度文件已变化，请重新读取后再确认');
      await this.backup.write(nextBackup);
      const [mainBefore] = await Promise.all([
        this.reading(this.main),
        this.verifyBackup(nextBackup),
      ]);
      if (fingerprint(mainBefore.text) !== fingerprint(current.data.main.text))
        throw new ProgressStorageConflictError('恢复期间主进度已变化，请重新读取后再确认');
      await this.main.write(state);
      await this.verifyPair(nextBackup);
      this.observed = nextBackup.checksum;
      return structuredClone(state);
    });
  }
  async write(state: ProgressState): Promise<void> {
    const document = parseProgress(state);
    const checksum = progressChecksum(document);
    return this.mutate(async () => {
      const current = await this.inspect();
      if (current.kind === 'recovery')
        throw new ProgressStorageRecoveryRequiredError(current.data.recovery);
      if (this.observed === undefined && current.kind !== 'empty')
        throw new ProgressStorageConflictError('写入前未确认现有进度，已停止以保护已有记录');
      if (this.observed !== undefined && this.observed !== current.checksum)
        throw new ProgressStorageConflictError('其他设备已更新进度文件，已停止本次写入');
      const generation = (current.backup?.generation ?? 0) + 1;
      const nextBackup = createProgressBackup(document, generation);
      try {
        await this.backup.write(nextBackup);
        const [mainBefore] = await Promise.all([
          this.mainChecksum(),
          this.verifyBackup(nextBackup),
        ]);
        if (mainBefore !== current.checksum)
          throw new ProgressStorageConflictError('写入期间主进度已变化，已停止本次写入');
        await this.main.write(document);
        await this.verifyPair(nextBackup);
        this.observed = checksum;
      } catch (error) {
        await this.restoreBackup(current, nextBackup);
        throw error;
      }
    });
  }
}
