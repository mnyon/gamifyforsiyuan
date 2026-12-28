/** Draw boundaries, trails and trunk roads with distinct ink patterns. */
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { MapTheme } from '../../application/rendering/MapTheme.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

const MAP_NETWORK_DASHES = {
  trail: '2 2',
  hierarchy: '1 3',
  region: '6 2 1 2',
  territory: '3 3',
};

const boundaryStyle = {
  territory: { width: 0.85, opacity: 0.38 },
  region: { width: 1.35, opacity: 0.65 },
};

type BoundaryKind = keyof typeof boundaryStyle;
type RoadKind = 'main' | 'trail' | 'hierarchy';

function boundaryInk(kind: BoundaryKind, scale: number): string {
  const { width, opacity } = boundaryStyle[kind];
  return `stroke-width="${(width * scale).toFixed(2)}" stroke-dasharray="${MAP_NETWORK_DASHES[kind]}" opacity="${opacity}"`;
}

function roadWidth(kind: RoadKind, weight: number, scale: number): number {
  return ((kind === 'main' ? 1.55 : 0.6) + Math.max(0, Math.min(1, weight)) * 0.9) * scale;
}

function minorRoadInk(kind: Exclude<RoadKind, 'main'>, width: number): string {
  return `stroke-width="${width.toFixed(2)}" stroke-dasharray="${MAP_NETWORK_DASHES[kind]}" stroke-opacity="0.68"`;
}

function trunkCasing(width: number, scale: number): string {
  return (width + 1.6 * scale).toFixed(2);
}

export function renderNetworkLegend(
  kind: BoundaryKind | RoadKind,
  x: number,
  y: number,
  scale: number,
  theme: MapTheme,
): string {
  const d = `M${(x - 6 * scale).toFixed(2)} ${y}H${(x + 6 * scale).toFixed(2)}`;
  if (kind === 'region' || kind === 'territory')
    return `<path d="${d}" ${boundaryInk(kind, scale)}/>`;
  const width = roadWidth(kind, 0.65, scale);
  if (kind !== 'main') return `<path d="${d}" ${minorRoadInk(kind, width)}/>`;
  return `<path d="${d}" stroke="${theme.background}" stroke-width="${trunkCasing(width, scale)}"/><path d="${d}" stroke-width="${width.toFixed(2)}"/>`;
}

export function roadKind(road: MapDrawing['road'][number]): RoadKind {
  if (road.hierarchy) return 'hierarchy';
  return road.direct && road.weight >= 0.3 ? 'main' : 'trail';
}

export function renderBoundaries(
  data: MapDrawing,
  theme: MapTheme,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const { drawScale } = data;
  const layer = (kind: BoundaryKind): string => {
    const lines = data[kind];
    if (!lines.length) return '';
    return `<g class="map-${kind}" fill="none" stroke="${theme.ink}" ${boundaryInk(kind, drawScale)}>${lines.map((line) => `<path d="${path(line)}"/>`).join('')}</g>`;
  };
  return layer('territory') + layer('region');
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
    const width = roadWidth(kind, road.weight, data.drawScale);
    const d = path(road.points);
    if (kind === 'main') {
      casing.push(`<path d="${d}" stroke-width="${trunkCasing(width, data.drawScale)}"/>`);
      trunk.push(
        `<path class="map-road map-road-main" d="${d}" stroke-width="${width.toFixed(2)}"/>`,
      );
      continue;
    }
    minor.push(
      `<path class="map-road map-road-${kind}${road.regional ? ' map-regional-road' : ''}" d="${d}" ${minorRoadInk(kind, width)}/>`,
    );
  }
  if (!minor.length && !trunk.length) return '';
  // Lay all casings down first so intersecting trunk roads keep their ink.
  return `<g fill="none" stroke="${theme.ink}">${minor.join('')}<g stroke="${theme.background}">${casing.join('')}</g>${trunk.join('')}</g>`;
}
