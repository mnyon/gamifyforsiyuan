import type { MapLabel } from '../../application/labels/MapLabel.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { MapTheme } from '../../application/rendering/MapTheme.js';

/** Connect a displaced settlement name to its marker without crossing the text. */
export function renderLabelLeader(
  data: MapDrawing,
  label: MapLabel,
  theme: MapTheme,
  className: string,
): string {
  if (!label.anchor) return '';
  const { width, height } = data;
  const { minx, miny, maxx, maxy } = label.extents;
  const anchor = { x: label.anchor.x * width, y: label.anchor.y * height };
  const closestX = Math.max(minx, Math.min(maxx, label.anchor.x)) * width;
  const closestY = Math.max(miny, Math.min(maxy, label.anchor.y)) * height;
  const dx = closestX - anchor.x;
  const dy = closestY - anchor.y;
  const distance = Math.hypot(dx, dy);
  const scale = Math.max(0.72, Math.min(2.5, width / 640));
  if (distance < 13 * scale) return '';
  const start = (5 * scale) / distance;
  return `<path class="map-label-leader ${className}" d="M${(anchor.x + dx * start).toFixed(2)},${(anchor.y + dy * start).toFixed(2)}L${closestX.toFixed(2)},${closestY.toFixed(2)}" fill="none" stroke="${theme.ink}" stroke-width="${(0.65 * scale).toFixed(2)}" opacity="0.55" pointer-events="none"/>`;
}
