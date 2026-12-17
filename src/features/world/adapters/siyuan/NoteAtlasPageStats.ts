/**
 * Page metadata and per-page aggregate reads for the NoteAtlas collector.
 *
 * SiYuan evaluates `box IN (...)` slowly on large workspaces (the box column is
 * not a useful index for this shape), so these reads scan the type/root index
 * and filter notebooks in memory. Aggregates are read in root_id chunks rather
 * than one round trip per 256 pages.
 */
import type { NotePage } from '../../domain/NoteAtlas.js';
import {
  assertActive,
  count,
  id,
  json,
  object,
  parentPageId,
  quote,
  sql,
  string,
  timestamp,
  type ProgressOptions,
  type SiYuanPost,
} from './NoteAtlasSql.js';

const PAGE_CHUNK = 5_000;
const STATS_CHUNK = 20_000;

function lastRowId(rows: readonly Record<string, unknown>[]): string | undefined {
  return rows.length ? id(rows[rows.length - 1].id) : undefined;
}

function assertAscending(rows: readonly Record<string, unknown>[], after: string): void {
  let previous = after;
  for (const row of rows) {
    const value = id(row.id);
    if (value <= previous) throw new Error('SiYuan page aggregate cursor did not advance');
    previous = value;
  }
}

/** Read document metadata for open notebooks without a `box IN` scan. */
export async function readPageMetadata(
  post: SiYuanPost,
  notebookIds: ReadonlySet<string>,
  options: ProgressOptions,
): Promise<NotePage[]> {
  const pages: NotePage[] = [];
  let after = '';
  for (;;) {
    assertActive(options);
    const cursor = after ? ' AND id>' + quote(after) : '';
    const batch = await sql(
      post,
      `SELECT id,box,content AS title,hpath,path AS storage_path,created,updated
       FROM blocks WHERE type='d'${cursor} ORDER BY id LIMIT ${PAGE_CHUNK}`,
    );
    if (!batch.length) break;
    let last = after;
    for (const row of batch) {
      const pageId = id(row.id);
      if (pageId <= last) throw new Error('SiYuan page cursor did not advance');
      last = pageId;
      const notebookId = id(row.box);
      if (!notebookIds.has(notebookId)) continue;
      pages.push({
        id: pageId,
        notebookId,
        title: string(row.title),
        characters: 0,
        path: row.hpath == null ? undefined : string(row.hpath),
        created: timestamp(row.created),
        updated: timestamp(row.updated),
        parentPageId: parentPageId(row.storage_path, pageId),
      });
    }
    if (last <= after) throw new Error('SiYuan page cursor did not advance');
    after = last;
    options.onProgress?.(`正在读取文档：已读取 ${pages.length} 篇`);
    if (batch.length < PAGE_CHUNK) break;
  }
  return pages;
}

/**
 * Fill character, block, tag and asset aggregates in one pass per root_id
 * chunk. The returned row ids are validated so a truncated/foreign response
 * cannot silently stop pagination.
 */
export async function enrichPageStats(
  post: SiYuanPost,
  pages: readonly NotePage[],
  options: ProgressOptions,
): Promise<void> {
  if (!pages.length) return;
  const pageById = new Map(pages.map((page) => [page.id, page]));
  let after = '';
  let enriched = 0;
  options.onProgress?.('正在统计页面…');
  for (;;) {
    assertActive(options);
    const cursor = after ? ` AND root_id>${quote(after)}` : '';
    const [sizes, tags, assets] = await Promise.all([
      sql(
        post,
        `SELECT root_id AS id,SUM(chars) AS chars,
         SUM(CASE WHEN type<>'d' THEN total ELSE 0 END) AS body_blocks,
         json_group_object(type,total) FILTER (WHERE type<>'d') AS block_counts
         FROM (
           SELECT root_id,type,COUNT(*) AS total,COALESCE(SUM(length(content)),0) AS chars
           FROM blocks WHERE root_id IS NOT NULL${cursor}
           GROUP BY root_id,type ORDER BY root_id,type
         )
         GROUP BY root_id ORDER BY root_id LIMIT ${STATS_CHUNK}`,
      ),
      sql(
        post,
        `SELECT root_id AS id,json_group_array(content) AS tags
         FROM (
           SELECT DISTINCT root_id,content FROM spans
           WHERE root_id IS NOT NULL${cursor} AND content<>''
             AND instr(' ' || type || ' ', ' tag ')>0
           ORDER BY root_id,content
         )
         GROUP BY root_id ORDER BY root_id LIMIT ${STATS_CHUNK}`,
      ),
      sql(
        post,
        `SELECT root_id AS id,json_group_array(json_object('path',path,'count',total)) AS assets
         FROM (
           SELECT root_id,path,COUNT(*) AS total FROM assets
           WHERE root_id IS NOT NULL${cursor} AND path<>''
           GROUP BY root_id,path ORDER BY root_id,path
         )
         GROUP BY root_id ORDER BY root_id LIMIT ${STATS_CHUNK}`,
      ),
    ]);

    assertAscending(sizes, after);
    assertAscending(tags, after);
    assertAscending(assets, after);
    const last =
      [lastRowId(sizes), lastRowId(tags), lastRowId(assets)]
        .filter((value): value is string => value !== undefined)
        .sort()
        .at(-1) ?? after;

    for (const row of sizes) {
      const page = pageById.get(id(row.id));
      if (!page) continue;
      page.characters = count(row.chars);
      page.bodyBlocks = count(row.body_blocks);
      page.blockCounts =
        row.block_counts == null
          ? {}
          : Object.fromEntries(
              Object.entries(object(json(row.block_counts))).map(([type, total]) => [
                type,
                count(total),
              ]),
            );
      enriched++;
    }
    for (const row of tags) {
      const page = pageById.get(id(row.id));
      if (!page) continue;
      const values = row.tags == null ? [] : json(row.tags);
      if (!Array.isArray(values)) throw new Error('Invalid SiYuan tags');
      page.tags = values.map(string);
    }
    for (const row of assets) {
      const page = pageById.get(id(row.id));
      if (!page) continue;
      const values = row.assets == null ? [] : json(row.assets);
      page.assets = (Array.isArray(values) ? values : []).map((value) => {
        const asset = object(value);
        return { path: string(asset.path), count: count(asset.count) };
      });
    }

    options.onProgress?.(`正在统计页面：${Math.min(enriched, pages.length)}/${pages.length}`);
    if (last === after) break;
    after = last;
    if (sizes.length < STATS_CHUNK && tags.length < STATS_CHUNK && assets.length < STATS_CHUNK) {
      break;
    }
  }
}
