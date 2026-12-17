import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';
import { plugin, progressStub, viewStub } from './plugin-harness.js';

test('workspace connection is opt-in, reuses synced credentials, and never resaves unchanged secrets', async () => {
  let file: unknown = null,
    reads = 0,
    writes = 0;
  const p = plugin(false, {
    FormData,
    Blob,
    fetch: async (url: string, options: { body: FormData }) => {
      if (url.endsWith('getFile')) {
        reads++;
        return file ? { ok: true, status: 200, json: async () => file } : { status: 202 };
      }
      writes++;
      file = JSON.parse(await (options.body.get('file') as File).text());
      return { ok: true, json: async () => ({ code: 0 }) };
    },
  });
  p.name = 'gamify-for-siyuan';
  p.storeKey = 'shared';
  p.testMode = false;
  p.credentials = {};
  p.view.credentials = () => {};
  const value = {
    userId: '11111111-1111-4111-8111-111111111111',
    token: '22222222-2222-4222-8222-222222222222',
  };
  await p.saveConnection(value);
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  await p.saveConnection({ ...value, syncCredentials: true });
  assert.equal(writes, 1);
  p.credentials = {};
  assert.equal(await p.restoreSharedConnection(), true);
  assert.equal(p.credentials.userId, value.userId);
  await p.saveConnection(p.credentials);
  assert.equal(writes, 1);
  await p.saveConnection(value);
  assert.equal(writes, 2);
  assert.deepEqual(file, { version: 1, enabled: false });
  p.credentials = { ...value };
  const before = reads;
  await p.restoreSharedConnection();
  assert.equal(reads, before);
  p.testMode = true;
  await p.saveConnection({ ...value, syncCredentials: true });
  await p.restoreSharedConnection();
  assert.equal(writes, 2);
});

test('failed shared connection save preserves plugin credentials and does not commit local values', async () => {
  let writes = 0;
  const p = plugin(false, {
    FormData,
    Blob,
    fetch: async (url: string) =>
      url.endsWith('getFile')
        ? { status: 202 }
        : { ok: true, json: async () => ({ code: -1, msg: 'disk full' }) },
    localStorage: { getItem: () => null, setItem: () => writes++ },
  });
  p.name = 'gamify-for-siyuan';
  p.storeKey = 'failed-shared';
  p.testMode = false;
  const current = { sound: false };
  p.credentials = current;
  await assert.rejects(
    p.saveConnection({
      userId: '11111111-1111-4111-8111-111111111111',
      token: '22222222-2222-4222-8222-222222222222',
      syncCredentials: true,
    }),
    /disk full/,
  );
  assert.equal(p.credentials, current);
  assert.equal(writes, 0);
});

function playableConnection() {
  const old = {
    userId: '11111111-1111-4111-8111-111111111111',
    token: '22222222-2222-4222-8222-222222222222',
  };
  const rotated = { ...old, token: '33333333-3333-4333-8333-333333333333' };
  let now = new Date(2026, 11, 11, 12).getTime();
  const remote = {
    token: old.token,
    score: 0,
    dropFirstScoreResponse: false,
    invalidFirstScoreResponse: false,
    hideScoreEvidence: false,
    unavailable: false,
  };
  const events: string[] = [];
  let message = '';
  let saved = '';
  const p = plugin(false, {
    Date: class extends Date {
      static override now() {
        return now;
      }
    },
    document: { querySelector: () => null },
    fetch: async (url: string, init: RequestInit) => {
      const path = url.replace('https://habitica.com/api/v3', '');
      events.push(path);
      if (new Headers(init.headers).get('x-api-key') !== remote.token)
        return Response.json({ success: false }, { status: 401 });
      if (remote.unavailable) return Response.json({ success: false }, { status: 503 });
      const habit = {
        alias: 'demo',
        priority: 0.1,
        type: 'habit',
        up: true,
        down: false,
        counterUp: remote.hideScoreEvidence ? 0 : remote.score,
      };
      const ok = (data: unknown) => Response.json({ success: true, data });
      if (path === '/user')
        return ok({ profile: { name: '演示旅人' }, stats: { gp: remote.score } });
      if (path === '/tasks/user?type=habits') return ok([habit]);
      if (path === '/tasks/demo') return ok(habit);
      if (path === '/tasks/demo/score/up') {
        assert.equal(init.method, 'POST');
        remote.score++;
        if (remote.dropFirstScoreResponse && remote.score === 1) throw new TypeError('network');
        if (remote.invalidFirstScoreResponse && remote.score === 1) return ok(null);
        return ok({ gp: remote.score });
      }
      assert.fail('Unexpected request: ' + path);
    },
  });
  Reflect.deleteProperty(p, 'persist');
  p.credentials = old;
  p.active = p.writerReady = true;
  p.engine.state.target = 1;
  p.engine.state.account = old.userId;
  const pending = p.engine.state.rewards.splice(0);
  p.progressStorage = progressStub({
    write: async (snapshot) => {
      saved = JSON.stringify(parseProgress(snapshot));
    },
  });
  p.view = viewStub({
    credentials: () => {},
    update: (snapshot) => {
      message = snapshot.message ?? '';
    },
    rewardFeedback: () => {},
  });
  p.warmAdventure = () => {};
  p.loadAdventure = async () => {};
  p.scan = async () => {
    events.push('local scan');
  };
  return {
    p,
    old,
    rotated,
    remote,
    events,
    advance: (ms: number) => {
      now += ms;
    },
    message: () => message,
    saved: () => parseProgress(JSON.parse(saved)),
    enqueue: () => {
      p.engine.state.rewards.push(...pending.splice(0));
    },
  };
}

