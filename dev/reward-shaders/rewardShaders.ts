// Reward shader study: four fragment shader candidates on the real card.
// Everything draws into one transparent canvas inside the plugin's shadow root;
// the plugin source is untouched and the live coin effect stays one click away
// for comparison. Preview only.
import { required } from '../../src/presentation/elements.js';
import { GamifyView } from '../../src/presentation/GamifyView.js';
import { PLUGIN_CSS as PREVIEW_CSS } from '../../src/presentation/css.js';
import { newProgress } from '../../src/features/progress/domain/TodoProgress.js';
import type { CompanionUser } from '../../src/features/companion/domain/types.js';
import {
  CHAIN_IDLE_MS,
  PASSES,
  SHADER_BYTES,
  createRenderer,
  focusLabel,
  formatGold,
  intensityOf,
  rewardInsight,
} from './shaders.js';
import type { Point, RewardInsight, ShaderRenderer, ShaderSettle } from './shaders.js';

type Treatment = 'shader' | 'coin';
type Frame = { start: number; settle: ShaderSettle };

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
/** The study may hand drive motion even for a reduced-motion visitor. */
let forceMotion = false;
const still = () => reduced.matches && !forceMotion;

/** Ambience only: the canvas has to read over both the card and the panel. */
const OVERLAY_CSS = `
/* The card is fixed in the plugin; the study parks it back in the flow. */
.card{position:relative;right:auto;bottom:auto;width:288px;max-width:100%;max-height:none;margin:0 auto;animation:none;overflow:visible}
.card .close{display:none}
.card .identity{display:grid;justify-items:center;min-height:0;padding:12px 16px 10px}
.card .identity .shop-entry{display:none}
.card h2{margin:0;font-size:19px;line-height:1.3;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fx-canvas{position:absolute;left:0;top:0;width:100%;pointer-events:none;z-index:5}
.fx-fallback{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;padding:5px 10px;
  border-radius:8px;background:#1c1a16e0;border:1px solid #ffd1664d;color:#ffe7a0;font-size:12px;
  pointer-events:none;z-index:6}
.fx-fallback[hidden]{display:none}
.gold.bump{animation:gold-bump 550ms ease-out}
@keyframes gold-bump{0%{color:#fff2bb;transform:scale(1.2)}60%{color:#ffd166}100%{color:inherit;transform:none}}
`;

// --- the card: the real GamifyView, so effects land on the real counter ------
const user: CompanionUser = {
  profile: { name: '预览冒险者' },
  stats: { lvl: 42, class: 'rogue', hp: 43, maxHealth: 50, gp: 83.25 },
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
state.total = 14;
const view = new GamifyView({ css: PREVIEW_CSS, async onConnect() {}, onSound() {} });
view.soundEnabled = false;
const overlayStyle = document.createElement('style');
overlayStyle.textContent = OVERLAY_CSS;
view.root.append(overlayStyle);
required(document, '#stage').append(view.host);
view.update({ state, user });
view.open();

// --- the shader overlay ------------------------------------------------------
const canvas = document.createElement('canvas');
canvas.className = 'fx-canvas';
canvas.setAttribute('aria-hidden', 'true');
const fallback = document.createElement('div');
fallback.className = 'fx-fallback';
fallback.hidden = true;
view.root.append(canvas, fallback);

const status = required(document, '#status');
const caption = required(document, '#caption');
const note = required(document, '#capability');

let renderer: ShaderRenderer | null = null;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  renderer = null;
  console.warn('reward-shaders: renderer unavailable', error);
}
if (!renderer) {
  fallback.hidden = false;
  fallback.textContent = 'WebGL2 不可用 · 退化路径';
  note.textContent = '本机或浏览器不支持 WebGL2：所有 pass 都退化为一行静态文字，不位移。';
  note.dataset.state = 'missing';
} else {
  const summary = `WebGL2 可用 · ${PASSES.length} 个 pass 全部编译通过 · 着色器源码 ${SHADER_BYTES} 字节`;
  if (!renderer.ok) {
    note.textContent =
      summary +
      '，但编译失败：' +
      renderer.failures.join('、') +
      '\n' +
      [...renderer.logs].map(([pass, log]) => pass + ' → ' + log).join('\n');
    note.dataset.state = 'broken';
  } else {
    note.textContent = summary + '（three.module.js 为 1243 KB，这是它值得存在的理由）。';
    note.dataset.state = 'ready';
  }
}

