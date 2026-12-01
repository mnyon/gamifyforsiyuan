/**
 * Coin skin study: the same sixty-line reward effect, two surfaces.
 *
 * Nothing here reimplements the animation. Both panels construct the real
 * `CoinEffect` from src/presentation/CoinEffect.ts, so the lane geometry, the
 * golden-angle fan, the stagger, the cleanup timers and the reduced-motion exit
 * are the plugin's own code, not a copy. What differs is exactly what a skin
 * layer would differ in:
 *
 * - the face of the flying object (`.coin-flight span`), its glow, and the
 *   colour of the rising number — pure CSS, scoped inside each shadow root;
 * - the colour the counter flashes — that one is written in TypeScript
 *   (`CoinEffect.flashCounter`, #fff2bb over #ffd166), so this page shows it
 *   being replayed with ice colours by the six lines in `iceFlash()`.
 *
 * That asymmetry is the point of the study: `iceFlash()` is the entire delta a
 * real skin would need from TypeScript, and it is a colour literal, not logic.
 */
import { CoinEffect, COIN_TIMING, type CoinHost } from '../../src/presentation/CoinEffect.js';
import { PLUGIN_CSS } from '../../src/presentation/css.js';
import { required } from '../../src/presentation/elements.js';
import type { Point } from '../../src/presentation/types.js';

type Skin = 'gold' | 'gem';

/** The only structural difference between the two panels. */
const SKINS: Record<Skin, { title: string; note: string; unit: string }> = {
  gold: {
    title: '金币 · 原样',
    note: '现行皮肤，用作对照：颜色、字形、计数器闪光全部来自 CoinEffect 与 styles.coin.css。',
    unit: '金币',
  },
  gem: {
    title: '钻石 · 换皮',
    note: '同一套弹道与时机，只换了面、辉光、数字颜色与计数器闪光色。',
    unit: '钻石',
  },
};

/** Card rig: the plugin's card rules assume a fixed popup; this page stacks two. */
const RIG_CSS = `
.card{position:relative;right:auto;bottom:auto;width:262px;max-height:none;overflow:visible;margin:0 auto}
.card .identity{padding:15px 18px 6px}
.card .rig-note{margin:5px 0 0;font-size:10px;line-height:1.6;color:#8aa29a;text-align:left;font-weight:400}
.card .vitals{padding:0 18px 14px}
.card .coins{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;font-size:12px}
.card .coins .level{font-size:10px;opacity:.66}
.card .gold{font-weight:700;font-variant-numeric:tabular-nums;transition:color .2s}
.card .toast{position:static;right:auto;bottom:auto;margin:12px 0 0;padding:9px 12px;font-size:11px;animation:none}
`;

/**
 * The skin itself. Every selector outranks the plugin's own rule, so this block
 * can sit after PLUGIN_CSS without touching it. The silhouette comes from
 * `clip-path`, which is why the outer glow moved to `filter` on the parent: a
 * clip cuts box-shadow away, a filter follows the clipped shape.
 */
const GEM_CSS = `
.card.skin-gem .particles .coin-flight{filter:drop-shadow(0 0 6px #a8ecffaa)}
.card.skin-gem .particles .coin-flight span{
  border:0;
  border-radius:0;
  clip-path:polygon(50% 0%,90% 27%,100% 59%,50% 100%,0% 59%,10% 27%);
  background:linear-gradient(158deg,#ffffff 0%,#e2f9ff 24%,#9fe4f9 48%,#4aa8d6 74%,#1d5c88 100%);
  box-shadow:inset 0 0 7px #ffffffd0,inset 0 -7px 8px -6px #0b3c56b3;
  color:#f6ffff;
  text-shadow:0 0 5px #b7f1ff,0 0 12px #63d4ff;
  font-size:9px;
}
.card.skin-gem .particles .coin-flight span::before{
  content:'';
  position:absolute;
  inset:12% 30% 30% 20%;
  border-radius:0 0 48% 20%;
  background:linear-gradient(150deg,#ffffffcc,#ffffff00);
  transform:rotate(-8deg);
  pointer-events:none;
}
.card.skin-gem .particles .loot-number{
  color:#eafcff;
  text-shadow:0 2px 0 #17405c,0 0 18px #7ee0ff99;
}
.card.skin-gem .coin-toast.celebrate{
  border-color:#9fe9ff66;
  background:linear-gradient(110deg,#1b2b36f5,#141c22fa);
  color:#e8fbff;
  box-shadow:0 8px 35px #0004,0 0 24px #5fd0ff18;
}
.card.skin-gem .coin-toast svg{color:#8fe3ff}
`;

interface Panel {
  readonly skin: Skin;
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;
  readonly card: HTMLElement;
  readonly counter: HTMLElement;
  readonly effect: CoinEffect;
  readonly clock: CoinHost;
  balance: number;
}

const timers = new Set<number>();
const panels = new Map<Skin, Panel>();

for (const skin of ['gold', 'gem'] as const) panels.set(skin, mount(skin));

