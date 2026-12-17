import test from 'node:test';
import assert from 'node:assert/strict';
import { invalidFixture, memorySiYuan, stubFetch } from './support.js';
import { SiYuanProgressRepository as ProgressStorage } from '../src/features/progress/adapters/SiYuanProgressRepository.js';
import { SiYuanConnectionRepository as ConnectionStorage } from '../src/features/connection/adapters/SiYuanConnectionRepository.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import {
  createProgressBackup,
  parseProgressBackup,
  progressChecksum,
  ProgressStorageConflictError,
  ProgressStorageCorruptError,
} from '../src/features/progress/adapters/progressBackup.js';
import {
  ProgressStorageRecoveryRequiredError,
  type ProgressRecovery,
} from '../src/features/progress/application/ProgressRecovery.js';

const NAME = 'gamify-for-siyuan';
const MAIN = '/data/storage/petal/gamify-for-siyuan/progress.json';
const BACKUP = '/data/storage/petal/gamify-for-siyuan/progress.backup.json';
const CONNECTION = '/data/storage/petal/gamify-for-siyuan/connection.json';

function fileWrites(disk: ReturnType<typeof memorySiYuan>) {
  return disk.writes.filter((write) => !write.directory);
}

async function recoveryRequired(operation: Promise<unknown>): Promise<ProgressRecovery> {
  try {
    await operation;
  } catch (error) {
    if (error instanceof ProgressStorageRecoveryRequiredError) return error.recovery;
    throw error;
  }
  assert.fail('expected progress recovery to be required');
}

function recoveryArchives(disk: ReturnType<typeof memorySiYuan>) {
  return fileWrites(disk).filter((write) => write.path.includes('/progress.recovery-'));
}

function rewarded(statuses: Array<'queued' | 'sending' | 'uncertain' | 'sent'>) {
  const state = newProgress();
  state.rewards = statuses.map((status, index) => ({
    id: 'reward-' + index,
    status,
    created: index + 1,
    count: 1,
    sources: ['test'],
  }));
  return state;
}

test('first write verifies the backup before replacing the main progress file', async () => {
  const disk = memorySiYuan();
  const storage = new ProgressStorage(NAME, disk.fetcher);
  assert.equal(await storage.read(), null);
  const state = newProgress();
  state.target = 12;

  await storage.write(state);

  assert.deepEqual(
    fileWrites(disk).map((write) => write.path),
    [BACKUP, MAIN],
  );
  const envelope = parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!));
  assert.equal(envelope.format, 'gamify-progress-backup');
  assert.equal(envelope.formatVersion, 1);
  assert.equal(envelope.generation, 1);
  assert.equal(envelope.state.target, 12);
  assert.deepEqual(await storage.read(), state);
});

test('damaged main waits for an explicit archived recovery from the valid backup', async () => {
  const disk = memorySiYuan();
  const state = rewarded(['sending', 'queued', 'sent']);
  const damagedMain = '{"version":1,"target":';
  const originalBackup = JSON.stringify(createProgressBackup(state, 7));
  disk.setRaw(MAIN, damagedMain);
  disk.setRaw(BACKUP, originalBackup);
  const writesBefore = disk.writes.length;
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovery = await recoveryRequired(storage.read());

  assert.equal(recovery.reason, 'main-damaged');
  assert.equal(recovery.candidates.main.available, false);
  assert.equal(recovery.candidates.main.problem, 'syntax');
  assert.equal(recovery.candidates.backup.available, true);
  assert.deepEqual(recovery.candidates.backup.rewards, {
    queued: 1,
    sending: 1,
    uncertain: 0,
    sent: 1,
  });
  assert.equal(disk.files.get(MAIN), damagedMain);
  assert.equal(disk.writes.length, writesBefore);

  const recovered = await storage.recover('backup', recovery.token);

  assert.deepEqual(
    recovered.rewards.map((reward) => reward.status),
    ['uncertain', 'queued', 'sent'],
  );
  assert.deepEqual(await storage.read(), recovered);
  assert.deepEqual(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).state, recovered);
  assert.equal(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).generation, 8);
  const [archive] = recoveryArchives(disk);
  assert.ok(archive);
  assert.deepEqual(
    fileWrites(disk).map((write) => write.path),
    [archive.path, BACKUP, MAIN],
  );
  const archived = JSON.parse(disk.files.get(archive.path)!);
  assert.equal(archived.choice, 'backup');
  assert.equal(archived.candidates.main.rawText, damagedMain);
  assert.equal(archived.candidates.backup.rawText, originalBackup);
  assert.equal(archived.candidates.main.summary.problem, 'syntax');
});

