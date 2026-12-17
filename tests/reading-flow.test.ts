import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadingFlow, type ReadingProtyleEvent } from '../src/plugin/readingFlow.js';
import type { ReadingStateStore } from '../src/features/story/application/ReadingPorts.js';
import { emptyReadingState } from '../src/features/story/domain/ReadingState.js';

function harness() {
  const listeners = new Map<string, Set<(event: ReadingProtyleEvent) => void>>();
  let state = emptyReadingState();
  let clock = 1000;
  const errors: unknown[] = [];
  const store: ReadingStateStore = {
    read: () => state,
    update: async (change) => {
      state = change(state);
    },
  };
  const flow = new ReadingFlow(
    {
      disposed: false,
      eventBus: {
        on(name, listener) {
          const set = listeners.get(name) ?? new Set();
          set.add(listener);
          listeners.set(name, set);
        },
        off(name, listener) {
          listeners.get(name)?.delete(listener);
        },
      },
      now: () => clock,
      report: (error) => errors.push(error),
    },
    store,
  );
  const emit = (name: string, pageId: string) => {
    for (const listener of listeners.get(name) ?? []) {
      listener({ detail: { protyle: { block: { rootID: pageId } } } } as ReadingProtyleEvent);
    }
  };
  return {
    flow,
    emit,
    state: () => state,
    errors,
    setClock: (value: number) => {
      clock = value;
    },
  };
}

test('reading flow records the active page once across duplicate protyle events', async () => {
  const test = harness();
  test.flow.start();
  test.emit('loaded-protyle-static', 'page-a');
  test.emit('switch-protyle', 'page-a');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(test.state().readingWindow.entries, [
    { pageId: 'page-a', lastAt: 1000, opens: 1, edits: 0 },
  ]);
  test.setClock(7000);
  test.emit('switch-protyle', 'page-a');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(test.state().readingWindow.entries[0]?.opens, 2);
  test.flow.stop();
  test.emit('switch-protyle', 'page-b');
  assert.deepEqual(test.errors, []);
});

test('reading flow can record explicit map opens and edits', async () => {
  const test = harness();
  test.flow.start();
  test.flow.recordPage('page-b', 'map-open');
  test.flow.recordEdit();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(test.state().readingWindow.entries, [
    { pageId: 'page-b', lastAt: 1000, opens: 1, edits: 1 },
  ]);
});
