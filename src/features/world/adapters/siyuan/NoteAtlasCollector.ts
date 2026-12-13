/**
 * SiYuan -> NoteAtlas adapter.
 *
 * Reads notebook/page metadata, tags, assets and reference summaries through
 * the host POST API. It never mutates notes and is the only world module that
 * knows SiYuan SQL/API shapes.
 */
import type { NoteAtlas, NoteLink, NoteRegionReference } from '../../domain/NoteAtlas.js';
import type { MapFingerprint } from '../../application/cache/MapFingerprint.js';
import {
  beginTransport,
  failedTransportOutcome,
  siyuanEndpoint,
} from '../../../../adapters/TransportObserver.js';
import {
  assertActive,
  batchSize,
  count,
  id,
  object,
  quote,
  rows,
  sql,
  string,
  text,
  type ProgressOptions,
  type SiYuanPost,
} from './NoteAtlasSql.js';
import { enrichPageStats, readPageMetadata } from './NoteAtlasPageStats.js';

export type { SiYuanPost } from './NoteAtlasSql.js';

const summaryBatchSize = 20_000;
const referenceSummaryLimit = 100_000;
const edgeBatchSize = 5_000;

export interface CollectNoteAtlasOptions extends ProgressOptions {
  /** 'summary' skips full edge materialisation and fills incoming counts instead. */
  references?: 'full' | 'summary';
}

export interface NoteAtlasFingerprint extends MapFingerprint {
  /** Compact content digest used as the first cache key. */
  digest: string;
}

export function createSiYuanPost(): SiYuanPost {
  return async (path, body) => {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'api.request',
      endpoint: siyuanEndpoint(path),
      method: 'POST',
      timeoutMs: 15000,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      if (!response.ok) throw new Error('SiYuan HTTP ' + response.status);
      const result = object(await response.json());
      code = typeof result.code === 'number' ? result.code : undefined;
      if (result.code !== 0) throw new Error('SiYuan API error (' + result.code + ')');
      finish('ok', { status, code });
      return result.data;
    } catch (error) {
      finish(failedTransportOutcome(error, status, code), {
        ...(status !== undefined && { status }),
        ...(code !== undefined && { code }),
      });
      throw error;
    }
  };
}

/** Read the native document badge count. Preserve the kernel's own counting semantics. */
export async function readDocReferenceCount(
  post: SiYuanPost,
  pageId: string,
  notebookId?: string,
): Promise<number> {
  const data = object(
    await post('/api/block/getDocInfo', {
      id: id(pageId),
      ...(notebookId && { notebook: id(notebookId) }),
    }),
  );
  return count(data.refCount);
}

/** Read the native backlink panel counters for a single document. */
export async function readBacklinkCounts(
  post: SiYuanPost,
  pageId: string,
  options: { notebookId?: string; containChildren?: boolean; includeMentions?: boolean } = {},
): Promise<{ backlinkCount: number; mentionCount: number | null }> {
  const { notebookId, containChildren = true, includeMentions = false } = options;
  const data = object(
    await post('/api/ref/getBacklink2', {
      id: id(pageId),
      ...(notebookId && { notebook: id(notebookId) }),
      k: '',
      mk: '',
      containChildren,
      includeBacklinks: true,
      includeMentions,
    }),
  );
  return {
    backlinkCount: count(data.linkRefsCount),
    mentionCount: includeMentions ? count(data.mentionsCount) : null,
  };
}

/** Read indexed cross-page links with both endpoints inside the requested notebooks. */
export async function readNoteLinks(
  post: SiYuanPost,
  notebookIds: readonly string[],
  options: ProgressOptions = {},
): Promise<NoteLink[]> {
  const references: NoteLink[] = [];
  if (!notebookIds.length) return references;
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  let after: NoteLink | undefined;
  for (;;) {
    assertActive(options);
    const cursor = after
      ? ` AND (r.root_id>${quote(after.sourceId)} OR (r.root_id=${quote(after.sourceId)} AND t.root_id>${quote(after.targetId)}))`
      : '';
    const batch = await sql(
      post,
      `SELECT r.root_id AS source,t.root_id AS target,COUNT(*) AS weight,
        SUM(CASE WHEN t.id=t.root_id THEN 1 ELSE 0 END) AS direct
       FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope}) AND r.root_id<>t.root_id${cursor}
       GROUP BY r.root_id,t.root_id ORDER BY r.root_id,t.root_id LIMIT ${batchSize}`,
    );
    if (!batch.length) return references;
    for (const row of batch) {
      const sourceId = id(row.source);
      const targetId = id(row.target);
      if (
        after &&
        (sourceId < after.sourceId || (sourceId === after.sourceId && targetId <= after.targetId))
      )
        throw new Error('SiYuan reference cursor did not advance');
      const weight = count(row.weight);
      const directCount = count(row.direct);
      if (!weight || directCount > weight) throw new Error('Invalid SiYuan reference aggregate');
      after = { sourceId, targetId, count: weight, directCount };
      references.push(after);
    }
    options.onProgress?.(`正在读取引用关系：已读取 ${references.length} 条`);
  }
}

