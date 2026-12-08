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
    return {
      x: point.x - (dy / length) * offset,
      y: point.y + (dx / length) * offset,
    };
  });
}

function samplePath(points: readonly ScreenPoint[], step: number, maxSamples: number): Sample[] {
  if (points.length < 2 || step <= 0) return [];
  const samples: Sample[] = [];
  let nextDistance = step * 0.65;
  let travelled = 0;
  for (let index = 1; index < points.length && samples.length < maxSamples; index++) {
    const start = points[index - 1];
    const end = points[index];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) continue;
    while (travelled + length >= nextDistance && samples.length < maxSamples) {
      const t = (nextDistance - travelled) / length;
      samples.push({
        point: { x: start.x + dx * t, y: start.y + dy * t },
        angle: Math.atan2(dy, dx),
      });
      nextDistance += step;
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
        `<path class="map-river-bank" d="${pathData(offsetPath(points, width * 1.55))}" stroke-width="${(0.65 * scale).toFixed(2)}" opacity="0.42"/>` +
        `<path class="map-river-bank" d="${pathData(offsetPath(points, -width * 1.55))}" stroke-width="${(0.65 * scale).toFixed(2)}" opacity="0.42"/>` +
        `<path class="map-river-main" d="${channel}" stroke-width="${width.toFixed(2)}" opacity="0.72"/>`,
    );
    const ripples = samplePath(points, Math.max(48, 60 * scale), 10);
    if (ripples.length && symbols.has('ripple')) {
      out.push('<g class="map-river-ripples" opacity="0.28">');
      for (const sample of ripples) {
        out.push(
          symbols.use(
            'ripple',
            sample.point.x,
            sample.point.y,
            12 * scale,
            4.5 * scale,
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

/** Mountains as a ridge line with repeated peak stamps and hatch shading. */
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
    out.push(
      `<g class="map-ridge" data-feature-index="${index}">` +
        `<path class="map-ridge-line" d="${pathData(points)}" stroke-width="${(0.7 + importance * 0.9) * scale}" opacity="0.55"/>` +
        `<path class="map-ridge-hatch" d="${pathData(offsetPath(points, 3.2 * scale))}" stroke-width="${(0.45 * scale).toFixed(2)}" opacity="0.18" stroke-dasharray="4 4"/>` +
        `<path class="map-ridge-hatch" d="${pathData(offsetPath(points, -3.2 * scale))}" stroke-width="${(0.45 * scale).toFixed(2)}" opacity="0.18" stroke-dasharray="4 4"/>`,
    );
    const peaks = samplePath(points, Math.max(36, 40 * scale), 30);
    if (peaks.length) {
      out.push('<g class="map-peaks" opacity="0.65">');
      peaks.forEach((sample, peakIndex) => {
        const height = (21 + importance * 11 + (peakIndex % 3) * 1.6) * scale;
        const width = height * 1.25;
        const offset = -3.2 * scale;
        const normalX = -Math.sin(sample.angle);
        const normalY = Math.cos(sample.angle);
        out.push(
          symbols.use(
            'peak',
            sample.point.x + normalX * offset,
            sample.point.y + normalY * offset,
            width,
            height,
            0,
            0.5,
            1,
            peakIndex % 2 === 1,
          ),
        );
      });
      out.push('</g>');
    }
    out.push('</g>');
  }
  return out.join('');
}
