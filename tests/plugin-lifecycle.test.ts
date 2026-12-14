import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import { Diagnostics } from '../src/plugin/Diagnostics.js';
import { invalidFixture, memorySiYuan } from './support.js';
import { createProgressBackup } from '../src/features/progress/adapters/progressBackup.js';
import type { ProgressRecovery } from '../src/features/progress/application/ProgressRecovery.js';
import { plugin, progressStub } from './plugin-harness.js';

test('SiYuan kernel property cannot shadow the plugin HTTP method', () => {
  const p = plugin();
  assert.equal(typeof Reflect.get(p, 'kernel'), 'object');
  assert.equal(typeof p.requestSiYuan, 'function');
});

test('browser clients open a commission block through the matching SiYuan editor API', () => {
  const id = '20261211090000-abcdefg';
  for (const frontend of ['browser-desktop', 'browser-mobile']) {
    const app = {};
    const calls: string[] = [];
    const p = plugin(false, {
      require: () => ({
        Plugin: class {
          app = app;
        },
        getFrontend: () => frontend,
        openTab: (options: { app: object; doc: { id: string; action: string[] } }) => {
          assert.equal(options.app, app);
          assert.equal(options.doc.action[0], 'cb-get-hl');
          calls.push(`browser-desktop:${options.doc.id}`);
        },
        openMobileFileById: async (hostApp: object, blockId: string) => {
          assert.equal(hostApp, app);
          calls.push(`browser-mobile:${blockId}`);
          return true;
        },
      }),
    });
    assert.equal(p.openNote(id), true);
    assert.deepEqual(calls, [`${frontend}:${id}`]);
  }
});

test('save failures retain the kernel explanation and pause scoring', async () => {
  const p = plugin();
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    'desktop',
    'desktop',
  );
  p.diagnostics = diagnostics;
  Reflect.deleteProperty(p, 'persist');
  p.progressStorage = progressStub({
    write: async () => {
      throw new Error('disk full');
    },
  });
  await assert.rejects(p.persist(), /disk full/);
  assert.equal(p.storageFailed, true);
  const blocked = JSON.parse(diagnostics.export()).entries.filter(
    (entry: { event: string }) => entry.event === 'progress.blocked',
  );
  assert.deepEqual(
    blocked.map((entry: { reason: string }) => entry.reason),
    ['persist-failed'],
  );
});

test('edit diagnostics distinguish blocked writers without per-keystroke noise', () => {
  const p = plugin();
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    'desktop',
    'desktop',
  );
  p.diagnostics = diagnostics;
  p.active = true;
  p.activity = invalidFixture({ record: () => ({ maintenance: 0, weight: 0 }) });
  p.activityLedgerFlow.noteLocalActivity = () => {};
  p.view.maintainBlock = () => {};
  p.view.editingFeedback = () => {};
  p.view.unlockSound = async () => {};
  const edit = {
    id: '20261212070000-abcdefg',
    inserted: 1,
    deleted: 0,
    previousUpdated: null,
  };

  p.recordEdits([edit], 1);
  p.recordEdits([edit], 2);
  p.storageFailed = true;
  p.recordEdits([edit], 3);
  p.recordEdits([edit], 4);
  p.storageFailed = false;
  p.active = false;
  p.recordEdits([edit], 5);
  p.active = true;
  p.disposed = true;
  p.recordEdits([edit], 6);
  clearTimeout(p.activitySaveTimer);

  const editEvents = JSON.parse(diagnostics.export())
    .entries.filter((entry: { event: string }) => entry.event.startsWith('edit.'))
    .map((entry: { event: string; reason?: string }) => ({
      event: entry.event,
      ...(entry.reason && { reason: entry.reason }),
    }));
  assert.deepEqual(editEvents, [
    { event: 'edit.tracked' },
    { event: 'edit.skipped', reason: 'storage-failed' },
    { event: 'edit.skipped', reason: 'inactive' },
    { event: 'edit.skipped', reason: 'disposed' },
  ]);
});

