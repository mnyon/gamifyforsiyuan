/**
 * Pure pixel-character model for code-driven story portraits.
 * Parts are palette-indexed character grids; poses place parts on a canvas and
 * expressions swap named slots. No DOM or host APIs live here.
 */

// Each glyph names a semantic material role rather than a concrete colour, so
// the same part can be recoloured by swapping a character's palette.
const basePixelGlyphs = {
  '#': 'outline',
  h: 'hair',
  H: 'hairLight',
  x: 'hairShade',
  s: 'skin',
  S: 'skinLight',
  d: 'skinShade',
  b: 'blush',
  c: 'cloth',
  C: 'clothLight',
  v: 'clothShade',
  t: 'secondCloth',
  T: 'secondClothLight',
  y: 'secondClothShade',
  a: 'accent',
  A: 'accentLight',
  z: 'accentShade',
  l: 'leather',
  L: 'leatherLight',
  q: 'leatherShade',
  m: 'metal',
  M: 'metalLight',
  n: 'metalShade',
  w: 'eyeWhite',
  e: 'eye',
  E: 'eyeLight',
} as const;

type ToneRole = `tone${string}`;
const glyphCandidates =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!$%&()*+,-/:;<=>?@[]^_{|}~';
const usedGlyphs = new Set(Object.keys(basePixelGlyphs));

/** Extra colour-ramp glyphs used by hi-bit drafts alongside the semantic material glyphs. */
export const pixelToneGlyphs: readonly { readonly glyph: string; readonly role: ToneRole }[] = [
  ...glyphCandidates,
]
  .filter((glyph) => !usedGlyphs.has(glyph))
  .map((glyph, index) => ({ glyph, role: `tone${String(index).padStart(2, '0')}` as const }));

const toneGlyphs = Object.fromEntries(
  pixelToneGlyphs.map(({ glyph, role }) => [glyph, role]),
) as Readonly<Record<string, ToneRole>>;

export const pixelGlyphs = { ...basePixelGlyphs, ...toneGlyphs } as typeof basePixelGlyphs &
  Readonly<Record<string, ToneRole>>;

export type PixelGlyph = keyof typeof basePixelGlyphs | string;
export type PixelPaletteRole = (typeof basePixelGlyphs)[keyof typeof basePixelGlyphs] | ToneRole;
export type PixelPalette = Readonly<Partial<Record<PixelPaletteRole, string>>>;
export type PixelMotion = 'static' | 'breath';

export interface PixelLayerPlacement {
  readonly slot: string;
  readonly part: string;
  readonly x: number;
  readonly y: number;
  readonly motion?: PixelMotion;
}

export interface PixelPose {
  readonly width: number;
  readonly height: number;
  readonly layers: readonly PixelLayerPlacement[];
}

export interface PixelBlink {
  readonly slot: string;
  readonly part: string;
}

export interface PixelExpression {
  readonly overrides: Readonly<Record<string, string>>;
  readonly blink?: PixelBlink;
}

export interface PixelAvatar {
  readonly width: number;
  readonly height: number;
  readonly layers: readonly PixelLayerPlacement[];
}

export interface PixelCharacter {
  readonly id: string;
  readonly name: string;
  readonly palette: PixelPalette;
  readonly parts: Readonly<Record<string, readonly string[]>>;
  readonly poses: Readonly<Record<string, PixelPose>>;
  readonly expressions: Readonly<Record<string, PixelExpression>>;
  readonly avatar: PixelAvatar;
}

export const pixelIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hexColour = /^#[0-9a-f]{6}$/i;

