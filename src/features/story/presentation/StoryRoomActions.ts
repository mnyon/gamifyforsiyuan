import type { CafeJournalStore } from '../application/CafeJournal.js';
import type {
  CafeMemoryStore,
  CafeNoticeStore,
  CafePageReader,
  CafePreferencesStore,
  CafeReactionLogStore,
  CafeAiIntegration,
} from '../application/CafeChatPorts.js';
import type { CafeReply } from '../application/CafeReply.js';
import type { StoryConversation, StoryGuest } from '../application/StoryContent.js';
import type { CafePresence } from '../domain/ReadingPresence.js';
export interface StoryRoomActions {
  beforeOpen?: () => boolean;
  weather?: () => string;
  inspiration?: import('../application/CafeDirector.js').CafeInspiration;
  cafeJournal?: CafeJournalStore;
  cafeMemory?: CafeMemoryStore;
  cafeReactionLog?: CafeReactionLogStore;
  cafePreferences?: CafePreferencesStore;
  cafeAi?: CafeAiIntegration;
  cafePageReader?: CafePageReader;
  cafeReadingWindow?: import('../application/CafeChatPorts.js').CafeReadingWindow;
  cafeReply?: CafeReply;
  cafeNotice?: CafeNoticeStore;
  onCafeNoticeChange?: () => void;
  resolveCafe?: () => Promise<CafePresence | undefined>;
  talk?: (guest: StoryGuest['id'], presence?: CafePresence) => StoryConversation | undefined;
}
