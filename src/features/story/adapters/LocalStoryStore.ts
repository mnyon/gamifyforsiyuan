import type { StoryStore } from '../application/Story.js';
import { EMPTY_STORY_PROGRESS, type StoryProgress } from '../domain/StoryProgress.js';
import { parseLegacyStoryProgress, storyProgressDocument } from './storyProgressSchema.js';

export class LocalStoryStore implements StoryStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':story';
  }

  read(): StoryProgress {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return EMPTY_STORY_PROGRESS;
    const value: unknown = JSON.parse(raw);
    try {
      return parseLegacyStoryProgress(value);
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