test('overlapping progress writes preserve snapshot order', async () => {
  const p = plugin();
  Reflect.deleteProperty(p, 'persist');
  p.testMode = false;
  const writes: number[] = [];
  let release!: () => void;
  p.progressStorage = progressStub({
    write: async (state) => {
      writes.push(state.total);
      if (writes.length === 1)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
    },
  });
  p.engine.state.total = 1;
  const first = p.persist();
  await new Promise<void>((resolve) => setImmediate(resolve));
  p.engine.state.total = 2;
  const second = p.persist();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(writes, [1]);
  release!();
  await Promise.all([first, second]);
  assert.deepEqual(writes, [1, 2]);
});

test('onunload waits for in-flight persistence before releasing the writer lock', async () => {
  const p = plugin();
  let release!: () => void;
  let released = false;
  p.persistenceInFlight = new Promise<void>((resolve) => (release = resolve));
  p.releaseLock = () => (released = true);

  p.onunload();
  await new Promise<void>((resolve) => setImmediate(resolve));

  assert.equal(p.disposed, true);
  assert.equal(released, false);
  release();
  await p.unloadPersistence;
  assert.equal(released, true);
});

test('onunload flushes a pending activity save before releasing the writer lock', async () => {
  const p = plugin();
  let release!: () => void;
  let persisted = false;
  let released = false;
  p.activitySaveTimer = setTimeout(() => {}, 60_000);
  p.persist = async () => {
    await new Promise<void>((resolve) => (release = resolve));
    persisted = true;
  };
  p.releaseLock = () => (released = true);

  p.onunload();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(persisted, false);
  assert.equal(released, false);

  release();
  await p.unloadPersistence;
  assert.equal(persisted, true);
  assert.equal(released, true);
});

test('onunload still releases the writer lock when persistence fails', async () => {
  const p = plugin();
  let released = false;
  p.activitySaveTimer = setTimeout(() => {}, 60_000);
  p.persist = async () => {
    throw new Error('disk full');
  };
  p.releaseLock = () => (released = true);

  p.onunload();
  await p.unloadPersistence;

  assert.equal(released, true);
});

test('external progress update cancels queued plugin writes without restarting the writer', async () => {
  const p = plugin(false);
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    'desktop',
    'desktop',
  );
  p.diagnostics = diagnostics;
  Reflect.deleteProperty(p, 'persist');
  p.testMode = false;
  p.engine.state = newProgress();
  let release!: () => void;
  const writes: number[] = [];
  p.progressStorage = progressStub({
    write: async (snapshot) => {
      writes.push(snapshot.total);
      await new Promise<void>((resolve) => (release = resolve));
    },
  });
  p.engine.state.total = 1;
  const first = p.persist();
  p.engine.state.total = 2;
  const second = p.persist();
  const results = Promise.allSettled([first, second]);
  await new Promise<void>((resolve) => setImmediate(resolve));
  p.onDataChanged();
  release!();
  const [a, b] = await results;
  assert.equal(a.status, 'fulfilled');
  assert.equal(b.status, 'rejected');
  assert.deepEqual(writes, [1]);
  assert.equal(p.storageFailed, true);
  await assert.rejects(p.persist(), /已暂停奖励/);
  assert.deepEqual(writes, [1]);
  const blocked = JSON.parse(diagnostics.export()).entries.filter(
    (entry: { event: string }) => entry.event === 'progress.blocked',
  );
  assert.deepEqual(
    blocked.map((entry: { reason: string }) => entry.reason),
    ['external-change'],
  );
});

