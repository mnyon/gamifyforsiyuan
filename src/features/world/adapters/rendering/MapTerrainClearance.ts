/** Reserve page markers, text and linework when placing terrain illustrations. */
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import { PointGrid } from '../../domain/SpatialHash.js';
import { rectsOverlap, type WorldPoint, type WorldRect } from '../../domain/SpatialPrimitives.js';

function linePoints(data: MapDrawing, step: number): WorldPoint[] {
  const points: WorldPoint[] = [];
  for (const line of [...data.road.map((road) => road.points), ...data.river, ...data.contour]) {
    for (const [index, point] of line.entries()) {
      const x = point.x * data.width;
      const y = point.y * data.height;
      points.push({ x, y });
      if (index === 0) continue;
      const previous = line[index - 1];
      const dx = previous.x * data.width - x;
      const dy = previous.y * data.height - y;
      const sections = Math.ceil(Math.hypot(dx, dy) / step);
      for (let part = 1; part < sections; part++) {
        points.push({ x: x + (dx * part) / sections, y: y + (dy * part) / sections });
      }
    }
  }
  return points;
}

export function createTerrainClearance(
  data: MapDrawing,
  scale: number,
): (bounds: WorldRect) => boolean {
  const lines = new PointGrid(linePoints(data, 4 * scale), 10 * scale);
  const labels = data.label.map(({ extents }) => ({
    minx: extents.minx * data.width,
    miny: extents.miny * data.height,
    maxx: extents.maxx * data.width,
    maxy: extents.maxy * data.height,
  }));
  const markers = new PointGrid(
    [...data.city, ...data.town, ...data.site].map(({ x, y }) => ({
      x: x * data.width,
      y: y * data.height,
    })),
    10 * scale,
  );
  const markerClearance = 5 * scale;
  return (bounds) =>
    lines.count(bounds) === 0 &&
    !labels.some((label) => rectsOverlap(bounds, label)) &&
    markers.count({
      minx: bounds.minx - markerClearance,
      miny: bounds.miny - markerClearance,
      maxx: bounds.maxx + markerClearance,
      maxy: bounds.maxy + markerClearance,
    }) === 0;
}
