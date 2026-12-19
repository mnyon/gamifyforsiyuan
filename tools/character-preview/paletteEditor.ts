/** Palette swatch editor used by the character preview sheet. */
import type {
  PixelCharacter,
  PixelPalette,
  PixelPaletteRole,
} from '../../src/features/story/domain/PixelCharacter.js';
import { roleLabels } from './labels.js';

export function renderPaletteSwatches(
  container: HTMLElement,
  character: PixelCharacter,
  overrides: PixelPalette,
  onInput: (role: PixelPaletteRole, value: string) => void,
): void {
  const swatches = Object.entries(character.palette).map(([role, sourceColour]) => {
    const colour = overrides[role as PixelPaletteRole] ?? sourceColour ?? '#000000';
    const item = document.createElement('div');
    item.className = 'swatch';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = colour;
    const roleLabel =
      roleLabels[role] ?? (role.startsWith('tone') ? `色阶 ${role.slice(4)}` : role);
    input.setAttribute('aria-label', `调整${roleLabel}颜色`);
    const text = document.createElement('span');
    text.className = 'swatch-text';
    const title = document.createElement('strong');
    title.textContent = `${roleLabel} · ${role}`;
    const value = document.createElement('code');
    value.textContent = colour;
    text.append(title, value);
    input.oninput = () => {
      value.textContent = input.value;
      onInput(role as PixelPaletteRole, input.value);
    };
    item.append(input, text);
    return item;
  });
  container.replaceChildren(...swatches);
}
