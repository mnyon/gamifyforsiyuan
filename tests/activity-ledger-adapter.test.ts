import test from 'node:test';
import assert from 'node:assert/strict';
import { SiYuanActivityLedger } from '../src/features/progress/adapters/SiYuanActivityLedger.js';
import {
  ACTIVITY_LEDGER_VERSION,
  type ActivityShard,
} from '../src/features/progress/domain/ActivityLedger.js';
import { calendarDay } from '../src/features/progress/domain/TodoProgress.js';
import { stubFetch } from './support.js';

const now = Date.now();
const today = calendarDay(now);
const shard = (deviceId: string): ActivityShard => ({
  version: ACTIVITY_LEDGER_VERSION,
  deviceId,
  updatedAt: now,
  days: {
    [today]: { inserted: 12, deleted: 0, maintenance: 0, todos: 1, blocks: 1 },
  },
});

test('activity ledger reads and validates every shard from the activity directory', async () => {
  const requested: string[] = [];
  const ledger = new SiYuanActivityLedger(
    'gamify-for-siyuan',
    'device-a',
    stubFetch(async (url, options) => {
      requested.push(url);
      if (url === '/api/file/readDir') {
        assert.deepEqual(JSON.parse(String(options.body)), {
          path: '/data/storage/petal/gamify-for-siyuan/activity',
        });
        return {
          json: async () => ({
            code: 0,
            data: [
              { name: 'device-a.json', isDir: false, isSymlink: false, updated: now },
              { name: 'device-b.json', isDir: false, isSymlink: false, updated: now },
              { name: 'nested', isDir: true, isSymlink: false, updated: now },
              { name: 'notes.txt', isDir: false, isSymlink: false, updated: now },
            ],
          }),
        };
      }
      const name = String(options.body).includes('device-b.json') ? 'device-b' : 'device-a';
      return { json: async () => shard(name) };
    }),
  );
  const shards = await ledger.readAll();
  assert.deepEqual(
    shards.map((item) => item.deviceId),
    ['device-a', 'device-b'],
  );
  assert.deepEqual(requested, ['/api/file/readDir', '/api/file/getFile', '/api/file/getFile']);
});

test('malformed shards are skipped instead of hiding valid device activity', async () => {
  const ledger = new SiYuanActivityLedger(
    'gamify-for-siyuan',
    'device-a',
    stubFetch(async (url) => {
      if (url === '/api/file/readDir')
        return {
          json: async () => ({
            code: 0,
            data: [{ name: 'device-b.json', isDir: false, isSymlink: false, updated: now }],
          }),
        };
      return { json: async () => ({ version: 1, deviceId: 'device-b', days: null }) };
    }),
  );
  assert.deepEqual(await ledger.readAll(), []);
});

test('legacy shards without Todo counts remain readable', async () => {
  const ledger = new SiYuanActivityLedger(
    'gamify-for-siyuan',
    'device-a',
    stubFetch(async (url) => {
      if (url === '/api/file/readDir')
        return {
          json: async () => ({
            code: 0,
            data: [{ name: 'device-a.json', isDir: false, isSymlink: false, updated: now }],
          }),
        };
      return {
        json: async () => ({
          version: 1,
          deviceId: 'device-a',
          updatedAt: now,
          days: {
            [today]: { inserted: 1, deleted: 0, maintenance: 0, blocks: 1 },
          },
        }),
      };
    }),
  );
  const [shard] = await ledger.readAll();
  assert.equal(shard.days[today].todos, 0);
});

test('activity ledger writes only to the local device shard', async () => {
  const writes: Array<{ path: string; isDir: string }> = [];
  const ledger = new SiYuanActivityLedger(
    'gamify-for-siyuan',
    'device-a',
    stubFetch(async (url, options) => {
      if (url === '/api/file/putFile') {
        const form = options.body as FormData;
        writes.push({
          path: String(form.get('path')),
          isDir: String(form.get('isDir')),
        });
        return { json: async () => ({ code: 0 }) };
      }
      return { json: async () => ({ code: 0, data: [] }) };
    }),
  );
  await ledger.write(shard('device-a'));
  assert.deepEqual(writes, [
    { path: '/data/storage/petal/gamify-for-siyuan/activity', isDir: 'true' },
    {
      path: '/data/storage/petal/gamify-for-siyuan/activity/device-a.json',
      isDir: 'false',
    },
  ]);
  await assert.rejects(ledger.write(shard('device-b')), /设备不匹配/);
});
