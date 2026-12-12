import test from 'node:test';
import assert from 'node:assert/strict';
import { invalidFixture, memorySiYuan, stubFetch } from './support.js';
import { SiYuanProgressRepository as ProgressStorage } from '../src/features/progress/adapters/SiYuanProgressRepository.js';
import { SiYuanConnectionRepository as ConnectionStorage } from '../src/features/connection/adapters/SiYuanConnectionRepository.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import {
  createProgressBackup,
  parseProgressBackup,
  ProgressStorageConflictError,
  ProgressStorageCorruptError,
} from '../src/features/progress/adapters/progressBackup.js';

const NAME = 'gamify-for-siyuan';
const MAIN = '/data/storage/petal/gamify-for-siyuan/progress.json';
const BACKUP = '/data/storage/petal/gamify-for-siyuan/progress.backup.json';
const CONNECTION = '/data/storage/petal/gamify-for-siyuan/connection.json';

function fileWrites(disk: ReturnType<typeof memorySiYuan>) {
  return disk.writes.filter((write) => !write.directory);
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

test('truncated main JSON recovers from a valid backup without writing during read', async () => {
  const disk = memorySiYuan();
  const state = rewarded(['sending', 'queued', 'sent']);
  disk.setRaw(MAIN, '{"version":1,"target":');
  disk.setJson(BACKUP, createProgressBackup(state, 7));
  const damagedMain = disk.files.get(MAIN);
  const writesBefore = disk.writes.length;
  const storage = new ProgressStorage(NAME, disk.fetcher);

  const recovered = await storage.read();

  assert.deepEqual(
    recovered?.rewards.map((reward) => reward.status),
    ['uncertain', 'queued', 'sent'],
  );
  assert.equal(disk.files.get(MAIN), damagedMain);
  assert.equal(disk.writes.length, writesBefore);

  recovered!.target = 21;
  await storage.write(recovered!);
  assert.deepEqual(await storage.read(), recovered);
  assert.equal(parseProgressBackup(JSON.parse(disk.files.get(BACKUP)!)).generation, 8);
});

test('a truncated backup never replaces a valid main file', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  disk.setJson(MAIN, state);
  disk.setRaw(BACKUP, '{"format":"gamify-progress-backup"');
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), ProgressStorageCorruptError);
  assert.deepEqual(JSON.parse(disk.files.get(MAIN)!), state);
});

test('main and backup both truncated fails closed', async () => {
  const disk = memorySiYuan();
  disk.setRaw(MAIN, '{"version":1');
  disk.setRaw(BACKUP, '{"format":"gamify-progress-backup"');
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), ProgressStorageCorruptError);
});

test('main and backup checksum disagreement fails closed', async () => {
  const disk = memorySiYuan();
  const mainState = newProgress();
  const backupState = newProgress();
  backupState.target = 9;
  disk.setJson(MAIN, mainState);
  disk.setJson(BACKUP, createProgressBackup(backupState, 3));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), ProgressStorageConflictError);
});

test('schema-incompatible main JSON is rejected before backup recovery is considered', async () => {
  const disk = memorySiYuan();
  disk.setJson(MAIN, { version: 2, target: 3 });
  disk.setJson(BACKUP, createProgressBackup(newProgress(), 1));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), /格式不正确/);
});

test('a missing main file with an existing backup fails closed', async () => {
  const disk = memorySiYuan();
  disk.setJson(BACKUP, createProgressBackup(newProgress(), 1));
  const storage = new ProgressStorage(NAME, disk.fetcher);

  await assert.rejects(storage.read(), ProgressStorageConflictError);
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
  await assert.rejects(storage.read(), ProgressStorageConflictError);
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
