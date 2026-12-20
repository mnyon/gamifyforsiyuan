/**
 * Builds inline SVG for compiled pixel backgrounds. One path per colour keeps
 * the DOM small even for full-canvas scenes; runs stay integer-aligned so
 * crispEdges scaling matches the character portraits.
 */
import type { CompiledPixelBackground } from '../domain/PixelBackground.js';

const svgNamespace = 'http://www.w3.org/2000/svg';

export function pixelBackgroundSvg(art: CompiledPixelBackground, className: string): SVGSVGElement {
  const svg = document.createElementNS(svgNamespace, 'svg');
  const classes = [className, 'pixel-background', `pixel-background--${art.background}`].filter(
    Boolean,
  );
  svg.setAttribute('class', classes.join(' '));
  svg.setAttribute('viewBox', `0 0 ${art.width} ${art.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-background', art.background);
  for (const { fill, path } of art.fills) {
    const shape = document.createElementNS(svgNamespace, 'path');
    shape.setAttribute('d', path);
    shape.setAttribute('fill', fill);
    svg.append(shape);
  }
  return svg;
}
