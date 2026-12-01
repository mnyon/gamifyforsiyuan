// Reward treatments study: the same settlement, rendered six ways.
//
// The plugin ships one coin burst. This study asks what else the settlement
// could look like, borrowing the visual grammars games already trained us on:
// the wish sigil, the loot card, the ink stamp, the fountain, the loot log and
// the ambient halo. Every treatment consumes the same RewardInsight, so the
// "what happened" stays constant and only the "how it is shown" changes.
//
// Preview-only: nothing here is imported by src. The insight helpers are kept
// DOM-free so they could be lifted into the plugin verbatim if one treatment
// is adopted.
import { required } from '../../src/presentation/elements.js';
import { GamifyView } from '../../src/presentation/GamifyView.js';
import { newProgress } from '../../src/features/progress/domain/TodoProgress.js';
import type { CompanionUser } from '../../src/features/companion/domain/types.js';
import { PLUGIN_CSS as PREVIEW_CSS } from '../../src/presentation/css.js';

/* ------------------------------------------------------------------ */
/* The settlement contract                                             */
/* ------------------------------------------------------------------ */

export interface RewardInsight {
  /** Gold gained by this settlement. */
  amount: number;
  /** Gold counter after the settlement. */
  balance: number;
  /** A level was crossed by this settlement. */
  levelUp: boolean;
  /** Focus time the gold is worth; 1 gold == 6 seconds. */
  focusSeconds: number;
  /** Consecutive settlements and the next chain milestone. */
  chain: { count: number; next: number; ratio: number };
  /** XP towards the next level, in the demo's mock account. */
  level: { at: number; toGo: number };
  /** Fractional part of the amount: 0.25 reads as a quarter, not a blob. */
  fraction: number;
}

export interface RewardLedger {
  gold: number;
  xp: number;
  chain: number;
}

export const XP_PER_LEVEL = 100;
export const SECONDS_PER_GOLD = 6;
export const CHAIN_MILESTONES = [1, 2, 3, 5, 8, 13] as const;
/** A chain breaks when two rewards are further apart than this. */
export const CHAIN_IDLE_MS = 8000;

export function rewardInsight(amount: number, chain: number, balance: number): RewardInsight {
  const next = CHAIN_MILESTONES.find((step) => step > chain) ?? CHAIN_MILESTONES.at(-1)!;
  const xp = Math.round(amount * 1000) % XP_PER_LEVEL;
  return {
    amount,
    balance,
    levelUp: amount >= XP_PER_LEVEL / 1000,
    focusSeconds: Math.round(amount * SECONDS_PER_GOLD),
    chain: { count: chain, next, ratio: Math.min(1, chain / next) },
    level: { at: xp, toGo: XP_PER_LEVEL - xp },
    fraction: Math.min(1, Math.max(0, amount - Math.floor(amount))),
  };
}

export function formatGold(amount: number): string {
  return (amount >= 0 ? '+' : '') + amount.toFixed(2);
}

export function focusLabel(seconds: number): string {
  if (seconds < 60) return seconds + ' 秒';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? minutes + ' 分 ' + rest + ' 秒' : minutes + ' 分钟';
}

/* ------------------------------------------------------------------ */
/* Effect stylesheet: shapes and keyframes. Geometry comes from TS.    */
/* ------------------------------------------------------------------ */

