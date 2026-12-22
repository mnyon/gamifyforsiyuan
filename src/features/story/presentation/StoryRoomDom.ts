import type { StoryPlacement } from '../application/StoryContent.js';

export function place(element: HTMLElement | SVGElement, layer: StoryPlacement): void {
  element.style.left = layer.x + '%';
  element.style.top = layer.y + '%';
  element.style.width = layer.width + '%';
}

export function button(label: string, className: string, run: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = className;
  control.textContent = label;
  control.onclick = run;
  return control;
}

/** Keep the dialogue portrait announced the same way for PNG and code SVG. */
export function labelPortrait(portrait: Element, label: string): void {
  if (portrait instanceof HTMLImageElement) {
    portrait.alt = label;
    return;
  }
  portrait.setAttribute('role', 'img');
  portrait.setAttribute('aria-label', label);
  portrait.removeAttribute('aria-hidden');
}
