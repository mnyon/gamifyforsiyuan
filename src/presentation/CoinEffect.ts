import { required } from './elements.js';
import { resolveCoinSkin } from './coin-skins/skins.js';
import type { Point } from './types.js';

/**
 * The coin burst shown when a reward settles: a rising `+n 金币` number, up to
 * sixteen spinning coins that fan out from the source and fly to the gold
 * counter, a brief gold tint on that counter, and the gold toast skin.
 *
 * This module owns the whole visual contract of that effect:
 * - every tunable value is a named constant below; no magic numbers in the body;
 * - the lane geometry is a pure function, so it can be asserted without a DOM;
 * - the counter is reached through the shadow root, never a global query;
 * - all timers go through the host registry, so GamifyView.destroy cleans up.
 *
 * The CSS half lives in styles.coin.css. The clocks that must agree are named
 * once here and re-exported into CSS as `--coin-flight-duration` and
 * `--coin-loot-duration`, so a duration change never needs a second edit.
 * Do not edit the coin-collect / loot-rise keyframe percentages without
 * reviewing the lane contract below: 12% is fade-in, 35%..48% is the burst
 * apex, 88% is where the coin has settled on the target.
 */

/** Shared coin flight timing. CSS reads `--coin-flight-duration` (same value). */
const COIN_FLIGHT_MS = 1250;
/** Shared loot-number timing. CSS reads `--coin-loot-duration` (same value). */
const COIN_LOOT_MS = 1750;
/** Delay before the counter flashes, measured from the burst. */
const COUNTER_FLASH_DELAY_MS = 1000;
/** Duration of the counter flash itself; it ends as the coins land. */
const COUNTER_FLASH_MS = 550;
/** Coins are removed this long after their own animation ends. */
const COIN_CLEANUP_MARGIN_MS = 650;
/** The loot number is removed after this delay, never before its animation. */
const LOOT_CLEANUP_MS = 1800;
/** Coins are skipped once the particle field already holds this many items. */
const PARTICLE_LIMIT = 96;

/** Declarative parameters of the coin burst. Edit these, not the body below. */
const COIN = {
  /** Maximum number of coins in one burst. */
  maxCoins: 16,
  /** Golden angle in radians; spreads successive coins evenly around the source. */
  goldenAngle: 2.39996,
  /** Burst radius of coin i: base + (i mod 5) * step. */
  burstRadiusBase: 32,
  burstRadiusStep: 12,
  /** Upward offset shared by every burst apex. */
  burstLift: 45,
  /** Stagger between consecutive coins in ms; also their spin phase offset. */
  staggerMs: 28,
} as const;

/** The particle field the coin burst renders into. */
const FIELD_SELECTOR = '.particles';
/** The gold counter inside the card (see GamifyView's vitals markup). */
const COUNTER_SELECTOR = '.gold';
/** Companion dock anchor (an expand-panel attachment, lives outside the host). */
const DOCK_SELECTOR = '[data-type="gamify-for-siyuancompanion"]';
/** Fallback landing point when neither the counter nor the dock has a box. */
const EDGE_LANDING = { right: 25, bottom: 60 } as const;
/** Loot label horizontal clamp so it never runs off either viewport edge. */
const LOOT_CLAMP = { left: 85, right: 100 } as const;
/** Loot label sits this far above its origin. */
const LOOT_RISE_OFFSET = 22;

/** Where a lane's burst apex lands, relative to the source point (CSS px). */
export interface CoinLane {
  index: number;
  /** Apex offset used by the `35%..48%` keyframe. */
  burstX: number;
  burstY: number;
  /** Start delay in ms; also offsets the spin so coins do not blink in unison. */
  delayMs: number;
}

/** Where the coins are fired from and where they must land (viewport px). */
export interface CoinBurst {
  origin: Point;
  end: Point;
  /** Counter to flash on impact, or null when it is not on screen. */
  counter: HTMLElement | null;
}

/**
 * Pure lane layout. The DOM builder below is its only consumer, so the visuals
 * cannot drift from what tests can assert here.
 */
export function coinLanes(count: number = COIN.maxCoins): CoinLane[] {
  const total = Math.max(0, Math.floor(count));
  return Array.from({ length: total }, (_, index) => {
    const angle = index * COIN.goldenAngle;
    const radius = COIN.burstRadiusBase + (index % 5) * COIN.burstRadiusStep;
    return {
      index,
      burstX: Math.cos(angle) * radius,
      burstY: Math.sin(angle) * radius - COIN.burstLift,
      delayMs: index * COIN.staggerMs,
    };
  });
}

/** Latest moment a lane's coin leaves the DOM: its animation ends plus margin. */
export function coinLifetimeMs(lane: CoinLane): number {
  return COIN_FLIGHT_MS + lane.delayMs + COIN_CLEANUP_MARGIN_MS;
}

/** Everything the effect needs from the view; declared here to keep coupling low. */
export interface CoinHost {
  readonly root: ShadowRoot;
  readonly card: HTMLElement;
  readonly isSettings: boolean;
  readonly testMode: boolean;
  readonly destroyed: boolean;
  /** Registered timer; GamifyView.destroy clears everything it holds. */
  later(callback: () => void, delay: number): number;
}

