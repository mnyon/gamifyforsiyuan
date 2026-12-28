import {
  regionalNote,
  selectRegionalNotes,
  type RegionalMapRequest,
} from '../../application/semantics/RegionalNotes.js';
import type { SemanticSettlement } from '../../application/semantics/WorldSemantics.js';
import type { NoteAtlas } from '../../domain/NoteAtlas.js';
import { readNoteLinksBetween } from './NoteAtlasCollector.js';
import { readPageMetadata } from './NoteAtlasPageStats.js';
import {
  assertActive,
  id,
  quote,
  sql,
  string,
  type ProgressOptions,
  type SiYuanPost,
} from './NoteAtlasSql.js';

/** Load the selected notebook and only materialise references between visible places. */
export async function readRegionalMap(
  post: SiYuanPost,
  regionId: string,
  settlements: readonly SemanticSettlement[],
  atlas: NoteAtlas | undefined,
  options: ProgressOptions,
): Promise<RegionalMapRequest> {
  const fromAtlas = atlas?.notebooks.some((notebook) => notebook.id === regionId);
  const pages = fromAtlas
    ? atlas!.pages.filter((page) => page.notebookId === regionId)
    : await readPageMetadata(post, new Set([regionId]), options);
  const existing = settlements.filter((note) => note.regionId === regionId);
  const selected = selectRegionalNotes(pages, existing);
  const notes = selected.map(regionalNote);
  const pageIds = [...existing.map((note) => note.pageId), ...notes.map((note) => note.pageId)];
  assertActive(options);
  const [references, tags] = await Promise.all([
    readNoteLinksBetween(post, [regionId], pageIds, options),
    fromAtlas || !notes.length
      ? []
      : sql(
          post,
          `SELECT DISTINCT root_id AS id,content AS tag FROM spans
           WHERE root_id IN (${notes.map((note) => quote(note.pageId)).join(',')})
             AND content<>'' AND instr(' ' || type || ' ', ' tag ')>0
           ORDER BY root_id,content`,
        ),
  ]);
  assertActive(options);
  const tagsByPage = new Map<string, string[]>();
  for (const row of tags) {
    const pageId = id(row.id);
    const pageTags = tagsByPage.get(pageId) ?? [];
    pageTags.push(string(row.tag));
    tagsByPage.set(pageId, pageTags);
  }
  for (const note of notes) note.tags ??= tagsByPage.get(note.pageId);
  return { regionId, notes, references, directoryPages: pages.map(regionalNote) };
}