test('a damaged backup waits for confirmation before rebuilding from the valid main', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  state.target = 5;
  disk.setJson(MAIN, state);
  disk.setRaw(BACKUP, '{"format":"gamify-progress-backup"');
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovery = await recoveryRequired(storage.read());

  assert.equal(recovery.reason, 'backup-damaged');
  assert.equal(recovery.candidates.main.available, true);
  assert.equal(recovery.candidates.backup.problem, 'syntax');
  assert.deepEqual(JSON.parse(disk.files.get(MAIN)!), state);
  const recovered = await storage.recover('main', recovery.token);
  assert.equal(recovered.target, 5);
  assert.equal(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).state.target, 5);
  assert.equal(recoveryArchives(disk).length, 1);
});

test('a null progress document is recoverable when the other snapshot is intact', async () => {
  for (const damaged of ['main', 'backup'] as const) {
    const disk = memorySiYuan();
    const state = newProgress();
    state.target = damaged === 'main' ? 14 : 15;
    if (damaged === 'main') {
      disk.setRaw(MAIN, 'null');
      disk.setJson(BACKUP, createProgressBackup(state, 3));
    } else {
      disk.setJson(MAIN, state);
      disk.setRaw(BACKUP, 'null');
    }
    const storage = new ProgressStorage(NAME, disk.fetcher);

    const recovery = await recoveryRequired(storage.read());

    assert.equal(recovery.candidates[damaged].available, false);
    assert.equal(
      recovery.candidates[damaged].problem,
      damaged === 'main' ? 'schema' : 'backup-invalid',
    );
    assert.equal(recovery.candidates[damaged === 'main' ? 'backup' : 'main'].available, true);
    const recovered = await storage.recover(damaged === 'main' ? 'backup' : 'main', recovery.token);
    assert.equal(recovered.target, state.target);
    assert.deepEqual(await storage.read(), recovered);
    assert.deepEqual(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).state, recovered);
  }

  const disk = memorySiYuan();
  disk.setRaw(MAIN, 'null');
  disk.setRaw(BACKUP, 'null');
  const storage = new ProgressStorage(NAME, disk.fetcher);
  await assert.rejects(storage.read(), ProgressStorageCorruptError);
});

test('archive failure leaves both original progress documents untouched', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  backupState.target = 6;
  const damagedMain = '{"version":1';
  const originalBackup = JSON.stringify(createProgressBackup(backupState, 2));
  disk.setRaw(MAIN, damagedMain);
  disk.setRaw(BACKUP, originalBackup);
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && String(form?.get('path')).includes('/progress.recovery-'))
      return { ok: true, status: 200, json: async () => ({ code: -1, msg: 'archive denied' }) };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);
  const recovery = await recoveryRequired(storage.read());

  await assert.rejects(storage.recover('backup', recovery.token), /archive denied/);

  assert.equal(disk.files.get(MAIN), damagedMain);
  assert.equal(disk.files.get(BACKUP), originalBackup);
  assert.equal(recoveryArchives(disk).length, 0);
});

test('a rebuild failure after archiving preserves the verified recovery archive', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  backupState.target = 6;
  const damagedMain = '{"version":1';
  const originalBackup = JSON.stringify(createProgressBackup(backupState, 2));
  disk.setRaw(MAIN, damagedMain);
  disk.setRaw(BACKUP, originalBackup);
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && form?.get('path') === BACKUP)
      return { ok: true, status: 200, json: async () => ({ code: -1, msg: 'backup locked' }) };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);
  const recovery = await recoveryRequired(storage.read());

  await assert.rejects(storage.recover('backup', recovery.token), /backup locked/);

  assert.equal(disk.files.get(MAIN), damagedMain);
  assert.equal(disk.files.get(BACKUP), originalBackup);
  assert.equal(recoveryArchives(disk).length, 1);
});

