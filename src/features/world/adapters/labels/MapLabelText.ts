import {
  MAP_AREA_LABEL_TRACKING,
  MAP_LABEL_LINE_HEIGHT,
  type FontMetrics,
  type MapLabelKind,
} from '../../application/labels/MapLabel.js';

const WIDTH_FRACTION: Record<MapLabelKind, number> = { city: 0.23, area: 0.25, town: 0.18 };
const PADDING = 5;
const ELLIPSIS = '…';
const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

function fitEdge(
  characters: readonly string[],
  measure: (text: string) => number,
  limit: number,
  fromEnd = false,
): number {
  let count = 0;
  let boundary = 0;
  for (let length = 1; length <= characters.length; length++) {
    const edge = fromEnd ? characters.slice(-length) : characters.slice(0, length);
    if (measure(edge.join('').trim()) > limit) break;
    count = length;
    if (/\s/.test(fromEnd ? edge[0] : edge[length - 1])) boundary = length;
  }
  return boundary >= count * 0.7 ? boundary : count;
}

/** Measure the exact strings used by the SVG, including region-name tracking. */
export function layoutMapLabelText(
  text: string,
  kind: MapLabelKind,
  font: FontMetrics,
  pixelScale: number,
  imageWidth: number,
): { lines: string[]; width: number; height: number } {
  const tracking = kind === 'area' ? MAP_AREA_LABEL_TRACKING : 0;
  const measure = (line: string): number =>
    font.layout(line).width * pixelScale + Array.from(line).length * tracking;
  const limit = Math.max(measure(ELLIPSIS), imageWidth * WIDTH_FRACTION[kind] - PADDING);
  const lines = [text];
  if (measure(text) > limit) {
    const characters = segmenter
      ? Array.from(segmenter.segment(text), ({ segment }) => segment)
      : Array.from(text);
    const count = fitEdge(characters, measure, limit);
    const tail = characters.slice(count).join('').trimStart();
    if (count && measure(tail) <= limit) {
      lines.splice(0, 1, characters.slice(0, count).join('').trimEnd(), tail);
    } else {
      const suffixLength = fitEdge(characters, measure, limit - measure(ELLIPSIS), true);
      const suffix = suffixLength ? characters.slice(-suffixLength).join('').trimStart() : '';
      const prefix = characters.slice(0, count).join('').trimEnd();
      lines.splice(0, 1, ...(prefix ? [prefix, ELLIPSIS + suffix] : [ELLIPSIS + suffix]));
    }
  }

  return {
    lines,
    width: Math.max(...lines.map(measure)) + PADDING,
    height:
      (font.layout(text).height + (lines.length - 1) * font.size * MAP_LABEL_LINE_HEIGHT) *
        pixelScale +
      PADDING,
  };
}
