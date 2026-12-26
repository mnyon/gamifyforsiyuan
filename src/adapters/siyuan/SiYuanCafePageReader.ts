import type { CafePageReader } from '../../features/story/application/CafeChatPorts.js';
import type { CafePageExcerpt } from '../../features/story/domain/CafeMemory.js';
import type { SiYuanKernelClient } from './SiYuanKernelClient.js';

type QueryRow = Record<string, unknown>;

const pageIdPattern = /^[A-Za-z0-9-]{1,80}$/;
const maxPages = 8;
const maxExcerpt = 600;

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function rows(value: unknown): QueryRow[] {
  if (!Array.isArray(value)) throw new Error('咖啡屋页面查询结果不是数组。');
  return value.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error('咖啡屋页面查询行不是对象。');
    return row as QueryRow;
  });
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new Error('咖啡屋页面 ID 格式不正确。');
  return value;
}

/** Reads bounded title and excerpt for pages already present in the local reading window. */
export class SiYuanCafePageReader implements CafePageReader {
  constructor(private readonly client: Pick<SiYuanKernelClient, 'post'>) {}

  async read(pageIds: readonly string[]): Promise<readonly CafePageExcerpt[]> {
    const unique = [...new Set(pageIds)].filter((pageId) => pageIdPattern.test(pageId));
    const bounded = unique.slice(0, maxPages);
    if (!bounded.length) return [];
    const inList = bounded.map(quote).join(',');
    const [titleRows, textRows] = await Promise.all([
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT id,content AS title FROM blocks WHERE type='d' AND id IN (${inList})`,
        mode: 'readonly',
      }),
      this.client.post<unknown>('/api/query/sql', {
        stmt: `SELECT root_id AS id,substr(content,1,2000) AS text
          FROM blocks WHERE root_id IN (${inList}) AND content<>''
          AND type IN ('p','h','l','i','b','s')
          ORDER BY root_id,id LIMIT 200`,
        mode: 'readonly',
      }),
    ]);
    const titles = new Map<string, string>();
    for (const row of rows(titleRows)) {
      const pageId = id(row.id);
      const title = text(row.title);
      if (title) titles.set(pageId, title);
    }
    const bodies = new Map<string, string[]>();
    for (const row of rows(textRows)) {
      const pageId = id(row.id);
      const body = text(row.text);
      if (!body) continue;
      const list = bodies.get(pageId) ?? [];
      list.push(body);
      bodies.set(pageId, list);
    }
    return bounded.flatMap((pageId) => {
      const title = titles.get(pageId);
      if (!title) return [];
      const body = (bodies.get(pageId) ?? []).join('\n').slice(0, maxExcerpt);
      return [{ pageId, title, text: body } satisfies CafePageExcerpt];
    });
  }
}
