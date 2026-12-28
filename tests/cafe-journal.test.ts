import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import {
  CafeJournalVisit,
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
  const continued = new CafeJournalVisit(store, 'visit-one', 100, () => 'entry-' + ++entryId);
  await continued.record([{ kind: 'action', text: '她把杯子往旁边挪了挪。' }]);
  assert.equal(store.hasLocalConflict(), false);

  const reopened = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await reopened.initialize();
  await reopened.update((visits) => forgetCafeEntries(visits, 'visit-one'));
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
  assert.deepEqual(document.deletedEntryIds, ['entry-1', 'entry-2']);
  assert.deepEqual(document.deletedVisitIds, ['visit-one']);
});

test('workspace cafe story progress imports current local progress and survives a reopened store', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:cafe-story',
    JSON.stringify({
      version: 1,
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
  assert.equal((workspace.read() as { version: number }).version, 1);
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

test('overlapping echo and revision notice writes survive reopening the workspace journal', async () => {
  const workspace = workspaceFile();
  const open = async () => {
    const store = new SiYuanCafeJournal(
      'gamify-for-siyuan',
      'workspace',
      memoryStorage(),
      undefined,
      workspace.fetcher,
    );
    await store.initialize();
    return store;
  };
  const store = await open();
  let count = 0;
  const visit = new CafeJournalVisit(store, 'visit', 10, () => 'entry-' + ++count);
  await Promise.all([
    visit.record([{ kind: 'reaction', text: '☕', expression: 'quiet' }]),
    visit.record([{ kind: 'girl', text: '你把刚才那一段改了又改。', expression: 'looking-room' }]),
  ]);
  const reopened = await open();
  assert.deepEqual(reopened.read()[0]?.entries, [
    { id: 'entry-1', kind: 'reaction', text: '☕', expression: 'quiet' },
    { id: 'entry-2', kind: 'girl', text: '你把刚才那一段改了又改。', expression: 'looking-room' },
  ]);
});
