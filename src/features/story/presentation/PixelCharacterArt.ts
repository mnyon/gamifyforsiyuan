/**
 * Builds inline SVG DOM for compiled pixel characters. Each paper-doll part is
 * a group of horizontal pixel runs; CSS animates breathing and blink layers.
 */
import type { PixelRun, CompiledPixelArt, CompiledPixelLayer } from '../domain/PixelArtwork.js';

const svgNamespace = 'http://www.w3.org/2000/svg';

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(svgNamespace, tag);
}

function appendRuns(parent: SVGGElement, runs: readonly PixelRun[]): void {
  if (parent.hasAttribute('data-packed')) {
    const fills = new Map<string, string>();
    for (const { x, y, width, fill } of runs)
      fills.set(
        fill,
        (fills.get(fill) ?? '') + 'M' + x + ' ' + y + 'h' + width + 'v1h-' + width + 'z',
      );
    for (const [fill, d] of fills) {
      const path = svgElement('path');
      path.setAttribute('d', d);
      path.setAttribute('fill', fill);
      parent.append(path);
    }
    return;
  }
  for (const run of runs) {
    const pixel = svgElement('rect');
    pixel.setAttribute('x', String(run.x));
    pixel.setAttribute('y', String(run.y));
    pixel.setAttribute('width', String(run.width));
    pixel.setAttribute('height', '1');
    pixel.setAttribute('fill', run.fill);
    parent.append(pixel);
  }
}

function layerGroup(
  layer: CompiledPixelLayer,
  runs: readonly PixelRun[],
  blink = false,
  packed = false,
): SVGGElement {
  const group = svgElement('g');
  group.setAttribute('class', 'pixel-character__layer');
  if (blink) group.classList.add('pixel-character__blink');
  group.setAttribute('data-slot', layer.slot);
  group.setAttribute('data-part', blink ? (layer.blinkPart ?? layer.part) : layer.part);
  if (packed) group.setAttribute('data-packed', '');
  appendRuns(group, runs);
  return group;
}

/**
 * Render one portrait or avatar view. `className` keeps the story's existing
 * image hooks (for positioning and sizing) working for SVG elements too.
 */
export function pixelCharacterSvg(art: CompiledPixelArt, className: string): SVGSVGElement {
  const svg = svgElement('svg');
  const classes = [
    className,
    'pixel-character',
    `pixel-character--${art.view}`,
    `pixel-character--${art.character}`,
  ].filter(Boolean);
  svg.setAttribute('class', classes.join(' '));
  svg.setAttribute('viewBox', `0 0 ${art.width} ${art.height}`);
  svg.setAttribute('width', String(art.width));
  svg.setAttribute('height', String(art.height));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-character', art.character);
  svg.setAttribute('data-view', art.view);
  if (art.pose) svg.setAttribute('data-pose', art.pose);
  if (art.expression) svg.setAttribute('data-expression', art.expression);
  svg.style.aspectRatio = `${art.width} / ${art.height}`;

  if (art.view === 'avatar') {
    const staticGroup = svgElement('g');
    staticGroup.setAttribute('class', 'pixel-character__static');
    for (const layer of art.layers) staticGroup.append(layerGroup(layer, layer.runs));
    svg.append(staticGroup);
    return svg;
  }

  const staticGroup = svgElement('g');
  staticGroup.setAttribute('class', 'pixel-character__static');
  const breathGroup = svgElement('g');
  breathGroup.setAttribute('class', 'pixel-character__breath');
  const packed = art.layers.some((l) => l.slot === 'gesture');
  for (const layer of art.layers) {
    const target = layer.motion === 'static' ? staticGroup : breathGroup;
    target.append(layerGroup(layer, layer.runs, false, packed));
    if (layer.blink) {
      target.append(layerGroup(layer, layer.blink, true, packed));
    }
  }
  svg.append(staticGroup);
  if (breathGroup.childElementCount) svg.append(breathGroup);
  return svg;
}