let activeTreatment: Treatment = 'shader';
let activePass = PASSES[0];

// --- ledger ------------------------------------------------------------------
const ledger = { gold: user.stats?.gp ?? 0, chain: 0 };
let lastSettleAt = -Infinity;

/** Where the reward starts: the caret first, the card body otherwise. */
function originPoint(): Point {
  const card = view.card.getBoundingClientRect();
  const selection = window.getSelection();
  const rect = selection?.rangeCount ? selection.getRangeAt(0).getClientRects()[0] : null;
  if (rect) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  return { x: card.left + card.width * 0.46, y: card.top + 118 };
}

function cuePoint(): Point {
  const gold = required(view.root, '.gold').getBoundingClientRect();
  return { x: gold.left + gold.width / 2, y: gold.top + gold.height / 2 };
}

/** The canvas spans from above the first point to below the second. */
function fitCanvas() {
  const start = originPoint();
  const cue = cuePoint();
  const top = Math.min(start.y, cue.y) - 40;
  const bottom = Math.max(start.y, cue.y) + 40;
  const card = view.card.getBoundingClientRect();
  const height = Math.max(80, bottom - top);
  canvas.style.top = top - card.top + 'px';
  canvas.style.height = height + 'px';
  renderer?.size(card.width, height);
}

function inCanvas(point: Point): Point {
  const box = canvas.getBoundingClientRect();
  return { x: point.x - box.left, y: point.y - box.top };
}

// --- the frame loop ----------------------------------------------------------
let queue: Frame[] = [];
let raf = 0;

function draw(now: number) {
  if (!renderer) return;
  raf = 0;
  queue = queue.filter((frame) => now - frame.start < activePass.durationMs);
  const frame = queue[0];
  if (!frame) return;
  renderer.render(activePass.name, frame.settle, 1 - (now - frame.start) / activePass.durationMs);
  if (!still()) raf = requestAnimationFrame(draw);
}

function drawStill(insight: RewardInsight, from: Point) {
  fallback.hidden = false;
  fallback.textContent =
    formatGold(insight.amount) +
    ' 金币 · 余额 ' +
    insight.balance.toFixed(2) +
    ' · ' +
    focusLabel(insight.focusSeconds) +
    '专注';
  const at = inCanvas(from);
  fallback.style.left = at.x + 'px';
  fallback.style.top = at.y - 8 + 'px';
}

function settle(amount: number) {
  const now = performance.now();
  ledger.chain = now - lastSettleAt > CHAIN_IDLE_MS ? 1 : ledger.chain + 1;
  lastSettleAt = now;
  const insight = rewardInsight(amount, ledger.chain, ledger.gold + amount);
  ledger.gold = insight.balance;

  const start = originPoint();
  if (activeTreatment === 'shader') {
    fallback.hidden = true;
    if (!renderer) {
      drawStill(insight, start);
    } else {
      fitCanvas();
      const frame: Frame = {
        start: now,
        settle: {
          origin: inCanvas(start),
          cue: inCanvas(cuePoint()),
          chain: insight.chain.count,
          intensity: intensityOf(amount),
          seed: Math.random(),
        },
      };
      queue = queue.slice(-4);
      queue.push(frame);
      // A frame is always drawn now: reduced motion gets this one snapshot and
      // the loop below is the only thing that keeps the effect moving.
      renderer.render(
        activePass.name,
        frame.settle,
        still() ? 1 - 0.2 : 1 - Math.min(1, (now - frame.start) / activePass.durationMs),
      );
      if (!still() && !raf) raf = requestAnimationFrame(draw);
    }
  } else {
    // Leaving shader mode must stop the loop and empty the overlay at once.
    queue = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    fallback.hidden = true;
    renderer?.clear();
  }

  const goldEl = required(view.root, '.gold');
  goldEl.textContent = insight.balance.toFixed(2);
  goldEl.classList.remove('bump');
  void goldEl.offsetWidth;
  goldEl.classList.add('bump');
  required(view.root, '.toast').textContent =
    '获得 ' + insight.amount.toFixed(2) + ' 金币' + (insight.levelUp ? ' · 升级！' : '');
  status.textContent =
    (activeTreatment === 'shader' ? activePass.label : '现行金币') +
    ` · ${formatGold(insight.amount)} 金币 · 余额 ${insight.balance.toFixed(2)}` +
    ` · 折算 ${focusLabel(insight.focusSeconds)} · 连携 ${insight.chain.count}/${insight.chain.next}` +
    (still() && renderer && activeTreatment === 'shader' ? ' · 已退化为单帧' : '');
  return insight;
}

