import type { StoryStore } from '../application/Story.js';
import { EMPTY_STORY_PROGRESS, type StoryProgress } from '../domain/StoryProgress.js';
import { parseStoryProgress, storyProgressDocument } from './storyProgressSchema.js';

export class LocalStoryStore implements StoryStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-story';
  }

  read(): StoryProgress {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return EMPTY_STORY_PROGRESS;
    try {
      return parseStoryProgress(JSON.parse(raw));
    } catch {
      throw new Error('故事记录格式不正确。');
    }
  }

  async update(change: (current: StoryProgress) => StoryProgress): Promise<void> {
    const write = () => {
      const current = this.read();
      const next = change(current);
      if (current !== next)
        this.storage.setItem(this.key, JSON.stringify(storyProgressDocument(next)));
    };
    if (this.locks) await this.locks.request(this.key, write);
    else write();
  }
}
