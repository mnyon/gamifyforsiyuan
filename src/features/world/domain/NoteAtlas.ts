export interface NotePage {
  id: string;
  notebookId: string;
  title: string;
  characters: number;
  /** Optional when reading a previously collected snapshot. */
  path?: string;
  created?: string;
  updated?: string;
  bodyBlocks?: number;
  /** Aggregated incoming occurrences when references are collected in summary mode. */
  incomingReferences?: number;
  /** Null for a document at the notebook root, omitted when unavailable. */
  parentPageId?: string | null;
  blockCounts?: Readonly<Record<string, number>>;
  tags?: readonly string[];
  assets?: readonly { path: string; count: number }[];
}

export interface NoteLink {
  sourceId: string;
  targetId: string;
  /** Indexed occurrences, including links to blocks inside the target page. */
  count: number;
  /** Occurrences targeting the page's document block. Omitted in old caches. */
  directCount?: number;
}

export interface NoteRegionReference {
  sourceNotebookId: string;
  targetNotebookId: string;
  /** Distinct cross-notebook page pairs, not raw link occurrences. */
  count: number;
}

export interface NoteAtlas {
  notebooks: { id: string; name: string }[];
  pages: NotePage[];
  references: NoteLink[];
  /** Total distinct page pairs, available when references are not materialised. */
  referenceCount?: number;
  /** Cross-notebook reference totals, available in summary mode. */
  regionReferences?: NoteRegionReference[];
}