// --- controls ----------------------------------------------------------------
const passButtons = new Map<string, HTMLButtonElement>();
const passList = required(document, '#passes');
for (const pass of PASSES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.pass = pass.name;
  button.innerHTML =
    `<span class="row"><b>${pass.label}</b><i>${pass.name} · ${pass.durationMs}ms</i></span>` +
    `<small>${pass.idea}</small>` +
    `<em>参考 · ${pass.reference}</em>`;
  button.onclick = () => {
    activePass = pass;
    activeTreatment = 'shader';
    for (const other of passButtons.values()) other.classList.toggle('on', other === button);
    treatmentButtons.get('coin')?.classList.remove('on');
    caption.textContent = pass.idea + '　参考：' + pass.reference;
    settle(readAmount());
  };
  passButtons.set(pass.name, button);
  passList.append(button);
}

const treatmentButtons = new Map<string, HTMLButtonElement>();
for (const [id, label, blurb] of [
  ['shader', '着色器', '四个 pass 共用一套契约，同屏对比'],
  ['coin', '现行金币', '插件里的 DOM + CSS 版本，作对照'],
] as const) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.treatment = id;
  button.textContent = label;
  button.title = blurb;
  button.onclick = () => {
    activeTreatment = id;
    for (const other of treatmentButtons.values()) other.classList.toggle('on', other === button);
    caption.textContent = blurb;
    settle(readAmount());
  };
  treatmentButtons.set(id, button);
  required(document, '#treatments').append(button);
}

const amountInput = required(document, '#amount') as HTMLInputElement;
const amountOut = required(document, '#amount-out');
const readAmount = () => Number(amountInput.value);
amountInput.addEventListener('input', () => {
  amountOut.textContent = formatGold(readAmount());
});

required(document, '#settle').onclick = () => settle(readAmount());
required(document, '#burst').onclick = () => {
  for (let i = 0; i < 5; i++) window.setTimeout(() => settle(readAmount()), i * 420);
};
required(document, '#reduce').onclick = () => {
  if (!reduced.matches) {
    status.textContent =
      '当前系统未开启“减少动态效果”。正式实现必须在 reduced 时只画一帧（此按钮无法伪造系统设置）。';
    return;
  }
  forceMotion = !forceMotion;
  status.textContent = forceMotion
    ? '已于本页临时开启动画（仅用于评估）。正式实现仍应尊重系统设置。'
    : '已恢复“减少动态效果”：着色器只绘制一帧快照，不连续动画。';
};

// --- boot --------------------------------------------------------------------
fitCanvas();
treatmentButtons.get('shader')!.classList.add('on');
passButtons.get(activePass.name)!.click();
if (still())
  status.textContent = '系统开启了减少动态效果：着色器只画一帧（可点“减少动态”临时预览动画）。';

reduced.addEventListener('change', () => {
  status.textContent = still() ? '减少动态效果已生效：只画单帧。' : '已恢复完整动画。';
});

window.addEventListener('pagehide', () => {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  renderer?.dispose();
});
