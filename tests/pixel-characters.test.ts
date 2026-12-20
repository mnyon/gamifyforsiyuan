import assert from 'node:assert/strict';
import test from 'node:test';
import { audit } from '../tools/pixel-audit.js';
import {
  compilePixelAvatar,
  compilePixelPortrait,
  type CompiledPixelArt,
} from '../src/features/story/domain/PixelArtwork.js';
import {
  validatePixelCharacter,
  type PixelCharacter,
} from '../src/features/story/domain/PixelCharacter.js';
import {
  compileCharacterAvatar,
  compileCharacterPortrait,
  findPixelCharacter,
  pixelCharacters,
} from '../src/features/story/application/PixelCharacters.js';
import { cafeRegular } from '../src/features/story/application/characters/cafeRegular.js';
import { cafeRegularV2 } from '../src/features/story/application/characters/cafeRegularV2.js';

const featureSlots = new Set(['brows', 'eyes', 'mouth']);

function tinyCharacter(): PixelCharacter {
  return {
    id: 'tiny',
    name: '小角色',
    palette: { outline: '#000000', skin: '#ffffff' },
    parts: { face: ['##', 'ss'] },
    poses: {
      seated: { width: 4, height: 4, layers: [{ slot: 'face', part: 'face', x: 0, y: 0 }] },
    },
    expressions: { neutral: { overrides: {} } },
    avatar: { width: 4, height: 4, layers: [{ slot: 'face', part: 'face', x: 0, y: 0 }] },
  };
}

function layerOf(art: CompiledPixelArt, slot: string) {
  const layer = art.layers.find((candidate) => candidate.slot === slot);
  assert.ok(layer, `missing slot ${slot}`);
  return layer;
}

test('production character registry exposes the accepted v2 window regular', () => {
  assert.deepEqual(
    pixelCharacters.map(({ id }) => id),
    ['cafe-regular'],
  );
  const character = findPixelCharacter('cafe-regular');
  assert.ok(character);
  assert.strictEqual(character, cafeRegularV2);
  assert.equal(character.name, '少女');
  assert.doesNotThrow(() => validatePixelCharacter(character));
  assert.deepEqual(Object.keys(character.poses), ['bust']);
  assert.equal(character.avatar.width, 32);
  assert.equal(character.avatar.height, 32);
});

test('seated portrait compiles into ordered paper-doll layers with crisp pixel runs', () => {
  const character = cafeRegular;
  const art = compilePixelPortrait(character, 'seated', 'quiet');
  assert.equal(art.view, 'portrait');
  assert.equal(art.width, 88);
  assert.equal(art.height, 108);
  assert.deepEqual(
    art.layers.map(({ slot }) => slot),
    [
      'chair',
      'hair-back',
      'legs',
      'skirt',
      'bodice',
      'book',
      'arms',
      'head',
      'hair-front',
      'brows',
      'eyes',
      'mouth',
      'hair-bow',
    ],
  );
  assert.equal(layerOf(art, 'chair').motion, 'static');
  assert.equal(layerOf(art, 'legs').motion, 'static');
  assert.equal(layerOf(art, 'head').motion, 'breath');
  const colours = new Set(Object.values(character.palette));
  assert.ok(art.layers.every(({ runs }) => runs.length > 0));
  for (const layer of art.layers)
    for (const run of layer.runs) {
      assert.ok(run.width > 0);
      assert.ok(run.x >= 0 && run.x + run.width <= art.width);
      assert.ok(run.y >= 0 && run.y < art.height);
      assert.ok(colours.has(run.fill), run.fill);
    }
});

test('expressions swap only brows, eyes and mouth while other parts and placement stay put', () => {
  const character = cafeRegular;
  const quiet = compilePixelPortrait(character, 'seated', 'quiet');
  const quietEyes = layerOf(quiet, 'eyes');
  assert.equal(quietEyes.part, 'eyes-quiet');
  assert.equal(quietEyes.blinkPart, 'eyes-closed');
  assert.ok(quietEyes.blink && quietEyes.blink.length > 0);
  assert.equal(layerOf(quiet, 'brows').part, 'brows-quiet');
  assert.equal(layerOf(quiet, 'mouth').part, 'mouth-quiet');

  for (const expression of ['quiet', 'smiling', 'looking', 'looking-room']) {
    const art = compilePixelPortrait(character, 'seated', expression);
    assert.equal(art.expression, expression);
    for (const layer of art.layers) {
      const base = layerOf(quiet, layer.slot);
      if (featureSlots.has(layer.slot)) assert.equal(layer.part, `${layer.slot}-${expression}`);
      else {
        assert.equal(layer.part, base.part);
        assert.deepEqual(layer.runs, base.runs);
      }
    }
  }
  const smiling = compilePixelPortrait(character, 'seated', 'smiling');
  assert.equal(layerOf(smiling, 'eyes').part, 'eyes-smiling');
  assert.equal(layerOf(smiling, 'eyes').blink, undefined);
  const glancing = compilePixelPortrait(character, 'seated', 'looking-room');
  assert.equal(layerOf(glancing, 'eyes').part, 'eyes-looking-room');
  assert.notDeepEqual(layerOf(glancing, 'eyes').runs, layerOf(quiet, 'eyes').runs);
});

