import type { StoryPack, Theme } from '../domain/StoryPack.js';
import type { CafeVisit, CafeEntry } from './CafeJournal.js';
import type { CafePreferences } from './CafeChatPorts.js';

/** Small, anonymous evidence supplied by the host. Opening a café never collects a map. */
export interface WorldSample {
  at: number;
  notebooks: number;
  pages: number;
  links: number;
  bridges: number | null;
  oldest: number | null;
  newest: number | null;
  changes?: readonly {
    kind: string;
    observedAt: number;
    fromAt: number;
    amount: number;
    id: string;
  }[];
}
export interface CafeInspiration {
  history(): readonly WorldSample[];
  packs?(): readonly StoryPack[];
}
export type Cadence = 'quiet' | 'natural' | 'lively';
export const hours = 3600000;
export const storyTitles: Record<string, string> = {
  'moment:threads': '穿过山脊的线',
  'moment:press': '书页间的叶子',
  'moment:margin': '余下的空白',
};

interface Candidate {
  theme: Theme;
  priority: number;
  at: number;
  reason: string;
}
const stories = {
  threads: [
    ['她把一截绿线搭在地图上。', '这两边要是有座桥，走到一半，应该能同时看见两岸的灯。'],
    ['那根绿线从书脊里露了出来。', '我试着从另一头走了一遍。原来，看见的第一盏灯也会变。'],
    ['她把地图翻到背面，打了一个小结。', '桥背面的样子，只有坐船经过的人才知道。'],
    ['她把一根细线绕在两枚杯垫之间。', '那天我走到桥中间，忽然忘了自己是从哪边来的。'],
    ['地图折起来，只剩一截线留在外面。', '这一段路，合上书以后还在。'],
  ],
  press: [
    ['她小心地摊开一张吸水纸。', '里面压着两片叶子。它们落下来的时候，兴许隔了好几个秋天。'],
    ['她把叶子举到灯前。', '隔着这么久，它们的叶脉竟然也有一小段能重合。'],
    ['一张薄书签夹进了书里。', '我给它们留了两页。合上书，刚好面对面。'],
    ['她把吸水纸对着窗。', '原来还有第三片。很浅，只在纸上留了个影子。'],
    ['她沿着叶脉一点点挪动指尖。', '要是沿着这条岔路走，能走到哪一年的秋天呢。'],
  ],
  margin: [
    ['她在两页纸之间添了一张空白页。', '夹在中间的这一页，我还没想好留给谁。'],
    ['她把一张纸折成了一只小船。', '我想把它放进窗外的水洼里，等雨把街道接起来。'],
    ['纸船停在杯碟旁边。', '今天先让它靠岸。明天的水会流向哪里，明天再看吧。'],
    ['她慢慢拆开纸船，抚平船底。', '我还以为里面会有一封信。'],
    ['那页纸又回到了书里。', '现在翻到这里，手指会先摸到一道折痕。'],
  ],
} as const;
export interface CafeDecision {
  theme: Theme;
  stage: number;
  observedAt: number;
  reason: string;
  entries: Omit<CafeEntry, 'id'>[];
}
function evidence(samples: readonly WorldSample[], now: number): Candidate[] {
  const current = samples.at(-1);
  if (!current || current.at > now || now - current.at > 30 * 24 * hours) return [];
  const candidates: Candidate[] = [];
  const before = samples.at(-2);
  if (before && before.notebooks === current.notebooks) {
    const bridge =
      current.bridges !== null && before.bridges !== null ? current.bridges - before.bridges : 0;
    if (bridge > 0)
      candidates.push({
        theme: 'threads',
        priority: 5,
        at: current.at,
        reason: '两次地图观察之间，跨笔记本的引用净增 ' + bridge + ' 条。',
      });
    if (current.pages > before.pages)
      candidates.push({
        theme: 'margin',
        priority: 2,
        at: current.at,
        reason: '两次地图观察之间，收录的笔记净增 ' + (current.pages - before.pages) + ' 篇。',
      });
  }
  if (current.oldest && current.newest && current.newest > current.oldest)
    candidates.push({
      theme: 'press',
      priority: 3,
      at: current.at,
      reason:
        '地图收录的笔记中，创建年份从 ' + current.oldest + ' 年到 ' + current.newest + ' 年。',
    });
  // A more recent drawing with no new links need not erase an earlier discovery.
  // Only the latest change of each kind in the current notebook scope survives.
  for (let i = samples.length - 1; i >= 0; i--) {
    const sample = samples[i];
    if (
      sample.notebooks !== current.notebooks ||
      sample.at > now ||
      now - sample.at > 7 * 24 * hours
    )
      break;
    for (const event of sample.changes ?? []) {
      if (event.observedAt !== sample.at || event.fromAt >= sample.at || event.amount <= 0)
        continue;
      const bridge = event.kind === 'bridge-growth';
      const theme = bridge ? 'threads' : 'margin';
      if ((!bridge && event.kind !== 'page-growth') || candidates.some((c) => c.theme === theme))
        continue;
      candidates.push({
        theme,
        priority: bridge ? 4 : 1,
        at: sample.at,
        reason:
          '此前两次地图观察之间，' +
          (bridge
            ? '跨笔记本的引用净增 ' + event.amount + ' 条。'
            : '收录的笔记净增 ' + event.amount + ' 篇。'),
      });
    }
  }
  return candidates;
}