export interface CoinShowOptions {
  /** Rendered `+n 金币` label, already formatted by the caller. */
  amount: string;
  origin: Point;
  /** Counter to flash; null when the card is closed, in settings or floating. */
  counter: HTMLElement | null;
}

/** Gold counter element, or null when the card cannot show it. */
export function goldCounter(
  root: ShadowRoot,
  card: HTMLElement,
  settings: boolean,
): HTMLElement | null {
  if (card.hidden || settings) return null;
  const counter = required(root, COUNTER_SELECTOR);
  return counter.closest('[hidden]') ? null : counter;
}

/**
 * Resolve where the coins land: the gold counter when it has a box, otherwise
 * the companion dock anchor, otherwise the bottom-right viewport corner.
 */
export function coinDestination(counter: HTMLElement | null): Point {
  const dock = document.querySelector(DOCK_SELECTOR);
  const destination = (counter || dock)?.getBoundingClientRect();
  return destination?.width
    ? { x: destination.left + destination.width / 2, y: destination.top + destination.height / 2 }
    : { x: innerWidth - EDGE_LANDING.right, y: innerHeight - EDGE_LANDING.bottom };
}

/** Coin burst driver. One instance per view, bound to the particle field. */
export class CoinEffect {
  private readonly doc: Document;
  constructor(
    private readonly host: Pick<CoinHost, 'root' | 'later'>,
    private readonly field: HTMLElement = required(host.root, FIELD_SELECTOR),
    private readonly contained = false,
  ) {
    this.doc = this.field.ownerDocument;
    // One clock source: CSS reads these instead of hard-coding the durations.
    this.field.style.setProperty('--coin-flight-duration', `${COIN_FLIGHT_MS}ms`);
    this.field.style.setProperty('--coin-loot-duration', `${COIN_LOOT_MS}ms`);
  }

  /** The `+n 金币` label. Returned so callers can assert it and its position. */
  loot(amount: string, origin: Point, skin = resolveCoinSkin()): HTMLElement {
    const loot = this.doc.createElement('div');
    loot.className = 'loot-number';
    loot.textContent = amount;
    const left = this.contained
      ? origin.x
      : Math.max(LOOT_CLAMP.left, Math.min(innerWidth - LOOT_CLAMP.right, origin.x));
    loot.style.cssText = `left:${left}px;top:${origin.y - LOOT_RISE_OFFSET}px`;
    skin.decorate(loot);
    this.field.append(loot);
    this.host.later(() => loot.remove(), LOOT_CLEANUP_MS);
    return loot;
  }

  /** Coins, their flight and the counter flash. Call only when motion is allowed. */
  burst({ origin, end, counter }: CoinBurst, skin = resolveCoinSkin()): void {
    const lanes = coinLanes();
    const available = Math.max(0, PARTICLE_LIMIT - this.field.childElementCount);
    for (const lane of lanes.slice(0, Math.min(COIN.maxCoins, available))) {
      const coin = this.doc.createElement('i');
      coin.className = 'coin-flight';
      coin.append(skin.createFace(this.doc, lane.index));
      coin.style.cssText =
        `left:${origin.x}px;top:${origin.y}px` +
        `;--burst-x:${lane.burstX}px;--burst-y:${lane.burstY}px` +
        `;--land-x:${end.x - origin.x}px;--land-y:${end.y - origin.y}px` +
        `;--coin-delay:${lane.delayMs}ms`;
      skin.decorate(coin, lane.index);
      this.field.append(coin);
      this.host.later(() => coin.remove(), coinLifetimeMs(lane));
    }
    if (counter) this.flashCounter(counter, skin);
  }

  /** Gold tint on the counter, fire-and-forget; a cancelled animation is fine. */
  private flashCounter(
    counter: HTMLElement,
    { flash, accent }: ReturnType<typeof resolveCoinSkin>,
  ): void {
    this.host.later(() => {
      const animation = counter.animate(
        [
          { color: flash, textShadow: `0 0 14px ${accent}`, transform: 'scale(1.2)' },
          { color: 'inherit', textShadow: 'none', transform: 'scale(1)' },
        ],
        { duration: COUNTER_FLASH_MS },
      );
      animation.finished.catch(() => {});
    }, COUNTER_FLASH_DELAY_MS);
  }

  /** Loot label plus burst in one call; the caller decides on reduced motion. */
  show({ amount, origin, counter }: CoinShowOptions): void {
    this.loot(amount, origin);
    this.burst({ origin, end: coinDestination(counter), counter });
  }
}

/**
 * Named timing of the effect. Exported as the single reference for tests and
 * for anything that needs to schedule around the burst.
 */
export const COIN_TIMING = {
  flightMs: COIN_FLIGHT_MS,
  lootMs: COIN_LOOT_MS,
  flashDelayMs: COUNTER_FLASH_DELAY_MS,
  flashMs: COUNTER_FLASH_MS,
  staggerMs: COIN.staggerMs,
  cleanupMarginMs: COIN_CLEANUP_MARGIN_MS,
  maxCoins: COIN.maxCoins,
  particleLimit: PARTICLE_LIMIT,
} as const;

/** Selector contract shared with styles.coin.css and verify-activity. */
export const COIN_SELECTORS = {
  field: FIELD_SELECTOR,
  counter: COUNTER_SELECTOR,
  loot: '.loot-number',
  coin: '.coin-flight',
  toast: '.coin-toast',
} as const;
