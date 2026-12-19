/**
 * Compiles palette-indexed character parts into flat pixel runs.
 * The result is host-neutral: presentation code turns runs into SVG, and
 * tests can inspect layers, selected expression parts and colours directly.
 */
import {
  pixelGlyphRole,
  type PixelCharacter,
  type PixelPalette,
  type PixelPose,
} from './PixelCharacter.js';

export interface PixelRun {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly fill: string;
}

export interface CompiledPixelLayer {
  readonly slot: string;
  readonly part: string;
  readonly motion: 'static' | 'breath';
  readonly runs: readonly PixelRun[];
  readonly blink?: readonly PixelRun[];
  readonly blinkPart?: string;
}

export interface CompiledPixelArt {
  readonly character: string;
  readonly view: 'portrait' | 'avatar';
  readonly pose?: string;
  readonly expression?: string;
  readonly width: number;
  readonly height: number;
  readonly layers: readonly CompiledPixelLayer[];
}

function mergedPalette(character: PixelCharacter, overrides: PixelPalette): PixelPalette {
  return { ...character.palette, ...overrides };
}

function compileRows(
  character: PixelCharacter,
  partId: string,
  offsetX: number,
  offsetY: number,
  palette: PixelPalette,
): PixelRun[] {
  const rows = character.parts[partId];
  if (!rows) throw new Error(`找不到像素部件「${partId}」`);
  const runs: PixelRun[] = [];
  rows.forEach((row, rowIndex) => {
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
      const fill = role && palette[role];
      if (!fill) throw new Error(`${character.id}.${partId} 缺少字符「${glyph}」的色位`);
      runs.push({ x: offsetX + cursor, y: offsetY + rowIndex, width: end - cursor, fill });
      cursor = end;
    }
  });
  return runs;
}

export function compilePixelPortrait(
  character: PixelCharacter,
  poseId: string,
  expressionId: string,
  paletteOverrides: PixelPalette = {},
): CompiledPixelArt {
  const pose: PixelPose | undefined = character.poses[poseId];
  if (!pose) throw new Error(`角色「${character.id}」没有姿势「${poseId}」`);
  const expression = character.expressions[expressionId];
  if (!expression) throw new Error(`角色「${character.id}」没有表情「${expressionId}」`);
  const palette = mergedPalette(character, paletteOverrides);
  const layers: CompiledPixelLayer[] = pose.layers.map((layer) => {
    const part = expression.overrides[layer.slot] ?? layer.part;
    const runs = compileRows(character, part, layer.x, layer.y, palette);
    const blink =
      expression.blink?.slot === layer.slot
        ? compileRows(character, expression.blink.part, layer.x, layer.y, palette)
        : undefined;
    return {
      slot: layer.slot,
      part,
      motion: layer.motion ?? 'breath',
      runs,
      ...(blink ? { blink, blinkPart: expression.blink?.part } : {}),
    };
  });
  return {
    character: character.id,
    view: 'portrait',
    pose: poseId,
    expression: expressionId,
    width: pose.width,
    height: pose.height,
    layers,
  };
}

export function compilePixelAvatar(
  character: PixelCharacter,
  paletteOverrides: PixelPalette = {},
): CompiledPixelArt {
  const palette = mergedPalette(character, paletteOverrides);
  const { width, height, layers } = character.avatar;
  return {
    character: character.id,
    view: 'avatar',
    width,
    height,
    layers: layers.map((layer) => ({
      slot: layer.slot,
      part: layer.part,
      motion: 'static',
      runs: compileRows(character, layer.part, layer.x, layer.y, palette),
    })),
  };
}
