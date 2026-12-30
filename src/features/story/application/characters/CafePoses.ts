/** Alternate portrait studies. The accepted bust and avatar stay untouched.
 * Each gesture is keyed as a unit so fingers, cuffs and props stay in contact.
 * The only moving pixels in a second exposure are stored as a cropped patch.
 */
import type { PixelCharacter, PixelPalette } from '../../domain/PixelCharacter.js';
import { cafeRegularV2 } from './cafeRegularV2.js';
import { cardigan } from './cardigan.js';
import { reading, readingFrame, readingOffset } from './readingPose.js';
import { turning, turningFrame, turningOffset } from './turningPose.js';
import { holding, holdingFrame, holdingOffset } from './holdingPose.js';
import { resting, restingFrame, restingOffset } from './restingPose.js';
import { writing, writingFrame, writingOffset } from './writingPose.js';

const studies = {
  reading: { rows: reading, frame: readingFrame, offset: readingOffset },
  turning: { rows: turning, frame: turningFrame, offset: turningOffset },
  holding: { rows: holding, frame: holdingFrame, offset: holdingOffset },
  resting: { rows: resting, frame: restingFrame, offset: restingOffset },
  writing: { rows: writing, frame: writingFrame, offset: writingOffset },
};
export type CafePose = keyof typeof studies;
export const cafePoses = Object.keys(studies) as CafePose[];
// Sweater ribs, cable knit and a small seasonal pin share the same dye ramp.
const dyes: PixelPalette[] = [
  {
    clothShade: '#66243e',
    secondClothShade: '#852344',
    cloth: '#ab3459',
    secondCloth: '#bb4367',
    secondClothLight: '#d65676',
    clothLight: '#ffb5ae',
  },
  {
    clothShade: '#802940',
    secondClothShade: '#942943',
    cloth: '#b94058',
    secondCloth: '#cb5064',
    secondClothLight: '#da596d',
    clothLight: '#ee7e84',
  },
  {
    clothShade: '#983c52',
    secondClothShade: '#ad4754',
    cloth: '#ce606a',
    secondCloth: '#e67979',
    secondClothLight: '#ef8883',
    clothLight: '#ffd2ad',
  },
  {
    clothShade: '#702336',
    secondClothShade: '#89293b',
    cloth: '#af3a42',
    secondCloth: '#c64b4b',
    secondClothLight: '#de6056',
    clothLight: '#ff9771',
  },
];
const pins = [
  ['...m...', '.m.m.m.', '..mmm..', 'mmmCmmm', '..mmm..', '.m.m.m.', '...m...'],
  ['..CC...', '.CmmC..', 'CCmmCC.', '.CmC.PP', '..P.PP.', '..PP...', '..P....'],
  ['...PP..', '..P)P..', '.P)P..P', '.PP.P)P', '..PPP..', '..P....', '.P.....'],
  ['.....u.', '...u(u.', '..u((u.', '.u(mu..', '.u(u...', '..u....', '.u.....'],
];
export function cafeStudy(pose: CafePose, month: number): PixelCharacter {
  const {
    rows,
    frame,
    offset: { x, y, top },
  } = studies[pose];
  const season = Math.floor(((month + 1) % 12) / 3);
  const mirror = pose === 'reading' || pose === 'resting' || pose === 'writing';
  const orient = (matrix: readonly string[]) =>
    mirror ? matrix.map((row) => [...row].reverse().join('')) : matrix;
  const base = cafeRegularV2;
  const parts: Record<string, readonly string[]> = {};
  for (const [key, value] of Object.entries(base.parts))
    parts[key] = key === 'avatar' ? value : orient(value);
  if (pose === 'turning') parts['face-looking'] = parts['face-blink'];
  parts.cardigan = orient(cardigan);
  parts.pin = pins[season]!;
  parts.gesture = rows;
  parts.motion = rows.map((row, i) => {
    const patch = frame[i + top - y];
    return patch ? row.slice(0, x) + patch + row.slice(x + patch.length) : row;
  });
  parts.curl = ['...3V', '..3V.', '.3V..', '3r...', '3r...', '.V...', '..V..', '...r.'];
  parts.flutter = ['...3V', '..3V.', '.3V..', '3r...', '3r...', 'V....', '.V...', '..r..'];
  const faceX = mirror ? 192 - 60 - parts['face-quiet']![0]!.length : 60;
  return {
    ...base,
    id: 'cafe-' + pose,
    name: '窗边 · ' + pose,
    parts,
    palette: { ...base.palette, ...dyes[season], metal: '#fff0c2', accent: '#e38981' },
    poses: {
      [pose]: {
        width: 192,
        height: 208,
        layers: [
          { slot: 'portrait', part: 'portrait', x: 0, y: 0 },
          { slot: 'face', part: 'face-quiet', x: faceX, y: 50 },
          { slot: 'cardigan', part: 'cardigan', x: 0, y: 145 },
          { slot: 'pin', part: 'pin', x: mirror ? 104 : 81, y: 141 },
          { slot: 'curl', part: 'curl', x: mirror ? 30 : 37, y: 97 },
          { slot: 'flutter', part: 'flutter', x: mirror ? 30 : 37, y: 97 },
          { slot: 'gesture', part: 'gesture', x: 0, y: top },
          { slot: 'motion', part: 'motion', x: 0, y: top },
        ],
      },
    },
  };
}
