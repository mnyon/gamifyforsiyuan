import test from 'node:test';
import assert from 'node:assert/strict';
import { currentMoment, windowPages } from '../src/features/story/application/WindowJournal.js';
import type { CafeEntry, CafeVisit } from '../src/features/story/application/CafeJournal.js';

const enabled = { shareMemory: true, shareReadingWindow: true };
function visit(id: string, startedAt: number, words: string, event = 'first-visit'): CafeVisit {
  return {
    id,
    startedAt,
    entries: [
      { id: id + 'a', kind: 'reaction', event: 'moment:' + event, text: '☕' },
      { id: id + 'b', kind: 'action', text: '她合上书。' },
      { id: id + 'c', kind: 'girl', event: 'opening-voice', text: words },
    ],
  };
}
const notice: CafeEntry = { id: 'note', kind: 'girl', event: 'cafe-notice', text: '雨停了。' };
test('a live or queued note takes the stage without erasing the opening', () => {
  const { entries } = visit('1', 1, '你好。');
  assert.deepEqual(currentMoment(entries), entries);
  assert.deepEqual(currentMoment([...entries, notice]), [notice]);
  assert.deepEqual(currentMoment([notice, ...entries.slice(0, 2)]), [notice]);
  assert.equal(entries.length, 3);
});
test('the journal keeps distinct earlier scenes in reverse order and does not edit the source', () => {
  const visits = [
    visit('a', 1, '窗外。'),
    visit('b', 3, '窗外。'),
    visit('c', 2, '书签。', 'opened-page'),
    visit('current', 4, '今日。'),
  ];
  const pages = windowPages(visits, 'current', enabled);
  assert.deepEqual(
    pages.map((p) => p.at),
    [3, 2],
  );
  assert.equal(pages[1].title, '夹在地图里的书签');
  assert.equal(visits[0].id, 'a');
  assert.deepEqual(windowPages(visits, 'current', { ...enabled, shareMemory: false }), []);
  assert.deepEqual(
    windowPages(visits, 'current', { ...enabled, shareReadingWindow: false }).map((p) => p.at),
    [3],
  );
});
test('the journal omits private player entries, legacy chat and unrelated actions', () => {
  const visits: CafeVisit[] = [
    {
      id: 'a',
      startedAt: 1,
      entries: [
        { id: '1', kind: 'player', text: 'private' },
        { id: '2', kind: 'girl', text: 'legacy' },
        notice,
      ],
    },
  ];
  assert.deepEqual(windowPages(visits, 'now', enabled), [
    { at: 1, title: '桌上的纸条', action: undefined, words: notice.text },
  ]);
  assert.deepEqual(windowPages(visits, 'now', { ...enabled, shareReadingWindow: false }), []);
});

test('past story moments leave one kind of keepsake while hidden reading history leaves nothing', () => {
  const visits = [
    visit('1', 1, '小桥', 'threads'),
    visit('2', 2, '叶子', 'press'),
    visit('3', 3, '纸船', 'margin'),
  ];
  assert.deepEqual(
    windowPages(visits, 'now', enabled).map((p) => p.keepsake),
    ['margin', 'press', 'threads'],
  );
  assert.deepEqual(windowPages(visits, 'now', { ...enabled, shareReadingWindow: false }), []);
});
