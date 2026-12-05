export type TaskTodoStatus = 'open' | 'done' | 'unknown';
export type TaskOrder = 'newest' | 'oldest' | 'recently-updated' | 'least-recently-updated';

export interface PageRef {
  id: string;
  title: string | null;
  path: string | null;
  notebookId: string | null;
}

export interface BlockRef {
  id: string;
  parentId: string | null;
  rootId: string | null;
  type: string | null;
  subtype: string | null;
  markdown: string | null;
  content: string | null;
  created: string | null;
  updated: string | null;
}

export interface TodoItem extends BlockRef {
  status: TaskTodoStatus;
  text: string;
}

export interface TaskScope {
  pageId?: string;
  notebookId?: string;
  rootId?: string;
  createdAfter?: string;
  createdBefore?: string;
  updatedAfter?: string;
  updatedBefore?: string;
  status?: TaskTodoStatus;
  order?: TaskOrder;
  limit?: number;
}

export interface TextStats {
  blockCount: number;
  characterCount: number;
  insertedCharacterCount?: number;
  deletedCharacterCount?: number;
}

export interface PageCandidate extends PageRef, TextStats {
  updated: string | null;
  textOnly: boolean;
}

export interface BlockUpdate {
  id: string;
  markdown: string;
  lockType?: boolean;
}

export interface BlockInsert {
  markdown: string;
  parentId?: string;
  previousId?: string;
  position?: 'prepend' | 'append' | 'insert';
}