const FX_CSS = `
.card{position:relative;right:auto;bottom:auto;width:288px;max-width:100%;max-height:none;margin:0 auto;padding:0;animation:none;transform:none;transform-origin:50% 0}
.card .identity{display:grid;justify-items:center;gap:2px;min-height:0;padding:12px 16px 10px;text-align:center}
.card .identity>div{min-width:0}.card .identity .shop-entry{display:none}.card .identity h2{font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.card .close{display:none}
.fx-layer{position:fixed;inset:0;pointer-events:none;z-index:1200}
.fx-anchor{position:absolute;left:0;top:0;width:0;height:0}

/* 1) Wish sigil ---------------------------------------------------- */
.fx-sigil{position:absolute;width:124px;height:124px;margin:-62px 0 0 -62px;opacity:0;filter:drop-shadow(0 0 16px #ffd1668c)}
.fx-sigil svg{width:100%;height:100%;overflow:visible}
.fx-sigil.burst{animation:fx-sigil 940ms cubic-bezier(.2,.85,.3,1) both}
.fx-rays{transform-origin:60px 60px}
.burst .fx-rays{animation:fx-rays 940ms linear both}
.fx-star{transform-origin:60px 60px}
.burst .fx-star{animation:fx-star 940ms cubic-bezier(.2,.9,.25,1) both}
@keyframes fx-sigil{0%{opacity:0;transform:scale(.28) rotate(-24deg)}16%{opacity:1;transform:scale(1.12) rotate(0)}30%{transform:scale(.97) rotate(3deg)}46%{transform:scale(1) rotate(0)}74%{opacity:.9}100%{opacity:0;transform:scale(1.3) rotate(17deg)}}
@keyframes fx-rays{0%{opacity:0;transform:rotate(-18deg)}20%{opacity:.85}100%{opacity:0;transform:rotate(46deg)}}
@keyframes fx-star{0%{opacity:0;transform:rotate(-30deg) scale(.5)}18%{opacity:1;transform:rotate(0) scale(1.06)}100%{opacity:.9;transform:rotate(24deg) scale(1)}}
.fx-mote{position:absolute;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:radial-gradient(circle,#fffbe8,#ffd166 58%,#e8a33d00);box-shadow:0 0 8px #ffd166cc;opacity:0}
.fx-motes.drift .fx-mote{animation:fx-mote 940ms cubic-bezier(.2,.7,.35,1) var(--md) both}
@keyframes fx-mote{0%{opacity:0;transform:translate(0,0) scale(.35)}22%{opacity:1}70%{opacity:.8}100%{opacity:0;transform:translate(var(--mx),var(--my)) scale(.18)}}
.fx-label{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;font-weight:800;font-size:20px;letter-spacing:.4px;color:#ffe7a0;text-shadow:0 2px 0 #8b581b,0 0 20px #e6ad3f99;opacity:0}
.fx-label.rise{animation:fx-label 1300ms cubic-bezier(.2,.85,.3,1) both}
@keyframes fx-label{0%{opacity:0;transform:translate(-50%,-28%) scale(.82)}16%{opacity:1;transform:translate(-50%,-58%) scale(1.08)}28%{transform:translate(-50%,-64%) scale(1)}72%{opacity:1;transform:translate(-50%,-74%) scale(1)}100%{opacity:0;transform:translate(-50%,-132%) scale(.98)}}
.fx-plate{position:absolute;display:grid;gap:4px;min-width:150px;padding:9px 12px;border-radius:10px;background:linear-gradient(120deg,#3c301df5,#282220fa);border:1px solid #ffd16640;box-shadow:0 8px 24px #0004;color:#ffe7a0;font-size:11px;opacity:0}
.fx-plate.locate{animation:fx-plate 2400ms ease-out both}
@keyframes fx-plate{0%{opacity:0;transform:translateY(7px) scale(.96)}12%{opacity:1;transform:translateY(0) scale(1)}84%{opacity:1;transform:translateY(0) scale(1)}100%{opacity:0;transform:translateY(-5px) scale(1)}}
.fx-plate-level{font-style:normal;font-size:9px;letter-spacing:1.8px;color:#c5acf9}
.fx-plate-focus{font-weight:650}
.fx-plate-chain{font-style:normal;font-size:10px;color:#ffd166aa}
.fx-plate-chain:before{content:"";display:block;height:2px;margin:5px 0 4px;border-radius:2px;background:linear-gradient(90deg,#ffd166 calc(var(--fill,0) * 100%),#ffffff14 0)}

/* 2) Loot-card orbit ----------------------------------------------- */
.fx-arcs{position:absolute;width:0;height:0}
.fx-arcs.fly{animation:fx-arcs 860ms cubic-bezier(.35,.08,.2,1) both}
@keyframes fx-arcs{0%{transform:translate(0,0) scale(1.05)}100%{transform:translate(var(--dx),var(--dy)) scale(.42)}}
.fx-arc{position:absolute;left:-78px;top:-78px;width:156px;height:156px;border-radius:50%;opacity:0;background:conic-gradient(from var(--arc-angle,0deg),transparent 0 52%,#ffd16600 60%,#ffd166e0 86%,#fff6d4 97%,#ffffff00 100%);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2.4px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2.4px))}
.fly .fx-arc{animation:fx-arc 860ms cubic-bezier(.35,.08,.2,1) var(--arc-delay) both}
@keyframes fx-arc{0%{opacity:0;transform:rotate(-52deg) scale(1.02)}14%{opacity:1}62%{opacity:.92}100%{opacity:0;transform:rotate(320deg) scale(.6)}}
.fx-counter{position:absolute;width:104px;height:46px;margin:-23px 0 0 -52px;display:grid;place-items:center;overflow:hidden;opacity:0}
.fx-counter.flip{animation:fx-counter 1250ms ease-out both}
@keyframes fx-counter{0%,4%{opacity:0}10%{opacity:1}80%{opacity:1}100%{opacity:0}}
.fx-counter span{position:absolute;font-weight:800;font-size:18px;font-variant-numeric:tabular-nums;color:#ffe7a0;text-shadow:0 0 16px #e6ad3f99,0 2px 0 #8b581b}
.flip .fx-counter-old{animation:fx-old 760ms cubic-bezier(.3,.7,.3,1) both}
.flip .fx-counter-new{animation:fx-new 760ms 120ms cubic-bezier(.3,.7,.3,1) both}
@keyframes fx-old{0%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-130%)}}
@keyframes fx-new{0%{opacity:0;transform:translateY(130%)}60%{opacity:1;transform:translateY(-6%)}100%{opacity:1;transform:translateY(0)}}

/* 3) Ink stamp ------------------------------------------------------ */
.fx-rune{position:absolute;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;opacity:0;background:linear-gradient(150deg,#fff8dc,#ffd166 56%,#c08b2a);box-shadow:0 0 10px #ffd16666;clip-path:polygon(50% 0,100% 42%,76% 100%,24% 100%,0 42%)}
.fx-rune.drop{animation:fx-rune 760ms cubic-bezier(.45,.05,.3,1) var(--fx-delay) both}
@keyframes fx-rune{0%{opacity:0;transform:translate(0,-160px) rotate(-46deg) scale(.5)}24%{opacity:1}70%{opacity:1;transform:translate(var(--fx-drift),0) rotate(8deg) scale(1.06)}100%{opacity:0;transform:translate(calc(var(--fx-drift) * 1.35),12px) rotate(0) scale(.8)}}
.fx-glyph{position:absolute;transform:translate(-50%,-50%);opacity:0}
.fx-glyph-text{display:block;white-space:nowrap;font:800 27px/1 Georgia,"Songti SC",serif;letter-spacing:2px;color:#fff3cb;text-shadow:0 0 22px #e6ad3f66,0 3px 0 #7a5316}
.fx-glyph.stamp{animation:fx-stamp 1500ms cubic-bezier(.2,.9,.25,1) both}
@keyframes fx-stamp{0%{opacity:0;transform:translate(-50%,-50%) scale(1.75) rotate(-7deg)}14%{opacity:1;transform:translate(-50%,-50%) scale(.98) rotate(0)}22%{transform:translate(-50%,-50%) scale(1.03)}30%{transform:translate(-50%,-50%) scale(1)}78%{opacity:1}100%{opacity:0;transform:translate(-50%,-58%) scale(1.02)}}

/* 4) Spark fountain ------------------------------------------------ */
.fx-spark{position:absolute;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:radial-gradient(circle,#fffbe8,#ffcf66 55%,#ffb03a00);box-shadow:0 0 10px #ffc95ed9;opacity:0}
.fx-sparks.launch .fx-spark{animation:fx-spark 820ms cubic-bezier(.28,.6,.35,1) var(--fx-delay,0ms) both}
@keyframes fx-spark{0%{opacity:0;transform:translate(0,0) scale(.45)}12%{opacity:1}46%{opacity:1;transform:translate(var(--mx),var(--my)) scale(var(--fx-scale))}100%{opacity:0;transform:translate(var(--tx),var(--ty)) scale(.18)}}
.gold.fx-gold-hit{animation:fx-gold-hit 760ms ease-out}
@keyframes fx-gold-hit{0%{transform:scale(1)}22%{transform:scale(1.34);color:#fff2bb}48%{transform:scale(.97)}70%{transform:scale(1.12);color:#ffe7a0}100%{transform:scale(1);color:inherit}}

/* 5) Loot log ------------------------------------------------------ */
.fx-ledger{position:absolute;width:236px;padding:11px 13px;border-radius:9px;background:linear-gradient(160deg,#1c1a16f7,#161514f7);border:1px solid #ffd16638;box-shadow:0 12px 30px #0006;color:#e7dcc2;font-size:11px}
.fx-ledger.in{animation:fx-ledger 2600ms ease-out both}
@keyframes fx-ledger{0%{opacity:0;transform:translateY(6px)}9%{opacity:1;transform:translateY(0)}86%{opacity:1}100%{opacity:0;transform:translateY(-6px)}}
.fx-ledger-head{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid #ffd16622;font-size:10px;letter-spacing:1.4px;color:#b8a888}
.fx-ledger-head b{font-weight:600;color:#ffd166;letter-spacing:2px}
.fx-ledger-rows{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.fx-ledger-rows li{display:flex;align-items:baseline;gap:6px;opacity:0}
.in .fx-ledger-rows li{animation:fx-row 300ms ease-out both;animation-delay:calc(var(--i) * 90ms)}
@keyframes fx-row{0%{opacity:0;transform:translateX(-5px)}100%{opacity:1;transform:none}}
.fx-ledger-rows .dots{flex:1;border-bottom:1px dotted #ffd1662e;transform:translateY(-3px)}
.fx-ledger-rows b{color:#ffe0a0;font-weight:650;font-variant-numeric:tabular-nums}
.fx-ledger-total{display:flex;justify-content:space-between;margin-top:7px;padding-top:7px;border-top:1px solid #ffd16622;color:#b8a888}
.fx-ledger-total b{color:#fff3cb;font-size:12px;letter-spacing:.4px}

/* 6) Breathing halo ------------------------------------------------ */
.fx-ring{position:absolute;left:-34px;top:-34px;width:68px;height:68px;border-radius:50%;border:1px solid #ffd1668c;box-shadow:0 0 26px #ffd16659,inset 0 0 20px #ffd1662e;opacity:0}
.fx-ring.go{animation:fx-ring 1000ms cubic-bezier(.2,.7,.3,1) var(--fx-delay) both}
@keyframes fx-ring{0%{opacity:0;transform:scale(.28)}16%{opacity:1}100%{opacity:0;transform:scale(4.6)}}
.fx-cardglow{position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;background:radial-gradient(120% 80% at 50% 0%,#ffd1661f,transparent 62%);box-shadow:inset 0 0 70px #ffd1663d,inset 0 0 0 1px #ffd1664d}
.fx-cardglow.breathe{animation:fx-breathe 1300ms ease-out both}
@keyframes fx-breathe{0%{opacity:0}26%{opacity:1}100%{opacity:0}}
.fx-halo-counter{position:absolute;transform:translate(-50%,-50%);font-weight:800;font-size:20px;font-variant-numeric:tabular-nums;color:#ffe7a0;text-shadow:0 0 24px #e6ad3fcc,0 2px 0 #8b581b;opacity:0}
.fx-halo-counter.climb{animation:fx-climb 1500ms cubic-bezier(.2,.8,.3,1) both}
@keyframes fx-climb{0%{opacity:0;transform:translate(-50%,-34%) scale(.9)}18%{opacity:1;transform:translate(-50%,-56%) scale(1.04)}30%{transform:translate(-50%,-62%) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-118%) scale(.98)}}

/* Fallback: no displacement, no particles — a caption that fades.   */
.fx-still{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:6px 11px;border-radius:8px;background:#1c1a16e6;border:1px solid #ffd1664d;color:#ffe7a0;font-size:12px;letter-spacing:.3px;opacity:0}
.fx-still.show{animation:fx-still 1800ms ease-out both}
@keyframes fx-still{0%{opacity:0}12%{opacity:1}80%{opacity:1}100%{opacity:0}}
`;

