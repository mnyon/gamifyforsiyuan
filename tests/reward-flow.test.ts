import test from 'node:test';
import assert from 'node:assert/strict';
import { HabiticaError } from '../src/adapters/habitica/HabiticaError.js';
import { clientStub, plugin } from './plugin-harness.js';

function rewardClock() {
  let now = Date.now();
  return {
    Date: class extends Date {
      static override now() {
        return now;
      }
    },
    advance(ms: number) {
      now += ms;
    },
  };
}

test('reward is durably marked sending before the score request', async () => {
  const p = plugin();
  const events: string[] = [];
  p.persist = async () => {
    events.push(p.engine.state.rewards[0].status);
  };
  p.client = clientStub({
    user: async () => ({ stats: { gp: 1 } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false, counterUp: 0 }),
    score: async () => {
      events.push('request');
      return { gp: 2, hp: 32 };
    },
  });
  await p.flushRewards();
  assert.deepEqual(events, ['sending', 'request', 'sent']);
  assert.equal(p.engine.state.total, 1);
  assert.equal(p.user!.stats!.gp, 2);
  await p.flushRewards();
  assert.equal(events.length, 3);
});

test('ambiguous score is never automatically retried', async () => {
  const clock = rewardClock();
  const p = plugin(true, { Date: clock.Date });
  let calls = 0;
  p.client = clientStub({
    user: async () => ({ stats: { gp: 1 } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false, counterUp: 0 }),
    score: async () => {
      calls++;
      throw Object.assign(new Error('timeout'), { uncertain: true });
    },
  });
  await p.flushRewards();
  clock.advance(60_000);
  await p.flushRewards();
  assert.equal(calls, 1);
  assert.equal(p.engine.state.rewards[0].status, 'uncertain');
  await p.resolveRewards();
  assert.equal(p.engine.state.rewards[0].status, 'uncertain');
  assert.equal(p.engine.state.total, 0);
  p.client.task = async () => ({ counterUp: 1 });
  await p.resolveRewards();
  assert.equal(p.engine.state.total, 1);
  assert.equal(p.engine.state.rewards[0].status, 'sent');
  await p.resolveRewards();
  assert.equal(p.engine.state.total, 1);
});

test('storage failure blocks scoring before network mutation', async () => {
  const p = plugin();
  let calls = 0;
  p.persist = async () => {
    throw new Error('disk');
  };
  p.client = clientStub({
    user: async () => ({ stats: { gp: 1 } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false }),
    score: async () => {
      calls++;
      return {};
    },
  });
  await p.flushRewards();
  assert.equal(calls, 0);
});

test('reward feedback uses fresh gold balance and originating TODO id', async () => {
  const p = plugin();
  let shown;
  p.engine.state.rewards[0].sources = ['todo-a', 'todo-b'];
  p.view.rewardFeedback = (gold, context) => {
    shown = { gold, context };
  };
  p.client = clientStub({
    user: async () => ({ stats: { gp: 40.25 } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false }),
    score: async () => ({ gp: 41.75, hp: 32 }),
  });
  await p.flushRewards();
  assert.equal(shown!.gold, 1.5);
  assert.equal(shown!.context.blockId, 'todo-b');
  assert.equal(p.engine.state.rewards[0].gold, 1.5);
});

test('missing reward balance never fabricates a gold amount', async () => {
  const p = plugin();
  let shown: string | number | null | undefined = 'unset';
  p.view.rewardFeedback = (gold) => {
    shown = gold;
  };
  p.client = clientStub({
    user: async () => ({ stats: {} }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false }),
    score: async () => ({ hp: 32 }),
  });
  await p.flushRewards();
  assert.equal(shown, null);
  assert.equal(p.engine.state.total, 1);
});

test('a failed visual effect cannot requeue a successful reward', async () => {
  const clock = rewardClock();
  const p = plugin(true, { Date: clock.Date });
  let calls = 0;
  p.view.rewardFeedback = () => {
    throw new Error('visual effect failed');
  };
  p.client = clientStub({
    user: async () => ({ stats: { gp: 1 } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false }),
    score: async () => {
      calls++;
      return { gp: 2 };
    },
  });
  await p.flushRewards();
  clock.advance(60_000);
  await p.flushRewards();
  assert.equal(calls, 1);
  assert.equal(p.engine.state.rewards[0].status, 'sent');
  assert.equal(p.engine.state.total, 1);
});

test('new activity reward kinds use the existing durable Habitica queue', async () => {
  const p = plugin();
  p.engine.state.rewards = [
    { id: 'edit', kind: 'editing', status: 'queued', created: 0, count: 1, sources: [] },
    { id: 'old', kind: 'maintenance', status: 'queued', created: 0, count: 1, sources: [] },
  ];
  let scores = 0;
  p.client = clientStub({
    user: async () => ({ stats: { gp: scores } }),
    task: async () => ({ priority: 0.1, type: 'habit', up: true, down: false, counterUp: scores }),
    score: async () => ({ gp: ++scores }),
  });
  await p.flushRewards();
  assert.equal(scores, 2);
  assert.equal(p.engine.state.total, 2);
  await p.flushRewards();
  assert.equal(scores, 2);
});

test('the drain timer backs off reconnecting pending rewards after a temporary failure', async () => {
  const clock = rewardClock();
  const p = plugin(false, { Date: clock.Date });
  assert.equal(p.testMode, false);
  p.active = true;
  p.credentials = { userId: 'local', token: 'local' };

  let connects = 0;
  p.connect = async () => {
    connects++;
    throw new HabiticaError('Habitica 暂时不可用', true);
  };
  await p.drainQueue();
  clock.advance(59_999);
  await p.drainQueue();
  assert.equal(connects, 1);

  clock.advance(1);
  await p.drainQueue();
  assert.equal(connects, 2);
});

test('the drain timer sends through an existing client instead of reconnecting', async () => {
  const p = plugin(false);
  p.testMode = false;
  p.active = true;
  p.client = clientStub({});
  let resolved = 0,
    flushed = 0;
  p.resolveRewards = async () => {
    resolved++;
  };
  p.flushRewards = async () => {
    flushed++;
  };
  p.connect = async () => {
    throw new Error('should not reconnect');
  };
  await p.drainQueue();
  assert.equal(resolved, 1);
  assert.equal(flushed, 1);
});
