/** Serializes converted raster drafts into the checked-in PixelCharacter module format. */
import fs from 'node:fs';
import path from 'node:path';
import { hex, type Rgb } from './art-quantize.js';

export interface ArtModuleOptions {
  readonly input: string;
  readonly out: string;
  readonly width: number;
  readonly height: number;
  readonly avatarSize: number;
  readonly name?: string;
}

export interface ConvertedDraft {
  readonly options: ArtModuleOptions;
  readonly palette: readonly Rgb[];
  readonly glyphs: readonly string[];
  readonly faceRect: readonly [number, number, number, number];
  readonly portrait: readonly string[];
  readonly faceParts: Readonly<Record<string, readonly string[]>>;
  readonly expressionIds: readonly string[];
  readonly avatar: readonly string[];
  readonly hasBlink: boolean;
}

export function writeModule(draft: ConvertedDraft): void {
  const { options, palette, glyphs, faceRect, portrait, faceParts, expressionIds, avatar } = draft;
  const paletteEntries = palette
    .map(
      (colour, index) =>
        `    ${JSON.stringify('tone' + String(index).padStart(2, '0'))}: '${hex(colour)}',`,
    )
    .join('\n');
  const formatRows = (list: readonly string[]) => list.map((row) => `      '${row}',`).join('\n');
  const declaredParts = [
    `    portrait: [\n${formatRows(portrait)}\n    ],`,
    ...Object.entries(faceParts).map(
      ([name, partRows]) => `    ${JSON.stringify(name)}: [\n${formatRows(partRows)}\n    ],`,
    ),
    `    avatar: [\n${formatRows(avatar)}\n    ],`,
  ].join('\n');
  const expressionEntries = expressionIds
    .map((id) => {
      const blink =
        draft.hasBlink && id !== 'smiling' ? ", blink: { slot: 'face', part: 'face-blink' }" : '';
      return `    ${JSON.stringify(id)}: { overrides: { face: 'face-${id}' }${blink} },`;
    })
    .join('\n');
  const [faceX, faceY] = faceRect;
  const moduleText = `/**
 * Generated from an exploration draft by tools/art-convert.ts.
 * Edit the palette roles and matrix glyphs directly; this file is the
 * production hi-bit portrait for the window regular.
 */
import type { PixelCharacter } from '../../domain/PixelCharacter.js';

export const cafeRegularV2: PixelCharacter = {
  id: 'cafe-regular',
  name: '少女',
  palette: {
${paletteEntries}
  },
  parts: {
${declaredParts}
  },
  poses: {
    bust: {
      width: ${options.width},
      height: ${options.height},
      layers: [
        { slot: 'portrait', part: 'portrait', x: 0, y: 0, motion: 'breath' },
        { slot: 'face', part: 'face-${expressionIds[0]}', x: ${faceX}, y: ${faceY}, motion: 'breath' },
      ],
    },
  },
  expressions: {
${expressionEntries}
  },
  avatar: {
    width: ${options.avatarSize},
    height: ${options.avatarSize},
    layers: [{ slot: 'avatar', part: 'avatar', x: 0, y: 0 }],
  },
};
`;
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, moduleText, 'utf8');
  const meta = {
    input: path.relative(path.resolve('.'), options.input).replaceAll('\\', '/'),
    width: options.width,
    height: options.height,
    colors: palette.length,
    glyphs: glyphs.slice(0, palette.length).join(''),
    palette: palette.map(hex),
    faceRect,
    expressions: expressionIds,
    hasBlink: draft.hasBlink,
    generatedAt: new Date().toISOString(),
  };
  const metaPath = path.resolve(
    '.local',
    'art-references',
    'conversions',
    path.basename(options.out) + '.meta.json',
  );
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}

export interface ConvertedBackground {
  readonly options: ArtModuleOptions;
  readonly palette: readonly Rgb[];
  readonly glyphs: readonly string[];
  readonly rows: readonly string[];
}

/** Serializes a full-canvas background draft into a checked-in PixelBackground module. */
export function writeBackgroundModule(draft: ConvertedBackground): void {
  const { options, palette, rows } = draft;
  const moduleName = path.basename(options.out, '.ts');
  const backgroundId = moduleName.replace(/([A-Z])/g, '-$1').toLowerCase();
  const paletteEntries = palette
    .map(
      (colour, index) =>
        `    ${JSON.stringify('tone' + String(index).padStart(2, '0'))}: '${hex(colour)}',`,
    )
    .join('\n');
  const formatRows = rows.map((row) => `    '${row}',`).join('\n');
  const moduleText = `/**
 * Generated from an exploration draft by tools/art-convert.ts --background.
 * Edit the palette roles and matrix glyphs directly; this file is the
 * production code background for the rainy-night cafe.
 */
import type { PixelBackground } from '../../domain/PixelBackground.js';

export const ${moduleName}: PixelBackground = {
  id: '${backgroundId}',
  name: ${JSON.stringify(options.name ?? backgroundId)},
  width: ${options.width},
  height: ${options.height},
  palette: {
${paletteEntries}
  },
  rows: [
${formatRows}
  ],
};
`;
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, moduleText, 'utf8');
  const meta = {
    kind: 'background',
    input: path.relative(path.resolve('.'), options.input).replaceAll('\\', '/'),
    width: options.width,
    height: options.height,
    colors: palette.length,
    glyphs: draft.glyphs.slice(0, palette.length).join(''),
    palette: palette.map(hex),
    generatedAt: new Date().toISOString(),
  };
  const metaPath = path.resolve(
    '.local',
    'art-references',
    'conversions',
    path.basename(options.out) + '.meta.json',
  );
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
}
