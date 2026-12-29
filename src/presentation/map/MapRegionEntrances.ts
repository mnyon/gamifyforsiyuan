import type { GenerateWorldMapCommand } from '../../features/world/application/generation/ChartSpec.js';
import { mappedRegions } from './MapRegionalLoader.js';

export const WORLD_SETTLEMENT_HIT = '.map-hit[data-page-id]:has(.map-settlement-symbol)';

export function mapRegionLocations(stage: HTMLElement, command: GenerateWorldMapCommand) {
  const svg = stage.querySelector<SVGSVGElement>('.map-canvas > svg');
  if (!svg) return [];
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  if (!width || !height) return [];
  const anchors = new Map(command.layout?.regions.map((anchor) => [anchor.regionId, anchor]));
  const hits = new Map(
    [...svg.querySelectorAll(WORLD_SETTLEMENT_HIT)].map((hit) => [
      hit.getAttribute('data-page-id'),
      hit.querySelector('circle'),
    ]),
  );
  return mappedRegions(command).flatMap(({ id, name, pageCount }) => {
    const page = command.semantics?.settlements.find(
      (place) => place.regionId === id && hits.has(place.pageId),
    );
    const anchor = anchors.get(id);
    const circle = page && hits.get(page.pageId);
    if (!anchor && !circle) return [];
    const x = anchor?.x ?? Number(circle?.getAttribute('cx')) / width;
    const y = anchor?.y ?? Number(circle?.getAttribute('cy')) / height;
    return [{ id, name, pageCount, x, y }];
  });
}

/** Named controls on the interactive overview, separate from the exported drawing. */
export function showRegionEntrances(
  stage: HTMLElement,
  locations: ReturnType<typeof mapRegionLocations>,
): void {
  const svg = stage.querySelector<SVGSVGElement>('.map-canvas > svg');
  if (!svg) return;
  const namespace = svg.namespaceURI;
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  const placed: { x: number; y: number; halfWidth: number }[] = [];
  for (const location of [...locations].sort((a, b) => b.pageCount - a.pageCount)) {
    const { id, name } = location;
    const characters = Array.from(name);
    const shortName = characters.length > 11 ? `${characters.slice(0, 10).join('')}…` : name;
    const text = `${shortName} ›`;
    const halfWidth = Math.max(
      28,
      Array.from(text).reduce((size, ch) => size + (ch.codePointAt(0)! > 255 ? 7 : 4), 8),
    );
    const x = Math.max(halfWidth + 4, Math.min(width - halfWidth - 4, location.x * width));
    const y = Math.max(17, Math.min(height - 17, location.y * height + 24));
    if (
      placed.some(
        (other) =>
          Math.abs(y - other.y) < 26 && Math.abs(x - other.x) < halfWidth + other.halfWidth + 5,
      )
    )
      continue;
    if (placed.length >= 10) break;
    placed.push({ x, y, halfWidth });
    const group = document.createElementNS(namespace, 'g');
    group.setAttribute('class', 'map-region-entrance');
    group.setAttribute('data-map-action', id);
    group.setAttribute('role', 'button');
    group.setAttribute('tabindex', '0');
    group.setAttribute('aria-label', `进入区域：${name}`);
    group.setAttribute('transform', `translate(${x} ${y})`);
    const box = document.createElementNS(namespace, 'rect');
    box.setAttribute('x', String(-halfWidth));
    box.setAttribute('y', '-12');
    box.setAttribute('width', String(halfWidth * 2));
    box.setAttribute('height', '24');
    box.setAttribute('rx', '4');
    const label = document.createElementNS(namespace, 'text');
    label.setAttribute('y', '5');
    label.textContent = text;
    group.append(box, label);
    svg.append(group);
  }
}
