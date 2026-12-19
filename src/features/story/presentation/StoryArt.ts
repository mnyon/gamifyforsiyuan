import {
  compileCharacterAvatar,
  compileCharacterPortrait,
} from '../application/PixelCharacters.js';
import { isStoryCodeAvatar, type StoryVisual } from '../application/StoryContent.js';
import { pixelCharacterSvg } from './PixelCharacterArt.js';

export function storyAssetUrl(asset: string): string {
  return '/plugins/gamify-for-siyuan/assets/' + asset;
}

export function storyImage(asset: string, className: string): HTMLImageElement {
  const art = document.createElement('img');
  art.className = className;
  art.alt = '';
  art.src = storyAssetUrl(asset);
  art.draggable = false;
  return art;
}

/** Render either a legacy PNG reference or a code-drawn portrait/avatar. */
export function storyVisual(visual: StoryVisual, className: string): HTMLElement | SVGSVGElement {
  if (typeof visual === 'string') return storyImage(visual, className);
  const art = isStoryCodeAvatar(visual)
    ? compileCharacterAvatar(visual.character)
    : compileCharacterPortrait(visual.character, visual.pose, visual.expression);
  return pixelCharacterSvg(art, className);
}

/** Swap a rendered visual in place, returning the replacement element. */
export function updateStoryVisual(element: Element, visual: StoryVisual): Element {
  const baseClass = (element.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter((name) => name && !name.startsWith('pixel-character'))
    .join(' ');
  const next = storyVisual(visual, baseClass);
  element.replaceWith(next);
  return next;
}
