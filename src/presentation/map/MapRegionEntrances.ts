import type { GenerateWorldMapCommand } from '../../features/world/application/generation/ChartSpec.js';
import { mappedRegions } from './MapRegionalLoader.js';

export const WORLD_SETTLEMENT_HIT = '.map-hit[data-page-id]:has(.map-settlement-symbol)';

/** Visible region controls on the interactive overview, separate from the exported drawing. */
export function showRegionEntrances(stage: HTMLElement, command: GenerateWorldMapCommand): void {
  const svg = stage.querySelector<SVGSVGElement>('.map-canvas > svg');
  if (!svg) return;
  const namespace = svg.namespaceURI;
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  const anchors = new Map(command.layout?.regions.map((anchor) => [anchor.regionId, anchor]));
  const hits = new Map(
    [...svg.querySelectorAll(WORLD_SETTLEMENT_HIT)].map((hit) => [
      hit.getAttribute('data-page-id'),
      hit.querySelector('circle'),
    ]),
  );
  for (const { id, name } of mappedRegions(command)) {
    const page = command.semantics?.settlements.find(
      (place) => place.regionId === id && hits.has(place.pageId),
    );
    const anchor = anchors.get(id);
    const circle = page && hits.get(page.pageId);
    if (!anchor && !circle) continue;
    const x = anchor ? anchor.x * width : Number(circle?.getAttribute('cx'));
    const y = anchor ? anchor.y * height : Number(circle?.getAttribute('cy'));
    const group = document.createElementNS(namespace, 'g');
    group.setAttribute('class', 'map-region-entrance');
    group.setAttribute('data-map-action', id);
    group.setAttribute('role', 'button');
    group.setAttribute('tabindex', '0');
    group.setAttribute('aria-label', `进入区域：${name}`);
    group.setAttribute(
      'transform',
      `translate(${Math.max(36, Math.min(width - 36, x))} ${Math.max(12, Math.min(height - 12, y + 24))})`,
    );
    const box = document.createElementNS(namespace, 'rect');
    box.setAttribute('x', '-29');
    box.setAttribute('y', '-9');
    box.setAttribute('width', '58');
    box.setAttribute('height', '18');
    box.setAttribute('rx', '4');
    const label = document.createElementNS(namespace, 'text');
    label.setAttribute('y', '3');
    label.textContent = '进入区域 ›';
    group.append(box, label);
    svg.append(group);
  }
}