function mount(skin: Skin): Panel {
  const host = required(document, '#host-' + skin);
  const shadow = host.attachShadow({ mode: 'open' });
  const copy = SKINS[skin];
  shadow.innerHTML =
    `<style>${PLUGIN_CSS}\n${RIG_CSS}\n${skin === 'gem' ? GEM_CSS : ''}</style>` +
    // The skin class must not collide with the counter class: `.gold` has to
    // keep matching only the number, never the card.
    `<div class="card skin-${skin}">` +
    `<div class="identity"><div class="eyebrow">${copy.title}</div>` +
    `<p class="rig-note">${copy.note}</p></div>` +
    `<div class="vitals"><div class="coins"><span>◈ <b class="gold">83.25</b> 金币</span>` +
    `<span class="level">已领取 14 次奖励</span></div></div>` +
    `<div class="toast coin-toast celebrate"><span>获得 1.25 金币</span></div>` +
    `<div class="particles"></div>` +
    `</div>`;

  const clock: CoinHost = {
    root: shadow,
    card: required(shadow, '.card'),
    isSettings: false,
    testMode: false,
    destroyed: false,
    later(callback, delay) {
      const id = window.setTimeout(() => {
        timers.delete(id);
        callback();
      }, delay);
      timers.add(id);
      return id;
    },
  };
  return {
    skin,
    host,
    shadow,
    card: clock.card,
    counter: required(shadow, '.gold'),
    effect: new CoinEffect(clock),
    clock,
    balance: 83.25,
  };
}

const slider = required(document, '#amount') as HTMLInputElement;
const status = required(document, '#status');

function amount(): number {
  const value = Number(slider.value);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/** Viewport centre of an element; the effect flies to viewport coordinates. */
function centre(element: HTMLElement): Point {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** The centre of a panel's stage: where a click-free replay is fired from. */
function stagePoint(skin: Skin): Point {
  return centre(required(document, '#stage-' + skin));
}

/**
 * The only TypeScript the skin needs: the counter flash runs through WAAPI, so
 * its colours cannot come from CSS. Timing still comes from COIN_TIMING, which
 * is why this stays in sync with the flight.
 */
function iceFlash(counter: HTMLElement): void {
  window.setTimeout(() => {
    const animation = counter.animate(
      [
        { color: '#eafcff', textShadow: '0 0 14px #8fe3ff', transform: 'scale(1.2)' },
        { color: 'inherit', textShadow: 'none', transform: 'scale(1)' },
      ],
      { duration: COIN_TIMING.flashMs },
    );
    animation.finished.catch(() => {});
  }, COIN_TIMING.flashDelayMs);
}

function fire(skin: Skin, origin: Point): void {
  const panel = panels.get(skin);
  if (!panel) return;
  const value = amount();
  const label = `+${value.toFixed(2)} ${SKINS[skin].unit}`;
  panel.balance += value;
  panel.counter.textContent = panel.balance.toFixed(2);
  required(panel.shadow, '.toast span').textContent = `获得 ${value.toFixed(2)} 金币`;

  // Same order as RewardEffects.rewardFeedback: label first, burst second.
  panel.effect.loot(label, origin);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    report(`减少动态效果：${SKINS[skin].title} 只留飘字，不发射`);
    return;
  }
  const end = centre(panel.counter);
  if (skin === 'gold') {
    // The control panel goes through the untouched path, flash included.
    panel.effect.burst({ origin, end, counter: panel.counter });
  } else {
    panel.effect.burst({ origin, end, counter: null });
    iceFlash(panel.counter);
  }
  report(
    `${SKINS[skin].title} · ${label} → 余额 ${panel.balance.toFixed(2)} · ` +
      `${panel.shadow.querySelectorAll('.coin-flight').length} 枚在飞`,
  );
}

function report(text: string): void {
  status.textContent = text;
}

function replay(skins: readonly Skin[]): void {
  for (const skin of skins) fire(skin, stagePoint(skin));
}

for (const skin of ['gold', 'gem'] as const) {
  // Clicking the stage fires from the click itself, so the origin is visible.
  required(document, '#stage-' + skin).addEventListener('click', (event) => {
    fire(skin, { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY });
  });
}

required(document, '#both').addEventListener('click', () => replay(['gold', 'gem']));
required(document, '#fire-gold').addEventListener('click', () => replay(['gold']));
required(document, '#fire-gem').addEventListener('click', () => replay(['gem']));
required(document, '#burst').addEventListener('click', () => {
  let step = 0;
  const tick = window.setInterval(() => {
    replay(step % 2 ? ['gem'] : ['gold']);
    if (++step >= 6) window.clearInterval(tick);
  }, 240);
});
slider.addEventListener('input', () => {
  const output = required(document, '#amount-out');
  output.textContent = '+' + amount().toFixed(2);
});

window.addEventListener('pagehide', () => {
  for (const id of timers) window.clearTimeout(id);
  timers.clear();
});
