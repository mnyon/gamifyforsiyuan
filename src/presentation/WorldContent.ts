import { LocalWorldHistory } from '../features/world/adapters/LocalWorldHistory.js';
import { LocalStoryPacks } from '../features/story/adapters/LocalStoryPacks.js';
import { mountPackShelf } from '../features/story/presentation/PackShelf.js';
import type { CafeInspiration } from '../features/story/application/CafeDirector.js';

export function mountWorldContent(scope: string, settings?: HTMLElement) {
  const history = new LocalWorldHistory(scope);
  const library = new LocalStoryPacks(scope);
  if (settings) mountPackShelf(settings, library);
  const inspiration: CafeInspiration = {
    history: () => {
      const state = history.read();
      return state.paused ? [] : state.entries;
    },
    packs: () => library.active(),
  };
  return { history, inspiration };
}