test('preview palette overrides recolour compiled runs without changing the authored palette', () => {
  const character = cafeRegular;
  const originalHair = character.palette.hair;
  const overridden = compilePixelPortrait(character, 'seated', 'quiet', { hair: '#112233' });
  const hairRuns = overridden.layers
    .flatMap(({ runs }) => runs)
    .filter(({ fill }) => fill === '#112233');
  assert.ok(hairRuns.length > 0);
  assert.equal(
    overridden.layers.flatMap(({ runs }) => runs).filter(({ fill }) => fill === originalHair)
      .length,
    0,
  );
  assert.equal(character.palette.hair, originalHair);
  const otherColour = '#445566';
  const avatar = compilePixelAvatar(character, { hair: otherColour });
  assert.ok(avatar.layers.flatMap(({ runs }) => runs).some(({ fill }) => fill === otherColour));
});

test('avatar compiles the dedicated 32-pixel bust instead of cropping the room portrait', () => {
  const character = cafeRegular;
  const avatar = compilePixelAvatar(character);
  assert.equal(avatar.view, 'avatar');
  assert.equal(avatar.pose, undefined);
  assert.equal(avatar.expression, undefined);
  assert.equal(avatar.width, 32);
  assert.equal(avatar.height, 32);
  assert.deepEqual(
    avatar.layers.map(({ slot }) => slot),
    ['hair-back', 'outfit', 'face', 'eyes', 'mouth', 'hair-front', 'bow'],
  );
  assert.ok(avatar.layers.every(({ motion }) => motion === 'static'));
  for (const layer of avatar.layers)
    for (const run of layer.runs) {
      assert.ok(run.x >= 0 && run.x + run.width <= 32);
      assert.ok(run.y >= 0 && run.y < 32);
    }
});

test('compile registry reports unknown characters, poses and expressions clearly', () => {
  assert.throws(() => compileCharacterPortrait('missing', 'bust', 'quiet'), /找不到代码角色/);
  assert.throws(() => compileCharacterPortrait('cafe-regular', 'seated', 'quiet'), /没有姿势/);
  assert.throws(() => compileCharacterPortrait('cafe-regular', 'bust', 'angry'), /没有表情/);
  assert.throws(() => compileCharacterAvatar('missing'), /找不到代码角色/);
});

test('authored character validation rejects ragged grids, unknown glyphs and broken references', () => {
  assert.doesNotThrow(() => validatePixelCharacter(tinyCharacter()));
  assert.throws(
    () => validatePixelCharacter({ ...tinyCharacter(), parts: { face: ['##', 's'] } }),
    /宽度应为 2/,
  );
  assert.throws(
    () => validatePixelCharacter({ ...tinyCharacter(), parts: { face: ['#§', 'ss'] } }),
    /未定义的字符/,
  );
  assert.throws(
    () => validatePixelCharacter({ ...tinyCharacter(), palette: { outline: '#000000' } }),
    /缺少色位 skin/,
  );
  assert.throws(
    () =>
      validatePixelCharacter({
        ...tinyCharacter(),
        palette: { outline: 'black', skin: '#ffffff' },
      }),
    /#rrggbb/,
  );
  assert.throws(
    () =>
      validatePixelCharacter({
        ...tinyCharacter(),
        poses: {
          seated: { width: 4, height: 4, layers: [{ slot: 'face', part: 'face', x: 3, y: 0 }] },
        },
      }),
    /超出了画布/,
  );
  assert.throws(
    () =>
      validatePixelCharacter({
        ...tinyCharacter(),
        expressions: { neutral: { overrides: { eyes: 'face' } } },
      }),
    /没有的槽位/,
  );
  assert.throws(
    () =>
      validatePixelCharacter({
        ...tinyCharacter(),
        expressions: {
          neutral: { overrides: {}, blink: { slot: 'face', part: 'missing' } },
        },
      }),
    /不存在的部件/,
  );
});