/* ------------------------------------------------------------------ */
/* Shell                                                              */
/* ------------------------------------------------------------------ */

const view = new GamifyView({ css: PREVIEW_CSS, async onConnect() {}, onSound() {} });
view.soundEnabled = false;
const style = document.createElement('style');
style.textContent = FX_CSS;
view.root.append(style);
required(document, '#stage').append(view.host);

const user: CompanionUser = {
  profile: { name: '预览冒险者' },
  stats: { lvl: 42, class: 'rogue', hp: 43, maxHealth: 50, gp: 128.5 },
  preferences: {
    skin: 'ddc994',
    size: 'slim',
    shirt: 'black',
    hair: { base: 1, bangs: 1, color: 'brown' },
  },
  items: {
    currentMount: 'Wolf-White',
    currentPet: 'Wolf-White',
    gear: {
      equipped: {
        armor: 'armor_rogue_4',
        head: 'head_rogue_4',
        weapon: 'weapon_rogue_4',
        shield: 'shield_rogue_4',
      },
    },
  },
};
const state = newProgress();
state.total = 84;
view.update({ state, user });
view.open();

/** Effect layer: fixed, so nothing is clipped by the card. */
const layer = document.createElement('div');
layer.className = 'fx-layer';
layer.setAttribute('aria-hidden', 'true');
view.root.append(layer);

