import { SiYuanKernelClient } from './SiYuanKernelClient.js';
import type { TaskSource } from '../../features/task/application/ports.js';
import type {
  BlockInsert,
  BlockRef,
  BlockUpdate,
  PageRef,
  TaskScope,
  TextStats,
  TodoItem,
  TaskTodoStatus,
} from '../../features/task/domain/types.js';

type QueryRow = Record<string, unknown>;

function rows(value: unknown): QueryRow[] {
  if (!Array.isArray(value)) throw new Error('思源查询结果不是数组');
  return value.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error('思源查询行不是对象');
    return row as QueryRow;
  });
}

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error('思源文本字段格式不正确');
  return value;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${label}格式不正确`);
  return value;
}

function numberOrDefault(value: number | undefined, fallback: number, max = 1000): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new Error('Task 查询 limit 不正确');
  return value;
}

function timestamp(value: string | undefined, label: string): string | null {
  if (value === undefined) return null;
  if (!/^\d{14}$/.test(value)) throw new Error(`${label}格式不正确`);
  return value;
}

function order(scope: TaskScope): string {
  switch (scope.order) {
    case 'oldest':
      return 'created ASC, id ASC';
    case 'recently-updated':
      return 'updated DESC, id DESC';
    case 'least-recently-updated':
      return 'updated ASC, id ASC';
    default:
      return 'created DESC, id DESC';
  }
}

function scopePredicates(scope: TaskScope): string[] {
  const predicates: string[] = [];
  if (scope.pageId) predicates.push(`root_id = ${quote(scope.pageId)}`);
  if (scope.rootId) predicates.push(`root_id = ${quote(scope.rootId)}`);
  if (scope.notebookId) predicates.push(`box = ${quote(scope.notebookId)}`);
  const createdAfter = timestamp(scope.createdAfter, '创建时间下限');
  const createdBefore = timestamp(scope.createdBefore, '创建时间上限');
  const updatedAfter = timestamp(scope.updatedAfter, '更新时间下限');
  const updatedBefore = timestamp(scope.updatedBefore, '更新时间上限');
  if (createdAfter) predicates.push(`created >= ${quote(createdAfter)}`);
  if (createdBefore) predicates.push(`created <= ${quote(createdBefore)}`);
  if (updatedAfter) predicates.push(`updated >= ${quote(updatedAfter)}`);
  if (updatedBefore) predicates.push(`updated <= ${quote(updatedBefore)}`);
  return predicates;
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function todoStatus(markdown: string | null): TaskTodoStatus {
  const marker = markdown?.match(/^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\]/)?.[1];
  if (!marker) return 'unknown';
  return marker.toLowerCase() === 'x' ? 'done' : 'open';
}

function todoText(markdown: string | null): string {
  return (markdown || '').replace(/^\s*(?:[-+*]|\d+[.)])\s+\[[ xX]\]\s*/, '');
}

function block(row: QueryRow): BlockRef {
  return {
    id: requiredString(row.id, '块 ID'),
    parentId: stringOrNull(row.parent_id),
    rootId: stringOrNull(row.root_id),
    type: stringOrNull(row.type),
    subtype: stringOrNull(row.subtype),
    markdown: stringOrNull(row.markdown),
    content: stringOrNull(row.content),
    created: stringOrNull(row.created),
    updated: stringOrNull(row.updated),
  };
}

function page(row: QueryRow): PageRef {
  return {
    id: requiredString(row.id, '页面 ID'),
    title: stringOrNull(row.content ?? row.name ?? row.root_title ?? row.title),
    path: stringOrNull(row.hpath ?? row.path),
    notebookId: stringOrNull(row.box ?? row.notebook_id),
  };
}

/**
 * SiYuan implementation of the TaskSource port.
 *
 * SQL is used only as a read-side discovery/index query. Mutations always use
 * block APIs, because direct SQL writes do not update source documents,
 * full-text indexes or block caches.
 */
export class SiYuanTaskAdapter implements TaskSource {
  constructor(private readonly client: SiYuanKernelClient = new SiYuanKernelClient()) {}

  async findTodos(scope: TaskScope = {}): Promise<TodoItem[]> {
    const limit = numberOrDefault(scope.limit, 1000);
    const scanLimit = scope.status ? 1000 : limit;
    const predicates = ["type = 'i'", "subtype = 't'", ...scopePredicates(scope)];
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT id, parent_id, root_id, type, subtype, markdown, content, created, updated
        FROM blocks WHERE ${predicates.join(' AND ')} ORDER BY ${order(scope)} LIMIT ${scanLimit}`,
      mode: 'readonly',
    });
    const todos = rows(data).map((row) => {
      const item = block(row);
      return { ...item, status: todoStatus(item.markdown), text: todoText(item.markdown) };
    });
    return (scope.status ? todos.filter((item) => item.status === scope.status) : todos).slice(
      0,
      limit,
    );
  }

  async findBlocks(scope: TaskScope = {}): Promise<BlockRef[]> {
    const limit = numberOrDefault(scope.limit, 1000);
    const predicates = scopePredicates(scope);
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT id, parent_id, root_id, type, subtype, markdown, content, created, updated
        FROM blocks${predicates.length ? ` WHERE ${predicates.join(' AND ')}` : ''}
        ORDER BY ${order(scope)} LIMIT ${limit}`,
      mode: 'readonly',
    });
    return rows(data).map(block);
  }

  async findPages(scope: TaskScope = {}): Promise<PageRef[]> {
    const limit = numberOrDefault(scope.limit, 1000);
    const predicates = ["type = 'd'", ...scopePredicates({ ...scope, pageId: undefined })];
    if (scope.pageId) predicates.push(`id = ${quote(scope.pageId)}`);
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT id, content, hpath, box FROM blocks WHERE ${predicates.join(' AND ')}
        ORDER BY ${order(scope)} LIMIT ${limit}`,
      mode: 'readonly',
    });
    return rows(data).map(page);
  }

  async getPage(pageId: string): Promise<PageRef> {
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT id, content, hpath, box FROM blocks WHERE id = ${quote(pageId)} AND type = 'd' LIMIT 1`,
      mode: 'readonly',
    });
    const result = rows(data);
    if (!result.length) throw new Error('页面不存在');
    return page(result[0]);
  }

  async getBlock(blockId: string): Promise<BlockRef> {
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT id, parent_id, root_id, type, subtype, markdown, content, created, updated
        FROM blocks WHERE id = ${quote(blockId)} LIMIT 1`,
      mode: 'readonly',
    });
    const result = rows(data);
    if (!result.length) throw new Error('块不存在');
    return block(result[0]);
  }

  async getPageTextStats(pageId: string): Promise<TextStats | null> {
    const id = quote(pageId);
    const data = await this.client.post<unknown>('/api/query/sql', {
      stmt: `SELECT COUNT(*) AS block_count, COALESCE(SUM(length(content)), 0) AS character_count
        FROM blocks WHERE root_id = ${id} AND type <> 'd'
        HAVING EXISTS (SELECT 1 FROM blocks WHERE id = ${id} AND type = 'd')`,
      mode: 'readonly',
    });
    const result = rows(data)[0];
    if (!result) return null;
    const blockCount = Number(result.block_count),
      characterCount = Number(result.character_count);
    if (!Number.isSafeInteger(blockCount) || !Number.isSafeInteger(characterCount))
      throw new Error('页面文字统计格式不正确');
    return { blockCount, characterCount };
  }

  async updateBlock(update: BlockUpdate): Promise<void> {
    await this.client.post('/api/block/updateBlock', {
      dataType: 'markdown',
      data: update.markdown,
      id: update.id,
      lockType: update.lockType ?? true,
    });
  }

  async insertBlock(insert: BlockInsert): Promise<string | null> {
    if (!insert.parentId && !insert.previousId)
      throw new Error('插入块需要 parentId 或 previousId');
    if ((insert.position === 'prepend' || insert.position === 'append') && !insert.parentId)
      throw new Error('前置或后置子块需要 parentId');
    const path =
      insert.position === 'prepend'
        ? '/api/block/prependBlock'
        : insert.position === 'append'
          ? '/api/block/appendBlock'
          : '/api/block/insertBlock';
    const body = {
      dataType: 'markdown',
      data: insert.markdown,
      ...(insert.parentId ? { parentID: insert.parentId } : {}),
      ...(insert.previousId ? { previousID: insert.previousId } : {}),
    };
    const data = await this.client.post<unknown>(path, body);
    const result = rows(data);
    if (!result.length) return null;
    const operation = rows(result[0].doOperations ?? [])[0];
    return stringOrNull(operation?.id);
  }

  async deleteBlock(blockId: string): Promise<void> {
    await this.client.post('/api/block/deleteBlock', { id: blockId });
  }

  async setBlockAttrs(blockId: string, attrs: Record<string, string>): Promise<void> {
    await this.client.post('/api/attr/setBlockAttrs', { id: blockId, attrs });
  }

  async getBlockAttrs(blockId: string): Promise<Record<string, string>> {
    const data = await this.client.post<unknown>('/api/attr/getBlockAttrs', { id: blockId });
    const result = record(data);
    const attrs: Record<string, string> = {};
    for (const [key, value] of Object.entries(result))
      if (typeof value === 'string') attrs[key] = value;
    return attrs;
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('思源属性返回值不是对象');
  return value as Record<string, unknown>;
}
