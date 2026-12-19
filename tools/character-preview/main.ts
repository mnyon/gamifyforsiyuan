import { pixelCharacters } from '../../src/features/story/application/PixelCharacters.js';
import { cafeRegularV2Draft } from '../../src/features/story/application/characters/cafeRegularV2Draft.js';
import type {
  PixelCharacter,
  PixelPalette,
  PixelPaletteRole,
} from '../../src/features/story/domain/PixelCharacter.js';
import {
  compilePixelAvatar,
  compilePixelPortrait,
} from '../../src/features/story/domain/PixelArtwork.js';
import { pixelCharacterSvg } from '../../src/features/story/presentation/PixelCharacterArt.js';
import storyStyles from '../../src/features/story/presentation/story.css';
import { roleLabels } from './labels.js';
import { previewMarkup } from './markup.js';
import previewStyles from './preview.css';
import { initReferenceCompare, layerMetrics, renderArtStats } from './qa.js';

const style = document.createElement('style');
style.textContent = storyStyles + '\n' + previewStyles;
document.head.append(style);

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('缺少预览挂载点');
const previewApp = app;
app.innerHTML = previewMarkup;

function required<T extends HTMLElement>(selector: string): T {
  const node = previewApp.querySelector<T>(selector);
  if (!node) throw new Error(`预览缺少控件 ${selector}`);
  return node;
}

const characterSelect = required<HTMLSelectElement>('#character-select');
const poseSelect = required<HTMLSelectElement>('#pose-select');
const expressionButtons = required<HTMLDivElement>('#expression-buttons');
const stage = required<HTMLDivElement>('#stage');
const stageCaption = required<HTMLSpanElement>('#stage-caption');
const gallery = required<HTMLDivElement>('#gallery');
const avatarStage = required<HTMLDivElement>('#avatar-stage');
const palette = required<HTMLDivElement>('#palette');
const paletteJson = required<HTMLTextAreaElement>('#palette-json');
const layers = required<HTMLDivElement>('#layers');
const actualSize = required<HTMLDivElement>('#actual-size');
const breathToggle = required<HTMLInputElement>('#toggle-breath');
const blinkToggle = required<HTMLInputElement>('#toggle-blink');
const copyStatus = required<HTMLSpanElement>('#copy-status');
const zoomSelect = required<HTMLSelectElement>('#zoom-select');
const artStats = required<HTMLParagraphElement>('#art-stats');
const compare = initReferenceCompare(previewApp);

const previewCharacters: readonly PixelCharacter[] = [...pixelCharacters, cafeRegularV2Draft];

for (const character of previewCharacters)
  characterSelect.add(new Option(`${character.name} · ${character.id}`, character.id));

const paletteOverrides = new Map<string, PixelPalette>();
const hiddenSlots = new Set<string>();
let poseId = '';
let expressionId = '';
let zoom = Number(zoomSelect.value) || 4;

function currentCharacter(): PixelCharacter {
  const character =
    previewCharacters.find(({ id }) => id === characterSelect.value) ?? previewCharacters[0];
  if (!character) throw new Error('没有可预览的代码角色');
  return character;
}

function currentOverrides(): PixelPalette {
  return paletteOverrides.get(currentCharacter().id) ?? {};
}

function applyHidden(root: ParentNode): void {
  for (const group of root.querySelectorAll<SVGElement>('.pixel-character__layer[data-slot]'))
    group.style.display = hiddenSlots.has(group.getAttribute('data-slot') ?? '') ? 'none' : '';
}

function makePortrait(
  character: PixelCharacter,
  pose: string,
  expression: string,
  className: string,
) {
  const art = compilePixelPortrait(character, pose, expression, currentOverrides());
  const svg = pixelCharacterSvg(art, `preview-portrait-art ${className}`);
  applyHidden(svg);
  return { art, svg };
}

function renderStage(): void {
  const character = currentCharacter();
  const { art, svg } = makePortrait(character, poseId, expressionId, 'preview-stage-art');
  svg.style.width = `${art.width * zoom}px`;
  svg.style.height = 'auto';
  stage.replaceChildren(svg);
  compare.setCurrent(svg);
  renderArtStats(artStats, art);
  stageCaption.textContent = `${character.name} · ${poseId} · ${expressionId}`;
}

function renderGallery(): void {
  const character = currentCharacter();
  const cards: HTMLButtonElement[] = [];
  for (const pose of Object.keys(character.poses))
    for (const expression of Object.keys(character.expressions)) {
      const { svg } = makePortrait(character, pose, expression, 'preview-gallery-art');
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'gallery-card';
      card.setAttribute('aria-label', `查看姿势 ${pose} 表情 ${expression}`);
      card.setAttribute('aria-pressed', String(pose === poseId && expression === expressionId));
      const label = document.createElement('span');
      label.textContent = `${pose} · ${expression}`;
      card.append(svg, label);
      card.onclick = () => {
        poseId = pose;
        expressionId = expression;
        syncSelectors();
        refreshPreviews();
      };
      cards.push(card);
    }
  gallery.replaceChildren(...cards);
}

function renderAvatar(): void {
  const character = currentCharacter();
  const svg = (className: string) =>
    pixelCharacterSvg(
      compilePixelAvatar(character, currentOverrides()),
      `preview-avatar-art ${className}`,
    );
  const card = (scale: 'big' | 'small', label: string) => {
    const wrapper = document.createElement('div');
    wrapper.className = `avatar-${scale}`;
    wrapper.append(svg(`preview-avatar-${scale}`));
    const copy = document.createElement('span');
    copy.textContent = label;
    const container = document.createElement('div');
    container.className = 'avatar-card';
    container.append(wrapper, copy);
    return container;
  };
  avatarStage.replaceChildren(
    card('big', `${character.avatar.width}×${character.avatar.height} 像素头像 · 放大预览`),
    card('small', '地图气泡实际大小 30×30'),
  );
}

