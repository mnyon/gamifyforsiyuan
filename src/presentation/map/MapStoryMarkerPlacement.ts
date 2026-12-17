import { rectsOverlap, type WorldRect } from '../../features/world/domain/SpatialPrimitives.js';

export interface MapStoryMarkerBounds {
  pageId: string;
  x: number;
  y: number;
  width: number;
}

export const MAP_STORY_MARKER_HEIGHT = 32;
const ROW_SPACING = MAP_STORY_MARKER_HEIGHT + 2;

/** Choose one position in map coordinates so zooming keeps each invitation by its note. */
export function createMapStoryMarkerPlacer(svg: SVGSVGElement) {
  const mapWidth = Number(svg.getAttribute('width')) || 640;
  const mapHeight = Number(svg.getAttribute('height')) || 400;
  const placed: MapStoryMarkerBounds[] = [];
  const protectedInk = Array.from(
    svg.querySelectorAll<SVGGraphicsElement>(
      '.map-label, .map-hit:not(.map-site) > circle:first-of-type',
    ),
    (node) => {
      const { x, y, width, height } = node.getBBox();
      return box(x - 2, y - 2, width + 4, height + 4);
    },
  );

  return (
    anchor: SVGCircleElement,
    pageId: string,
    preferredWidth: number,
  ): MapStoryMarkerBounds => {
    const width = Math.min(preferredWidth, mapWidth);
    const anchorX = Number(anchor.getAttribute('cx'));
    const anchorY = Number(anchor.getAttribute('cy'));
    const gap = Number(anchor.getAttribute('r')) + 3;
    const right = Math.min(mapWidth - width, anchorX + gap);
    const left = Math.max(0, anchorX - width - gap);
    const sides = anchorX + gap + width > mapWidth ? [left, right] : [right, left];
    const top = Math.max(0, Math.min(mapHeight - ROW_SPACING, anchorY - 30));
    const sharedAnchor = placed.some((marker) => marker.pageId === pageId);
    const rows = sharedAnchor ? [1, -1, 2, -2, 0, 3, -3] : [0, 1, -1, 2, -2, 3, -3];
    let best = { pageId, x: sides[0], y: top, width };
    let bestScore = Infinity;
    for (const row of rows) {
      const y = Math.max(0, Math.min(mapHeight - MAP_STORY_MARKER_HEIGHT, top + row * ROW_SPACING));
      for (const x of sides) {
        const bounds = box(x, y, width, MAP_STORY_MARKER_HEIGHT);
        const markerClashes = placed.filter((marker) =>
          rectsOverlap(bounds, box(marker.x, marker.y, marker.width, MAP_STORY_MARKER_HEIGHT)),
        ).length;
        const inkClashes = protectedInk.filter((ink) => rectsOverlap(bounds, ink)).length;
        const score = markerClashes * (protectedInk.length + 1) + inkClashes;
        if (score >= bestScore) continue;
        bestScore = score;
        best = { pageId, x, y, width };
        if (score === 0) break;
      }
      if (bestScore === 0) break;
    }
    placed.push(best);
    return best;
  };
}

function box(x: number, y: number, width: number, height: number): WorldRect {
  return { minx: x, miny: y, maxx: x + width, maxy: y + height };
}
