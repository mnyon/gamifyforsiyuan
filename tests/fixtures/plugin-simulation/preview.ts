// Explicit exports for browser fixtures; never included in the plugin package.
export { TestGamifyView as GamifyView } from './TestGamifyView.js';
export { PLUGIN_CSS } from '../../../src/plugin/styles.js';
export { HABITICA_ICON } from '../../../src/presentation/icon.js';
export { CoinSkinPreferences } from '../../../src/presentation/coin-skins/CoinSkinPreferences.js';
export { EditTracker } from '../../../src/features/progress/presentation/EditTracker.js';
export {
  ActivityProgress,
  editingApproach,
} from '../../../src/features/progress/domain/ActivityProgress.js';
export { newProgress, TodoProgress } from '../../../src/features/progress/domain/TodoProgress.js';
export { Story } from '../../../src/features/story/application/Story.js';
export { DEFAULT_STORY_CONTENT } from '../../../src/features/story/application/DefaultStoryContent.js';
export { LocalStoryStore } from '../../../src/features/story/adapters/LocalStoryStore.js';
export { LocalCafeJournal } from '../../../src/features/story/adapters/LocalCafeJournal.js';
export { LocalCafeMemory } from '../../../src/features/story/adapters/LocalCafeMemory.js';
export { LocalCafeNotice } from '../../../src/features/story/adapters/LocalCafeNotice.js';
export { CafeNoticeTracker } from '../../../src/features/story/application/CafeNotice.js';
export { CafeNoticeFlow } from '../../../src/plugin/cafeNoticeFlow.js';
export { emptyReadingState } from '../../../src/features/story/domain/ReadingState.js';
export { LocalCafeReactionLog } from '../../../src/features/story/adapters/LocalCafeReactionLog.js';
export { LocalCafePreferences } from '../../../src/features/story/adapters/LocalCafePreferences.js';
export { CafeModelRequestError } from '../../../src/features/story/application/CafeReply.js';
export { LocalCafeMapLines } from '../../../src/features/story/adapters/LocalCafeMapLines.js';
export { CafeMapNarrator } from '../../../src/features/story/application/CafeMapNarrator.js';
export { createCafeExportApi } from '../../../src/plugin/cafeExport.js';

export { LocalOutfits } from '../../../src/features/companion/adapters/LocalOutfits.js';
export { LocalWorldHistory } from '../../../src/features/world/adapters/LocalWorldHistory.js';