/** Aggregate occurrences targeting each page, without materialising edges. */
export async function readIncomingCounts(
  post: SiYuanPost,
  notebookIds: readonly string[],
  options: ProgressOptions = {},
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!notebookIds.length) return counts;
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  let after = '';
  for (;;) {
    assertActive(options);
    const cursor = after ? ` AND t.root_id>${quote(after)}` : '';
    const rows = await sql(
      post,
      `SELECT t.root_id AS id,COUNT(*) AS total
       FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope}) AND r.root_id<>t.root_id${cursor}
       GROUP BY t.root_id ORDER BY t.root_id LIMIT ${summaryBatchSize}`,
    );
    for (const row of rows) {
      const pageId = id(row.id);
      if (pageId <= after) throw new Error('SiYuan incoming cursor did not advance');
      counts.set(pageId, count(row.total));
      after = pageId;
    }
    if (rows.length < summaryBatchSize) break;
  }
  return counts;
}

/** Count distinct page pairs without returning them. */
export async function readReferencePairCount(
  post: SiYuanPost,
  notebookIds: readonly string[],
): Promise<number> {
  if (!notebookIds.length) return 0;
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  const rows = await sql(
    post,
    `SELECT COUNT(*) AS total FROM (
       SELECT 1 FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope}) AND r.root_id<>t.root_id
       GROUP BY r.root_id,t.root_id
     )`,
  );
  if (rows.length !== 1) throw new Error('Invalid SiYuan reference count');
  return count(rows[0].total);
}

export interface NoteReferenceSummary {
  referenceCount: number;
  regionReferences: NoteRegionReference[];
}

/** Read distinct page-pair totals and their notebook-level distribution in one scan. */
export async function readReferenceSummary(
  post: SiYuanPost,
  notebookIds: readonly string[],
  options: ProgressOptions = {},
): Promise<NoteReferenceSummary> {
  if (!notebookIds.length) return { referenceCount: 0, regionReferences: [] };
  assertActive(options);
  const allowed = new Set(notebookIds);
  const rows = await sql(
    post,
    `SELECT pairs.source_box AS source,pairs.target_box AS target,COUNT(*) AS total
     FROM (
       SELECT s.box AS source_box,d.box AS target_box
       FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND r.root_id<>t.root_id
       GROUP BY r.root_id,t.root_id
     ) pairs
     GROUP BY pairs.source_box,pairs.target_box
     ORDER BY pairs.source_box,pairs.target_box
     LIMIT ${referenceSummaryLimit}`,
  );
  let referenceCount = 0;
  const regionReferences: NoteRegionReference[] = [];
  for (const row of rows) {
    const sourceNotebookId = id(row.source);
    const targetNotebookId = id(row.target);
    if (!allowed.has(sourceNotebookId) || !allowed.has(targetNotebookId)) continue;
    const total = count(row.total);
    referenceCount += total;
    if (sourceNotebookId !== targetNotebookId) {
      regionReferences.push({ sourceNotebookId, targetNotebookId, count: total });
    }
  }
  return { referenceCount, regionReferences };
}

/** Count cross-notebook page references without materialising page edges. */
export async function readRegionReferenceCounts(
  post: SiYuanPost,
  notebookIds: readonly string[],
  options: ProgressOptions = {},
): Promise<NoteRegionReference[]> {
  return (await readReferenceSummary(post, notebookIds, options)).regionReferences;
}

/**
 * Read only the data needed to identify an unchanged atlas. This is the cache
 * fast path: it avoids page metadata, tag, asset and incoming-count batches.
 */