test('expired credentials leave the local refresh usable and only the original account can settle', async () => {
  const f = playableConnection();
  const { p, old, rotated, remote, events } = f;
  await p.connect(old);
  f.enqueue();
  remote.token = rotated.token;
  f.advance(16_000);
  events.length = 0;
  await p.refresh();
  assert.deepEqual(events, ['local scan', '/user']);
  assert.equal(p.client, null);
  assert.equal(p.user, null);
  assert.equal(p.guildRewardAccount, null);
  assert.match(f.message(), /凭据已失效/);
  assert.equal(p.engine.state.rewards[0].status, 'queued');

  events.length = 0;
  await p.drainQueue();
  await p.refresh();
  assert.deepEqual(events, ['local scan']);
  await assert.rejects(p.connect({ userId: rotated.token, token: rotated.token }), /另一个/);
  assert.deepEqual(events, ['local scan']);

  await p.connect(rotated);
  assert.equal(p.status, 'online');
  assert.equal(f.saved().account, old.userId);
  assert.equal(f.saved().rewards[0].status, 'sent');
  assert.equal(remote.score, 1);
});

test('saved credentials rejected on startup stop background connection attempts', async () => {
  const { p, old, remote, rotated, events, enqueue } = playableConnection();
  remote.token = rotated.token;
  await assert.rejects(p.connect(old), /API Token 不正确/);
  enqueue();
  await p.drainQueue();
  assert.deepEqual(events, ['/user']);
});

test('reconnection reconciles a lost score response without resubmitting it', async () => {
  const f = playableConnection();
  const { p, old, remote, events } = f;
  await p.connect(old);
  f.enqueue();
  remote.dropFirstScoreResponse = true;
  await p.flushRewards();
  assert.equal(p.status, 'unavailable');
  assert.equal(p.client, null);
  assert.equal(f.saved().rewards[0].status, 'uncertain');
  await p.drainQueue();
  assert.equal(p.client, null);
  f.advance(60_000);
  await p.drainQueue();
  assert.equal(p.status, 'online');
  assert.equal(f.saved().rewards[0].status, 'sent');
  assert.equal(events.filter((path) => path.endsWith('/score/up')).length, 1);
  assert.equal(remote.score, 1);
});

test('waiting to reconcile an uncertain reward does not delay reconnecting after an outage', async () => {
  const f = playableConnection();
  const { p, old, remote } = f;
  await p.connect(old);
  f.enqueue();
  remote.invalidFirstScoreResponse = true;
  remote.hideScoreEvidence = true;
  await p.flushRewards();
  await p.drainQueue();
  assert.ok(p.client);
  assert.equal(f.saved().rewards[0].status, 'uncertain');

  remote.unavailable = true;
  f.advance(16_000);
  await p.refresh();
  assert.equal(p.status, 'unavailable');

  remote.unavailable = false;
  remote.hideScoreEvidence = false;
  f.advance(60_000);
  await p.drainQueue();
  assert.equal(p.status, 'online');
  assert.equal(f.saved().rewards[0].status, 'sent');
  assert.equal(remote.score, 1);
});
