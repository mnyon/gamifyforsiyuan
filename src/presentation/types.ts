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
export interface Point {
  x: number;
  y: number;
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
  onConnect: (value: Credentials) => Promise<void>;
  onSound: (sound: boolean) => void;
  onExportDiagnostics?: () => void;
  onTestAction?: (action: string) => Promise<unknown>;
  onAdventureLoad?: AdventureOptions['onLoad'];
  onAdventureAction?: AdventureOptions['onAction'];
  onGuildCommand?: AdventureOptions['onGuildCommand'];
  onOpenNote?: (pageId: string) => boolean | void;
  mapCache?: MapCacheStore;
  worldSeed?: WorldSeedStore;
  worldLayout?: SemanticLayoutStore;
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
