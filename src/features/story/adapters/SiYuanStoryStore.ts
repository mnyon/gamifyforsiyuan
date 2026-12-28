import type { FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import { JsonFileStore } from '../../../adapters/siyuan/JsonFileStore.js';
import type { StoryStore } from '../application/Story.js';
import type { StoryProgress } from '../domain/StoryProgress.js';
import { LocalStoryStore } from './LocalStoryStore.js';
import {
  isEmptyStoryProgress,
  parseLegacyStoryProgress,
  storyProgressDocument,
} from './storyProgressSchema.js';

/** Workspace story progress with a local cache warmed before the view is built. */
export class SiYuanStoryStore implements StoryStore {
  private readonly file: JsonFileStore;
  private readonly local: LocalStoryStore;
  private cache: StoryProgress;

  constructor(
    name: string,
    workspaceKey: string,
    storage: Pick<Storage, 'getItem' | 'setItem'>,
    locks: LockManager | undefined,
    fetcher?: FileFetcher,
  ) {
    this.file = new JsonFileStore(name, 'story.json', fetcher);
    this.local = new LocalStoryStore(workspaceKey, storage, locks);
    this.cache = this.local.read();
  }

  async initialize(): Promise<void> {
    const value = await this.file.read();
    if (value === null) {
      this.cache = this.local.read();
      if (!isEmptyStoryProgress(this.cache))
        await this.file.write(storyProgressDocument(this.cache));
      return;
    }
    this.cache = parseLegacyStoryProgress(value);
  }

  read(): StoryProgress {
    return this.cache;
  }

  async update(change: (current: StoryProgress) => StoryProgress): Promise<void> {
    const value = await this.file.read();
    const current = value === null ? this.cache : parseLegacyStoryProgress(value);
    const next = change(current);
    if (next === current) return;
    await this.file.write(storyProgressDocument(next));
    this.cache = next;
  }
}