function renderActualSizes(): void {
  const character = currentCharacter();
  const items = [190, 92].map((width, index) => {
    const { svg } = makePortrait(character, poseId, expressionId, 'preview-actual-art');
    svg.style.width = `${width}px`;
    svg.style.height = 'auto';
    const scene = document.createElement('div');
    scene.className = 'actual-scene';
    scene.append(svg);
    const label = document.createElement('span');
    label.textContent = index === 0 ? '宽屏咖啡屋 · 约 190px 宽' : '窄屏咖啡屋 · 约 92px 宽';
    const card = document.createElement('div');
    card.className = 'actual-card';
    card.append(scene, label);
    return card;
  });
  actualSize.replaceChildren(...items);
}

function renderLayers(): void {
  const character = currentCharacter();
  const { art } = makePortrait(character, poseId, expressionId, '');
  const items = art.layers.map((layer) => {
    const item = document.createElement('label');
    item.className = 'layer-item';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = !hiddenSlots.has(layer.slot);
    checkbox.onchange = () => {
      if (checkbox.checked) hiddenSlots.delete(layer.slot);
      else hiddenSlots.add(layer.slot);
      for (const svg of previewApp.querySelectorAll('.preview-portrait-art')) applyHidden(svg);
      compare.setCurrent(stage.querySelector('svg'));
    };
    const name = document.createElement('span');
    name.textContent = layer.slot;
    const part = document.createElement('small');
    part.textContent = layerMetrics(layer);
    item.append(checkbox, name, part);
    return item;
  });
  layers.replaceChildren(...items);
}

function updatePaletteJson(): void {
  const paletteValue = { ...currentCharacter().palette, ...currentOverrides() };
  paletteJson.value = JSON.stringify({ palette: paletteValue }, null, 2);
}

function refreshPreviews(): void {
  renderStage();
  renderGallery();
  renderAvatar();
  renderActualSizes();
  renderLayers();
  updatePaletteJson();
}

function syncSelectors(): void {
  const character = currentCharacter();
  const poses = Object.keys(character.poses);
  const expressions = Object.keys(character.expressions);
  if (!poses.includes(poseId)) poseId = poses[0] ?? '';
  if (!expressions.includes(expressionId)) expressionId = expressions[0] ?? '';
  poseSelect.replaceChildren(...poses.map((pose) => new Option(pose, pose)));
  poseSelect.value = poseId;
  const buttons = expressions.map((expression) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = expression;
    button.setAttribute('aria-pressed', String(expression === expressionId));
    button.onclick = () => {
      expressionId = expression;
      syncSelectors();
      refreshPreviews();
    };
    return button;
  });
  expressionButtons.replaceChildren(...buttons);
}

function renderPaletteEditor(): void {
  const character = currentCharacter();
  const overrides = currentOverrides();
  const swatches = Object.entries(character.palette).map(([role, sourceColour]) => {
    const colour = overrides[role as PixelPaletteRole] ?? sourceColour ?? '#000000';
    const item = document.createElement('div');
    item.className = 'swatch';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = colour;
    const roleLabel =
      roleLabels[role] ?? (role.startsWith('tone') ? `色阶 ${role.slice(4)}` : role);
    input.setAttribute('aria-label', `调整${roleLabel}颜色`);
    const text = document.createElement('span');
    text.className = 'swatch-text';
    const title = document.createElement('strong');
    title.textContent = `${roleLabel} · ${role}`;
    const value = document.createElement('code');
    value.textContent = colour;
    text.append(title, value);
    input.oninput = () => {
      const next = { ...(paletteOverrides.get(character.id) ?? {}) };
      next[role as PixelPaletteRole] = input.value;
      paletteOverrides.set(character.id, next);
      value.textContent = input.value;
      copyStatus.textContent = '';
      refreshPreviews();
    };
    item.append(input, text);
    return item;
  });
  palette.replaceChildren(...swatches);
}

characterSelect.onchange = () => {
  poseId = '';
  expressionId = '';
  hiddenSlots.clear();
  syncSelectors();
  renderPaletteEditor();
  refreshPreviews();
};
poseSelect.onchange = () => {
  poseId = poseSelect.value;
  syncSelectors();
  refreshPreviews();
};
zoomSelect.onchange = () => {
  zoom = Number(zoomSelect.value) || 4;
  renderStage();
};
const applyAnimationFlags = () => {
  previewApp.classList.toggle('preview-no-breath', !breathToggle.checked);
  previewApp.classList.toggle('preview-no-blink', !blinkToggle.checked);
};
breathToggle.onchange = applyAnimationFlags;
blinkToggle.onchange = applyAnimationFlags;
required<HTMLButtonElement>('#reset-palette').onclick = () => {
  paletteOverrides.delete(currentCharacter().id);
  copyStatus.textContent = '';
  renderPaletteEditor();
  refreshPreviews();
};
required<HTMLButtonElement>('#copy-palette').onclick = () => {
  void navigator.clipboard?.writeText(paletteJson.value).then(
    () => {
      copyStatus.textContent = '已复制当前调色板 JSON';
    },
    () => {
      paletteJson.select();
      copyStatus.textContent = '已选中文本，请按 Ctrl+C 复制';
    },
  );
};

syncSelectors();
renderPaletteEditor();
refreshPreviews();