/** The card glow lives inside the card so it inherits its radius. */
const cardGlow = document.createElement('div');
cardGlow.className = 'fx-cardglow';
view.card.append(cardGlow);

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
/** The demo can force motion so a reduced-motion visitor can still evaluate it. */
let forceMotion = false;
const still = () => reduced.matches && !forceMotion;
const status = required(document, '#status');
const caption = required(document, '#caption');

/* ------------------------------------------------------------------ */
/* Timing registry: one place to cancel staged DOM work                */
/* ------------------------------------------------------------------ */

const pending = new Set<number>();
function after(delay: number, callback: () => void) {
  const id = window.setTimeout(() => {
    pending.delete(id);
    callback();
  }, delay);
  pending.add(id);
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function anchor(className: string): HTMLElement {
  const node = document.createElement('div');
  node.className = 'fx-anchor ' + className;
  layer.append(node);
  return node;
}

function place(node: HTMLElement, x: number, y: number) {
  node.style.left = Math.round(x) + 'px';
  node.style.top = Math.round(y) + 'px';
}

/** Re-add a class on the next frame so a re-trigger restarts the animation. */
function play(node: HTMLElement, className: string) {
  node.classList.remove(className);
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => node.classList.add(className)),
  );
}

function counterPoint(): { x: number; y: number } {
  const box = required(view.root, '.coins').getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function writeCounter(balance: number) {
  required(view.root, '.gold').textContent = balance.toFixed(2);
}

function flashGold() {
  const gold = required(view.root, '.gold');
  play(gold, 'fx-gold-hit');
  after(760, () => gold.classList.remove('fx-gold-hit'));
}

function toast(text: string) {
  const node = required(view.root, '.toast');
  required(node, 'span').textContent = text;
  node.hidden = false;
  node.classList.add('coin-toast');
  after(1800, () => {
    node.hidden = true;
    node.classList.remove('coin-toast');
  });
}

/** Six-point emblem: alternating outer/inner radii around the centre. */
function starPath(outer = 46, inner = 18, points = 6, cx = 60, cy = 60) {
  let path = '';
  for (let index = 0; index < points * 2; index++) {
    const radius = index % 2 ? inner : outer;
    const angle = (Math.PI / points) * index - Math.PI / 2;
    path +=
      (index ? 'L' : 'M') +
      (cx + Math.cos(angle) * radius).toFixed(2) +
      ' ' +
      (cy + Math.sin(angle) * radius).toFixed(2);
  }
  return `<path d="${path}Z" fill="url(#fx-core)" stroke="#fff8dc" stroke-width="1.1"/>`;
}

const STAR =
  '<svg viewBox="0 0 120 120" aria-hidden="true"><defs>' +
  '<radialGradient id="fx-core"><stop offset="0" stop-color="#fffdf0"/><stop offset=".45" stop-color="#ffeaa6"/><stop offset="1" stop-color="#e8b23f"/></radialGradient>' +
  '<linearGradient id="fx-ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d0"/><stop offset="1" stop-color="#d99c2b00"/></linearGradient>' +
  '</defs><g class="fx-rays">' +
  Array.from(
    { length: 12 },
    (_, index) =>
      `<rect x="59.2" y="1" width="1.6" height="32" rx=".8" fill="url(#fx-ray)" transform="rotate(${index * 30} 60 60)"/>`,
  ).join('') +
  '</g><g class="fx-star">' +
  starPath() +
  '</g><circle cx="60" cy="60" r="12" fill="url(#fx-core)"/></svg>';

/* ------------------------------------------------------------------ */
/* Treatments                                                          */
/* ------------------------------------------------------------------ */

export type TreatmentId = 'sigil' | 'orbit' | 'stamp' | 'fountain' | 'log' | 'halo';

export interface Treatment {
  id: TreatmentId;
  label: string;
  blurb: string;
  /** Where the grammar comes from, for the reader evaluating it. */
  reference: string;
  /** Rough DOM cost, so a frequent reward can be judged against it. */
  cost: string;
  show(insight: RewardInsight, origin: { x: number; y: number }): void;
}

/** 1. Wish sigil: a rune blooms, motes drift out, the amount floats up. */
function sigil(insight: RewardInsight, origin: { x: number; y: number }) {
  const rune = document.createElement('div');
  rune.className = 'fx-sigil';
  rune.innerHTML = STAR;
  place(rune, origin.x, origin.y);
  layer.append(rune);
  play(rune, 'burst');
  const motes = anchor('fx-motes');
  place(motes, origin.x, origin.y);
  for (let index = 0; index < 20; index++) {
    const mote = document.createElement('i');
    mote.className = 'fx-mote';
    const angle = (index / 20) * Math.PI * 2 + Math.random() * 0.35;
    const radius = 34 + Math.random() * 52;
    mote.style.cssText =
      `--mx:${(Math.cos(angle) * radius).toFixed(1)}px;` +
      `--my:${(Math.sin(angle) * radius - 16).toFixed(1)}px;` +
      `--md:${Math.round(Math.random() * 240)}ms`;
    motes.append(mote);
  }
  play(motes, 'drift');

  const label = document.createElement('div');
  label.className = 'fx-label';
  label.textContent = formatGold(insight.amount) + ' 金币';
  place(label, origin.x, origin.y - 26);
  layer.append(label);
  play(label, 'rise');

  const plate = document.createElement('div');
  plate.className = 'fx-plate';
  plate.innerHTML =
    `<i class="fx-plate-level">LV.42 · 经验 ${insight.level.at}/${XP_PER_LEVEL}</i>` +
    `<span class="fx-plate-focus">≈ ${focusLabel(insight.focusSeconds)}专注</span>` +
    `<i class="fx-plate-chain">连携 ${insight.chain.count} / ${insight.chain.next}</i>`;
  required(plate, '.fx-plate-chain').style.setProperty('--fill', insight.chain.ratio.toFixed(2));
  const below = Math.min(window.innerHeight - 96, origin.y + 54);
  place(plate, Math.min(window.innerWidth - 170, origin.x + 18), below);
  layer.append(plate);
  play(plate, 'locate');
}

/** 2. Orbit: three arcs coil in, then the counter flips like a card. */
function orbit(insight: RewardInsight, origin: { x: number; y: number }) {
  const target = counterPoint();
  const arcs = anchor('fx-arcs');
  place(arcs, origin.x, origin.y);
  arcs.style.setProperty('--dx', Math.round(target.x - origin.x) + 'px');
  arcs.style.setProperty('--dy', Math.round(target.y - origin.y) + 'px');
  for (let index = 0; index < 3; index++) {
    const arc = document.createElement('i');
    arc.className = 'fx-arc';
    arc.style.cssText = `--arc-angle:${-40 + index * 36}deg;--arc-delay:${index * 80}ms`;
    arcs.append(arc);
  }
  play(arcs, 'fly');

  const roll = document.createElement('div');
  roll.className = 'fx-counter';
  roll.innerHTML =
    `<span class="fx-counter-old">${(insight.balance - insight.amount).toFixed(2)}</span>` +
    `<span class="fx-counter-new">${insight.balance.toFixed(2)}</span>`;
  place(roll, target.x, target.y);
  layer.append(roll);
  play(roll, 'flip');
  after(180, flashGold);
}

/** 3. Ink stamp: runes fall into a row, the amount lands in a serif face. */
function stamp(insight: RewardInsight, origin: { x: number; y: number }) {
  const runes = anchor('fx-runes');
  place(runes, origin.x, origin.y);
  const count = Math.min(16, 5 + Math.round(insight.amount * 5));
  for (let index = 0; index < count; index++) {
    const rune = document.createElement('i');
    rune.className = 'fx-rune';
    rune.style.cssText =
      `left:${Math.round((index - count / 2) * 11 + (Math.random() - 0.5) * 8)}px;` +
      `top:${Math.round(Math.random() * 12)}px;` +
      `--fx-delay:${index * 34}ms;` +
      `--fx-drift:${((Math.random() - 0.5) * 18).toFixed(1)}px`;
    runes.append(rune);
  }
  play(runes, 'drop');

  const glyph = document.createElement('div');
  glyph.className = 'fx-glyph';
  glyph.innerHTML = `<span class="fx-glyph-text">${formatGold(insight.amount)}</span>`;
  place(glyph, origin.x, origin.y - 34);
  layer.append(glyph);
  play(glyph, 'stamp');
  flashGold();
}

/** 4. Fountain: sparks arc into the counter, which climbs in steps. */
function fountain(insight: RewardInsight, origin: { x: number; y: number }) {
  const target = counterPoint();
  const sparks = anchor('fx-sparks');
  place(sparks, origin.x, origin.y);
  const count = 26;
  for (let index = 0; index < count; index++) {
    const spark = document.createElement('i');
    spark.className = 'fx-spark';
    const spread = index / (count - 1) - 0.5;
    spark.style.cssText =
      `--tx:${Math.round(target.x - origin.x + spread * 30)}px;` +
      `--ty:${Math.round(target.y - origin.y)}px;` +
      `--mx:${Math.round(spread * 96)}px;` +
      `--my:${Math.round(-70 - Math.random() * 54)}px;` +
      `--fx-delay:${index * 16}ms;` +
      `--fx-scale:${(0.7 + Math.random() * 0.7).toFixed(2)}`;
    sparks.append(spark);
  }
  play(sparks, 'launch');
  const from = insight.balance - insight.amount;
  const steps = 4;
  for (let step = 1; step <= steps; step++)
    after(430 + step * 90, () => writeCounter(from + (insight.amount * step) / steps));
  after(430 + (steps + 1) * 90, flashGold);
}

/** 5. Loot log: no light at all, just a readable settlement slip. */
function log(insight: RewardInsight, origin: { x: number; y: number }) {
  const panel = document.createElement('div');
  panel.className = 'fx-ledger';
  const clock = new Date();
  const time =
    String(clock.getHours()).padStart(2, '0') + ':' + String(clock.getMinutes()).padStart(2, '0');
  const rows: Array<[string, string]> = [
    ['金币', formatGold(insight.amount)],
    ['折算专注', focusLabel(insight.focusSeconds)],
    ['连携', insight.chain.count + ' 段' + (insight.chain.count >= 3 ? ' · 加成' : '')],
    ['升级还需', insight.level.toGo + ' 经验'],
  ];
  panel.innerHTML =
    `<div class="fx-ledger-head"><b>本次收获</b><i>${time}</i></div>` +
    '<ul class="fx-ledger-rows">' +
    rows
      .map(
        ([name, value], index) =>
          `<li style="--i:${index}"><span>${name}</span><i class="dots"></i><b>${value}</b></li>`,
      )
      .join('') +
    '</ul>' +
    `<div class="fx-ledger-total"><span>余额</span><b>${insight.balance.toFixed(2)} 金币</b></div>`;
  const width = 236;
  place(
    panel,
    Math.min(window.innerWidth - width - 16, Math.max(16, origin.x + 20)),
    origin.y - 96,
  );
  layer.append(panel);
  play(panel, 'in');
}

/** 6. Halo: rings wash outward and the whole card breathes once. */
function halo(insight: RewardInsight, origin: { x: number; y: number }) {
  const rings = anchor('fx-rings');
  place(rings, origin.x, origin.y);
  for (let index = 0; index < 2; index++) {
    const ring = document.createElement('i');
    ring.className = 'fx-ring';
    ring.style.setProperty('--fx-delay', index * 170 + 'ms');
    rings.append(ring);
  }
  play(rings, 'go');
  play(cardGlow, 'breathe');
  const label = document.createElement('div');
  label.className = 'fx-halo-counter';
  label.textContent = formatGold(insight.amount) + ' 金币';
  place(label, origin.x, origin.y - 24);
  layer.append(label);
  play(label, 'climb');
  after(200, flashGold);
}

const TREATMENTS: Treatment[] = [
  {
    id: 'sigil',
    label: '星辉纹章',
    blurb: '光纹在起点绽开，金色碎屑向外飘散，金额顺势升起，下方浮出一枚状态牌。',
    reference: '原神 · 祈愿/获得物品的六芒纹章',
    cost: '1 个 SVG + 20 个光点',
    show: sigil,
  },
  {
    id: 'orbit',
    label: '环流收束',
    blurb: '三道弧形光带绕起点收拢，滑向金数，金数像翻牌一样换位。',
    reference: '炉石 · 卡牌合成；Apex · 护甲充能',
    cost: '3 个弧形 + 1 个翻牌',
    show: orbit,
  },
  {
    id: 'stamp',
    label: '落印',
    blurb: '方块符文从上方落下排成一行，金额以衬线字砸下，安静但有分量。',
    reference: '空洞骑士 · 吉欧；哈迪斯 · 祝福铭刻',
    cost: '最多 16 个符文',
    show: stamp,
  },
  {
    id: 'fountain',
    label: '光泉',
    blurb: '光点从起点抛出、划弧落入计数器，计数随之分步爬升。',
    reference: '暗黑破坏神 · 掉落喷雾；Fiesta · 拾取',
    cost: '26 个光点',
    show: fountain,
  },
  {
    id: 'log',
    label: '战报',
    blurb: '没有光效：一页漂浮的结算清单，逐行浮现，最后落在余额上。',
    reference: '魔兽世界 · 拾取记录；EVE · 收益日志',
    cost: '1 个面板 + 4 行',
    show: log,
  },
  {
    id: 'halo',
    label: '呼吸',
    blurb: '光环自起点漫过整张卡，卡面亮一次再暗下去，金额淡入淡出。',
    reference: 'Journey · 光尘；光遇 · 斗篷余晖',
    cost: '2 个光环 + 1 层卡面',
    show: halo,
  },
];

const byId = new Map(TREATMENTS.map((treatment) => [treatment.id, treatment]));

/* ------------------------------------------------------------------ */
/* Ledger + wiring                                                     */
/* ------------------------------------------------------------------ */

const ledger: RewardLedger = { gold: 128.5, xp: 40, chain: 1 };
let lastSettleAt = 0;
let active: TreatmentId = 'sigil';

/** Start from the text caret when there is one, else from the card. */
function origin(): { x: number; y: number } {
  const selection = window.getSelection();
  if (selection?.rangeCount) {
    const range = selection.getRangeAt(0).cloneRange();
    let box = range.getBoundingClientRect();
    if (!box.width && !box.height) {
      range.collapse(true);
      box = range.getBoundingClientRect();
    }
    if (box.width || box.height) return { x: box.left + box.width, y: box.top + box.height / 2 };
  }
  const card = view.card.getBoundingClientRect();
  return { x: card.left + card.width * 0.46, y: card.top + 118 };
}

const list = required(document, '#treatments');

/** Reduced-motion path: state the reward, move nothing. */
function quietly(insight: RewardInsight, at: { x: number; y: number }) {
  const note = document.createElement('div');
  note.className = 'fx-still';
  note.textContent =
    formatGold(insight.amount) +
    ' 金币 · 余额 ' +
    insight.balance.toFixed(2) +
    ' · ' +
    focusLabel(insight.focusSeconds) +
    '专注';
  place(note, at.x, at.y - 20);
  layer.append(note);
  play(note, 'show');
}

/** Settle one reward through the active treatment. */
function settle(amount: number) {
  const now = performance.now();
  ledger.chain = now - lastSettleAt > CHAIN_IDLE_MS ? 1 : ledger.chain + 1;
  lastSettleAt = now;
  const insight = rewardInsight(amount, ledger.chain, ledger.gold + amount);
  ledger.gold = insight.balance;
  ledger.xp = insight.level.at;

  // One settlement at a time: drop the previous layer and its timers.
  for (const timer of pending) window.clearTimeout(timer);
  pending.clear();
  layer.textContent = '';
  cardGlow.className = 'fx-cardglow';

  const treatment = byId.get(active)!;
  const at = origin();
  if (still()) quietly(insight, at);
  else treatment.show(insight, at);
  writeCounter(insight.balance);
  toast('获得 ' + insight.amount.toFixed(2) + ' 金币' + (insight.levelUp ? ' · 升级！' : ''));
  status.textContent =
    `${treatment.label} · ${formatGold(insight.amount)} 金币 · 余额 ${insight.balance.toFixed(2)}` +
    ` · 折算 ${focusLabel(insight.focusSeconds)} · 连携 ${insight.chain.count}/${insight.chain.next}` +
    (still() ? ' · 已退化为静态' : '');
  return insight;
}

const amountInput = required(document, '#amount') as HTMLInputElement;
const amountOut = required(document, '#amount-out');
const readAmount = () => Number(amountInput.value);

for (const treatment of TREATMENTS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.treatment = treatment.id;
  button.innerHTML =
    `<span class="row"><b>${treatment.label}</b><i>${treatment.cost}</i></span>` +
    `<small>${treatment.blurb}</small>` +
    `<em>参考 · ${treatment.reference}</em>`;
  button.onclick = () => {
    active = treatment.id;
    for (const other of list.querySelectorAll('button'))
      other.classList.toggle('on', other === button);
    caption.textContent = treatment.blurb;
    settle(readAmount());
  };
  list.append(button);
}

amountInput.addEventListener('input', () => {
  amountOut.textContent = formatGold(readAmount());
});
amountOut.textContent = formatGold(readAmount());

required(document, '#settle').onclick = () => settle(readAmount());
required(document, '#burst').onclick = () => {
  for (let index = 0; index < 5; index++)
    after(index * 420, () => settle(1.25 + (index % 3) * 0.05));
};
required(document, '#reduce').onclick = () => {
  if (!reduced.matches) {
    status.textContent =
      '当前系统未开启“减少动态效果”。正式实现需在 reduced 时退化为纯文字（点此处无法伪造系统设置）。';
    return;
  }
  forceMotion = !forceMotion;
  status.textContent = forceMotion
    ? '已于本页临时开启动效（仅用于评估）。正式实现仍应尊重系统设置。'
    : '已恢复“减少动态效果”：奖励只留一行文字，不位移、不飞散。';
};
required(document, '.protyle-wysiwyg').addEventListener('input', () => {
  status.textContent = '光标停在哪里，下一次奖励就从哪里出发——再点一次方案按钮试试。';
});

/* Start on the sigil so the page is not blank. */
list.querySelector<HTMLButtonElement>('button')!.click();
if (reduced.matches)
  status.textContent = '系统开启了减少动态效果：这里只留文字（可点“减少动态”临时预览动效）。';
