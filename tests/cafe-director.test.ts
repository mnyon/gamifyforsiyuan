import test from 'node:test';
import assert from 'node:assert/strict';
import { decideCafeMoment, hours } from '../src/features/story/application/CafeDirector.js';
import { defaultCafePreferences as prefs } from '../src/features/story/application/CafeChatPorts.js';
import type { CafeVisit } from '../src/features/story/application/CafeJournal.js';
const day = 24 * hours;
const now = Date.UTC(2026, 11, 29);
const start: CafeVisit = {
  id: 'a',
  startedAt: now - day,
  entries: [{ id: '1', kind: 'action', text: '开场' }],
};
const a = {
  at: now - day,
  notebooks: 2,
  pages: 13,
  links: 4,
  bridges: 1,
  oldest: 2019,
  newest: 2025,
};
const b = { ...a, at: now - 1000, pages: 14, bridges: 3 };
test('fresh local evidence outranks old themes, never inferring a change from the first scan', () => {
  assert.equal(decideCafeMoment([start], [a], now, prefs)?.theme, 'press');
  assert.equal(decideCafeMoment([start], [a, b], now, prefs)?.theme, 'threads');
  assert.equal(decideCafeMoment([start], [a, { ...b, notebooks: 3 }], now, prefs)?.theme, 'press');
  assert.equal(decideCafeMoment([start], [a, b], now + 31 * day, prefs), undefined);
  for (const option of [
    { shareMemory: false },
    { shareReadingWindow: false },
    { cadence: 'quiet' as const },
    { replyEnabled: false },
  ]) {
    assert.equal(decideCafeMoment([start], [a, b], now, { ...prefs, ...option }), undefined);
  }
});
test('a second device can resume the thread from shared visits, with silence on a repeated snapshot', () => {
  const first = decideCafeMoment([start], [a, b], now, prefs)!;
  const visit = {
    id: 'b',
    startedAt: now,
    entries: first.entries.map((e, i) => ({ ...e, id: String(i) })),
  };
  const copy = JSON.parse(JSON.stringify([start, visit]));
  const same = [
    { ...a, oldest: null, newest: null },
    { ...b, pages: 13, oldest: null, newest: null },
  ];
  assert.equal(decideCafeMoment(copy, same, now + 4 * day, prefs), undefined);
  const next = decideCafeMoment(
    copy,
    [b, { ...b, at: now + 3 * day, bridges: 4 }],
    now + 4 * day,
    prefs,
  );
  assert.equal(next?.stage, 1);
  assert.notEqual(next?.entries[2].text, first.entries[2].text);
});
test('years of simulated visits cannot trigger a theme twice inside its cooldown', () => {
  const visits = [start];
  let voiced = 0;
  for (let i = 0; i < 730; i++) {
    const at = now + i * day;
    const result = decideCafeMoment(
      visits,
      [
        { ...a, at: at - 2000 },
        { ...b, at: at - 1000 },
      ],
      at,
      prefs,
    );
    if (!result) continue;
    const prev = visits
      .filter((v) => v.entries.at(-1)?.text === result.entries.at(-1)?.text)
      .at(-1);
    if (prev) assert.ok(at - prev.startedAt >= 28 * day);
    visits.push({
      id: 'day' + i,
      startedAt: at,
      entries: result.entries.map((e, k) => ({ ...e, id: i + '-' + k })),
    });
    voiced++;
  }
  assert.ok(voiced > 30 && voiced < 365);
});
