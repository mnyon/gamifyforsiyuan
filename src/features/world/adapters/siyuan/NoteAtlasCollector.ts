/**
 * SiYuan -> NoteAtlas adapter.
 *
 * Reads notebook/page metadata, tags, assets and reference summaries through
 * the host POST API. It never mutates notes and is the only world module that
 * knows SiYuan SQL/API shapes.
 */
import type { NoteAtlas, NoteLink, NoteRegionReference } from '../../domain/NoteAtlas.js';
import {
  beginTransport,
  failedTransportOutcome,
  siyuanEndpoint,
} from '../../../../adapters/TransportObserver.js';

export interface SiYuanPost {
  (path: string, body: object): Promise<unknown>;
}
const batchSize = 256;
const idPattern = /^\d{14}-[a-z0-9]{7}$/;

export interface CollectNoteAtlasOptions {
  /** 'summary' skips full edge materialisation and fills incoming counts instead. */
  references?: 'full' | 'summary';
  onProgress?: (message: string) => void;
  shouldStop?: () => boolean;
}

export interface NoteAtlasFingerprint {
  pageCount: number;
  referenceCount: number;
  /** Compact content digest used as the first cache key. */
  digest: string;
}

type ProgressOptions = Pick<CollectNoteAtlasOptions, 'onProgress' | 'shouldStop'>;

function assertActive(options: ProgressOptions): void {
  if (!options.shouldStop?.()) return;
  const error = new Error('采集已取消');
  error.name = 'AbortError';
  throw error;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid SiYuan response');
  return value as Record<string, unknown>;
}

function rows(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid SiYuan row list');
  return value.map(object);
}

function string(value: unknown) {
  if (typeof value !== 'string') throw new Error('Invalid SiYuan text field');
  return value;
}

function text(value: unknown) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  throw new Error('Invalid SiYuan text field');
}

function id(value: unknown) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new Error('Invalid SiYuan ID');
  return value;
}

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid SiYuan count');
  return value;
}

const quote = (value: string) => "'" + id(value) + "'";

function sql(post: SiYuanPost, stmt: string) {
  return post('/api/query/sql', { stmt, mode: 'readonly' }).then(rows);
}

function timestamp(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{14}$/.test(value) ? value : undefined;
}

function parentPageId(value: unknown, pageId: string): string | null | undefined {
  if (typeof value !== 'string') return;
  const parts = value.split('/').filter(Boolean);
  if (parts.pop() !== pageId + '.sy') return;
  const parent = parts.at(-1);
  return parent === undefined ? null : idPattern.test(parent) ? parent : undefined;
}

