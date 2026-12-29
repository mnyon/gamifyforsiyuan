import type { MapDebugTargetKind } from '../MapDebug.js';

const NOTE_HIT = '.map-hit[data-page-id]';

export function prepareNoteTargets(stage: HTMLElement, drawing: SVGSVGElement | null): void {
  stage.removeAttribute('aria-description');
  const noteHits = drawing?.querySelectorAll<SVGGElement>(NOTE_HIT);
  if (noteHits?.length)
    stage.setAttribute('aria-description', '用方向键选择地名，用回车或空格打开笔记。');
  for (const hit of noteHits ?? []) {
    hit.setAttribute('role', 'button');
    hit.setAttribute('tabindex', '-1');
    hit.setAttribute('aria-label', hit.getAttribute('data-title')?.trim() || '打开地图笔记');
  }
}

export function handleMapNoteKey(
  event: KeyboardEvent,
  stage: HTMLElement,
  viewport: HTMLElement,
  openNote: (pageId: string) => void,
  focusAt: (x: number, y: number) => void,
): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const hit = target instanceof SVGGElement && target.matches(NOTE_HIT) ? target : null;
  if (hit && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    const pageId = hit.getAttribute('data-page-id');
    if (!event.repeat && pageId) openNote(pageId);
    return;
  }
  if (!hit && target !== stage) return;
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
  const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  if (!forward && !backward) return;
  const bounds = stage.getBoundingClientRect();
  const localized = stage.dataset.mapScope === 'region';
  const layer = viewport.querySelector('.map-reading-route-layer') ?? viewport;
  if (hit && !layer.contains(hit)) return;
  const visible = Array.from(layer.querySelectorAll<SVGGElement>(NOTE_HIT)).filter((marker) => {
    if (!marker.getClientRects().length) return false;
    if (!localized || layer !== viewport) return true;
    const { left, right, top, bottom } = marker.getBoundingClientRect();
    return left < bounds.right && right > bounds.left && top < bounds.bottom && bottom > bounds.top;
  });
  if (!visible.length) return;
  event.preventDefault();
  const index = hit ? visible.indexOf(hit) : -1;
  const offset = forward ? 1 : -1;
  const nextIndex = index < 0 ? (forward ? 0 : visible.length - 1) : index + offset;
  const next = visible[(nextIndex + visible.length) % visible.length];
  const marker = next.getBoundingClientRect();
  const x = marker.left + marker.width / 2;
  const y = marker.top + marker.height / 2;
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) focusAt(x, y);
  next.focus({ preventScroll: true });
}

export function mapTargetKind(target: EventTarget | null): MapDebugTargetKind {
  const element = target instanceof Element ? target : null;
  if (element?.closest('.map-zoom')) return 'zoom';
  if (element?.closest('.map-story-marker')) return 'story';
  if (element?.closest('[data-page-id]')) return 'page';
  if (element?.closest('svg')) return 'map';
  return 'other';
}

export function showMapNoteTooltip(
  tooltip: HTMLElement,
  panel: HTMLElement,
  target: Element,
  clientX: number,
  clientY: number,
): void {
  const title = target.getAttribute('data-title')?.trim();
  if (!title) {
    tooltip.hidden = true;
    tooltip.replaceChildren();
    return;
  }
  const meta = target.getAttribute('data-meta')?.trim();
  const heading = document.createElement('strong');
  heading.textContent = title;
  tooltip.replaceChildren(heading);
  if (meta) {
    const detail = document.createElement('span');
    detail.textContent = meta;
    tooltip.append(detail);
  }
  tooltip.hidden = false;
  const panelRect = panel.getBoundingClientRect();
  let x = clientX - panelRect.left + 12;
  let y = clientY - panelRect.top + 12;
  x = Math.max(8, Math.min(x, panel.clientWidth - tooltip.offsetWidth - 8));
  y = Math.max(8, Math.min(y, panel.clientHeight - tooltip.offsetHeight - 8));
  tooltip.style.left = x + 'px';
  tooltip.style.top = y + 'px';
}
