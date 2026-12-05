import type {
  BlockInsert,
  BlockRef,
  BlockUpdate,
  PageRef,
  PageCandidate,
  TaskScope,
  TextStats,
  TodoItem,
} from '../domain/types.js';

/**
 * Task-facing boundary for note operations.
 *
 * The task system deliberately knows about pages, blocks and todos, but not
 * about SiYuan HTTP routes, SQL, DOM or response envelopes. That gives us a
 * stable seam for another note provider and for offline tests.
 */
export interface TaskSource {
  findTodos(scope?: TaskScope): Promise<TodoItem[]>;
  findBlocks(scope?: TaskScope): Promise<BlockRef[]>;
  findPages(scope?: TaskScope): Promise<PageRef[]>;
  findPageCandidates(): Promise<PageCandidate[]>;
  getPage(pageId: string): Promise<PageRef>;
  getBlock(blockId: string): Promise<BlockRef>;
  getPageTextStats(pageId: string): Promise<TextStats | null>;
  updateBlock(update: BlockUpdate): Promise<void>;
  insertBlock(insert: BlockInsert): Promise<string | null>;
  deleteBlock(blockId: string): Promise<void>;
  setBlockAttrs(blockId: string, attrs: Record<string, string>): Promise<void>;
  getBlockAttrs(blockId: string): Promise<Record<string, string>>;
}
