import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import { PointGrid } from '../../domain/SpatialHash.js';
import { pointInPolygon, rectsOverlap, type WorldPoint } from '../../domain/SpatialPrimitives.js';

function lineSamples(lines: readonly WorldPoint[][], step: number): WorldPoint[] {
  const samples: WorldPoint[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const sections = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step);
      for (let section = 0; section < sections; section++) {
        const t = section / sections;
        samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
  }
  return samples;
}

/** One hand-drawn wave group, with the longest stroke above a shorter echo. */
function wave({ x, y }: WorldPoint, size: number, echo: boolean): string {
  const values = [
    `M${(x - size).toFixed(2)},${y.toFixed(2)}`,
    `q${(size * 0.48).toFixed(2)},${(-size * 0.22).toFixed(2)} ${size.toFixed(2)},0`,
    `t${size.toFixed(2)},0`,
  ];
  if (echo) {
    values.push(
      `M${(x - size * 0.47).toFixed(2)},${(y + size * 0.36).toFixed(2)}`,
      `q${(size * 0.44).toFixed(2)},${(-size * 0.13).toFixed(2)} ${(size * 1.08).toFixed(2)},0`,
    );
  }
  return values.join('');
}

function openWaterWaves(
  outlines: WorldPoint[][],
  { width, height, label }: MapDrawing,
  scale: number,
): string {
  const spacing = Math.max(Math.min(width, height) * 0.17, Math.max(width, height) / 11);
  const clearance = 17 * scale;
  const boundary = new PointGrid(lineSamples(outlines, 4 * scale), clearance * 2);
  const groups: string[] = [];
  for (let row = 0; row < Math.floor(height / spacing); row++) {
    for (let column = 0; column < Math.floor(width / spacing); column++) {
      const variant = Math.imul((row + 7) ^ Math.imul(column + 13, 15211), 2654435761) >>> 0;
      const x = (column + 0.4 + ((variant & 31) / 31) * 0.42) * spacing;
      const y = (row + 0.39 + (((variant >>> 8) & 31) / 31) * 0.46) * spacing;
      const box = {
        minx: x - clearance,
        miny: y - clearance,
        maxx: x + clearance,
        maxy: y + clearance,
      };
      if (box.minx < 0 || box.miny < 0 || box.maxx > width || box.maxy > height) continue;
      if (
        boundary.count(box) ||
        label.some(({ extents }) =>
          rectsOverlap(extents, {
            minx: box.minx / width,
            miny: box.miny / height,
            maxx: box.maxx / width,
            maxy: box.maxy / height,
          }),
        )
      ) {
        continue;
      }
      const point = { x, y };
      const inside = outlines.reduce((wet, line) => wet !== pointInPolygon(point, line), false);
      if (!inside) continue;
      const size = (5.6 + ((variant >>> 16) & 7) * 0.55) * scale;
      groups.push(wave(point, size, ((variant >>> 24) & 3) !== 0));
    }
  }
  return groups.join('');
}

/** Clip the tint, coastal bands and wave groups to the same exterior water. */
export function renderOceanLayer(data: MapDrawing, ink: string, scale: number): string {
  if (!data.ocean?.outlines.length) return '';
  const { width, height } = data;
  const toPixels = (line: WorldPoint[]) =>
    line.map(({ x, y }) => ({ x: x * width, y: y * height }));
  const path = (line: WorldPoint[]) =>
    `M${line.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}`;
  const outlines = data.ocean.outlines.map(toPixels);
  const shore = data.ocean.shores.map(toPixels).map(path).join('');
  const waves = openWaterWaves(outlines, data, scale);
  return `<g class="map-ocean" pointer-events="none">
  <defs><clipPath id="map-ocean-bounds"><path d="${outlines.map((line) => path(line) + 'Z').join('')}" clip-rule="evenodd"/></clipPath></defs>
  <g clip-path="url(#map-ocean-bounds)">
    <rect width="${width}" height="${height}" fill="${ink}" opacity="0.072"/>
    ${shore ? `<g class="map-ocean-shore" fill="none" stroke="${ink}"><path d="${shore}" stroke-width="${(17 * scale).toFixed(2)}" opacity="0.075"/><path d="${shore}" stroke-width="${(6.4 * scale).toFixed(2)}" opacity="0.15"/></g>` : ''}
    ${waves ? `<path class="map-ocean-waves" d="${waves}" fill="none" stroke="${ink}" opacity="0.42" stroke-width="${(0.97 * scale).toFixed(2)}"/>` : ''}
  </g>
</g>`;
}
