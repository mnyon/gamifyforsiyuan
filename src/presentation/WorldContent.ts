import { deriveWorldEvents } from '../features/world/application/history/WorldEvents.js';
import type { ViewOptions } from './types.js';
import { windowPages } from '../features/story/application/WindowJournal.js';
import { LocalWorldHistory } from '../features/world/adapters/LocalWorldHistory.js';
import { LocalStoryPacks } from '../features/story/adapters/LocalStoryPacks.js';
import { mountPackShelf } from '../features/story/presentation/PackShelf.js';
import type { CafeInspiration } from '../features/story/application/CafeDirector.js';

export function mountWorldContent(
  scope: string,
  settings?: HTMLElement,
  options?: Pick<ViewOptions, 'cafeJournal' | 'cafePreferences'>,
) {
  const journal = options?.cafeJournal,
    preferences = options?.cafePreferences;
  const history = new LocalWorldHistory(scope);
  const library = new LocalStoryPacks(scope);
  if (settings) mountPackShelf(settings, library);
  const inspiration: CafeInspiration = {
    history: () => {
      const state = history.read();
      return state.paused
        ? []
        : state.entries.map((entry, i) => ({
            ...entry,
            changes: deriveWorldEvents(state.entries[i - 1], entry),
          }));
    },
    packs: () => library.active(),
  };
  const notes = () => {
    if (!preferences || !journal) return [];
    const access = preferences.read();
    if (!access.shareMemory || !access.shareReadingWindow) return [];
    return windowPages(journal.read(), '', access)
      .filter((p) => p.keepsake || p.fromMap)
      .slice(0, 12);
  };
  return { history, inspiration, notes };
}
