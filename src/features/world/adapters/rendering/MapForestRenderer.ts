/**
 * Illustrate existing forest stands and clear space around labels, markers and lines.
 * All placement and clearance here use the same display coordinates as the SVG.
 */
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import { rectsOverlap, type WorldPoint, type WorldRect } from '../../domain/SpatialPrimitives.js';
import type { MapSymbolLibrary } from './MapSymbols.js';

export function renderForestLayer(
  data: MapDrawing,
  symbols: MapSymbolLibrary,
  scale: number,
  isClear: (bounds: WorldRect) => boolean,
  fields: readonly WorldRect[],
): string {
  const marks = data.texture.filter((mark) => mark.kind === 'forest');
  if (marks.length === 0) return '';
  const clearance = 2 * scale;
  const occupied: WorldPoint[] = [];
  const trees: string[] = [];
  for (const mark of marks) {
    const x = mark.x * data.width;
    const y = mark.y * data.height;
    const variety =
      (Math.imul(Math.round(mark.x * 100_000), 97) ^ Math.round(mark.y * 100_000)) & 15;
    const strength = Math.max(0, Math.min(1, mark.strength));
    const height = (5.5 + variety * 0.2 + strength * 1.7) * scale;
    const canopy = variety < 7 && symbols.has('tree-canopy');
    const width = height * (canopy ? 0.77 : 0.53);
    const bounds = {
      minx: x - width / 2 - clearance,
      miny: y - height - clearance,
      maxx: x + width / 2 + clearance,
      maxy: y + clearance,
    };
    if (
      !isClear(bounds) ||
      fields.some((field) => rectsOverlap(bounds, field)) ||
      occupied.some((point) => Math.hypot(point.x - x, point.y - y) < 4.6 * scale)
    ) {
      continue;
    }
    occupied.push({ x, y });
    trees.push(
      symbols.use(canopy ? 'tree-canopy' : 'tree', x, y, width, height, 0, 0.5, 1) ||
        `<path d="M${x.toFixed(2)},${y.toFixed(2)}v-${(height * 0.2).toFixed(2)}m-${(width / 2).toFixed(2)},0l${(width / 2).toFixed(2)},-${(height * 0.8).toFixed(2)}l${(width / 2).toFixed(2)},${(height * 0.8).toFixed(2)}Z"/>`,
    );
  }
  return trees.length
    ? `<g class="map-forest-texture" fill="none" stroke-width="${(0.65 * scale).toFixed(2)}" opacity="0.66">${trees.join('')}</g>`
    : '';
}
