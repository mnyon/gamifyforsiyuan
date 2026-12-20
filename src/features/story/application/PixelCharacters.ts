/**
 * Registry of code-drawn story characters. Authored parts are validated on
 * import; callers compile portraits or avatars by stable character, pose and
 * expression identifiers.
 */
import {
  compilePixelAvatar,
  compilePixelPortrait,
  type CompiledPixelArt,
} from '../domain/PixelArtwork.js';
import {
  validatePixelCharacter,
  type PixelCharacter,
  type PixelPalette,
} from '../domain/PixelCharacter.js';
import { cafeRegularV2 } from './characters/cafeRegularV2.js';

const registry: readonly PixelCharacter[] = [cafeRegularV2];
for (const character of registry) validatePixelCharacter(character);

export const pixelCharacters: readonly PixelCharacter[] = registry;

export function findPixelCharacter(id: string): PixelCharacter | undefined {
  return registry.find((character) => character.id === id);
}

function requireCharacter(id: string): PixelCharacter {
  const character = findPixelCharacter(id);
  if (!character) throw new Error(`找不到代码角色「${id}」`);
  return character;
}

export function compileCharacterPortrait(
  characterId: string,
  poseId: string,
  expressionId: string,
  paletteOverrides: PixelPalette = {},
): CompiledPixelArt {
  return compilePixelPortrait(
    requireCharacter(characterId),
    poseId,
    expressionId,
    paletteOverrides,
  );
}

export function compileCharacterAvatar(
  characterId: string,
  paletteOverrides: PixelPalette = {},
): CompiledPixelArt {
  return compilePixelAvatar(requireCharacter(characterId), paletteOverrides);
}