test('a recovery token becomes stale when either candidate changes', async () => {
  const disk = memorySiYuan();
  const mainState = newProgress();
  mainState.target = 2;
  const backupState = newProgress();
  backupState.target = 9;
  disk.setJson(MAIN, mainState);
  disk.setJson(BACKUP, createProgressBackup(backupState, 3));
  const storage = new ProgressStorage(NAME, disk.fetcher);
  const recovery = await recoveryRequired(storage.read());
  const changedMain = newProgress();
  changedMain.target = 11;
  disk.setJson(MAIN, changedMain);
  const filesBefore = new Map(disk.files);

  await assert.rejects(
    storage.recover('backup', recovery.token),
    (error: unknown) =>
      error instanceof ProgressStorageRecoveryRequiredError &&
      error.recovery.token !== recovery.token,
  );

  assert.deepEqual(disk.files, filesBefore);
  assert.equal(recoveryArchives(disk).length, 0);
});

test('choosing the main file rebuilds a matching backup with the next generation', async () => {
  const disk = memorySiYuan();
  const mainState = newProgress();
  mainState.target = 2;
  const backupState = newProgress();
  backupState.target = 9;
  disk.setJson(MAIN, mainState);
  disk.setJson(BACKUP, createProgressBackup(backupState, 3));
  const storage = new ProgressStorage(NAME, disk.fetcher);
  const recovery = await recoveryRequired(storage.read());

  const recovered = await storage.recover('main', recovery.token);

  const envelope = parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!));
  assert.equal(recovered.target, 2);
  assert.equal(envelope.generation, 4);
  assert.deepEqual(envelope.state, recovered);
  assert.equal(envelope.checksum, progressChecksum(JSON.parse(disk.files.get(MAIN)!)));
  assert.equal(recoveryArchives(disk).length, 1);
});
test('main and backup both truncated fails closed', async () => {
  const disk = memorySiYuan();
  disk.setRaw(MAIN, '{"version":1');
  disk.setRaw(BACKUP, '{"format":"gamify-progress-backup"');
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), ProgressStorageCorruptError);
});

test('checksum disagreement exposes both candidates and rebuilds from the chosen backup', async () => {
  const disk = memorySiYuan();
  const mainState = newProgress();
  mainState.target = 2;
  const backupState = rewarded(['sending', 'queued']);
  backupState.target = 9;
  disk.setJson(MAIN, mainState);
  disk.setJson(BACKUP, createProgressBackup(backupState, 3));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovery = await recoveryRequired(storage.read());

  assert.equal(recovery.reason, 'checksum-mismatch');
  assert.equal(recovery.candidates.main.target, 2);
  assert.equal(recovery.candidates.backup.target, 9);
  const recovered = await storage.recover('backup', recovery.token);
  assert.equal(recovered.target, 9);
  assert.equal(recovered.rewards[0].status, 'uncertain');
  assert.deepEqual(await storage.read(), recovered);
});

test('schema-incompatible main can be recovered from an intact backup', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  backupState.target = 8;
  disk.setJson(MAIN, { version: 2, target: 3 });
  disk.setJson(BACKUP, createProgressBackup(backupState, 1));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovery = await recoveryRequired(storage.read());

  assert.equal(recovery.candidates.main.problem, 'schema');
  assert.equal(recovery.candidates.backup.available, true);
  assert.equal((await storage.recover('backup', recovery.token)).target, 8);
});

test('a missing main file waits for explicit restoration from the backup', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  backupState.target = 7;
  disk.setJson(BACKUP, createProgressBackup(backupState, 4));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovery = await recoveryRequired(storage.read());

  assert.equal(recovery.reason, 'missing-main');
  assert.equal(recovery.candidates.main.problem, 'missing');
  assert.equal(recovery.candidates.backup.available, true);
  assert.equal((await storage.recover('backup', recovery.token)).target, 7);
  assert.deepEqual(JSON.parse(disk.files.get(MAIN)!), await storage.read());
});

test('legacy main progress remains readable and gains a backup on its first write', async () => {
  const disk = memorySiYuan();
  const legacy = newProgress();
  legacy.target = 4;
  disk.setJson(MAIN, legacy);
  const storage = new ProgressStorage(NAME, disk.fetcher);

  assert.deepEqual(await storage.read(), legacy);
  legacy.target = 6;
  await storage.write(legacy);

  assert.deepEqual(
    fileWrites(disk).map((write) => write.path),
    [BACKUP, MAIN],
  );
  const envelope = parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!));
  assert.equal(envelope.generation, 1);
  assert.equal(envelope.state.target, 6);
});

