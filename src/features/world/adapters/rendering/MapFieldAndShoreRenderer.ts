/** Render field parcels and water-side strokes in single-ink SVG. */
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import { rectsOverlap, type WorldRect } from '../../domain/SpatialPrimitives.js';

const FIELD_OUTLINE = 'M-8,-3.7L-0.8,-4.3L-1,3.7L-7.3,3.4Z M0.8,-4.2L7.2,-3.2L8,2.6L0.7,3.7Z';
const FURROWS =
  'M-7.8,-1.7L-0.9,-2.3 M-7.6,0.2L-0.9,-0.3 M-7.5,2.1L-1,1.7 M2.8,-3.9L2.8,3.4 M5,-3.6L5.4,3';

export function renderFarmLayer(
  data: MapDrawing,
  scale: number,
  isClear: (bounds: WorldRect) => boolean,
): { svg: string; occupied: WorldRect[] } {
  const fields: string[] = [];
  const occupied: WorldRect[] = [];
  for (const mark of data.texture) {
    if (mark.kind !== 'farm') continue;
    const x = mark.x * data.width;
    const y = mark.y * data.height;
    const size = scale * (0.83 + mark.strength * 0.23);
    const radians = (mark.angle * Math.PI) / 180;
    const horizontal = Math.abs(Math.cos(radians));
    const vertical = Math.abs(Math.sin(radians));
    const halfWidth = (8 * horizontal + 4.3 * vertical) * size + 2 * scale;
    const halfHeight = (8 * vertical + 4.3 * horizontal) * size + 2 * scale;
    const bounds = {
      minx: x - halfWidth,
      miny: y - halfHeight,
      maxx: x + halfWidth,
      maxy: y + halfHeight,
    };
    if (!isClear(bounds) || occupied.some((field) => rectsOverlap(field, bounds))) continue;
    occupied.push(bounds);
    fields.push(
      `<g class="map-field" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${mark.angle.toFixed(2)}) scale(${size.toFixed(3)})">` +
        `<path d="${FIELD_OUTLINE}" stroke-width="0.84"/><path class="map-field-furrows" d="${FURROWS}" stroke-width="0.63" stroke-opacity="0.78"/></g>`,
    );
  }
  return {
    svg: fields.length ? `<g class="map-farm-texture" opacity="0.59">${fields.join('')}</g>` : '',
    occupied,
  };
}

export function renderShoreLayer(data: MapDrawing, scale: number): string {
  const waves: string[] = [];
  for (const mark of data.texture) {
    if (mark.kind !== 'water') continue;
    for (const [index, stroke] of mark.strokes.entries()) {
      const points = stroke.map(
        (point) => `${(point.x * data.width).toFixed(2)},${(point.y * data.height).toFixed(2)}`,
      );
      if (points.length !== 3) continue;
      const opacity = (index === 0 ? 0.36 : 0.24) + mark.strength * 0.13;
      waves.push(
        `<path${index > 0 ? ' class="map-shore-echo"' : ''} d="M${points[0]}Q${points[1]} ${points[2]}" stroke-opacity="${opacity.toFixed(2)}"/>`,
      );
    }
  }
  return waves.length
    ? `<g class="map-shore-waves" stroke-width="${(0.96 * scale).toFixed(2)}">${waves.join('')}</g>`
    : '';
}
