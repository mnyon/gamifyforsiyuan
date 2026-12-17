import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import { createProgressBackup } from '../src/features/progress/adapters/progressBackup.js';
import { plugin } from './plugin-harness.js';
import { invalidFixture, memorySiYuan } from './support.js';

const name = 'gamify-for-siyuan';
const directory = '/data/storage/petal/' + name;
const main = directory + '/progress.json';
const backup = directory + '/progress.backup.json';

test('startup accepts a verified progress pair completed by another client during the read', async () => {
  const disk = memorySiYuan();
  const state = newProgress();
  state.target = 19;
  disk.setJson(backup, createProgressBackup(state, 1));
  const fetcher: typeof fetch = async (input, init) => {
    const response = await disk.fetcher(input, init);
    if (
      input === '/api/file/getFile' &&
      JSON.parse(String(init?.body)).path === main &&
      response.status === 202
    )
      disk.setJson(main, state);
    return response;
  };
  const p = plugin(false, {
    fetch: fetcher,
    document: {
      body: {},
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setInterval: () => 0,
  });
  p.name = name;
  p.testMode = false;
  p.credentials = {};
  p.scan = async () => {};
  p.view.restoreCoinSkin = async () => {};
  p.eventBus = invalidFixture({ on() {} });
  p.view.requestProgressRecovery = async () => {
    assert.fail('a matching main file and backup require no recovery choice');
  };

  await p.initializeWriter();

  assert.equal(p.writerReady, true);
  assert.equal(p.engine.state.target, 19);
  assert.equal(
    disk.writes.some(({ path }) => path.startsWith(directory + '/progress.')),
    false,
  );
  p.editing!.stop();
});
