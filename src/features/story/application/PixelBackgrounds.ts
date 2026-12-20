/**
 * Registry of code-drawn story backgrounds. Authored matrices are validated
 * on import; callers compile a background by its stable identifier.
 */
import {
  compilePixelBackground,
  validatePixelBackground,
  type CompiledPixelBackground,
  type PixelBackground,
} from '../domain/PixelBackground.js';
import { cafeNight } from './backgrounds/cafeNight.js';

const registry: readonly PixelBackground[] = [cafeNight];
for (const background of registry) validatePixelBackground(background);

export const pixelBackgrounds: readonly PixelBackground[] = registry;

const compiled = new Map<string, CompiledPixelBackground>();

export function findPixelBackground(id: string): PixelBackground | undefined {
  return registry.find((background) => background.id === id);
}

export function compileBackground(id: string): CompiledPixelBackground {
  const cached = compiled.get(id);
  if (cached) return cached;
  const background = findPixelBackground(id);
  if (!background) throw new Error(`找不到代码背景「${id}」`);
  const art = compilePixelBackground(background);
  compiled.set(id, art);
  return art;
}
