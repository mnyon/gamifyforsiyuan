export interface CollectedPage {
  id: string;
  notebookId: string;
  title: string;
  characters: number;
  /** Optional when reading a previously collected snapshot. */
  path?: string;
  created?: string;
  updated?: string;
  bodyBlocks?: number;
  /** Null for a document at the notebook root, omitted when unavailable. */
  parentPageId?: string | null;
  blockCounts?: Readonly<Record<string, number>>;
  tags?: readonly string[];
  assets?: readonly { path: string; count: number }[];
}

export interface PageReference {
  sourceId: string;
  targetId: string;
  /** Indexed occurrences, including links to blocks inside the target page. */
  count: number;
  /** Occurrences targeting the page's document block. Omitted in old caches. */
  directCount?: number;
}

export interface CollectorSnapshot {
  notebooks: { id: string; name: string }[];
  pages: CollectedPage[];
  references: PageReference[];
}
