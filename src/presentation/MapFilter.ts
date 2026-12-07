import type { NoteAtlas } from '../features/world/domain/NoteAtlas.js';

/** Pure atlas filter used by the map panel before reapplying the generator. */
export function filterAtlas(
  atlas: NoteAtlas,
  notebooks: ReadonlySet<string>,
  tags: ReadonlySet<string>,
): NoteAtlas {
  const pages = atlas.pages.filter(
    (page) =>
      notebooks.has(page.notebookId) &&
      (tags.size === 0 || (page.tags ?? []).some((tag) => tags.has(tag))),
  );
  const ids = new Set(pages.map((page) => page.id));
  const references = atlas.references.filter(
    (reference) => ids.has(reference.sourceId) && ids.has(reference.targetId),
  );
  const pageNotebooks = new Set(pages.map((page) => page.notebookId));
  return {
    ...atlas,
    notebooks: atlas.notebooks.filter((notebook) => pageNotebooks.has(notebook.id)),
    pages,
    references,
    referenceCount: references.length,
    regionReferences: (atlas.regionReferences ?? []).filter(
      (reference) =>
        pageNotebooks.has(reference.sourceNotebookId) &&
        pageNotebooks.has(reference.targetNotebookId),
    ),
  };
}