test('authored part sizes match the public portrait and avatar canvas contracts', () => {
  const character = cafeRegular;
  assert.equal(character.poses.seated?.width, 88);
  assert.equal(character.poses.seated?.height, 108);
  const bounds: Record<string, readonly [number, number]> = {
    chair: [8, 41],
    'hair-back': [15, 4],
    head: [27, 15],
    'hair-front': [18, 3],
  };
  const seated = character.poses['seated'];
  assert.ok(seated);
  for (const [slot, [x, y]] of Object.entries(bounds)) {
    const layer = seated.layers.find((candidate) => candidate.slot === slot);
    assert.ok(layer, slot);
    assert.equal(layer.x, x);
    assert.equal(layer.y, y);
    const rows: readonly string[] | undefined = character.parts[layer.part];
    assert.ok(rows);
    assert.ok(layer.x + rows[0]!.length <= 88, `${slot} fits width`);
    assert.ok(layer.y + rows.length <= 108, `${slot} fits height`);
  }
});

test('the production v2 hi-bit portrait stays a valid layered 192×208 matrix with six expressions and blink', () => {
  assert.doesNotThrow(() => validatePixelCharacter(cafeRegularV2));
  assert.equal(cafeRegularV2.id, 'cafe-regular');
  assert.deepEqual(Object.keys(cafeRegularV2.poses), ['bust']);
  const expressions = ['quiet', 'smiling', 'looking', 'looking-room', 'surprised', 'shy-blush'];
  assert.deepEqual(Object.keys(cafeRegularV2.expressions), expressions);
  assert.equal(cafeRegularV2.poses.bust?.width, 192);
  assert.equal(cafeRegularV2.poses.bust?.height, 208);
  assert.deepEqual(
    cafeRegularV2.poses.bust?.layers.map(({ slot }) => slot),
    ['portrait', 'face'],
  );
  assert.ok(cafeRegularV2.poses.bust?.layers.every(({ motion }) => motion === 'breath'));
  assert.equal(Object.keys(cafeRegularV2.palette).length, 56);
  assert.equal(cafeRegularV2.parts.portrait?.length, 208);
  assert.ok(cafeRegularV2.parts.portrait?.every((row) => row.length === 192));
  assert.equal(cafeRegularV2.parts.avatar?.length, 32);
  assert.ok(cafeRegularV2.parts.avatar?.every((row) => row.length === 32));
  const portrait = compilePixelPortrait(cafeRegularV2, 'bust', 'quiet');
  assert.equal(portrait.width, 192);
  assert.equal(portrait.height, 208);
  assert.deepEqual(
    portrait.layers.map(({ slot }) => slot),
    ['portrait', 'face'],
  );
  assert.equal(layerOf(portrait, 'face').part, 'face-quiet');
  assert.equal(layerOf(portrait, 'face').blinkPart, 'face-blink');
  const fills = new Set(portrait.layers.flatMap(({ runs }) => runs.map(({ fill }) => fill)));
  assert.equal(fills.size, 56);
  const paletteValues = new Set(Object.values(cafeRegularV2.palette));
  assert.ok(
    portrait.layers.flatMap(({ runs }) => runs).every(({ fill }) => paletteValues.has(fill)),
  );
  for (const expression of expressions) {
    const compiled = compilePixelPortrait(cafeRegularV2, 'bust', expression);
    assert.equal(layerOf(compiled, 'portrait').part, 'portrait');
    assert.equal(layerOf(compiled, 'face').part, `face-${expression}`);
    assert.equal(Boolean(layerOf(compiled, 'face').blink), expression !== 'smiling');
    assert.equal(cafeRegularV2.parts[`face-${expression}`]?.length, 75);
    assert.ok(cafeRegularV2.parts[`face-${expression}`]?.every((row) => row.length === 81));
  }
  const avatar = compilePixelAvatar(cafeRegularV2);
  assert.equal(avatar.width, 32);
  assert.equal(avatar.height, 32);
});

test('face and avatar parts keep transparency only in the authored hair-gap band', () => {
  // The diagonal face/hair silhouette gap is intentional; any other enclosed
  // hole or stray dark pixel inside face/avatar parts is a conversion artifact.
  const findings = audit(true, false);
  const unexpected = findings.filter(
    (finding) => !(finding.part.startsWith('face-') && finding.x >= 60 && finding.y >= 48),
  );
  assert.deepEqual(unexpected, []);
});
