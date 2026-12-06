import test from 'node:test';
import assert from 'node:assert/strict';
import { progressStub, plugin } from './plugin-harness.js';
import type { HabiticaClient } from '../src/adapters/habitica/HabiticaClient.js';
import type { ProgressState } from '../src/features/progress/domain/types.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import { invalidFixture } from './support.js';

test('test mode never calls Habitica, even with a previously connected client', async () => {
  const p = plugin();
  p.testMode = true;
  let network = 0,
    feedback = 0,
    scans = 0;
  p.client = new Proxy(invalidFixture<HabiticaClient>({}), {
    get: () => async () => {
      network++;
      throw new Error('unexpected network');
    },
  });
  p.view.rewardFeedback = (gold) => {
    feedback++;
    assert.equal(gold, 1);
  };
  p.scan = async () => {
    scans++;
  };
  await p.flushRewards();
  await p.resolveRewards(true);
  await p.refresh();
  await assert.rejects(p.connect({}), /测试模式/);
  await p.testAction('reward');
  assert.equal(network, 0);
  assert.equal(feedback, 2);
  assert.equal(scans, 1);
  assert.equal(p.engine.state.total, 1);
  assert.equal(p.engine.state.rewards[0].status, 'sent');
});

test('test persistence writes only isolated local storage', async () => {
  const p = plugin();
  p.testMode = true;
  p.storeKey = 'isolated';
  Reflect.deleteProperty(p, 'persist');
  let writes = 0;
  p.progressStorage = progressStub({
    write: async () => {
      writes++;
    },
  });
  await p.persist();
  assert.equal(writes, 0);
  assert.equal((p.readTestState() as ProgressState).rewards[0].id, 'one');
  p.testMode = false;
  await p.persist();
  assert.equal(writes, 1);
});

test('test build restores only test progress without changing real progress', async () => {
  const p = plugin();
  p.storeKey = 'build-isolation';
  const real = newProgress();
  real.target = 12;
  real.credits = [{ id: 'real-item', day: '2026-11-18' }];
  real.used['2026-11-18'] = { 'real-item': 'unspent' };
  p.testMode = true;
  p.engine = p.makeEngine(null);
  assert.equal(p.engine.state.target, 3);
  let realWrites = 0;
  p.progressStorage = progressStub({
    write: async () => {
      realWrites++;
    },
  });
  Reflect.deleteProperty(p, 'persist');
  p.engine.localChange('test-item', true);
  await p.persist();
  p.engine = p.makeEngine(p.readTestState());
  assert.ok(p.engine.state.pending['test-item']);
  assert.equal(p.testRows[0].id, 'test-item');
  p.testMode = false;
  p.engine = p.makeEngine(real);
  assert.equal(p.engine.state.target, 12);
  assert.equal(p.engine.state.credits[0].id, 'real-item');
  assert.equal(realWrites, 0);
});
