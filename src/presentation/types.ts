import type { Credentials } from '../features/connection/domain/credentials.js';
import type { ProgressState } from '../features/progress/domain/types.js';
import type { ActivityLedgerSnapshot } from '../features/progress/domain/ActivityLedger.js';
import type { CompanionUser } from '../features/companion/domain/types.js';
import type {
  AdventureOptions,
  AdventureSnapshot,
} from '../features/companion/presentation/AdventureView.js';
import type { MapCacheStore } from '../features/world/application/cache/MapCache.js';
import type { WorldSeedStore } from '../features/world/application/world/WorldSeed.js';
import type { SemanticLayoutStore } from '../features/world/application/semantics/layout/SemanticLayoutRepository.js';
import type { CoinSkinPreferences } from './coin-skins/CoinSkinPreferences.js';
import type { MapErrorKind } from './MapError.js';
import type { CafePresence } from '../features/story/domain/ReadingPresence.js';
import type { ReadingDirector } from '../features/story/application/ReadingDirector.js';
export interface Point {
  x: number;
  y: number;
}
export type CaretSuppressionReason =
  | 'no-focus'
  | 'no-selection'
  | 'not-collapsed'
  | 'outside-editor'
  | 'contenteditable-false'
  | 'rect-missing'
  | 'outside-viewport'
  | 'outside-block'
  | 'clipped'
  | 'reduced-motion'
  | 'hidden';
export type ViewDiagnosticEvent =
  | {
      event: 'caret.suppressed';
      reason: CaretSuppressionReason;
    }
  | {
      event: 'reward.effect';
      effect: 'coin' | 'caret' | 'toast';
      shown: boolean;
      reason?: 'reduced-motion';
    }
  | MapDiagnosticEvent;
export type MapDiagnosticPhase =
  'seed' | 'semantic' | 'fingerprint' | 'cache' | 'collect' | 'references' | 'generate' | 'render';
export interface MapDiagnosticEvent {
  event: 'map';
  phase: MapDiagnosticPhase;
  outcome: 'ok' | 'failed' | 'cancelled';
  durationMs: number;
  kind?: MapErrorKind;
  mode?: 'seed' | 'semantic';
  cached?: boolean;
  pages?: number;
  references?: number;
}
export interface FeedbackContext {
  blockId?: string;
  element?: HTMLElement;
  point?: Point;
  weight?: number;
  caret?: boolean;
  /** Maintenance (old-document) rewards tint the caret afterglow purple. */
  maintenance?: boolean;
}
export interface EffectEntry extends FeedbackContext {
  effect: HTMLDivElement;
  element: HTMLElement;
  frame: number;
}
export interface CaretFollower {
  element: HTMLDivElement;
  origin: Point;
  x: number;
  y: number;
  last: number;
  until: number;
  goldUntil: number;
  phase: number;
  approach: number;
  listeners: Array<[EventTarget, string, EventListener]>;
  activityAt: number;
  wakeAt: number;
  frame: number;
  composing?: boolean;
  maintenanceUntil?: number;
}
export interface ViewOptions {
  css: string;
  onConnect: (value: Credentials) => Promise<string | void>;
  onSound: (sound: boolean) => void;
  onExportDiagnostics?: () => void;
  onDiagnostic?: (event: ViewDiagnosticEvent) => void;
  onTestAction?: (action: string) => Promise<unknown>;
  onAdventureLoad?: AdventureOptions['onLoad'];
  wardrobe?: AdventureOptions['wardrobe'];
  onAdventureAction?: AdventureOptions['onAction'];
  onGuildCommand?: AdventureOptions['onGuildCommand'];
  onOpenNote?: (pageId: string) => boolean | void;
  mapCache?: MapCacheStore;
  worldSeed?: WorldSeedStore;
  worldLayout?: SemanticLayoutStore;
  story?: import('../features/story/application/Story.js').Story;
  cafeJournal?: import('../features/story/application/CafeJournal.js').CafeJournalStore;
  cafeMemory?: import('../features/story/application/CafeChatPorts.js').CafeMemoryStore;
  cafeReactionLog?: import('../features/story/application/CafeChatPorts.js').CafeReactionLogStore;
  cafePreferences?: import('../features/story/application/CafeChatPorts.js').CafePreferencesStore;
  cafeAi?: import('../features/story/application/CafeChatPorts.js').CafeAiIntegration;
  cafePageReader?: import('../features/story/application/CafeChatPorts.js').CafePageReader;
  cafeReadingWindow?: import('../features/story/application/CafeChatPorts.js').CafeReadingWindow;
  cafeReply?: import('../features/story/application/CafeReply.js').CafeReply;
  cafeNarrator?: Pick<
    import('../features/story/application/CafeMapNarrator.js').CafeMapNarrator,
    'lineFor'
  >;
  cafeNotice?: import('../features/story/application/CafeChatPorts.js').CafeNoticeStore;
  resolveCafe?: () => Promise<CafePresence | undefined>;
  readingDirector?: Pick<ReadingDirector, 'resolveMap' | 'consumeMap'>;
  landscapeScope?: string;
  coinSkinPreferences: CoinSkinPreferences;
}
export interface ViewSnapshot {
  state: ProgressState;
  user?: CompanionUser | null;
  message?: string;
  testMode?: boolean;
  activity?: ActivityLedgerSnapshot;
  adventure?: AdventureSnapshot;
}
