import { CafeChat, type CafeChatDeps } from '../../src/features/story/application/CafeChat.js';
import type {
  CafeJournalStore,
  CafeVisit,
} from '../../src/features/story/application/CafeJournal.js';
import {
  defaultCafePreferences,
  type CafeMemoryStore,
  type CafePreferences,
  type CafePreferencesStore,
  type CafeReactionLogStore,
  type CafeReactionTrace,
  type CafeRichReplyPort,
} from '../../src/features/story/application/CafeChatPorts.js';
import type { CafeOpeningReplyTurn } from '../../src/features/story/application/CafeReply.js';
import type { CafeMemoryEntry } from '../../src/features/story/domain/CafeMemory.js';

export function stores(initial: Partial<CafePreferences> = {}) {
  let visits: readonly CafeVisit[] = [];
  let memories: readonly CafeMemoryEntry[] = [];
  let traces: readonly CafeReactionTrace[] = [];
  let preferences: CafePreferences = { ...defaultCafePreferences, ...initial };
  let next = 0;
  let now = new Date(2026, 11, 13, 14, 0, 0).getTime();
  const journal: CafeJournalStore = {
    read: () => visits,
    update: async (change) => {
      visits = change(visits);
    },
  };
  const memory: CafeMemoryStore = {
    read: () => memories,
    update: async (change) => {
      memories = change(memories);
    },
  };
  const traceLog: CafeReactionLogStore = {
    read: () => traces,
    append: async (trace) => {
      traces = [...traces, trace];
    },
    remove: async (entryIds) => {
      traces = traces.filter((trace) => !entryIds.has(trace.entryId));
    },
  };
  const preferenceStore: CafePreferencesStore = {
    read: () => preferences,
    update: async (change) => {
      preferences = change(preferences);
    },
  };
  return {
    journal,
    memory,
    traceLog,
    preferenceStore,
    newId: () => 'id-' + ++next,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
    get visits() {
      return visits;
    },
    get memories() {
      return memories;
    },
    get traces() {
      return traces;
    },
    get preferences() {
      return preferences;
    },
  };
}

export function openChat(state: ReturnType<typeof stores>, extra: Partial<CafeChatDeps> = {}) {
  return new CafeChat(
    {
      journal: state.journal,
      memory: state.memory,
      traces: state.traceLog,
      preferences: state.preferenceStore,
      newId: state.newId,
      now: state.now,
      ...extra,
    },
    state.newId(),
  );
}

export function fakeReplyPort(
  turns: CafeOpeningReplyTurn[],
  options: { ready?: boolean; reply?: CafeRichReplyPort['reply'] } = {},
): CafeRichReplyPort & { readyCalls: number } {
  const port = {
    readyCalls: 0,
    async ready() {
      port.readyCalls++;
      return options.ready ?? true;
    },
    reply:
      options.reply ??
      (async (turn) => {
        turns.push(turn);
        return {
          reply: '窗外像有人慢慢翻过一页。',
          expression: 'smiling',
          action: '模型动作会被忽略',
          remember: '模型不应写入这句记忆',
        } as const;
      }),
  };
  return port;
}
