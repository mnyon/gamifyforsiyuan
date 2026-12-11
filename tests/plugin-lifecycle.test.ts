import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import { Diagnostics } from '../src/plugin/Diagnostics.js';
import { invalidFixture } from './support.js';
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
  Reflect.deleteProperty(p, 'persist');
  p.progressStorage = progressStub({
    write: async () => {
      throw new Error('disk full');
    },
  });
  await assert.rejects(p.persist(), /disk full/);
  assert.equal(p.storageFailed, true);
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

test('external progress update cancels queued plugin writes without restarting the writer', async () => {
  const p = plugin(false);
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
});

test('corrupt persisted progress stops writer initialization before observations or writes', async () => {
  const calls: string[] = [];
  const p = plugin(false, {
    fetch: async (url: string) => {
      calls.push(url);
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
  await assert.rejects(p.initializeWriter(), /格式不正确/);
  assert.deepEqual(calls, ['/api/file/getFile', '/api/file/getFile']);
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
