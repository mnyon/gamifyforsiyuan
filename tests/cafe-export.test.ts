import assert from 'node:assert/strict';
import test from 'node:test';
import { createCafeExportApi } from '../src/plugin/cafeExport.js';
import type { CafeJournalStore, CafeVisit } from '../src/features/story/application/CafeJournal.js';
import {
  defaultCafePreferences,
  type CafeMemoryStore,
  type CafePreferencesStore,
  type CafeReactionLogStore,
  type CafeReactionTrace,
} from '../src/features/story/application/CafeChatPorts.js';
import type { CafeMemoryEntry } from '../src/features/story/domain/CafeMemory.js';

function sources() {
  const visits: readonly CafeVisit[] = [
    {
      id: 'visit-1',
      startedAt: 1,
      entries: [
        { id: 'entry-1', kind: 'player', text: '今天下雨了。' },
        { id: 'entry-2', kind: 'reaction', text: '🌧️', expression: 'quiet' },
      ],
    },
  ];
  const memory: readonly CafeMemoryEntry[] = [
    {
      id: 'memory-1',
      kind: 'player-word',
      text: '今天下雨了。',
      source: 'conversation',
      tags: ['下雨'],
      importance: 0.6,
      createdAt: 1,
      visitId: 'visit-1',
      entryId: 'entry-1',
    },
    {
      id: 'memory-2',
      kind: 'note',
      text: '雨天：窗外下雨的时候，路灯被拉得很长。',
      source: 'reading',
      tags: ['下雨'],
      importance: 0.4,
      createdAt: 1,
      pageId: 'page-1',
    },
  ];
  const traces: readonly CafeReactionTrace[] = [
    {
      id: 'trace-1',
      visitId: 'visit-1',
      entryId: 'entry-2',
      at: 1,
      text: '今天下雨了。',
      emotion: 'neutral',
      emotionScore: 0,
      keywords: ['下雨'],
      expression: 'quiet',
      emoji: '🌧️',
    },
  ];
  const journal: CafeJournalStore = { read: () => visits, update: async () => {} };
  const memoryStore: CafeMemoryStore = { read: () => memory, update: async () => {} };
  const traceStore: CafeReactionLogStore = {
    read: () => traces,
    append: async () => {},
    remove: async () => {},
  };
  const preferences: CafePreferencesStore = {
    read: () => defaultCafePreferences,
    update: async () => {},
  };
  return { journal, memory: memoryStore, traces: traceStore, preferences };
}

test('console export summarizes counts without text and exports journal, memory and traces', () => {
  const api = createCafeExportApi(
    { ...sources(), version: '0.11.0', testMode: true, now: () => 1000 },
    () => ({ version: 3 }),
  );
  try {
    assert.equal((globalThis as { __gamifyCafe?: unknown }).__gamifyCafe, api);
    assert.deepEqual(api.summary(), {
      visits: 1,
      entries: 2,
      memories: 2,
      traces: 1,
      preferences: defaultCafePreferences,
    });
    const bundle = JSON.parse(api.export()) as {
      version: number;
      plugin: { version: string; build: string };
      counts: { memories: number };
      visits: CafeVisit[];
      memory: CafeMemoryEntry[];
      traces: CafeReactionTrace[];
      diagnostics?: unknown;
    };
    assert.equal(bundle.version, 1);
    assert.deepEqual(bundle.plugin, { version: '0.11.0', build: 'test' });
    assert.equal(bundle.visits.length, 1);
    assert.equal(bundle.traces.length, 1);
    assert.equal(bundle.memory.length, 1);
    assert.equal(bundle.memory[0]?.source, 'conversation');
    assert.equal(bundle.diagnostics, undefined);
    const withNotes = JSON.parse(api.export({ notes: true, diagnostics: true })) as {
      memory: CafeMemoryEntry[];
      diagnostics?: unknown;
    };
    assert.equal(withNotes.memory.length, 2);
    assert.deepEqual(withNotes.diagnostics, { version: 3 });
  } finally {
    api.dispose();
  }
  assert.equal((globalThis as { __gamifyCafe?: unknown }).__gamifyCafe, undefined);
});