test('corrupt persisted progress stops writer initialization before observations or writes', async () => {
  const calls: Array<{ url: string; path?: string }> = [];
  const p = plugin(false, {
    fetch: async (url: string, init?: RequestInit) => {
      const path =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as { path?: string }).path
          : undefined;
      calls.push({ url, path });
      return {
        ok: true,
        status: 200,
        json: async () => ({ version: 1, target: 12, rewards: 'corrupt' }),
      };
    },
  });
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    'desktop',
    'desktop',
  );
  p.diagnostics = diagnostics;
  p.name = 'gamify-for-siyuan';
  p.testMode = false;
  p.credentials = { userId: 'local', token: 'local' };
  await assert.rejects(p.initializeWriter(), /进度文件或备份已损坏/);
  assert.deepEqual(calls, [
    {
      url: '/api/file/getFile',
      path: '/data/storage/petal/gamify-for-siyuan/reward-audit.json',
    },
    {
      url: '/api/file/getFile',
      path: '/data/storage/petal/gamify-for-siyuan/progress.json',
    },
    {
      url: '/api/file/getFile',
      path: '/data/storage/petal/gamify-for-siyuan/progress.backup.json',
    },
  ]);
  assert.equal(p.editing, undefined);
  assert.equal(p.taskObserver, undefined);
  const entries = JSON.parse(diagnostics.export()).entries;
  assert.ok(entries.some((entry: { event: string }) => entry.event === 'writer.started'));
  const failed = entries.find((entry: { event: string }) => entry.event === 'writer.failed');
  assert.equal(failed.stage, 'progress');
  assert.equal(failed.kind, 'schema');
  assert.equal(failed.code, 'GM-WRITER-PROGRESS-SCHEMA');
  assert.equal(typeof failed.durationMs, 'number');
  assert.equal(p.writerReady, false);
  assert.equal(p.writerFailedStage, 'progress');
  assert.equal(p.writerFailureCode, 'GM-WRITER-PROGRESS-SCHEMA');
});

test('truncated JSON progress reports the schema diagnostic code instead of unknown', async () => {
  const disk = memorySiYuan();
  disk.setRaw('/data/storage/petal/gamify-for-siyuan/progress.json', '{"version":1,"target":');
  const p = plugin(false, { fetch: disk.fetcher });
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    'desktop',
    'desktop',
  );
  p.diagnostics = diagnostics;
  p.name = 'gamify-for-siyuan';
  p.testMode = false;
  p.credentials = { userId: 'local', token: 'local' };
  await assert.rejects(p.initializeWriter(), /进度文件或备份已损坏/);
  const entries = JSON.parse(diagnostics.export()).entries;
  const failed = entries.find((entry: { event: string }) => entry.event === 'writer.failed');
  assert.equal(failed.kind, 'schema');
  assert.equal(failed.code, 'GM-WRITER-PROGRESS-SCHEMA');
  assert.equal(p.writerFailureCode, 'GM-WRITER-PROGRESS-SCHEMA');
});

test('damaged main progress pauses startup until the user selects the intact backup', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  backupState.target = 17;
  disk.setRaw('/data/storage/petal/gamify-for-siyuan/progress.json', '{"version":1');
  disk.setJson(
    '/data/storage/petal/gamify-for-siyuan/progress.backup.json',
    createProgressBackup(backupState, 5),
  );
  let observed!: (records: Array<{ target: object; oldValue: string }>) => void;
  const p = plugin(false, {
    fetch: disk.fetcher,
    document: {
      body: {},
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    MutationObserver: class {
      constructor(callback: typeof observed) {
        observed = callback;
      }
      observe() {}
      disconnect() {}
    },
    setInterval: () => 0,
    clearInterval() {},
  });
  p.name = 'gamify-for-siyuan';
  p.testMode = false;
  p.credentials = { userId: 'fictional-account', token: 'fictional-token' };
  let chooseRecovery!: (choice: 'main' | 'backup' | null) => void;
  let announceRecovery!: (recovery: ProgressRecovery) => void;
  const recoveryRequested = new Promise<ProgressRecovery>((resolve) => {
    announceRecovery = resolve;
  });
  p.view.requestProgressRecovery = (recovery) => {
    announceRecovery(recovery);
    return new Promise((resolve) => {
      chooseRecovery = resolve;
    });
  };
  p.view.progressRecoveryFailed = async (error) => {
    throw error;
  };
  let connections = 0;
  p.connect = async () => {
    connections++;
  };
  p.restoreSharedConnection = async () => false;
  p.scan = async () => {};
  p.scheduleScan = () => {};
  p.eventBus = invalidFixture({ on() {} });

  const initialization = p.initializeWriter();
  const recovery = await recoveryRequested;
  assert.equal(recovery.reason, 'main-damaged');
  assert.equal(recovery.candidates.backup.target, 17);
  assert.equal(p.writerReady, false);

  chooseRecovery('backup');
  await initialization;

  assert.equal(p.writerReady, true);
  assert.equal(p.engine.state.target, 17);
  assert.equal(connections, 1);
  assert.equal(typeof observed, 'function');
  p.editing!.stop();
});

