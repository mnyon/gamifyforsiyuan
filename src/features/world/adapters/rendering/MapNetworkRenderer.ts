/** Draw boundaries, trails and trunk roads with distinct ink patterns. */
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { MapTheme } from '../../application/rendering/MapTheme.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

export const MAP_NETWORK_DASHES = {
  trail: '2 2',
  hierarchy: '1 3',
  region: '6 2 1 2',
  territory: '3 3',
};

export function roadKind(road: MapDrawing['road'][number]): 'main' | 'trail' | 'hierarchy' {
  if (road.hierarchy) return 'hierarchy';
  return road.direct && road.weight >= 0.3 ? 'main' : 'trail';
}

export function renderBoundaries(
  data: MapDrawing,
  theme: MapTheme,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const { drawScale } = data;
  const layer = (kind: 'territory' | 'region', width: number, opacity: number): string => {
    const lines = data[kind];
    if (!lines.length) return '';
    return `<g class="map-${kind}" fill="none" stroke="${theme.ink}" stroke-width="${(width * drawScale).toFixed(2)}" stroke-dasharray="${MAP_NETWORK_DASHES[kind]}" opacity="${opacity}">${lines.map((line) => `<path d="${path(line)}"/>`).join('')}</g>`;
  };
  return layer('territory', 0.85, 0.38) + layer('region', 1.35, 0.65);
}

export function renderRoads(
  data: MapDrawing,
  theme: MapTheme,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const minor: string[] = [];
  const casing: string[] = [];
  const trunk: string[] = [];
  for (const road of data.road) {
    const kind = roadKind(road);
    const weight = Math.max(0, Math.min(1, road.weight));
    const width = ((kind === 'main' ? 1.55 : 0.6) + weight * 0.9) * data.drawScale;
    const d = path(road.points);
    if (kind === 'main') {
      casing.push(`<path d="${d}" stroke-width="${(width + 1.6 * data.drawScale).toFixed(2)}"/>`);
      trunk.push(
        `<path class="map-road map-road-main" d="${d}" stroke-width="${width.toFixed(2)}"/>`,
      );
      continue;
    }
    minor.push(
      `<path class="map-road map-road-${kind}${road.regional ? ' map-regional-road' : ''}" d="${d}" stroke-width="${width.toFixed(2)}" stroke-dasharray="${MAP_NETWORK_DASHES[kind]}" stroke-opacity="0.68"/>`,
    );
  }
  if (!minor.length && !trunk.length) return '';
  // Lay all casings down first so intersecting trunk roads keep their ink.
  return `<g fill="none" stroke="${theme.ink}">${minor.join('')}<g stroke="${theme.background}">${casing.join('')}</g>${trunk.join('')}</g>`;
}
