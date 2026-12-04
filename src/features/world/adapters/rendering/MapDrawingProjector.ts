import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { WorldMap } from '../../application/map/WorldMap.js';
import { cullOverlappingLabels } from '../../application/labels/MapLabel.js';
import type { MapDrawing, MapDrawingOptions } from '../../application/rendering/MapDrawing.js';
import type { MapDrawingProjector } from '../../application/rendering/MapDrawingRepository.js';

/**
 * Projects the aggregate into normalised primitive arrays. Keeping this in
 * the adapter layer means the application never depends on SVG/JSON shape.
 */
export class DefaultMapDrawingProjector implements MapDrawingProjector {
  project(map: WorldMap, options: MapDrawingOptions = {}): MapDrawing {
    const drawScale = options.drawScale ?? 1;
    const normalize = (points: readonly WorldPoint[]): WorldPoint[] =>
      points.map((p) => map.extents.normalized(p));

    const contour = options.contours === false ? [] : map.contours.map(normalize);
    const river = options.rivers === false ? [] : map.rivers.map(normalize);
    const slope =
      options.slopes === false
        ? []
        : map.slopePolygons.map((s) => ({
            points: normalize(s.points),
            value: s.value,
          }));
    const territory =
      options.borders === false ? [] : (map.territory?.borders ?? []).map(normalize);

    const markerScale = Math.max(0.45, Math.min(1.5, map.imgWidth / 1920));
    const city =
      options.cities === false
        ? []
        : map.cities.map((c) => ({
            x: map.extents.normalized(c.position).x,
            y: map.extents.normalized(c.position).y,
            r: 10 * markerScale,
          }));
    const town =
      options.towns === false
        ? []
        : map.towns.map((t) => ({
            x: map.extents.normalized(t.position).x,
            y: map.extents.normalized(t.position).y,
            r: 5 * markerScale,
          }));

    let labels = options.labels === false ? [] : [...map.labels];
    if (options.areaLabels === false) {
      labels = labels.filter((l) => l.kind !== 'area');
    }

    // Keep text boxes inside the canvas even when every candidate was
    // rejected because the marker sits on the border.
    labels = labels.map((label) => {
      const box = label.extents;
      const marginX = (label.fontsize / map.imgWidth) * 2.0;
      const marginY = (label.fontsize / map.imgHeight) * 2.2;
      let dx = 0;
      let dy = 0;
      if (box.minx < marginX) dx = marginX - box.minx;
      else if (box.maxx > 1 - marginX) dx = 1 - marginX - box.maxx;
      if (box.miny < marginY) dy = marginY - box.miny;
      else if (box.maxy > 1 - marginY) dy = 1 - marginY - box.maxy;
      if (dx === 0 && dy === 0) return label;
      return {
        ...label,
        position: { x: label.position.x + dx, y: label.position.y + dy },
        extents: {
          minx: box.minx + dx,
          miny: box.miny + dy,
          maxx: box.maxx + dx,
          maxy: box.maxy + dy,
        },
      };
    });
    // Clamping can push two edge labels into each other; cull again.
    labels = cullOverlappingLabels(labels);

    return {
      width: map.imgWidth,
      height: map.imgHeight,
      drawScale,
      contour,
      river,
      slope,
      city,
      town,
      territory,
      label: labels,
    };
  }
}