test('onunload cancels a pending progress recovery and releases the writer lock', async () => {
  const disk = memorySiYuan();
  const backupState = newProgress();
  disk.setRaw('/data/storage/petal/gamify-for-siyuan/progress.json', '{"version":1');
  disk.setJson(
    '/data/storage/petal/gamify-for-siyuan/progress.backup.json',
    createProgressBackup(backupState, 1),
  );
  const p = plugin(false, { fetch: disk.fetcher });
  p.name = 'gamify-for-siyuan';
  p.testMode = false;
  p.credentials = { userId: 'fictional-account', token: 'fictional-token' };
  let cancelRequest!: () => void;
  let announceRequest!: () => void;
  const recoveryRequested = new Promise<void>((resolve) => {
    announceRequest = resolve;
  });
  p.view.requestProgressRecovery = () =>
    new Promise((resolve) => {
      cancelRequest = () => resolve(null);
      announceRequest();
    });
  p.view.cancelProgressRecovery = () => cancelRequest?.();
  p.restoreSharedConnection = async () => false;
  let released = false;
  p.releaseLock = () => {
    released = true;
  };

  const initialization = p.initializeWriter();
  await recoveryRequested;
  assert.equal(p.writerReady, false);

  p.onunload();
  await initialization;
  await p.unloadPersistence;

  assert.equal(p.writerReady, false);
  assert.equal(released, true);
});
test('plugin checkbox observation is ready while the startup Habitica connection is pending', async () => {
  let observed!: (records: Array<{ target: object; oldValue: string }>) => void,
    feedback:
      | (import('../src/presentation/types.js').FeedbackContext & {
          progress?: number;
          target?: number;
        })
      | undefined;
  const p = plugin(false, {
    fetch: async () => ({ status: 202 }),
    document: {
      body: {},
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    MutationObserver: class {
      constructor(callback: typeof observed) {
        observed = callback;
      }
      observe() {}
      disconnect() {}
    },
    setInterval: () => 0,
    clearInterval() {},
  });
  p.name = 'gamify-for-siyuan';
  p.testMode = false;
  p.credentials = { userId: 'fictional-account', token: 'fictional-token' };
  let finishConnection: (() => void) | undefined;
  p.connect = () =>
    new Promise<void>((resolve) => {
      finishConnection = resolve;
    });
  p.restoreSharedConnection = async () => false;
  p.scan = async () => {};
  p.scheduleScan = () => {};
  p.eventBus = invalidFixture({ on() {} });
  p.view.completeTodo = (value) => (feedback = value);
  await p.initializeWriter();
  assert.equal(p.writerReady, true);
  assert.ok(finishConnection);
  const block = {
    dataset: { nodeId: '20261101000000-aaaaaaa' },
    matches: () => true,
    getAttribute: () => 'X',
  };
  observed!([{ target: block, oldValue: ' ' }]);
  assert.equal(feedback!.blockId, block.dataset.nodeId);
  assert.equal(feedback!.progress, 1);
  assert.equal(feedback!.target, 1);
  assert.equal(p.localDirty, true);
  finishConnection();
  p.editing!.stop();
});
