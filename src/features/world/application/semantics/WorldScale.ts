import type { NoteAtlas } from '../../domain/NoteAtlas.js';

export interface WorldScale {
  cityCount: number;
  townCount: number;
}

/**
 * Coarse settlement budget shared by the command mapper and the semantic
 * projection so both sides agree on how many pages become cities or towns.
 */
export function worldScale(atlas: NoteAtlas): WorldScale {
  const notebookCount = new Set(atlas.pages.map((page) => page.notebookId)).size;
  const cityCount = Math.max(1, Math.min(6, Math.round(notebookCount * 1.5)));
  const townCount = Math.max(2, Math.min(24, Math.round(atlas.pages.length / 40)));
  return { cityCount, townCount };
}
