import type { CafeMemoryEntry, CafePageExcerpt } from '../domain/CafeMemory.js';
import type { CafeReaction } from '../domain/CafeReaction.js';
import type { CafeVisit, CafeJournalStore } from './CafeJournal.js';
import type {
  CafeModelReply,
  CafeModelRequestErrorKind,
  CafeOpeningReplyTurn,
  CafeReply,
  CafeRichOpeningMoment,
} from './CafeReply.js';
import type { CafeAiConfig } from '../domain/CafeAiConfig.js';

export interface CafeMemoryStore {
  read(): readonly CafeMemoryEntry[];
  update(
    change: (entries: readonly CafeMemoryEntry[]) => readonly CafeMemoryEntry[],
  ): Promise<void>;
}

export interface CafeReactionTrace {
  id: string;
  visitId: string;
  entryId: string;
  at: number;
  text: string;
  source?: 'local' | 'model' | 'openai-compatible';
  reply?: string;
  emotion: string;
  emotionScore: number;
  keywords: readonly string[];
  matchedMemoryId?: string;
  matchedPageId?: string;
  similarity?: number;
  expression: string;
  emoji: string;
  action?: string;
}

export interface CafeReactionLogStore {
  read(): readonly CafeReactionTrace[];
  append(trace: CafeReactionTrace): Promise<void>;
  remove(entryIds: ReadonlySet<string>): Promise<void>;
}

export interface CafePreferences {
  cadence?: import('./CafeDirector.js').Cadence;
  richReplyEnabled?: boolean;
  replyEnabled: boolean;
  shareMemory: boolean;
  shareReadingWindow: boolean;
  developerTools: boolean;
}

export const defaultCafePreferences: CafePreferences = {
  richReplyEnabled: false,
  replyEnabled: true,
  shareMemory: true,
  shareReadingWindow: true,
  developerTools: false,
};

export interface CafePreferencesStore {
  read(): CafePreferences;
  update(change: (current: CafePreferences) => CafePreferences): Promise<void>;
}

export interface CafePageReader {
  read(pageIds: readonly string[]): Promise<readonly CafePageExcerpt[]>;
}

export interface CafeMapLine {
  key: string;
  text: string;
  createdAt: number;
}

export interface CafeMapLineStore {
  read(): readonly CafeMapLine[];
  save(key: string, text: string): Promise<void>;
}

export interface CafeNoticePending {
  id: string;
  text: string;
  expression: string;
  createdAt: number;
  pageId?: string;
}

export interface CafeNoticeProgress {
  pageId?: string;
  deleted: number;
  inserted?: number;
  lastTriggeredAt?: number;
  count: number;
}

export interface CafeNoticeState {
  progress: CafeNoticeProgress;
  pending?: CafeNoticePending;
}

export interface CafeNoticeStore {
  read(): CafeNoticeState;
  update(change: (current: CafeNoticeState) => CafeNoticeState): Promise<void>;
}

export interface CafeAiConfigStore {
  read(): Promise<CafeAiConfig>;
  write(config: CafeAiConfig): Promise<void>;
}

export interface CafeRichReplyPort {
  ready(): Promise<boolean>;
  reply(turn: CafeOpeningReplyTurn): Promise<CafeModelReply>;
}

export interface CafeAiConnectionTester {
  test(config: CafeAiConfig): Promise<void>;
}

export interface CafeReplyQuota {
  consume(now: number): Promise<boolean>;
}

export interface CafeRichReplyFailure {
  moment: CafeRichOpeningMoment;
  kind: Exclude<CafeModelRequestErrorKind, 'config'> | 'unknown';
  durationMs: number;
  status?: number;
}

export interface CafeAiIntegration {
  config: CafeAiConfigStore;
  connection: CafeAiConnectionTester;
  reply: CafeRichReplyPort;
  quota: CafeReplyQuota;
  onReplyFailed?: (failure: CafeRichReplyFailure) => void;
}

export type CafeReadingWindow = () => readonly (string | { pageId: string; lastAt: number })[];

export interface CafeChatDeps {
  inspiration?: import('./CafeDirector.js').CafeInspiration;
  journal: CafeJournalStore;
  memory: CafeMemoryStore;
  traces: CafeReactionLogStore;
  preferences: CafePreferencesStore;
  pages?: CafePageReader;
  readingWindow?: CafeReadingWindow;
  reply?: CafeReply;
  richReply?: CafeRichReplyPort;
  replyQuota?: CafeReplyQuota;
  onRichReplyFailed?: (failure: CafeRichReplyFailure) => void;
  notice?: CafeNoticeStore;
  now?: () => number;
  newId: () => string;
}

export interface CafeChatContext {
  weather?: string;
  regularMapReadingOpened?: boolean;
  mapReadingPageId?: string;
  mapReadingAt?: number;
  mapReadingReason?: import('../domain/ReadingTypes.js').ReadingItemReason;
  hasRecentWriting?: boolean;
}

export interface CafeSayResult {
  visits: readonly CafeVisit[];
  reaction?: CafeReaction;
  modelFailed?: boolean;
}
