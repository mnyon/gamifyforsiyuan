/**
 * Pure pixel-background model for code-driven story scenes. A background is
 * one full-canvas palette-indexed matrix; compiling groups pixel runs by
 * colour into SVG path data so presentation stays a handful of nodes.
 */
import { pixelGlyphRole, pixelIdPattern, type PixelPalette } from './PixelCharacter.js';

export interface PixelBackground {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly palette: PixelPalette;
  readonly rows: readonly string[];
}

export interface CompiledPixelBackground {
  readonly background: string;
  readonly width: number;
  readonly height: number;
  /** One entry per used colour; `path` draws every run of that colour. */
  readonly fills: readonly { readonly fill: string; readonly path: string }[];
}

const hexColour = /^#[0-9a-f]{6}$/i;

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function validatePixelBackground(background: PixelBackground): void {
  const { id } = background;
  require(pixelIdPattern.test(id), `背景编号「${id}」只能用小写英文字母、数字和连字符`);
  require(background.name.trim().length > 0, `背景「${id}」缺少名称`);
  require(Number.isInteger(background.width) &&
    background.width > 0, `背景「${id}」宽度应为正整数`);
  require(Number.isInteger(background.height) &&
    background.height > 0, `背景「${id}」高度应为正整数`);
  require(background.rows.length ===
    background.height, `背景「${id}」矩阵应有 ${background.height} 行`);
  background.rows.forEach((row, y) => {
    require(row.length === background.width, `背景「${id}」第 ${y} 行宽度应为 ${background.width}`);
    for (const glyph of row) {
      if (glyph === '.') continue;
      const role = pixelGlyphRole(glyph);
      require(role, `背景「${id}」包含未知字符「${glyph}」`);
      const fill = role && background.palette[role];
      require(fill && hexColour.test(fill), `背景「${id}」缺少字符「${glyph}」的色位`);
    }
  });
}

export function compilePixelBackground(background: PixelBackground): CompiledPixelBackground {
  const paths = new Map<string, string[]>();
  background.rows.forEach((row, y) => {
    let cursor = 0;
    while (cursor < row.length) {
      const glyph = row[cursor];
      if (glyph === '.') {
        cursor++;
        continue;
      }
      let end = cursor + 1;
      while (end < row.length && row[end] === glyph) end++;
      const role = pixelGlyphRole(glyph);
      const fill = role && background.palette[role];
      if (!fill) throw new Error(`背景「${background.id}」缺少字符「${glyph}」的色位`);
      const segments = paths.get(fill) ?? [];
      segments.push(`M${cursor} ${y}h${end - cursor}v1h${cursor - end}z`);
      paths.set(fill, segments);
      cursor = end;
    }
  });
  return {
    background: background.id,
    width: background.width,
    height: background.height,
    fills: [...paths].map(([fill, segments]) => ({ fill, path: segments.join('') })),
  };
}
