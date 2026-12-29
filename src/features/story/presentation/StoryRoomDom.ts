import type { StoryPlacement } from '../application/StoryContent.js';

export interface EditorFocus {
  element: HTMLElement;
  range?: Range;
}

export function place(element: HTMLElement | SVGElement, layer: StoryPlacement): void {
  element.style.left = layer.x + '%';
  element.style.top = layer.y + '%';
  element.style.width = layer.width + '%';
}

export function storyRoomButton(
  label: string,
  className: string,
  run: () => void,
): HTMLButtonElement {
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

export function captureEditorFocus(): EditorFocus | undefined {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || !element.closest('.protyle-wysiwyg')) return undefined;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  return {
    element,
    range:
      range && element.contains(range.commonAncestorContainer) ? range.cloneRange() : undefined,
  };
}

export function reflectStoryLamp(lamp: HTMLButtonElement, open: boolean, notice = false): void {
  const label = open ? '收起咖啡屋' : notice ? '她有事想说' : '进入咖啡屋';
  lamp.setAttribute('aria-label', label);
  lamp.title = label;
  lamp.classList.toggle('story-lamp--notice', notice && !open);
  const text = lamp.querySelector('.story-lamp-label');
  if (text) text.textContent = label;
}

/** Reading-mode cafe lives in a fixed narrow sidebar; other guests stay modal. */
export function setRoomSidebar(room: HTMLDialogElement, sidebar: boolean): void {
  const current = room.classList.contains('story-room-sidebar');
  if (current === sidebar) return;
  if (!room.open) {
    room.classList.toggle('story-room-sidebar', sidebar);
    return;
  }
  room.close();
  room.classList.toggle('story-room-sidebar', sidebar);
  if (sidebar) room.show();
  else room.showModal();
}

/** Switch display mode without starting a second visit or closing the journal. */
export function setPanorama(room: HTMLDialogElement, expand: HTMLButtonElement, active: boolean) {
  const change = room.classList.contains('cafe-panorama') !== active;
  room.classList.toggle('cafe-panorama', active);
  expand.textContent = active ? '回到侧栏' : '全景';
  expand.setAttribute('aria-pressed', String(active));
  if (!room.open || !change) return;
  room.close();
  if (active) room.showModal();
  else room.show();
  expand.focus({ preventScroll: true });
}
