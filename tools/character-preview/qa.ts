/**
 * QA helpers for the character sheet preview: side-by-side reference image
 * comparison, live SVG snapshot and pixel/colour statistics.
 */
import type {
  CompiledPixelArt,
  CompiledPixelLayer,
} from '../../src/features/story/domain/PixelArtwork.js';
import { backgroundAmbience } from '../../src/features/story/presentation/CafeAmbience.js';
import { storyBackground } from '../../src/features/story/presentation/StoryArt.js';

export interface ReferenceCompare {
  setCurrent(svg: SVGSVGElement | null): void;
}

function encodeReferencePath(reference: string): string {
  return reference.split('/').map(encodeURIComponent).join('/');
}

export function initReferenceCompare(app: HTMLElement): ReferenceCompare {
  const select = app.querySelector<HTMLSelectElement>('#reference-select');
  const image = app.querySelector<HTMLImageElement>('#compare-reference');
  const current = app.querySelector<HTMLDivElement>('#compare-current');
  const empty = app.querySelector<HTMLParagraphElement>('#compare-empty');
  if (!select || !image || !current || !empty) throw new Error('参考对照面板缺少控件');
  let currentSvg: SVGSVGElement | null = null;

  const showCurrent = () => {
    current.replaceChildren();
    if (!currentSvg) return;
    const clone = currentSvg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('style');
    clone.style.width = '100%';
    clone.style.height = 'auto';
    clone.classList.remove('preview-stage-art');
    clone.classList.add('preview-compare-art');
    current.append(clone);
  };

  const showReference = (reference: string) => {
    if (!reference) {
      image.hidden = true;
      image.removeAttribute('src');
      return;
    }
    image.hidden = false;
    image.src = `/references/${encodeReferencePath(reference)}`;
    image.alt = `参考图 ${reference}`;
    empty.hidden = true;
  };

  void fetch('/api/references')
    .then((response) => (response.ok ? response.json() : []))
    .then((references: unknown) => {
      if (!Array.isArray(references) || !references.every((item) => typeof item === 'string'))
        return;
      select.replaceChildren(...references.map((reference) => new Option(reference, reference)));
      if (!references.length) {
        select.disabled = true;
        image.hidden = true;
        empty.hidden = false;
        return;
      }
      const saved = localStorage.getItem('gamify-character-preview-reference');
      const preferred =
        (saved && references.includes(saved) && saved) ||
        references.find((reference) => reference.endsWith('ref-04-front-bust.png')) ||
        references[0];
      select.value = preferred;
      showReference(preferred);
    })
    .catch(() => {
      empty.hidden = false;
    });
  select.onchange = () => {
    localStorage.setItem('gamify-character-preview-reference', select.value);
    showReference(select.value);
  };
  return {
    setCurrent(svg) {
      currentSvg = svg;
      showCurrent();
    },
  };
}

export function layerMetrics(layer: CompiledPixelLayer): string {
  const colors = new Set(layer.runs.map(({ fill }) => fill)).size;
  const pixels = layer.runs.reduce((total, run) => total + run.width, 0);
  return `${layer.part} · ${colors}色 · ${pixels}px`;
}

export function renderArtStats(container: HTMLElement, art: CompiledPixelArt): void {
  const fills = new Set<string>();
  let pixels = 0;
  let blinkLayers = 0;
  for (const layer of art.layers) {
    for (const run of layer.runs) {
      fills.add(run.fill);
      pixels += run.width;
    }
    if (layer.blink) blinkLayers++;
  }
  container.textContent = `${art.width}×${art.height} · ${art.layers.length} 层 · 实际用色 ${fills.size} 种 · ${pixels} 像素 · ${blinkLayers} 个眨眼层`;
}

export function renderGalgamePreview(app: HTMLElement, name: string, svg: SVGSVGElement): void {
  const portrait = app.querySelector<HTMLDivElement>('#galgame-portrait');
  const nameElement = app.querySelector<HTMLElement>('#galgame-name');
  if (!portrait || !nameElement) return;
  const background = app.querySelector<HTMLDivElement>('#galgame-bg');
  if (background && !background.childElementCount) {
    background.append(storyBackground({ background: 'cafe-night' }, 'galgame-bg-visual'));
    const ambience = backgroundAmbience('cafe-night');
    if (ambience) background.append(ambience);
  }
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('style');
  clone.classList.remove('preview-stage-art');
  clone.classList.add('preview-galgame-art');
  portrait.replaceChildren(clone);
  nameElement.textContent = name;
}