test('a failed main replacement restores the previously verified backup', async () => {
  const disk = memorySiYuan();
  let mainAttempts = 0;
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && form?.get('path') === MAIN && ++mainAttempts === 2)
      return { ok: true, status: 200, json: async () => ({ code: -1, msg: 'disk full' }) };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);
  const first = newProgress();
  first.target = 2;
  await storage.read();
  await storage.write(first);
  const second = newProgress();
  second.target = 8;

  await assert.rejects(storage.write(second), /disk full/);

  assert.deepEqual(JSON.parse(disk.files.get(MAIN)!), first);
  assert.deepEqual(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).state, first);
  assert.deepEqual(await storage.read(), first);
});

test('a first-write main failure leaves a backup that blocks unsafe later reads', async () => {
  const disk = memorySiYuan();
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && form?.get('path') === MAIN)
      return { ok: true, status: 200, json: async () => ({ code: -1, msg: 'disk full' }) };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);

  await assert.rejects(storage.write(newProgress()), /disk full/);

  assert.equal(disk.files.has(MAIN), false);
  assert.equal(disk.files.has(BACKUP), true);
  const recovery = await recoveryRequired(storage.read());
  assert.equal(recovery.reason, 'missing-main');
});

test('an unacknowledged main write keeps the matching backup after the server accepted it', async () => {
  const disk = memorySiYuan();
  const initial = newProgress();
  disk.setJson(MAIN, initial);
  disk.setJson(BACKUP, createProgressBackup(initial, 1));
  const storage = new ProgressStorage(
    NAME,
    stubFetch(async (url, options) => {
      const response = await disk.fetcher(url, options);
      const form = options.body instanceof FormData ? options.body : null;
      if (url === '/api/file/putFile' && form?.get('path') === MAIN)
        throw new TypeError('network interrupted after save');
      return response;
    }),
  );
  await storage.read();
  const next = rewarded(['queued']);

  await assert.rejects(storage.write(next), /network interrupted/);

  assert.equal(fileWrites(disk).length, 2);
  assert.deepEqual(await new ProgressStorage(NAME, disk.fetcher).read(), next);
});

test('damaged progress is preserved and cannot be overwritten silently', async () => {
  const disk = memorySiYuan();
  disk.setRaw(MAIN, '{"version":1');
  disk.setRaw(BACKUP, '{"format":"gamify-progress-backup"');
  const filesBefore = new Map(disk.files);
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.write(newProgress()), ProgressStorageCorruptError);

  assert.deepEqual(disk.files, filesBefore);
  assert.equal(fileWrites(disk).length, 0);
});

test('two repositories that observed the same state cannot both write it', async () => {
  const disk = memorySiYuan();
  const a = new ProgressStorage(NAME, disk.fetcher);
  const b = new ProgressStorage(NAME, disk.fetcher);
  assert.equal(await a.read(), null);
  assert.equal(await b.read(), null);
  const first = newProgress();
  first.target = 2;
  const second = newProgress();
  second.target = 3;

  await a.write(first);

  await assert.rejects(b.write(second), ProgressStorageConflictError);
  assert.deepEqual(await b.read(), first);
});

test('a delayed backup write cannot replace progress committed since the initial read', async () => {
  const disk = memorySiYuan();
  const initial = newProgress();
  disk.setJson(MAIN, initial);
  disk.setJson(BACKUP, createProgressBackup(initial, 1));
  let backupWriteStarted!: () => void;
  const started = new Promise<void>((resolve) => (backupWriteStarted = resolve));
  let resumeBackupWrite!: () => void;
  const resume = new Promise<void>((resolve) => (resumeBackupWrite = resolve));
  const a = new ProgressStorage(
    NAME,
    stubFetch(async (url, options) => {
      const form = options.body instanceof FormData ? options.body : null;
      if (url === '/api/file/putFile' && form?.get('path') === BACKUP) {
        backupWriteStarted();
        await resume;
      }
      return disk.fetcher(url, options);
    }),
  );
  const b = new ProgressStorage(NAME, disk.fetcher);
  await Promise.all([a.read(), b.read()]);

  const aState = rewarded(['queued']);
  const bState = rewarded(['queued']);
  bState.rewards[0]!.id = 'reward-from-second-device';
  const writing = a.write(aState);
  const rejected = assert.rejects(writing, ProgressStorageConflictError);
  await started;
  try {
    await b.write(bState);
  } finally {
    resumeBackupWrite();
  }
  await rejected;

  assert.deepEqual(JSON.parse(disk.files.get(MAIN)!), bState);
  const recovery = await recoveryRequired(a.read());
  assert.equal(recovery.reason, 'checksum-mismatch');
  assert.equal(recovery.candidates.main.rewards.queued, 1);
  assert.equal(recovery.candidates.backup.rewards.queued, 1);
});

