import assert from 'node:assert/strict';
import test from 'node:test';
import { SiYuanCafeReply } from '../src/adapters/siyuan/SiYuanCafeReply.js';
import { SiYuanKernelClient } from '../src/adapters/siyuan/SiYuanKernelClient.js';
import {
  parseCafeMapReason,
  parseCafeModelReply,
} from '../src/features/story/application/CafeReply.js';

function fixture(version: string, reply: unknown) {
  const calls: { path: string; body: object }[] = [];
  const client = new SiYuanKernelClient(async (path, init) => {
    calls.push({ path: String(path), body: JSON.parse(String(init?.body)) });
    return Response.json({ code: 0, data: calls.length === 1 ? version : reply });
  });
  return { cafe: new SiYuanCafeReply(client), calls };
}

test('the editor model gets the current draft, memories and pages and returns structured output', async () => {
  for (const [version, endpoint] of [
    ['3.8.5', '/api/ai/chatGPTWithAction'],
    ['3.9.0', '/api/ai/chatWithAction'],
  ]) {
    const { cafe, calls } = fixture(
      version,
      '```json\n{"reply":"  好，我在听。  ","expression":"smiling","action":"她放下杯子。","remember":"玩家今天读了一首诗。"}\n```',
    );
    const turn = {
      text: '我写了 {{input}}。',
      scene: [{ author: '少女' as const, text: '坐这边。' }],
      memories: [{ kind: 'player-word', text: '上次说到雨。' }],
      pages: [{ title: '雨天', text: '窗外下雨了。' }],
      moment: 'reunion',
      period: 'night',
    };
    assert.deepEqual(await cafe.reply(turn), {
      reply: '好，我在听。',
      expression: 'smiling',
      action: '她放下杯子。',
      remember: '玩家今天读了一首诗。',
    });
    assert.equal(calls[1].path, endpoint);
    const { ids, action } = calls[1].body as { ids: unknown; action: string };
    assert.deepEqual(ids, []);
    assert.equal(action.includes('{{input}}'), false);
    assert.match(action, /"expression":"quiet\|smiling\|shy-blush\|surprised\|looking-room"/);
    assert.deepEqual(JSON.parse(action.split('\n').at(-1)!), turn);
  }
});

test('structured reply parsing keeps a valid expression and rejects missing dialogue', () => {
  assert.deepEqual(parseCafeModelReply('{"reply":"嗯。","expression":"angry"}'), {
    reply: '嗯。',
    expression: 'quiet',
  });
  assert.deepEqual(parseCafeModelReply('{"reply":"嗯。","expression":"shy-blush"}'), {
    reply: '嗯。',
    expression: 'shy-blush',
  });
  assert.throws(() => parseCafeModelReply('{"expression":"smiling"}'), /没有返回对白/);
  assert.throws(() => parseCafeModelReply('not json'), /没有返回对白/);
  assert.throws(() => parseCafeModelReply('   '), /没有返回对白/);
});

test('the map reason uses the same single-turn action and parses one reason', async () => {
  const { cafe, calls } = fixture('3.9.0', '{"reason":"这页的雨声让我停了一会儿。"}');
  const turn = {
    title: '雨天',
    excerpt: '窗外下雨了。',
    memories: [{ kind: 'player-word', text: '上次说到雨。' }],
    period: 'night',
  };
  assert.equal(await cafe.mapReason(turn), '这页的雨声让我停了一会儿。');
  const { action } = calls[1].body as { action: string };
  assert.match(action, /"reason"/);
  assert.deepEqual(JSON.parse(action.split('\n').at(-1)!), turn);
  assert.throws(() => parseCafeMapReason('{"reason":""}'), /没有返回理由/);
  assert.throws(() => parseCafeMapReason('{}'), /没有返回理由/);
});

test('blank provider responses fail and unverified hosts receive no text', async () => {
  const supported = fixture('3.9.0', ' ');
  const supportedReason = fixture('3.9.0', ' ');
  const unverified = fixture('3.8.1', 'unexpected');
  const turn = { text: '今晚想独自坐一会儿。', scene: [] };
  await assert.rejects(() => supported.cafe.reply(turn), /没有返回对白/);
  await assert.rejects(
    () =>
      supportedReason.cafe.mapReason({
        title: '雨天',
        excerpt: '',
        memories: [],
        period: 'night',
      }),
    /没有返回理由/,
  );
  await assert.rejects(() => unverified.cafe.reply(turn), /暂未通过/);
  assert.deepEqual(unverified.calls, [{ path: '/api/system/version', body: {} }]);
});
