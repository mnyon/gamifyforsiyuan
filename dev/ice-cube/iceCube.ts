import { COIN_TIMING } from '../../src/presentation/CoinEffect.js';
import { required } from '../../src/presentation/elements.js';

/**
 * Material exploration for an ice-cube reward skin. Nothing here touches the
 * plugin: the page only answers two questions — at what size does a six-face
 * cube still read as a cube, and what does frosting cost per frame.
 *
 * The effect's own flight is 1250ms with 28ms between items, so the reel below
 * borrows those numbers instead of inventing its own timing.
 */

type Variant = 'frost' | 'edge' | 'core' | 'wire';

const VARIANTS: readonly { id: Variant; label: string; note: string }[] = [
  { id: 'frost', label: 'A 磨砂实心', note: '面填满，背景被糊掉' },
  { id: 'edge', label: 'B 棱边冰晶', note: '面透明，只亮棱线' },
  { id: 'core', label: 'C 流彩内核', note: '面极淡，靠彩晕' },
  { id: 'wire', label: 'D 极简线框', note: '只剩棱' },
];

/** 12 and 17 are the interesting ones: 17 is the size the coin effect uses. */
const SIZES = [12, 17, 24, 34] as const;

const FACES = 6;
const REEL_ITEMS = 8;

const specimens = required(document, '#specimens');
const status = required(document, '#status');
const facesOut = required(document, '#faces');
const frameOut = required(document, '#frame');
const sizeSlider = required(document, '#size') as HTMLInputElement;
const blurSlider = required(document, '#blur') as HTMLInputElement;
const irisSlider = required(document, '#iris') as HTMLInputElement;
const sizeOut = required(document, '#size-out');
const blurOut = required(document, '#blur-out');
const irisOut = required(document, '#iris-out');
const noBlur = required(document, '#no-blur') as HTMLInputElement;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/** A cube plus its halo. The halo sits outside the 3D context on purpose. */
function cube(size: number, variant: Variant): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ice-wrap';
  wrap.style.setProperty('--s', size + 'px');
  const halo = document.createElement('div');
  halo.className = 'ice-halo';
  const body = document.createElement('div');
  body.className = 'ice-cube v-' + variant;
  body.style.setProperty('--s', size + 'px');
  for (let face = 0; face < FACES; face += 1) body.append(document.createElement('i'));
  wrap.append(halo, body);
  return wrap;
}

function renderSpecimens(): void {
  specimens.textContent = '';
  const corner = document.createElement('div');
  corner.className = 'col-head';
  corner.innerHTML = '<b>面</b>尺寸';
  specimens.append(corner);
  for (const variant of VARIANTS) {
    const head = document.createElement('div');
    head.className = 'col-head';
    head.innerHTML = `<b>${variant.label}</b>${variant.note}`;
    specimens.append(head);
  }
  for (const size of SIZES) {
    const label = document.createElement('div');
    label.className = 'row-label';
    const hint = size === 17 ? '金币尺寸' : size < 17 ? '偏小' : '放大';
    label.innerHTML = `<b>${size}px</b>${hint}`;
    specimens.append(label);
    for (const variant of VARIANTS) {
      const well = document.createElement('div');
      well.className = 'well';
      well.dataset.ground = 'dark';
      well.append(cube(size, variant.id));
      specimens.append(well);
    }
  }
  countFaces();
}

function countFaces(): void {
  facesOut.textContent = String(document.querySelectorAll('.ice-cube').length * FACES);
}

/**
 * A 6× lens on the same markup. The point is to judge the face recipe — edge
 * thickness, frost grain, where the colour sits — not to argue that 17px is big
 * enough.
 */
function renderLens(): void {
  const lens = required(document, '#lens');
  lens.textContent = '';
  for (const variant of VARIANTS) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    const zoomed = document.createElement('div');
    zoomed.className = 'zoomed';
    zoomed.dataset.variant = variant.id;
    zoomed.append(cube(currentSize(), variant.id));
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = variant.label;
    cell.append(zoomed, cap);
    lens.append(cell);
  }
}

function fillLane(id: string, size: number): void {
  const lane = required(document, '#' + id);
  lane.textContent = '';
  for (let index = 0; index < REEL_ITEMS; index += 1) {
    const item = document.createElement('div');
    item.className = 'ice-fly';
    item.style.setProperty('--flight', COIN_TIMING.flightMs + 'ms');
    item.style.setProperty('--delay', index * COIN_TIMING.staggerMs + 'ms');
    item.style.setProperty('--lift', (index % 2 ? -14 : -8) + 'px');
    item.append(cube(size, index % 3 === 0 ? 'edge' : index % 3 === 1 ? 'core' : 'frost'));
    lane.append(item);
  }
}

function replay(): void {
  const size = currentSize();
  for (const id of ['lane-dark', 'lane-light', 'lane-card']) fillLane(id, size);
  countFaces();
  status.textContent = reduced.matches
    ? '系统已开启“减少动态效果”：飞行被 CSS 关掉，只显示静态方块。'
    : `已重放：3 条跑道 × ${REEL_ITEMS} 块，${COIN_TIMING.flightMs}ms 内到达，间隔 ${COIN_TIMING.staggerMs}ms。`;
}