function fingerprintHash(version: string, values: readonly string[]): string {
  let hash = 0x811c9dc5;
  const feed = (value: string) => {
    for (let index = 0; index < value.length; index++) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
  };
  feed(version);
  for (const value of values) feed('\u0000' + value);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function emptyFingerprint(): NoteAtlasFingerprint {
  const notebookDigest = fingerprintHash('atlas-notebooks-v1', []);
  const structuralDigest = fingerprintHash('atlas-structural-v1', []);
  const contentDigest = fingerprintHash('atlas-content-v1', []);
  return {
    pageCount: 0,
    referenceCount: 0,
    notebookDigest,
    structuralDigest,
    contentDigest,
    minId: '',
    maxId: '',
    tagEntries: 0,
    assetEntries: 0,
    updatedTotal: '0',
    updatedMin: '',
    updatedMax: '',
    titleChars: 0,
    pathChars: 0,
    digest: structuralDigest,
  };
}

export async function readNoteAtlasFingerprint(
  post: SiYuanPost,
  options: ProgressOptions = {},
): Promise<NoteAtlasFingerprint> {
  assertActive(options);
  const catalog = object(await post('/api/notebook/lsNotebooks', {}));
  const notebooks = rows(catalog.notebooks)
    .filter((row) => !row.closed)
    .map((row) => ({ id: id(row.id), name: string(row.name) }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!notebooks.length) {
    return emptyFingerprint();
  }

  const notebookIds = notebooks.map((book) => book.id);
  const [stats, tagStats, assetStats, referenceSummary] = await Promise.all([
    sql(
      post,
      `SELECT COUNT(*) AS pages,
        COALESCE(CAST(SUM(CAST(updated AS INTEGER)) AS TEXT),'0') AS updated_total,
        COALESCE(MIN(updated),'') AS updated_min,
        COALESCE(MAX(updated),'') AS updated_max,
        COALESCE(SUM(length(content)),0) AS title_chars,
        COALESCE(SUM(length(path)),0) AS path_chars,
        COALESCE(MIN(id),'') AS min_id,
        COALESCE(MAX(id),'') AS max_id
       FROM blocks WHERE type='d'`,
    ),
    sql(
      post,
      `SELECT COUNT(*) AS total FROM spans
       WHERE content<>'' AND instr(' ' || type || ' ', ' tag ')>0`,
    ),
    sql(post, `SELECT COUNT(*) AS total FROM assets WHERE path<>''`),
    readReferenceSummary(post, notebookIds, options),
  ]);
  if (stats.length !== 1) throw new Error('Invalid SiYuan atlas fingerprint');
  if (tagStats.length !== 1 || assetStats.length !== 1)
    throw new Error('Invalid SiYuan atlas fingerprint');

  const row = stats[0];
  const pageCount = count(row.pages);
  const updatedTotal = text(row.updated_total);
  const updatedMin = text(row.updated_min);
  const updatedMax = text(row.updated_max);
  const titleChars = count(row.title_chars);
  const pathChars = count(row.path_chars);
  const minId = text(row.min_id);
  const maxId = text(row.max_id);
  const tagEntries = count(tagStats[0].total);
  const assetEntries = count(assetStats[0].total);
  const { referenceCount, regionReferences } = referenceSummary;

  const notebookDigest = fingerprintHash(
    'atlas-notebooks-v1',
    notebooks.map((notebook) => `${notebook.id}:${notebook.name}`),
  );
  const structuralDigest = fingerprintHash('atlas-structural-v1', [
    `nb:${notebookDigest}`,
    `p:${pageCount}:${minId}:${maxId}:${referenceCount}:${tagEntries}:${assetEntries}:${titleChars}:${pathChars}`,
    ...regionReferences.map(
      (reference) =>
        `rr:${reference.sourceNotebookId}:${reference.targetNotebookId}:${reference.count}`,
    ),
  ]);
  const contentDigest = fingerprintHash('atlas-content-v1', [
    `c:${updatedTotal}:${updatedMin}:${updatedMax}`,
  ]);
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
    digest: structuralDigest,
  };
}

/** Read only edges whose endpoints are in the selected page set. */
export async function readNoteLinksBetween(
  post: SiYuanPost,
  notebookIds: readonly string[],
  pageIds: readonly string[],
  options: ProgressOptions = {},
): Promise<NoteLink[]> {
  const pages = [...new Set(pageIds)].sort();
  if (!notebookIds.length || pages.length < 2) return [];
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  const allPages = pages.map(quote).join(',');
  const references: NoteLink[] = [];
  for (let start = 0; start < pages.length; start += batchSize) {
    assertActive(options);
    const batch = pages
      .slice(start, start + batchSize)
      .map(quote)
      .join(',');
    let afterEdge: { sourceId: string; targetId: string } | undefined;
    for (;;) {
      assertActive(options);
      const cursor = afterEdge
        ? ` AND (r.root_id>${quote(afterEdge.sourceId)} OR (r.root_id=${quote(afterEdge.sourceId)} AND t.root_id>${quote(afterEdge.targetId)}))`
        : '';
      const rows = await sql(
        post,
        `SELECT r.root_id AS source,t.root_id AS target,COUNT(*) AS weight,
          SUM(CASE WHEN t.id=t.root_id THEN 1 ELSE 0 END) AS direct
         FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
         JOIN blocks d ON d.id=t.root_id
         WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope})
           AND r.root_id<>t.root_id AND r.root_id IN (${batch}) AND t.root_id IN (${allPages})${cursor}
         GROUP BY r.root_id,t.root_id ORDER BY r.root_id,t.root_id LIMIT ${edgeBatchSize}`,
      );
      const ordered = [...rows].sort(
        (a, b) =>
          (String(a.source) < String(b.source)
            ? -1
            : String(a.source) > String(b.source)
              ? 1
              : 0) ||
          (String(a.target) < String(b.target) ? -1 : String(a.target) > String(b.target) ? 1 : 0),
      );
      for (const row of ordered) {
        const sourceId = id(row.source);
        const targetId = id(row.target);
        if (
          afterEdge &&
          (sourceId < afterEdge.sourceId ||
            (sourceId === afterEdge.sourceId && targetId <= afterEdge.targetId))
        ) {
          throw new Error('SiYuan reference cursor did not advance');
        }
        const weight = count(row.weight);
        const directCount = count(row.direct);
        if (!weight || directCount > weight) throw new Error('Invalid SiYuan reference aggregate');
        afterEdge = { sourceId, targetId };
        references.push({ sourceId, targetId, count: weight, directCount });
      }
      if (rows.length < edgeBatchSize) break;
    }
    options.onProgress?.(
      `正在读取聚落引用：${Math.min(start + batchSize, pages.length)}/${pages.length}`,
    );
  }
  references.sort(
    (a, b) =>
      (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0) ||
      (a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0),
  );
  return references;
}

export async function collectNoteAtlas(
  post: SiYuanPost,
  options: CollectNoteAtlasOptions = {},
): Promise<NoteAtlas> {
  assertActive(options);
  const catalog = object(await post('/api/notebook/lsNotebooks', {}));
  const notebooks = rows(catalog.notebooks)
    .filter((row) => !row.closed)
    .map((row) => ({ id: id(row.id), name: string(row.name) }));
  if (!notebooks.length) return { notebooks, pages: [], references: [] };
  options.onProgress?.(`已发现 ${notebooks.length} 个笔记本`);

  const notebookIds = new Set(notebooks.map((book) => book.id));
  const pages = await readPageMetadata(post, notebookIds, options);
  if (!pages.length) return { notebooks, pages, references: [] };
  await enrichPageStats(post, pages, options);

  const capturedPages = new Set(pages.map((page) => page.id));

  if (options.references === 'summary') {
    assertActive(options);
    options.onProgress?.('正在汇总引用关系…');
    const notebookIds = notebooks.map((book) => book.id);
    const [incoming, referenceSummary] = await Promise.all([
      readIncomingCounts(post, notebookIds, options),
      readReferenceSummary(post, notebookIds, options),
    ]);
    const { referenceCount, regionReferences } = referenceSummary;
    for (const page of pages) page.incomingReferences = incoming.get(page.id) ?? 0;
    options.onProgress?.(`引用汇总完成：${referenceCount} 条页面引用`);
    return { notebooks, pages, references: [], referenceCount, regionReferences };
  }

  assertActive(options);
  options.onProgress?.('正在读取完整引用关系…');
  const references = (
    await readNoteLinks(
      post,
      notebooks.map((book) => book.id),
      options,
    )
  ).filter((edge) => capturedPages.has(edge.sourceId) && capturedPages.has(edge.targetId));
  return { notebooks, pages, references, referenceCount: references.length };
}
