/** Compact, validated note-workspace fingerprint stored beside a cached map. */
export interface MapFingerprint {
  pageCount: number;
  referenceCount: number;
  notebookDigest: string;
  structuralDigest: string;
  contentDigest: string;
  minId: string;
  maxId: string;
  tagEntries: number;
  assetEntries: number;
  updatedTotal: string;
  updatedMin: string;
  updatedMax: string;
  titleChars: number;
  pathChars: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function parseMapFingerprint(value: unknown): MapFingerprint | undefined {
  if (!record(value)) return undefined;
  const pageCount = count(value.pageCount);
  const referenceCount = count(value.referenceCount);
  const notebookDigest = text(value.notebookDigest);
  const structuralDigest = text(value.structuralDigest);
  const contentDigest = text(value.contentDigest);
  const minId = text(value.minId);
  const maxId = text(value.maxId);
  const tagEntries = count(value.tagEntries);
  const assetEntries = count(value.assetEntries);
  const updatedTotal = text(value.updatedTotal);
  const updatedMin = text(value.updatedMin);
  const updatedMax = text(value.updatedMax);
  const titleChars = count(value.titleChars);
  const pathChars = count(value.pathChars);
  if (
    pageCount === undefined ||
    referenceCount === undefined ||
    notebookDigest === undefined ||
    structuralDigest === undefined ||
    contentDigest === undefined ||
    minId === undefined ||
    maxId === undefined ||
    tagEntries === undefined ||
    assetEntries === undefined ||
    updatedTotal === undefined ||
    updatedMin === undefined ||
    updatedMax === undefined ||
    titleChars === undefined ||
    pathChars === undefined
  ) {
    return undefined;
  }
  return {
    pageCount,
    referenceCount,
    notebookDigest,
    structuralDigest,
    contentDigest,
    minId,
    maxId,
    tagEntries,
    assetEntries,
    updatedTotal,
    updatedMin,
    updatedMax,
    titleChars,
    pathChars,
  };
}
