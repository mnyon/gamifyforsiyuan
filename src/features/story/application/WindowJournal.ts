import { storyTitles } from './CafeDirector.js';
import type { CafeVisit, CafeEntry } from './CafeJournal.js';
import type { CafePreferences } from './CafeChatPorts.js';

export interface WindowPage {
  at: number;
  title: string;
  fromMap?: boolean;
  keepsake?: 'threads' | 'press' | 'margin';
  action?: string;
  words: string;
}
const titles: Record<string, string> = {
  ...storyTitles,
  'moment:first-visit': '第一次见面',
  'moment:opened-page': '夹在地图里的书签',
  'moment:recall': '折过的那一页',
  'moment:recent-writing': '新添的几行字',
  'moment:reunion': '又见面了',
};

/** The invitation and opening are a single scene. A later notice replaces it on stage. */
export function currentMoment(entries: readonly CafeEntry[]) {
  const last = entries.at(-1);
  if (last?.kind === 'girl' && last.event !== 'opening-voice') return [last];
  let start = entries.length - 1;
  while (start >= 0 && !entries[start].event?.startsWith('moment:')) start--;
  if (start < 0) return last ? [last] : [];
  const moment = entries.slice(start).filter((entry) => entry.kind !== 'player');
  const notice = entries[start - 1];
  if (notice?.kind === 'girl' && notice.event !== 'opening-voice') return [notice];
  return moment;
}

/** Read-only excerpts from previous visits. Never copy player lines, traces or raw memory. */
export function windowPages(
  visits: readonly CafeVisit[],
  currentId: string,
  prefs: Pick<CafePreferences, 'shareMemory' | 'shareReadingWindow'>,
): WindowPage[] {
  if (!prefs.shareMemory) return [];
  const seen = new Set<string>();
  const pages: WindowPage[] = [];
  for (const visit of [...visits].sort((a, b) => b.startedAt - a.startedAt)) {
    if (visit.id === currentId || !Number.isFinite(new Date(visit.startedAt).getTime())) continue;
    const moment = visit.entries.find((entry) => entry.event?.startsWith('moment:'))?.event;
    for (const entry of [...visit.entries].reverse()) {
      if (entry.kind !== 'girl' || !entry.text.trim() || seen.has(entry.text.trim())) continue;
      const opening = entry.event === 'opening-voice';
      if (!opening && entry.event !== 'cafe-notice') continue;
      if (opening && (!moment || !Object.hasOwn(titles, moment))) continue;
      if (
        !prefs.shareReadingWindow &&
        (!opening || !['moment:first-visit', 'moment:reunion'].includes(moment!))
      )
        continue;
      seen.add(entry.text.trim());
      pages.push({
        at: visit.startedAt,
        ...(opening && moment === 'moment:opened-page' ? { fromMap: true } : {}),
        ...(opening && moment && Object.hasOwn(storyTitles, moment)
          ? { keepsake: moment.slice(7) as WindowPage['keepsake'] }
          : {}),
        title: opening ? titles[moment!] : '桌上的纸条',
        words: entry.text,
        action: opening ? visit.entries.find((e) => e.kind === 'action')?.text : undefined,
      });
    }
  }
  return pages;
}