function currentSize(): number {
  return Number(sizeSlider.value);
}

function applySize(size: number): void {
  for (const node of document.querySelectorAll<HTMLElement>('.ice-cube, .ice-wrap')) {
    node.style.setProperty('--s', size + 'px');
  }
  sizeOut.textContent = size + 'px';
}

function applyBlur(value: number): void {
  for (const node of document.querySelectorAll<HTMLElement>('.ice-cube')) {
    node.style.setProperty('--blur', noBlur.checked ? '0px' : value + 'px');
  }
  blurOut.textContent = value.toFixed(1) + 'px';
}

function applyIris(value: number): void {
  for (const node of document.querySelectorAll<HTMLElement>('.ice-halo')) {
    node.style.opacity = String(value / 100);
  }
  irisOut.textContent = Math.round(value) + '%';
}

function applyGround(ground: string): void {
  for (const node of document.querySelectorAll<HTMLElement>('.well, .lane')) {
    node.classList.toggle('light', ground === 'light');
    node.classList.toggle('checker', ground === 'checker');
  }
}

function applyPose(pose: string): void {
  for (const node of document.querySelectorAll<HTMLElement>('.ice-cube')) {
    node.classList.toggle('paused', pose !== 'spin');
    node.style.transform = pose === 'flat' ? 'rotateX(0deg) rotateY(0deg)' : '';
  }
}

sizeSlider.addEventListener('input', () => {
  applySize(currentSize());
  replay();
});
blurSlider.addEventListener('input', () => applyBlur(Number(blurSlider.value)));
irisSlider.addEventListener('input', () => applyIris(Number(irisSlider.value)));
noBlur.addEventListener('change', () => applyBlur(Number(blurSlider.value)));

for (const button of document.querySelectorAll<HTMLButtonElement>('#ground button')) {
  button.addEventListener('click', () => {
    for (const peer of document.querySelectorAll<HTMLButtonElement>('#ground button')) {
      peer.setAttribute('aria-pressed', String(peer === button));
    }
    applyGround(button.dataset.ground || 'dark');
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>('#pose button')) {
  button.addEventListener('click', () => {
    for (const peer of document.querySelectorAll<HTMLButtonElement>('#pose button')) {
      peer.setAttribute('aria-pressed', String(peer === button));
    }
    applyPose(button.dataset.pose || 'spin');
  });
}

required(document, '#replay').addEventListener('click', replay);

/**
 * Two rAF passes: an empty one first, because a page with nothing on it can
 * sit in a slow cadence all by itself (headless and power-saving profiles do).
 * Only the difference between the two says anything about the material.
 */
function measureFrames(): Promise<number> {
  return new Promise((resolve) => {
    const frames: number[] = [];
    const start = performance.now();
    let previous = start;
    const tick = (now: number) => {
      frames.push(now - previous);
      previous = now;
      if (now - start < 900) requestAnimationFrame(tick);
      else {
        const sorted = frames.sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
        resolve(median);
      }
    };
    requestAnimationFrame(tick);
  });
}

required(document, '#stress').addEventListener('click', async () => {
  frameOut.textContent = '测量中…';
  const base = await measureFrames();
  const stage = document.createElement('div');
  stage.className = 'well';
  stage.style.cssText =
    'position:fixed;left:-400px;top:0;width:360px;height:360px;display:grid;place-items:center';
  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:6px';
  for (let index = 0; index < 16; index += 1) {
    grid.append(cube(currentSize(), index % 2 ? 'frost' : 'core'));
  }
  stage.append(grid);
  document.body.append(stage);
  const loaded = await measureFrames();
  stage.remove();
  countFaces();
  const delta = loaded - base;
  frameOut.textContent = `${loaded.toFixed(1)}ms / 基准 ${base.toFixed(1)}ms`;
  const saturated = Math.abs(delta) < 1.5 && base > 25;
  const level = Math.abs(delta) < 1.5;
  status.textContent = saturated
    ? `测量被帧率上限截断（基准 ${base.toFixed(1)}ms ≈ 载入 ${loaded.toFixed(1)}ms），这次差值作废：` +
      `浏览器本身就被压在 30fps，加不加 96 个磨砂面都一样。请在你的真实浏览器里点同一颗按钮再看。`
    : level
      ? `16 块 × 6 面 = 96 个磨砂面：中位帧 ${loaded.toFixed(1)}ms，和空页基准 ${base.toFixed(1)}ms 一样 —— ` +
        `至少在这台机器上，磨砂没有把帧率压下来（两者都在刷新率上限）。`
      : `16 块 × 6 面 = 96 个磨砂面：中位帧 ${loaded.toFixed(1)}ms，空页基准 ${base.toFixed(1)}ms，` +
        `差 ${delta.toFixed(1)}ms（磨砂是本材料唯一的真开销）。`;
});

renderSpecimens();
renderLens();
applySize(currentSize());
applyBlur(Number(blurSlider.value));
applyIris(Number(irisSlider.value));
applyPose('spin');
replay();
