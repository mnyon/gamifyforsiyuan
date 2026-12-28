import type { NoteLink, NotePage } from '../../domain/NoteAtlas.js';
import type { SemanticSettlement } from './WorldSemantics.js';

const MAX_REGIONAL_NOTES = 12;

export interface RegionalNote {
  pageId: string;
  title: string;
  parentPageId?: string | null;
  directory?: string;
  tags?: readonly string[];
}

export interface RegionalMapRequest {
  regionId: string;
  notes: RegionalNote[];
  references: NoteLink[];
  directoryPages?: RegionalNote[];
}

/** Give different directory branches a place before taking more pages from any one branch. */
export function selectRegionalNotes(
  pages: readonly NotePage[],
  existing: readonly SemanticSettlement[],
): NotePage[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const existingIds = new Set(existing.map((note) => note.pageId));
  const children = new Map<string | null, NotePage[]>();
  for (const page of pages) {
    const parent = page.parentPageId && byId.has(page.parentPageId) ? page.parentPageId : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(page);
    children.set(parent, siblings);
  }
  for (const siblings of children.values()) {
    siblings.sort(
      (a, b) =>
        (children.get(b.id)?.length ?? 0) - (children.get(a.id)?.length ?? 0) ||
        (b.incomingReferences ?? 0) - (a.incomingReferences ?? 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  }

  const roots = children.get(null) ?? [];
  const branches = roots.filter((page) => children.has(page.id)).map((root) => [root]);
  const loosePages = roots.filter((page) => !children.has(page.id));
  if (loosePages.length) branches.push(loosePages);
  const notes: NotePage[] = [];
  const visited = new Set<string>();
  for (let depth = 0; notes.length < MAX_REGIONAL_NOTES; depth++) {
    let advanced = false;
    for (const branch of branches) {
      const page = branch[depth];
      if (!page || visited.has(page.id)) continue;
      advanced = true;
      visited.add(page.id);
      for (const child of children.get(page.id) ?? []) branch.push(child);
      if (!existingIds.has(page.id)) notes.push(page);
      if (notes.length === MAX_REGIONAL_NOTES) break;
    }
    if (!advanced) break;
  }
  return notes;
}

export function regionalNote(page: NotePage): RegionalNote {
  const path = page.path?.split('/').filter(Boolean);
  return {
    pageId: page.id,
    title: page.title.trim() || path?.at(-1) || '未命名笔记',
    parentPageId: page.parentPageId,
    directory: path?.slice(0, -1).join(' / ') || undefined,
    tags: page.tags,
  };
}
