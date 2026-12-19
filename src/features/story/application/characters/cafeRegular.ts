import type {
  PixelCharacter,
  PixelExpression,
  PixelLayerPlacement,
  PixelPose,
} from '../../domain/PixelCharacter.js';
import { cafeRegularAvatarLayers } from './cafeRegularAvatar.js';
import {
  cafeRegularBlink,
  cafeRegularBrows,
  cafeRegularEyes,
  cafeRegularMouths,
} from './cafeRegularFace.js';
import { cafeRegularPalette } from './cafeRegularPalette.js';
import {
  bodiceRows,
  bookRows,
  chairRows,
  hairBowRows,
  legsRows,
  skirtRows,
} from './cafeRegularPortraitOutfit.js';
import { armsRows, hairBackRows, hairFrontRows, headRows } from './cafeRegularPortraitUpper.js';

const expressionIds = ['quiet', 'smiling', 'looking', 'looking-room'] as const;

const portraitParts: Record<string, readonly string[]> = {
  chair: chairRows,
  'hair-back': hairBackRows,
  legs: legsRows,
  skirt: skirtRows,
  bodice: bodiceRows,
  book: bookRows,
  arms: armsRows,
  head: headRows,
  'hair-front': hairFrontRows,
  'hair-bow': hairBowRows,
  'avatar-hair-back': cafeRegularAvatarLayers[0]!.rows,
  'avatar-outfit': cafeRegularAvatarLayers[1]!.rows,
  'avatar-face': cafeRegularAvatarLayers[2]!.rows,
  'avatar-eyes': cafeRegularAvatarLayers[3]!.rows,
  'avatar-mouth': cafeRegularAvatarLayers[4]!.rows,
  'avatar-hair-front': cafeRegularAvatarLayers[5]!.rows,
  'avatar-bow': cafeRegularAvatarLayers[6]!.rows,
  'eyes-closed': cafeRegularBlink.rows,
};
for (const id of expressionIds) {
  portraitParts[`eyes-${id}`] = cafeRegularEyes[id]!.rows;
  portraitParts[`brows-${id}`] = cafeRegularBrows[id]!.rows;
  portraitParts[`mouth-${id}`] = cafeRegularMouths[id]!.rows;
}

const expression = (id: (typeof expressionIds)[number], blink = true): PixelExpression => ({
  overrides: {
    brows: `brows-${id}`,
    eyes: `eyes-${id}`,
    mouth: `mouth-${id}`,
  },
  ...(blink ? { blink: { slot: 'eyes', part: 'eyes-closed' } } : {}),
});

const seated: PixelPose = {
  width: 88,
  height: 108,
  layers: [
    { slot: 'chair', part: 'chair', x: 8, y: 41, motion: 'static' },
    { slot: 'hair-back', part: 'hair-back', x: 15, y: 4, motion: 'static' },
    { slot: 'legs', part: 'legs', x: 28, y: 88, motion: 'static' },
    { slot: 'skirt', part: 'skirt', x: 20, y: 74, motion: 'static' },
    { slot: 'bodice', part: 'bodice', x: 23, y: 49 },
    { slot: 'book', part: 'book', x: 30, y: 72 },
    { slot: 'arms', part: 'arms', x: 21, y: 54 },
    { slot: 'head', part: 'head', x: 27, y: 15 },
    { slot: 'hair-front', part: 'hair-front', x: 18, y: 3 },
    {
      slot: 'brows',
      part: 'brows-quiet',
      x: cafeRegularBrows.quiet!.x,
      y: cafeRegularBrows.quiet!.y,
    },
    {
      slot: 'eyes',
      part: 'eyes-quiet',
      x: cafeRegularEyes.quiet!.x,
      y: cafeRegularEyes.quiet!.y,
    },
    {
      slot: 'mouth',
      part: 'mouth-quiet',
      x: cafeRegularMouths.quiet!.x,
      y: cafeRegularMouths.quiet!.y,
    },
    { slot: 'hair-bow', part: 'hair-bow', x: 55, y: 8 },
  ],
};

const avatarLayers: PixelLayerPlacement[] = cafeRegularAvatarLayers.map((layer) => ({
  slot: layer.slot,
  part: `avatar-${layer.slot}`,
  x: layer.x,
  y: layer.y,
}));

export const cafeRegular: PixelCharacter = {
  id: 'cafe-regular',
  name: '少女',
  palette: cafeRegularPalette,
  parts: portraitParts,
  poses: { seated },
  expressions: {
    quiet: expression('quiet'),
    smiling: expression('smiling', false),
    looking: expression('looking'),
    'looking-room': expression('looking-room'),
  },
  avatar: { width: 32, height: 32, layers: avatarLayers },
};
