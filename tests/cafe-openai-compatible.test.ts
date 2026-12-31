import assert from 'node:assert/strict';
import test from 'node:test';
import { SiYuanKernelClient } from '../src/adapters/siyuan/SiYuanKernelClient.js';
import { SiYuanOpenAiCompatibleCafeReply } from '../src/adapters/siyuan/SiYuanOpenAiCompatibleCafeReply.js';
import type { FileFetcher, FileResponse } from '../src/adapters/siyuan/JsonFileStore.js';
import { LocalCafeReplyQuota } from '../src/features/story/adapters/LocalCafeReplyQuota.js';
import { SiYuanCafeAiConfig } from '../src/features/story/adapters/SiYuanCafeAiConfig.js';
import type { CafeAiConfigStore } from '../src/features/story/application/CafeChatPorts.js';
import { CafeModelRequestError } from '../src/features/story/application/CafeReply.js';
import {
  cafeAiConfigIssue,
  cafeChatCompletionsUrl,
  emptyCafeAiConfig,
  type CafeAiConfig,
} from '../src/features/story/domain/CafeAiConfig.js';

function response(value: unknown, status = 200): FileResponse {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

function memoryConfig(initial: CafeAiConfig): CafeAiConfigStore {
  let config = { ...initial };
  return {
    read: async () => ({ ...config }),
    write: async (value) => {
      config = { ...value };
    },
  };
}

test('OpenAI-compatible URLs are normalized and configuration requires all three fields', () => {
  assert.equal(
    cafeChatCompletionsUrl('https://example.test/v1/'),
    'https://example.test/v1/chat/completions',
  );
  assert.equal(
    cafeChatCompletionsUrl('https://example.test/v1/chat/completions'),
    'https://example.test/v1/chat/completions',
  );
  assert.equal(cafeAiConfigIssue(emptyCafeAiConfig()), '请填写 Base URL。');
  assert.equal(
    cafeAiConfigIssue({ baseUrl: 'ftp://example.test', model: 'm', apiKey: 'k' }),
    'Base URL 需要以 http:// 或 https:// 开头。',
  );
  assert.equal(
    cafeAiConfigIssue({ baseUrl: 'https://user:pass@example.test/v1', model: 'm', apiKey: 'k' }),
    'Base URL 不能包含用户名或密码。',
  );
});

test('the shared configuration file keeps its exact workspace path and round-trips all fields', async () => {
  const files = new Map<string, string>();
  const fetcher: FileFetcher = async (path, init) => {
    if (path === '/api/file/putFile') {
      const form = init.body as FormData;
      const file = form.get('file') as Blob;
      files.set(String(form.get('path')), await file.text());
      return response({ code: 0 });
    }
    if (path === '/api/file/getFile') {
      const target = String(JSON.parse(String(init.body)).path);
      const value = files.get(target);
      return value === undefined ? response('', 202) : response(value, 200);
    }
    throw new Error('unexpected endpoint');
  };
  const store = new SiYuanCafeAiConfig('gamify-for-siyuan', fetcher);
  assert.equal(store.path, '/data/storage/petal/gamify-for-siyuan/cafe-ai.json');
  assert.deepEqual(await store.read(), emptyCafeAiConfig());
  const config = { baseUrl: 'https://example.test/v1', model: 'chat-model', apiKey: 'secret-key' };
  await store.write(config);
  assert.deepEqual(await store.read(), config);
  assert.deepEqual(JSON.parse(files.get(store.path)!), { version: 1, ...config });
});

test('the daily quota allows eight requests per local day and resets the next day', async () => {
  const storage = memoryStorage();
  const quota = new LocalCafeReplyQuota('workspace', storage);
  const day = new Date(2026, 11, 13, 12).getTime();
  for (let index = 0; index < 8; index++) assert.equal(await quota.consume(day), true);
  assert.equal(await quota.consume(day), false);
  assert.equal(await quota.consume(day + 86_400_000), true);
});

test('an OpenAI-compatible reply goes through the SiYuan proxy and parses structured dialogue', async () => {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ path: String(input), body: JSON.parse(String(init?.body)) });
    return Response.json({
      code: 0,
      data: {
        status: 200,
        body: JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"reply":"雨声像翻页。","expression":"smiling","action":"忽略的动作"}\n```',
              },
            },
          ],
        }),
      },
    });
  };
  const config = memoryConfig({
    baseUrl: 'https://example.test/v1/',
    model: 'chat-model',
    apiKey: 'secret-key',
  });
  const reply = new SiYuanOpenAiCompatibleCafeReply(config, new SiYuanKernelClient(fetcher));
  const result = await reply.reply({
    moment: 'first-visit',
    period: 'night',
    action: '她抬头看见了你。',
    draft: '你也喜欢靠窗坐吗？',
  });
  assert.equal(result.reply, '雨声像翻页。');
  assert.equal(result.expression, 'smiling');
  assert.equal(calls[0]?.path, '/api/network/forwardProxy');
  const forwarded = calls[0]!.body;
  assert.equal(forwarded.url, 'https://example.test/v1/chat/completions');
  assert.equal(forwarded.method, 'POST');
  assert.equal(forwarded.timeout, 45_000);
  assert.deepEqual(forwarded.headers, [
    { Authorization: 'Bearer secret-key' },
    { Accept: 'application/json' },
  ]);
  const payload = forwarded.payload as {
    model: string;
    stream: boolean;
    messages: { content: string }[];
  };
  assert.equal(payload.model, 'chat-model');
  assert.equal(payload.stream, false);
  assert.match(payload.messages[0].content, /她抬头看见了你/);
  assert.match(payload.messages[0].content, /你也喜欢靠窗坐吗/);
});

test('connection testing sends no memories or pages and provider errors stay classified', async () => {
  const calls: Record<string, unknown>[] = [];
  let outcome: 'ok' | 'unauthorized' | 'network' = 'ok';
  const fetcher = async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push(body);
    if (outcome === 'network') throw new TypeError('socket closed with secret-key');
    if (outcome === 'unauthorized')
      return Response.json({ code: 0, data: { status: 401, body: 'secret-key' } });
    return Response.json({
      code: 0,
      data: {
        status: 200,
        body: JSON.stringify({
          choices: [{ message: { content: '{"reply":"好。","expression":"smiling"}' } }],
        }),
      },
    });
  };
  const reply = new SiYuanOpenAiCompatibleCafeReply(
    memoryConfig({ baseUrl: 'https://example.test/v1', model: 'm', apiKey: 'k' }),
    new SiYuanKernelClient(fetcher),
  );
  const config = { baseUrl: 'https://example.test/v1', model: 'm', apiKey: 'k' };
  await reply.test(config);
  const payload = calls[0]?.payload as { messages: { content: string }[] };
  assert.doesNotMatch(JSON.stringify(payload.messages), /memories|pages|笔记/);
  outcome = 'unauthorized';
  await assert.rejects(
    () => reply.reply({ moment: 'reunion', period: 'night', action: 'a', draft: 'd' }),
    (error: unknown) => {
      assert.ok(error instanceof CafeModelRequestError);
      assert.equal(error.kind, 'http');
      assert.equal(error.status, 401);
      assert.doesNotMatch(error.message, /secret-key/);
      return true;
    },
  );
  outcome = 'network';
  await assert.rejects(
    () => reply.reply({ moment: 'reunion', period: 'night', action: 'a', draft: 'd' }),
    (error: unknown) => {
      assert.ok(error instanceof CafeModelRequestError);
      assert.equal(error.kind, 'network');
      assert.doesNotMatch(error.message, /secret-key/);
      return true;
    },
  );
});
