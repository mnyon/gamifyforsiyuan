import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import {
  cafeReplyMemoryContext,
  sameCafeReplyMemoryContext,
} from '../src/features/story/application/CafeMemory.js';
import {
  CafeJournalVisit,
  type CafeVisit,
  forgetCafeEntries,
} from '../src/features/story/application/CafeJournal.js';
import { LocalCafeJournal } from '../src/features/story/adapters/LocalCafeJournal.js';
import { SiYuanCafeJournal } from '../src/features/story/adapters/SiYuanCafeJournal.js';
import { SiYuanStoryStore } from '../src/features/story/adapters/SiYuanStoryStore.js';
import { completeConversation } from '../src/features/story/domain/StoryProgress.js';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

function workspaceFile() {
  let stored: unknown = null;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: stored === null ? 202 : 200, json: async () => stored };
    }
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  return {
    fetcher,
    read: () => stored,
  };
}

test('the workspace cafe journal imports a missing local record and keeps deletes', async () => {
  const storage = memoryStorage();
  const local = new LocalCafeJournal('workspace', storage);
  let entryId = 0;
  const visit = new CafeJournalVisit(local, 'visit-one', 100, () => 'entry-' + ++entryId);
  await visit.record([{ kind: 'player', text: '我把开头改了三次。' }]);

  const workspace = workspaceFile();
  const store = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    workspace.fetcher,
  );
  await store.initialize();
  assert.equal(store.read().length, 1);
  assert.deepEqual(workspace.read(), {
    version: 1,
    visits: store.read(),
    deletedEntryIds: [],
    deletedVisitIds: [],
  });

  const reopened = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await reopened.initialize();
  await reopened.update((visits) => forgetCafeEntries(visits, 'visit-one', 'entry-1'));
  assert.equal(reopened.read().length, 0);

  const third = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await third.initialize();
  assert.deepEqual(third.read(), []);
  const document = workspace.read() as { deletedEntryIds: string[]; deletedVisitIds: string[] };
  assert.deepEqual(document.deletedEntryIds, ['entry-1']);
  assert.deepEqual(document.deletedVisitIds, ['visit-one']);
});

test('workspace story progress migrates once and survives a reopened store', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:story',
    JSON.stringify({
      version: 5,
      encounters: {},
      completedConversations: ['cafe-rain'],
    }),
  );
  const workspace = workspaceFile();
  const store = new SiYuanStoryStore(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    workspace.fetcher,
  );
  await store.initialize();
  assert.deepEqual(store.read().completedConversations, ['cafe-rain']);

  await store.update((progress) => completeConversation(progress, 'cafe-read-ack'));
  const reopened = new SiYuanStoryStore(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await reopened.initialize();
  assert.deepEqual(reopened.read().completedConversations, ['cafe-rain', 'cafe-read-ack']);
  assert.equal((workspace.read() as { version: number }).version, 5);
});

test('a device with old local dialogue can choose to replace an empty workspace record', async () => {
  const storage = memoryStorage();
  const local = new LocalCafeJournal('workspace', storage);
  const visit = new CafeJournalVisit(local, 'old-device', 50, () => 'old-entry');
  await visit.record([{ kind: 'player', text: '旧设备上的那句话。' }]);

  const workspace = workspaceFile();
  const remote = {
    version: 1,
    visits: [],
    deletedEntryIds: [],
    deletedVisitIds: [],
  };
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: 200, json: async () => workspace.read() ?? remote };
    }
    const file = (options.body as FormData).get('file') as Blob;
    const value = JSON.parse(await file.text());
    Object.assign(remote, value);
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  const store = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    fetcher,
  );
  await store.initialize();
  assert.equal(store.hasLocalConflict(), true);
  await store.importLocalRecord();
  assert.equal(store.read()[0]?.entries[0]?.text, '旧设备上的那句话。');
});

test('the deterministic girl memory is bounded and respects deleted entries', () => {
  const current: CafeVisit = {
    id: 'current',
    startedAt: 20,
    entries: Array.from({ length: 15 }, (_, index) => ({
      id: 'current-' + index,
      kind: 'girl' as const,
      text: '第' + index + '句',
    })),
  };
  const previous: CafeVisit = {
    id: 'previous',
    startedAt: 10,
    entries: [
      { id: 'choice', kind: 'player', text: '再坐一会儿', event: 'cafe-greeting:stay' },
      { id: 'said', kind: 'player', text: '我把开头改了三次，后来还是用了第一句。' },
      { id: 'removed', kind: 'player', text: '不该被想起的话' },
    ],
  };
  const context = cafeReplyMemoryContext([previous, current], 'current');
  assert.equal(context.scene.length, 12);
  assert.equal(context.scene[0]?.text, '第3句');
  assert.deepEqual(context.memories, [
    '玩家选择过：再坐一会儿',
    '玩家说过：不该被想起的话',
    '玩家说过：我把开头改了三次，后来还是用了第一句。',
  ]);

  const deleted = forgetCafeEntries([previous, current], 'previous', 'removed');
  const deletedContext = cafeReplyMemoryContext(deleted, 'current');
  assert.equal(deletedContext.memories.includes('玩家说过：不该被想起的话'), false);
  assert.equal(sameCafeReplyMemoryContext(context, deletedContext), false);
});
