import type { ReadingSignalReader } from '../../features/story/application/ReadingPorts.js';
import type { NoteSignal } from '../../features/story/domain/ReadingSignal.js';
import {
  analyzeEmotionTexts,
  defaultEmotionKeywords,
} from '../../features/story/domain/ReadingSignal.js';
import { parseBlockUpdated } from '../../features/progress/domain/ActivityProgress.js';
import type { SiYuanKernelClient } from './SiYuanKernelClient.js';

type QueryRow = Record<string, unknown>;

const pageIdPattern = /^[A-Za-z0-9-]{1,80}$/;
const batchSize = 40;

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function rows(value: unknown): QueryRow[] {
  if (!Array.isArray(value)) throw new Error('阅读信号查询结果不是数组。');
  return value.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error('阅读信号查询行不是对象。');
    return row as QueryRow;
  });
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function count(value: unknown): number {
  const number = Number(value ?? 0);
  if (!Number.isSafeInteger(number) || number < 0) throw new Error('阅读信号计数格式不正确。');
  return number;
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new Error('阅读信号页面 ID 格式不正确。');
  return value;
}

/** Reads bounded signals for the pages already present in the local reading window. */
export class SiYuanReadingSignalReader implements ReadingSignalReader {
  constructor(
    private readonly client: Pick<SiYuanKernelClient, 'post'>,
    private readonly keywords: readonly string[] = defaultEmotionKeywords,
  ) {}

  async read(pageIds: readonly string[]): Promise<readonly NoteSignal[]> {
    const unique = [...new Set(pageIds)];
    if (!unique.every((pageId) => pageIdPattern.test(pageId)))
      throw new Error('阅读窗口包含无效页面 ID。');
    const result: NoteSignal[] = [];
    for (let start = 0; start < unique.length; start += batchSize) {
      result.push(...(await this.readBatch(unique.slice(start, start + batchSize))));
    }
    return result;
  }

  private async readBatch(pageIds: readonly string[]): Promise<readonly NoteSignal[]> {
    if (!pageIds.length) return [];
    const inList = pageIds.map(quote).join(',');
    const [pageRows, sizeRows, imageRows, textRows] = await Promise.all([
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT id,content AS title,hpath AS path,updated
          FROM blocks WHERE type='d' AND id IN (${inList})`,
        mode: 'readonly',
      }),
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT root_id AS id,COUNT(*) AS block_count,
          COALESCE(SUM(length(content)),0) AS characters,
          SUM(CASE WHEN type='h' THEN 1 ELSE 0 END) AS heading_count,
          SUM(CASE WHEN type='t' THEN 1 ELSE 0 END) AS table_count
          FROM blocks WHERE root_id IN (${inList}) AND type<>'d'
          GROUP BY root_id`,
        mode: 'readonly',
      }),
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT root_id AS id,COUNT(*) AS image_count
          FROM assets WHERE root_id IN (${inList}) AND (
            lower(path) LIKE '%.png' OR lower(path) LIKE '%.jpg' OR
            lower(path) LIKE '%.jpeg' OR lower(path) LIKE '%.gif' OR
            lower(path) LIKE '%.webp' OR lower(path) LIKE '%.svg' OR
            lower(path) LIKE '%.bmp' OR lower(path) LIKE '%.avif'
          ) GROUP BY root_id`,
        mode: 'readonly',
      }),
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT root_id AS id,substr(content,1,20000) AS text
          FROM blocks WHERE root_id IN (${inList}) AND content<>''
          AND type IN ('p','h','l','i','b','s')
          ORDER BY root_id,id LIMIT 4000`,
        mode: 'readonly',
      }),
    ]);
    const pages = new Map(
      rows(pageRows).map((row) => {
        const pageId = id(row.id);
        return [
          pageId,
          {
            path: text(row.path),
            updatedAt: parseBlockUpdated(row.updated),
          },
        ] as const;
      }),
    );
    const sizes = new Map(
      rows(sizeRows).map((row) => [
        id(row.id),
        {
          blockCount: count(row.block_count),
          characters: count(row.characters),
          headingCount: count(row.heading_count),
          tableCount: count(row.table_count),
        },
      ]),
    );
    const images = new Map(rows(imageRows).map((row) => [id(row.id), count(row.image_count)]));
    const content = new Map<string, string[]>();
    for (const row of rows(textRows)) {
      const pageId = id(row.id);
      const body = text(row.text);
      if (!body) continue;
      const values = content.get(pageId) ?? [];
      values.push(body);
      content.set(pageId, values);
    }
    return pageIds.flatMap((pageId) => {
      const page = pages.get(pageId);
      if (!page) return [];
      const size = sizes.get(pageId) ?? {
        blockCount: 0,
        characters: 0,
        headingCount: 0,
        tableCount: 0,
      };
      const emotion = analyzeEmotionTexts(content.get(pageId) ?? [], this.keywords);
      return [
        {
          pageId,
          path: page.path,
          updatedAt: page.updatedAt,
          blockCount: size.blockCount,
          headingCount: size.headingCount,
          tableCount: size.tableCount,
          imageCount: images.get(pageId) ?? 0,
          characters: size.characters,
          emotionTerms: emotion.terms,
          emotionHits: emotion.hits,
        } satisfies NoteSignal,
      ];
    });
  }
}
