/**
 * Lay out relief illustrations and river details along existing world geometry.
 * Screen-space spacing keeps the ink work legible in the map and its exports.
 */
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { MapSymbolLibrary } from './MapSymbols.js';

interface ScreenPoint {
  x: number;
  y: number;
}

interface Sample {
  point: ScreenPoint;
  angle: number;
}

function screenPoints(points: readonly WorldPoint[], width: number, height: number): ScreenPoint[] {
  return points.map((point) => ({ x: point.x * width, y: point.y * height }));
}

function pathData(points: readonly ScreenPoint[]): string {
  if (!points.length) return '';
  return 'M' + points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join('L');
}

function polylineLength(points: readonly ScreenPoint[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    );
  }
  return length;
}

function offsetPath(points: readonly ScreenPoint[], offset: number): ScreenPoint[] {
  if (points.length < 2) return [...points];
  return points.map((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.hypot(dx, dy) || 1;
    const bankOffset = offset * (0.36 + 0.64 * (index / (points.length - 1)));
    return {
      x: point.x - (dy / length) * bankOffset,
      y: point.y + (dx / length) * bankOffset,
    };
  });
}

function samplePath(points: readonly ScreenPoint[], distances: readonly number[]): Sample[] {
  const samples: Sample[] = [];
  let travelled = 0;
  for (let index = 1; index < points.length && samples.length < distances.length; index++) {
    const start = points[index - 1];
    const end = points[index];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) continue;
    while (travelled + length >= distances[samples.length] && samples.length < distances.length) {
      const t = (distances[samples.length] - travelled) / length;
      samples.push({
        point: { x: start.x + dx * t, y: start.y + dy * t },
        angle: Math.atan2(dy, dx),
      });
    }
    travelled += length;
  }
  return samples;
}

/** Use a single fine stroke on short waterways and reserve banks for long channels. */
export function renderRiverLayer(
  data: MapDrawing,
  symbols: MapSymbolLibrary,
  scale: number,
): string {
  const out: string[] = [];
  data.river.forEach((line, index) => {
    const points = screenPoints(line, data.width, data.height);
    if (points.length < 2) return;
    const length = polylineLength(points);
    const channel = pathData(points);
    const referenceLength = (length * 640) / data.width;
    if (referenceLength < 95) {
      out.push(
        `<path class="map-river-tributary" d="${channel}" stroke-width="${(0.72 * scale).toFixed(2)}" opacity="0.5"/>`,
      );
      return;
    }
    const width = Math.min(1.6, 0.9 + referenceLength / 450) * scale;
    out.push(
      `<g class="map-river" data-river-index="${index}">` +
        `<path class="map-river-bank" d="${pathData(offsetPath(points, width * 1.55))}" stroke-width="${(0.66 * scale).toFixed(2)}" opacity="0.38"/>` +
        `<path class="map-river-bank" d="${pathData(offsetPath(points, -width * 1.55))}" stroke-width="${(0.6 * scale).toFixed(2)}" opacity="0.26"/>` +
        `<path class="map-river-main" d="${channel}" stroke-width="${(width * 0.86).toFixed(2)}" opacity="0.66"/>`,
    );
    const rippleSpacing = Math.max(48, 60 * scale);
    const rippleDistances = Array.from(
      { length: 10 },
      (_, index) => length * 0.39 + index * rippleSpacing,
    ).filter((distance) => distance < length - 9 * scale);
    const ripples = samplePath(points, rippleDistances);
    if (ripples.length && symbols.has('ripple')) {
      out.push('<g class="map-river-ripples" opacity="0.28">');
      for (const sample of ripples) {
        out.push(
          symbols.use(
            'ripple',
            sample.point.x,
            sample.point.y,
            9 * scale,
            2.3 * scale,
            (sample.angle * 180) / Math.PI,
          ),
        );
      }
      out.push('</g>');
    }
    out.push('</g>');
  });
  return out.join('');
}

/** Vary the spacing and height along the ridge, and draw the lower slopes in front. */
export function renderRangeLayer(
  data: MapDrawing,
  symbols: MapSymbolLibrary,
  scale: number,
): string {
  const out: string[] = [];
  for (const [index, feature] of data.feature.entries()) {
    if (feature.kind !== 'range') continue;
    const points = screenPoints(feature.points, data.width, data.height);
    if (points.length < 2) continue;
    const importance = Math.max(0.1, Math.min(1, feature.importance));
    const length = polylineLength(points);
    if (length <= 1e-6) continue;
    out.push(`<g class="map-ridge" data-feature-index="${index}">`);
    if (!symbols.has('peak')) {
      out.push(
        `<path class="map-ridge-line" d="${pathData(points)}" fill="none" stroke-width="${(0.8 * scale).toFixed(2)}" opacity="0.55"/></g>`,
      );
      continue;
    }

    const count = Math.max(1, Math.min(24, Math.round(length / (17 * scale))));
    const spacing = length / count;
    const mainPeakSlot = Math.min(2, Math.max(0, count - 2));
    const spacingOffsets = [0.38, 0.66, 0.47, 0.23, 0.61];
    const distances = Array.from(
      { length: count },
      (_, slot) => (slot + (count === 1 ? 0.5 : spacingOffsets[slot % 5])) * spacing,
    );
    const peaks = samplePath(points, distances).map((sample, slot, samples) => {
      const end = samples.length >= 3 && (slot === 0 || slot === samples.length - 1);
      const summit = !end && slot % 4 === mainPeakSlot;
      const hill = end && symbols.has('foothill');
      const symbol = hill
        ? 'foothill'
        : !summit && slot % 2 === 1 && symbols.has('peak-crag')
          ? 'peak-crag'
          : 'peak';
      const height = hill
        ? (6 + importance * 3) * scale
        : ((summit ? 19 : 11 + (slot % 3) * 2) + importance * (end ? 3 : 9)) * scale;
      const offset = end ? 0 : (slot % 2 === 0 ? 3.2 : -3.2) * scale;
      return {
        x: sample.point.x - Math.sin(sample.angle) * offset,
        y: sample.point.y + Math.cos(sample.angle) * offset,
        height,
        symbol,
      };
    });
    peaks.sort((a, b) => a.y - b.y);
    out.push('<g class="map-peaks" stroke-opacity="0.84">');
    for (const peak of peaks) {
      const width = peak.height * (peak.symbol === 'foothill' ? 2.8 : 1.36);
      out.push(symbols.use(peak.symbol, peak.x, peak.y, width, peak.height, 0, 0.5, 1));
    }
    out.push('</g></g>');
  }
  return out.join('');
}