/** Reconstruct attention from durable visits instead of storing a second personality database. */
export function decideCafeMoment(
  visits: readonly CafeVisit[],
  samples: readonly WorldSample[],
  now: number,
  prefs: CafePreferences,
  packs: readonly StoryPack[] = [],
): CafeDecision | undefined {
  if (
    !prefs.shareMemory ||
    !prefs.shareReadingWindow ||
    !prefs.replyEnabled ||
    prefs.cadence === 'quiet' ||
    !visits.length
  )
    return;
  const latest = visits.reduce((at, v) => Math.max(at, v.startedAt), 0);
  if (now - latest < (prefs.cadence === 'lively' ? 2 : 6) * hours) return;
  const history = visits
    .filter((v) => v.startedAt <= now)
    .sort((a, b) => b.startedAt - a.startedAt);
  // More authored scenes must not turn quiet visits into a daily serial.
  const lastStory = history.find((v) =>
    v.entries.some((e) => e.event && Object.hasOwn(storyTitles, e.event)),
  );
  if (lastStory && now - lastStory.startedAt < (prefs.cadence === 'lively' ? 36 : 60) * hours)
    return;
  const choices = evidence(samples, now)
    .flatMap((candidate) => {
      const { theme, at } = candidate;
      const prior = history.filter(
        (v) =>
          v.entries.some((e) => e.event === 'moment:' + theme) &&
          v.entries.some((e) => e.event === 'opening-voice'),
      );
      const previous = prior[0];
      if (
        history.some(
          (v) => v.entries.some((e) => e.event === 'dismissed:' + theme) && v.startedAt >= at,
        )
      )
        return [];
      if (previous && previous.startedAt >= at) return [];
      if (previous && now - previous.startedAt < 72 * hours) return [];
      const custom = packs.flatMap((pack) =>
        pack.beats.filter((b) => b.theme === theme).map((beat) => ({ name: pack.name, beat })),
      );
      // Follow the last recognisable line in this edition. A different pack starts at its own beginning.
      const lines = custom.length
        ? custom.map((item) => item.beat.words)
        : stories[theme].map(([, words]) => words);
      const previousLine = prior
        .map((v) => v.entries.find((e) => e.event === 'opening-voice')?.text)
        .find((text) => text !== undefined && lines.includes(text));
      const stage =
        previousLine === undefined ? 0 : (lines.indexOf(previousLine) + 1) % lines.length;
      if (previous && now - previous.startedAt < 14 * 24 * hours) candidate.priority += 2;
      const selected = custom[stage];
      const [action, words] = selected
        ? [selected.beat.action, selected.beat.words]
        : stories[theme][stage];
      if (selected) candidate.reason += ' 内容包「' + selected.name + '」。';
      if (
        history.some(
          (v) => now - v.startedAt < 28 * 24 * hours && v.entries.some((e) => e.text === words),
        )
      )
        return [];
      return [{ ...candidate, stage, action, words }];
    })
    .sort((a, b) => b.priority - a.priority);
  const chosen = choices[0];
  if (!chosen) return;
  const { theme, stage, action, words, reason } = chosen;
  return {
    theme,
    stage,
    observedAt: chosen.at,
    reason,
    entries: [
      {
        kind: 'reaction',
        text: theme === 'threads' ? '🧵' : theme === 'press' ? '🍂' : '✉️',
        expression: 'looking-room',
        event: 'moment:' + theme,
      },
      { kind: 'action', text: action },
      { kind: 'girl', text: words, expression: 'quiet', event: 'opening-voice' },
    ],
  };
}