export function pixelGlyphRole(glyph: string): PixelPaletteRole | undefined {
  return (pixelGlyphs as Readonly<Record<string, PixelPaletteRole>>)[glyph];
}

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function validatePart(character: PixelCharacter, id: string, rows: readonly string[]): void {
  const path = `${character.id}.parts.${id}`;
  require(Array.isArray(rows) && rows.length > 0, `${path} 需要至少一行像素`);
  const width = rows[0]?.length ?? 0;
  require(width > 0, `${path} 不能为空`);
  rows.forEach((row, y) => {
    require(row.length === width, `${path}[${y}] 宽度应为 ${width}`);
    for (const glyph of row) {
      if (glyph === '.') continue;
      const role = pixelGlyphRole(glyph);
      require(role, `${path}[${y}] 使用了未定义的字符「${glyph}」`);
      require(character.palette[role], `${path}[${y}] 缺少色位 ${role}`);
    }
  });
}

function validateLayers(
  character: PixelCharacter,
  owner: string,
  width: number,
  height: number,
  layers: readonly PixelLayerPlacement[],
): ReadonlySet<string> {
  require(Number.isInteger(width) && width > 0, `${owner}.width 应为正整数`);
  require(Number.isInteger(height) && height > 0, `${owner}.height 应为正整数`);
  require(layers.length > 0, `${owner} 需要至少一个图层`);
  const slots = new Set<string>();
  for (const layer of layers) {
    const path = `${owner}.${layer.slot}`;
    require(pixelIdPattern.test(layer.slot), `${owner} 的图层槽位编号不合法`);
    require(!slots.has(layer.slot), `${owner} 的槽位「${layer.slot}」重复`);
    slots.add(layer.slot);
    const rows = character.parts[layer.part];
    require(rows, `${path} 引用了不存在的部件「${layer.part}」`);
    require(Number.isInteger(layer.x) &&
      Number.isInteger(layer.y) &&
      layer.x >= 0 &&
      layer.y >= 0, `${path} 的偏移应为非负整数`);
    require(layer.x + rows[0].length <= width &&
      layer.y + rows.length <= height, `${path} 超出了画布`);
    require(layer.motion === undefined ||
      layer.motion === 'static' ||
      layer.motion === 'breath', `${path}.motion 应为 static 或 breath`);
  }
  return slots;
}

/** Validate authored character data and throw a readable path on the first problem. */
export function validatePixelCharacter(character: PixelCharacter): void {
  require(pixelIdPattern.test(character.id), `角色编号不合法：${character.id}`);
  require(character.name.trim().length > 0, `${character.id}.name 不能为空`);
  for (const [role, colour] of Object.entries(character.palette))
    require(hexColour.test(colour ?? ''), `${character.id}.palette.${role} 应为 #rrggbb 色值`);
  for (const [id, rows] of Object.entries(character.parts)) validatePart(character, id, rows);
  const poseSlots = Object.entries(character.poses).map(([id, pose]) => {
    const owner = `${character.id}.poses.${id}`;
    return [id, validateLayers(character, owner, pose.width, pose.height, pose.layers)] as const;
  });
  require(poseSlots.length > 0, `${character.id} 需要至少一个姿势`);
  require(Object.keys(character.expressions).length > 0, `${character.id} 需要至少一个表情`);
  for (const [id, expression] of Object.entries(character.expressions)) {
    const owner = `${character.id}.expressions.${id}`;
    for (const [slot, part] of Object.entries(expression.overrides)) {
      require(character.parts[part], `${owner} 引用了不存在的部件「${part}」`);
      for (const [poseId, slots] of poseSlots)
        require(slots.has(slot), `${owner} 覆盖了姿势「${poseId}」没有的槽位「${slot}」`);
    }
    if (expression.blink) {
      require(character.parts[expression.blink.part], `${owner}.blink 引用了不存在的部件`);
      for (const [poseId, slots] of poseSlots)
        require(slots.has(
          expression.blink.slot,
        ), `${owner}.blink 指向了姿势「${poseId}」没有的槽位`);
    }
  }
  const avatar = `${character.id}.avatar`;
  validateLayers(
    character,
    avatar,
    character.avatar.width,
    character.avatar.height,
    character.avatar.layers,
  );
}