const json = (value: unknown): unknown => JSON.parse(string(value));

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
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!notebookIds.length) return counts;
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  const rows = await sql(
    post,
    `SELECT t.root_id AS id,COUNT(*) AS total
     FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
     JOIN blocks d ON d.id=t.root_id
     WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope}) AND r.root_id<>t.root_id
     GROUP BY t.root_id ORDER BY t.root_id`,
  );
  for (const row of rows) counts.set(id(row.id), count(row.total));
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
): Promise<NoteReferenceSummary> {
  if (!notebookIds.length) return { referenceCount: 0, regionReferences: [] };
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  const rows = await sql(
    post,
    `SELECT pairs.source_box AS source,pairs.target_box AS target,COUNT(*) AS total
     FROM (
       SELECT s.box AS source_box,d.box AS target_box
       FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope}) AND r.root_id<>t.root_id
       GROUP BY r.root_id,t.root_id
     ) pairs
     GROUP BY pairs.source_box,pairs.target_box
     ORDER BY pairs.source_box,pairs.target_box`,
  );
  let referenceCount = 0;
  const regionReferences: NoteRegionReference[] = [];
  for (const row of rows) {
    const sourceNotebookId = id(row.source);
    const targetNotebookId = id(row.target);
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
): Promise<NoteRegionReference[]> {
  return (await readReferenceSummary(post, notebookIds)).regionReferences;
}

/**
 * Read only the data needed to identify an unchanged atlas. This is the cache
 * fast path: it avoids page metadata, tag, asset and incoming-count batches.
 */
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
    return { pageCount: 0, referenceCount: 0, digest: '0' };
  }

  const scope = notebooks.map((book) => quote(book.id)).join(',');
  const notebookIds = notebooks.map((book) => book.id);
  const [stats, referenceSummary] = await Promise.all([
    sql(
      post,
      `SELECT COUNT(*) AS pages,
        COALESCE(CAST(SUM(CAST(updated AS INTEGER)) AS TEXT),'0') AS updated_total,
        COALESCE(MIN(updated),'') AS updated_min,
        COALESCE(MAX(updated),'') AS updated_max,
        COALESCE(SUM(length(content)),0) AS title_chars,
        COALESCE(SUM(length(path)),0) AS path_chars,
        (SELECT COUNT(*) FROM spans WHERE box IN (${scope})
          AND content<>'' AND instr(' ' || type || ' ', ' tag ')>0) AS tag_entries,
        (SELECT COUNT(*) FROM assets WHERE box IN (${scope}) AND path<>'') AS asset_entries,
        (SELECT group_concat(id,'|') FROM (
          SELECT id FROM blocks WHERE type='d' AND box IN (${scope}) ORDER BY id
        )) AS ids
       FROM blocks WHERE type='d' AND box IN (${scope})`,
    ),
    readReferenceSummary(post, notebookIds),
  ]);
  if (stats.length !== 1) throw new Error('Invalid SiYuan atlas fingerprint');

  const row = stats[0];
  const pageCount = count(row.pages);
  const ids = row.ids === null ? '' : string(row.ids).split('|').filter(Boolean).sort().join('|');
  const updatedTotal = text(row.updated_total);
  const updatedMin = text(row.updated_min);
  const updatedMax = text(row.updated_max);
  const titleChars = count(row.title_chars);
  const pathChars = count(row.path_chars);
  const tagEntries = count(row.tag_entries);
  const assetEntries = count(row.asset_entries);
  const { referenceCount, regionReferences } = referenceSummary;

  let hash = 0x811c9dc5;
  const feed = (value: string) => {
    for (let index = 0; index < value.length; index++) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
  };
  feed('atlas-fingerprint-v1');
  for (const notebook of notebooks) feed(`n:${notebook.id}:${notebook.name}`);
  feed(
    `p:${pageCount}:${updatedTotal}:${updatedMin}:${updatedMax}:${titleChars}:${pathChars}:${tagEntries}:${assetEntries}:${referenceCount}`,
  );
  feed(`ids:${ids}`);
  for (const reference of regionReferences) {
    feed(`rr:${reference.sourceNotebookId}:${reference.targetNotebookId}:${reference.count}`);
  }
  return {
    pageCount,
    referenceCount,
    digest: (hash >>> 0).toString(16).padStart(8, '0'),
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
    const rows = await sql(
      post,
      `SELECT r.root_id AS source,t.root_id AS target,COUNT(*) AS weight,
        SUM(CASE WHEN t.id=t.root_id THEN 1 ELSE 0 END) AS direct
       FROM refs r JOIN blocks s ON s.id=r.root_id JOIN blocks t ON t.id=r.def_block_id
       JOIN blocks d ON d.id=t.root_id
       WHERE s.type='d' AND d.type='d' AND s.box IN (${scope}) AND d.box IN (${scope})
         AND r.root_id<>t.root_id AND r.root_id IN (${batch}) AND t.root_id IN (${allPages})
       GROUP BY r.root_id,t.root_id ORDER BY r.root_id,t.root_id`,
    );
    for (const row of rows) {
      const sourceId = id(row.source);
      const targetId = id(row.target);
      const weight = count(row.weight);
      const directCount = count(row.direct);
      if (!weight || directCount > weight) throw new Error('Invalid SiYuan reference aggregate');
      references.push({ sourceId, targetId, count: weight, directCount });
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
  const pages: NoteAtlas['pages'] = [];
  if (!notebooks.length) return { notebooks, pages, references: [] };
  options.onProgress?.(`已发现 ${notebooks.length} 个笔记本`);

  const scope = notebooks.map((book) => quote(book.id)).join(',');
  let afterPage = '';
  for (;;) {
    assertActive(options);
    const cursor = afterPage ? ' AND id>' + quote(afterPage) : '';
    const batch = await sql(
      post,
      `SELECT id,box,content AS title,hpath,path AS storage_path,created,updated FROM blocks WHERE type='d' AND box IN (${scope})${cursor} ORDER BY id LIMIT ${batchSize}`,
    );
    if (!batch.length) break;
    for (const row of batch) {
      const pageId = id(row.id);
      if (pageId <= afterPage) throw new Error('SiYuan page cursor did not advance');
      pages.push({
        id: pageId,
        notebookId: id(row.box),
        title: string(row.title),
        characters: 0,
        path: row.hpath == null ? undefined : string(row.hpath),
        created: timestamp(row.created),
        updated: timestamp(row.updated),
        parentPageId: parentPageId(row.storage_path, pageId),
      });
      afterPage = pageId;
    }
    options.onProgress?.(`正在读取文档：已读取 ${pages.length} 篇`);
  }

  for (let start = 0; start < pages.length; start += batchSize) {
    assertActive(options);
    const batch = pages.slice(start, start + batchSize);
    const ids = batch.map((page) => quote(page.id)).join(',');
    const inBatch = `box IN (${scope}) AND root_id IN (${ids})`;
    const [sizes, tags, assets] = await Promise.all([
      sql(
        post,
        `SELECT root_id AS id,SUM(chars) AS chars,
         SUM(CASE WHEN type<>'d' THEN total ELSE 0 END) AS body_blocks,
         json_group_object(type,total) FILTER (WHERE type<>'d') AS block_counts
       FROM (SELECT root_id,type,COUNT(*) AS total,COALESCE(SUM(length(content)),0) AS chars
             FROM blocks WHERE ${inBatch} GROUP BY root_id,type ORDER BY root_id,type)
       GROUP BY root_id ORDER BY root_id LIMIT ${batchSize}`,
      ),
      sql(
        post,
        `SELECT root_id AS id,json_group_array(content) AS tags
       FROM (SELECT DISTINCT root_id,content FROM spans WHERE ${inBatch}
             AND content<>'' AND instr(' ' || type || ' ', ' tag ')>0 ORDER BY root_id,content)
       GROUP BY root_id ORDER BY root_id LIMIT ${batchSize}`,
      ),
      sql(
        post,
        `SELECT root_id AS id,json_group_array(json_object('path',path,'count',total)) AS assets
       FROM (SELECT root_id,path,COUNT(*) AS total FROM assets WHERE ${inBatch}
             AND path<>'' GROUP BY root_id,path ORDER BY root_id,path)
       GROUP BY root_id ORDER BY root_id LIMIT ${batchSize}`,
      ),
    ]);
    const byId = new Map(sizes.map((row) => [id(row.id), row]));
    const tagsById = new Map(
      tags.map((row) => {
        const values = json(row.tags);
        if (!Array.isArray(values)) throw new Error('Invalid SiYuan tags');
        return [id(row.id), values.map(string)];
      }),
    );
    const assetsById = new Map(
      assets.map((row) => [
        id(row.id),
        rows(json(row.assets)).map((asset) => ({
          path: string(asset.path),
          count: count(asset.count),
        })),
      ]),
    );
    for (const page of batch) {
      page.tags = tagsById.get(page.id) ?? [];
      page.assets = assetsById.get(page.id) ?? [];
      const size = byId.get(page.id);
      if (!size) continue;
      page.characters = count(size.chars);
      page.bodyBlocks = count(size.body_blocks);
      page.blockCounts = Object.fromEntries(
        Object.entries(object(json(size.block_counts))).map(([type, total]) => [
          type,
          count(total),
        ]),
      );
    }
    options.onProgress?.(
      `正在统计页面：${Math.min(start + batchSize, pages.length)}/${pages.length}`,
    );
  }

  if (!pages.length) return { notebooks, pages, references: [] };
  const capturedPages = new Set(pages.map((page) => page.id));

  if (options.references === 'summary') {
    assertActive(options);
    options.onProgress?.('正在汇总引用关系…');
    const notebookIds = notebooks.map((book) => book.id);
    const [incoming, referenceSummary] = await Promise.all([
      readIncomingCounts(post, notebookIds),
      readReferenceSummary(post, notebookIds),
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
