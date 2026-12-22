import assert from 'node:assert/strict';
import test from 'node:test';
import { SiYuanCafeReply } from '../src/adapters/siyuan/SiYuanCafeReply.js';
import { SiYuanKernelClient } from '../src/adapters/siyuan/SiYuanKernelClient.js';

function fixture(version: string, reply: unknown) {
  const calls: { path: string; body: object }[] = [];
  const client = new SiYuanKernelClient(async (path, init) => {
    calls.push({ path: String(path), body: JSON.parse(String(init?.body)) });
    return Response.json({ code: 0, data: calls.length === 1 ? version : reply });
  });
  return { cafe: new SiYuanCafeReply(client), calls };
}

test('the editor model gets the current draft and only the expressly attached dialogue', async () => {
  for (const [version, endpoint] of [
    ['3.8.5', '/api/ai/chatGPTWithAction'],
    ['3.9.0', '/api/ai/chatWithAction'],
  ]) {
    const { cafe, calls } = fixture(version, '  好，我在听。  ');
    const turn = {
      text: '我写了 {{input}}。',
      scene: [{ author: '少女' as const, text: '坐这边。' }],
      memories: ['玩家选择过：再坐一会儿'],
    };
    assert.equal(await cafe.reply(turn), '好，我在听。');
    assert.equal(calls[1].path, endpoint);
    const { ids, action } = calls[1].body as { ids: unknown; action: string };
    assert.deepEqual(ids, []);
    assert.equal(action.includes('{{input}}'), false);
    assert.deepEqual(JSON.parse(action.split('\n').at(-1)!), turn);
  }
});

test('blank provider responses fail and unverified hosts receive no text', async () => {
  const supported = fixture('3.9.0', ' ');
  const unverified = fixture('3.8.1', 'unexpected');
  const turn = { text: '今晚想独自坐一会儿。', scene: [], memories: [] };
  await assert.rejects(() => supported.cafe.reply(turn), /没有返回对白/);
  await assert.rejects(() => unverified.cafe.reply(turn), /暂未通过/);
  assert.deepEqual(unverified.calls, [{ path: '/api/system/version', body: {} }]);
});
