import { LocalStoryStore } from '../features/story/adapters/LocalStoryStore.js';
import { SiYuanStoryStore } from '../features/story/adapters/SiYuanStoryStore.js';
import { SiYuanCafeJournal } from '../features/story/adapters/SiYuanCafeJournal.js';
import type { StoryStore } from '../features/story/application/Story.js';
import type { CafeJournalStore } from '../features/story/application/CafeJournal.js';

/** Opens the workspace files before the cafe view reads their cached contents. */
export async function openCafeWorkspace(
  name: string | undefined,
  key: string,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  locks: LockManager | undefined,
  report: (error: unknown) => void,
): Promise<{ story: StoryStore; journal?: CafeJournalStore }> {
  const localStory = new LocalStoryStore(key, storage, locks);
  if (!name) return { story: localStory };

  const [story, journal] = await Promise.all([
    (async () => {
      const store = new SiYuanStoryStore(name, key, storage, locks);
      await store.initialize();
      return store;
    })().catch((error: unknown) => {
      report(error);
      return localStory;
    }),
    (async () => {
      const store = new SiYuanCafeJournal(name, key, storage, locks);
      await store.initialize();
      if (
        store.hasLocalConflict() &&
        globalThis.confirm(
          '发现本机旧咖啡屋记录和工作空间记录。确定用本机记录替换工作空间记录吗？取消将保留工作空间记录。',
        )
      )
        await store.importLocalRecord();
      return store;
    })().catch((error: unknown) => {
      report(error);
      return undefined;
    }),
  ]);
  return { story, journal };
}