test('storage notifications only report an external change when progress content differs', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  state.target = 2;
  disk.setJson(MAIN, state);
  disk.setJson(BACKUP, createProgressBackup(state, 1));
  const storage = new ProgressStorage(NAME, disk.fetcher);
  await storage.read();

  assert.equal(await storage.hasExternalProgressChange(), false);
  disk.setJson('/data/storage/petal/gamify-for-siyuan/activity/device.json', {
    day: '2026-12-15',
  });
  assert.equal(await storage.hasExternalProgressChange(), false);

  const local = structuredClone(state);
  local.target = 3;
  await storage.write(local);
  assert.equal(await storage.hasExternalProgressChange(), false);

  const external = structuredClone(local);
  external.target = 5;
  disk.setJson(MAIN, external);
  disk.setJson(BACKUP, createProgressBackup(external, 3));
  assert.equal(await storage.hasExternalProgressChange(), true);

  disk.setRaw(MAIN, '{"version":1');
  assert.equal(await storage.hasExternalProgressChange(), true);
});

test('an in-progress local write cannot look like an external progress change', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  state.target = 1;
  disk.setJson(MAIN, state);
  disk.setJson(BACKUP, createProgressBackup(state, 1));
  let mainWriteStarted!: () => void;
  const started = new Promise<void>((resolve) => (mainWriteStarted = resolve));
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && form?.get('path') === MAIN) {
      mainWriteStarted();
      await waiting;
    }
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);
  await storage.read();
  const next = structuredClone(state);
  next.target = 2;

  const writing = storage.write(next);
  await started;
  assert.equal(await storage.hasExternalProgressChange(), false);
  release();
  await writing;
  assert.equal(await storage.hasExternalProgressChange(), false);
});

test('invalid state is rejected before any file request', async () => {
  let requests = 0;
  const storage = new ProgressStorage(
    NAME,
    stubFetch(async () => {
      requests++;
      return { ok: true, status: 200, json: async () => ({ code: 0 }) };
    }),
  );

  await assert.rejects(storage.write(invalidFixture({ version: 1, target: 4 })), /格式不正确/);
  assert.equal(requests, 0);
});

test('kernel error responses are never treated as successful writes', async () => {
  const disk = memorySiYuan();
  const fetcher = stubFetch(async (url, options) => {
    const form = options.body instanceof FormData ? options.body : null;
    if (url === '/api/file/putFile' && form?.get('isDir') !== 'true')
      return { ok: true, status: 200, json: async () => ({ code: -1, msg: 'disk full' }) };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);

  await assert.rejects(storage.write(newProgress()), /disk full/);
  assert.equal(fileWrites(disk).length, 0);
});

test('transport failures are not misclassified as damaged JSON', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  disk.setJson(MAIN, state);
  disk.setJson(BACKUP, createProgressBackup(state, 1));
  const fetcher = stubFetch(async (url, options) => {
    const body = url === '/api/file/getFile' ? JSON.parse(String(options.body)) : null;
    if (body?.path === MAIN) return { ok: false, status: 500 };
    return disk.fetcher(url, options);
  });
  const storage = new ProgressStorage(NAME, fetcher);

  await assert.rejects(storage.read(), /HTTP 500/);
});

test('shared connection round trips separately from reward progress and clears the token on opt-out', async () => {
  const disk = memorySiYuan();
  const store = new ConnectionStorage(NAME, disk.fetcher);
  assert.equal(await store.read(), null);
  const value = {
    userId: '11111111-1111-4111-8111-111111111111',
    token: '22222222-2222-4222-8222-222222222222',
  };
  await store.save(value);
  assert.deepEqual(await store.read(), { ...value, syncCredentials: true });
  await store.clear();
  assert.deepEqual(JSON.parse(disk.files.get(CONNECTION)!), { version: 1, enabled: false });
  assert.equal(await store.read(), null);
});

test('corrupt shared connection and failed opt-out are reported', async () => {
  const disk = memorySiYuan();
  disk.setJson(CONNECTION, { version: 1, enabled: true, userId: 'bad', token: 'bad' });
  const store = new ConnectionStorage(NAME, disk.fetcher);
  await assert.rejects(store.read(), /同步连接信息格式不正确/);
  store.fetcher = stubFetch(async () => ({
    ok: true,
    json: async () => ({ code: -1, msg: 'disk full' }),
  }));
  await assert.rejects(store.clear(), /disk full/);
});
