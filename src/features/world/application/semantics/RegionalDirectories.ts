import type { RegionalNote } from './RegionalNotes.js';

export interface RegionalDirectory {
  id: string;
  title: string;
  note?: RegionalNote;
  notes: RegionalNote[];
  children: RegionalDirectory[];
  count: number;
}

/** The directory tree includes every page, independently of the map's settlement budget. */
export function regionalDirectories(notes: readonly RegionalNote[]): RegionalDirectory[] {
  const byId = new Map(notes.map((note) => [note.pageId, note]));
  const children = new Map<string | null, RegionalNote[]>();
  for (const note of notes) {
    const parent = note.parentPageId && byId.has(note.parentPageId) ? note.parentPageId : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(note);
    children.set(parent, siblings);
  }
  for (const siblings of children.values())
    siblings.sort(
      (a, b) => a.title.localeCompare(b.title, 'zh-CN') || a.pageId.localeCompare(b.pageId),
    );

  const seen = new Set<string>();
  function group(
    id: string,
    title: string,
    pages: RegionalNote[],
    note?: RegionalNote,
  ): RegionalDirectory {
    const branches: RegionalDirectory[] = [];
    const leaves: RegionalNote[] = [];
    for (const page of pages) {
      if (seen.has(page.pageId)) continue;
      seen.add(page.pageId);
      const descendants = children.get(page.pageId);
      if (descendants?.length) branches.push(group(page.pageId, page.title, descendants, page));
      else leaves.push(page);
    }
    const count =
      Number(Boolean(note)) +
      leaves.length +
      branches.reduce((sum, branch) => sum + branch.count, 0);
    return { id, title, note, notes: leaves, children: branches, count };
  }

  const root = group('', '', children.get(null) ?? []);
  const loose = [...root.notes, ...notes.filter(({ pageId }) => !seen.has(pageId))];
  return [
    ...root.children,
    ...(loose.length
      ? [{ id: '', title: '未分类笔记', notes: loose, children: [], count: loose.length }]
      : []),
  ];
}

export function directoryPageIds(directory: RegionalDirectory): string[] {
  return [
    ...(directory.note ? [directory.note.pageId] : []),
    ...directory.notes.map(({ pageId }) => pageId),
    ...directory.children.flatMap(directoryPageIds),
  ];
}
