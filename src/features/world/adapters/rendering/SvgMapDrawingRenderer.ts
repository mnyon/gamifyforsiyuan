import type { WorldPoint } from '../../domain/SpatialPrimitives.js';
import type { MapDrawing } from '../../application/rendering/MapDrawing.js';
import type { SvgMapRenderer } from '../../application/rendering/MapDrawingRepository.js';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function path(points: readonly WorldPoint[], width: number, height: number): string {
  if (points.length === 0) return '';
  const coords = points.map((p) => `${(p.x * width).toFixed(2)},${(p.y * height).toFixed(2)}`);
  return `M${coords.join('L')}`;
}

/**
 * Monochrome SVG in the spirit of the original PyCairo renderer: flat
 * black line work on white, with light polygon shading for slopes.
 */
export function renderMapSvg(data: MapDrawing): string {
  const { width, height } = data;
  const scale = data.drawScale;
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  out.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  out.push('<g stroke-linecap="round" stroke-linejoin="round">');

  // Slope shading first, underneath the line work.
  if (data.slope.length > 0) {
    out.push(`<g stroke="none">`);
    for (const slope of data.slope) {
      const opacity = (0.03 * slope.value).toFixed(3);
      out.push(`<path d="${path(slope.points, width, height)}" fill="rgba(0,0,0,${opacity})"/>`);
    }
    out.push('</g>');
  }

  if (data.contour.length > 0) {
    out.push(`<g fill="none" stroke="#000000" stroke-width="${(1 * scale).toFixed(2)}">`);
    for (const line of data.contour) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  if (data.river.length > 0) {
    out.push(`<g fill="none" stroke="#000000" stroke-width="${(2 * scale).toFixed(2)}">`);
    for (const line of data.river) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  if (data.territory.length > 0) {
    out.push(
      `<g fill="none" stroke="#000000" stroke-width="${(1 * scale).toFixed(2)}" stroke-dasharray="4 3">`,
    );
    for (const line of data.territory) {
      out.push(`<path d="${path(line, width, height)}"/>`);
    }
    out.push('</g>');
  }

  if (data.town.length > 0) {
    out.push(`<g fill="none" stroke="#000000" stroke-width="${(1.2 * scale).toFixed(2)}">`);
    for (const town of data.town) {
      out.push(
        `<circle cx="${(town.x * width).toFixed(2)}" cy="${(town.y * height).toFixed(2)}" r="${(town.r * scale).toFixed(2)}"/>`,
      );
    }
    out.push('</g>');
  }

  if (data.city.length > 0) {
    out.push(`<g fill="none" stroke="#000000" stroke-width="${(2 * scale).toFixed(2)}">`);
    for (const city of data.city) {
      out.push(
        `<circle cx="${(city.x * width).toFixed(2)}" cy="${(city.y * height).toFixed(2)}" r="${(city.r * scale).toFixed(2)}"/>`,
      );
    }
    out.push('</g>');
  }

  if (data.label.length > 0) {
    out.push(`<g fill="#000000" font-family="Times New Roman, serif" text-anchor="middle">`);
    for (const label of data.label) {
      // Anchor on the measured text box, not the raw anchor point: glyph
      // bearings make the box asymmetric, and using `position` can push the
      // rendered glyphs past the canvas even when `extents` is clamped.
      const box = label.extents;
      const x = (((box.minx + box.maxx) / 2) * width).toFixed(2);
      const fontSize = label.fontsize * scale;
      // `<text>` positions the alphabetic baseline; offset by roughly the
      // cap height so the stored box centre is honoured by SVG renderers
      // that do not implement dominant-baseline.
      const y = (((box.miny + box.maxy) / 2) * height + fontSize * 0.35).toFixed(2);
      out.push(
        `<text x="${x}" y="${y}" font-size="${fontSize.toFixed(1)}">${escapeXml(label.text)}</text>`,
      );
    }
    out.push('</g>');
  }

  out.push('</g>');
  out.push('</svg>');
  return out.join('\n');
}

export class SvgMapDrawingRenderer implements SvgMapRenderer {
  render(data: MapDrawing): string {
    return renderMapSvg(data);
  }
}
