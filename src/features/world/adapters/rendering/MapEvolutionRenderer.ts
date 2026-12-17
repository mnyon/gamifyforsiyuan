import type { WorldEvolution } from '../../application/snapshot/WorldEvolution.js';
import type { WorldPoint } from '../../domain/SpatialPrimitives.js';

const NEW_INK = '#35644d';
const OLD_INK = '#8a6b4e';

export function renderEvolutionImprint(
  evolution: WorldEvolution,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const outlines = [...evolution.previous.contour, ...evolution.previous.region]
    .map((line) => path(line))
    .join('');
  const roads = evolution.formerRoads.map((line) => path(line)).join('');
  const losses = evolution.regionLosses.map((line) => path(line) + 'Z').join('');
  return `<g class="map-evolution-imprint" pointer-events="none">
    <path d="${losses}" fill="${OLD_INK}" fill-opacity=".22"/>
    <path d="${outlines}" fill="none" stroke="${OLD_INK}" stroke-width="1.4" stroke-opacity=".47" stroke-dasharray="3 2"/>
    <path d="${roads}" fill="none" stroke="${OLD_INK}" stroke-width="1.2" stroke-opacity=".45"/>
  </g>`;
}

export function renderEvolutionRegions(
  evolution: WorldEvolution,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const gains = evolution.regionGains.map((outline) => path(outline) + 'Z').join('');
  return gains
    ? `<path class="map-evolution-region-gains" d="${gains}" fill="${NEW_INK}" fill-opacity=".18" pointer-events="none"/>`
    : '';
}

export function renderEvolutionFeatures(
  evolution: WorldEvolution,
  width: number,
  height: number,
  path: (points: readonly WorldPoint[]) => string,
): string {
  const roads = evolution.featuredRoads
    .map((line) => `<path class="map-evolution-road" d="${path(line)}"/>`)
    .join('');
  const circles = (points: WorldPoint[], type: string, radius: number) =>
    points
      .map(
        ({ x, y }) =>
          `<circle class="${type}" cx="${(x * width).toFixed(2)}" cy="${(y * height).toFixed(2)}" r="${radius}"/>`,
      )
      .join('');
  return `<g pointer-events="none" fill="none">
    <g class="map-evolution-imprint" stroke="${OLD_INK}" stroke-width="1.4" stroke-opacity=".7" stroke-dasharray="2 2">
      ${circles(evolution.formerSettlements, 'map-evolution-former-place', 6)}
    </g>
    <g stroke="${NEW_INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      ${roads}
    </g>
    <g stroke="${NEW_INK}" stroke-width="1.8">
      ${circles(evolution.featuredSettlements, 'map-evolution-place', 7)}
    </g>
  </g>`;
}
