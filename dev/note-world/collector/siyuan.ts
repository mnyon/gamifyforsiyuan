import type { CollectorSnapshot, PageReference } from './snapshot.js';

export type SiYuanPost = (path: string, body: object) => Promise<unknown>;
const batchSize = 256;
const idPattern = /^\d{14}-[a-z0-9]{7}$/;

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

export function createSiYuanRequest(origin: URL, token: string): SiYuanPost {
  return async (path, body) => {
    const response = await fetch(new URL(path, origin), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + token },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error('SiYuan HTTP ' + response.status);
    const result = object(await response.json());
    if (result.code !== 0) throw new Error('SiYuan API error (' + result.code + ')');
    return result.data;
  };
}

/** Read the native document badge count. Preserve the kernel's own counting semantics. */
export async function readSiYuanDocReferenceCount(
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
export async function readSiYuanBacklinkCounts(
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
export async function readSiYuanPageReferences(
  post: SiYuanPost,
  notebookIds: readonly string[],
): Promise<PageReference[]> {
  const references: PageReference[] = [];
  if (!notebookIds.length) return references;
  const scope = [...new Set(notebookIds)].map(quote).join(',');
  let after: PageReference | undefined;
  for (;;) {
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
  }
}

export async function collectSiYuan(post: SiYuanPost): Promise<CollectorSnapshot> {
  const catalog = object(await post('/api/notebook/lsNotebooks', {}));
  const notebooks = rows(catalog.notebooks)
    .filter((row) => !row.closed)
    .map((row) => ({ id: id(row.id), name: string(row.name) }));
  const pages: CollectorSnapshot['pages'] = [];
  if (!notebooks.length) return { notebooks, pages, references: [] };

  const scope = notebooks.map((book) => quote(book.id)).join(',');
  let afterPage = '';
  for (;;) {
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
  }

  for (let start = 0; start < pages.length; start += batchSize) {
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
  }

  if (!pages.length) return { notebooks, pages, references: [] };
  const capturedPages = new Set(pages.map((page) => page.id));
  const references = (
    await readSiYuanPageReferences(
      post,
      notebooks.map((book) => book.id),
    )
  ).filter((edge) => capturedPages.has(edge.sourceId) && capturedPages.has(edge.targetId));
  return { notebooks, pages, references };
}
