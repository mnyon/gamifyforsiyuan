import type { WorldPoint } from '../../features/world/domain/SpatialPrimitives.js';

export interface ReadingRoutePlace extends WorldPoint {
  pageId: string;
  title: string;
}

export function readingRoutePlaces(
  svg: SVGSVGElement,
  pageIds?: ReadonlySet<string>,
): ReadingRoutePlace[] {
  return Array.from(svg.querySelectorAll<SVGGElement>('.map-hit[data-page-id]:not(.map-site)'))
    .flatMap((hit) => {
      const pageId = hit.dataset.pageId;
      const circle = hit.querySelector('circle');
      if (!pageId || !circle) return [];
      if (pageIds && !pageIds.has(pageId) && !hit.classList.contains('map-regional-town'))
        return [];
      return [
        {
          pageId,
          title: hit.dataset.title?.trim() || '未命名笔记',
          x: Number(circle.getAttribute('cx')),
          y: Number(circle.getAttribute('cy')),
        },
      ];
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
}

export function stationRole(index: number, total: number): string {
  if (index === 0) return '起点';
  if (index === total - 1) return index === 1 ? '下一站 · 终点' : '终点';
  if (index === 1) return '下一站';
  return `第 ${index + 1} 站`;
}

const BADGE_RADIUS = 9;
const BADGE_SPACING = 2 * BADGE_RADIUS + 4;

/** Give close settlements room for their numbers while keeping each link on its true anchor. */
function stationBadgePositions(svg: SVGSVGElement, stations: readonly WorldPoint[]): WorldPoint[] {
  const width = Number(svg.getAttribute('width'));
  const height = Number(svg.getAttribute('height'));
  const center = {
    x: stations.reduce((sum, station) => sum + station.x, 0) / stations.length,
    y: stations.reduce((sum, station) => sum + station.y, 0) / stations.length,
  };
  const badges: WorldPoint[] = [];
  for (const station of stations) {
    const around = Math.atan2(station.y - center.y, station.x - center.x);
    const candidates = [station];
    for (const radius of [23, 33, 44]) {
      for (let direction = 0; direction < 8; direction++) {
        const angle = around + (direction * Math.PI) / 4;
        candidates.push({
          x: station.x + radius * Math.cos(angle),
          y: station.y + radius * Math.sin(angle),
        });
      }
    }
    const position = candidates.find((candidate) => {
      const { x, y } = candidate;
      const anchorClearance = candidate === station ? BADGE_SPACING : 15;
      return (
        x >= BADGE_RADIUS &&
        x <= width - BADGE_RADIUS &&
        y >= BADGE_RADIUS &&
        y <= height - BADGE_RADIUS &&
        badges.every((other) => Math.hypot(x - other.x, y - other.y) >= BADGE_SPACING) &&
        stations.every(
          (other) => other === station || Math.hypot(x - other.x, y - other.y) >= anchorClearance,
        )
      );
    });
    badges.push(position ?? station);
  }
  return badges;
}

/** Draw over the live SVG in the same coordinates as the existing settlements. */
export function drawReadingRoute(
  svg: SVGSVGElement,
  stations: readonly ReadingRoutePlace[],
): { layer: SVGGElement; badges: WorldPoint[] } {
  const element = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string | number>,
  ): SVGElementTagNameMap[K] => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    return node;
  };
  const layer = element('g', { class: 'map-reading-route-layer' });
  const links = element('g', { class: 'map-reading-route-links', 'aria-hidden': 'true' });
  for (let index = 1; index < stations.length; index++) {
    const from = stations[index - 1];
    const to = stations[index];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const bend = (index % 2 ? 1 : -1) * 0.12;
    const d = `M${from.x} ${from.y} Q${from.x + dx / 2 - dy * bend} ${from.y + dy / 2 + dx * bend} ${to.x} ${to.y}`;
    links.append(
      element('path', { d, class: 'map-reading-route-casing' }),
      element('path', { d, class: 'map-reading-route-link' }),
    );
  }
  layer.append(links);
  const badges = stationBadgePositions(svg, stations);
  const leaders = element('g', { class: 'map-reading-route-leaders', 'aria-hidden': 'true' });
  layer.append(leaders);
  for (const [index, station] of stations.entries()) {
    const label = stationRole(index, stations.length);
    const marker = element('g', {
      class: 'map-hit map-reading-route-stop',
      role: 'button',
      tabindex: -1,
      'data-page-id': station.pageId,
      'data-title': station.title,
      'data-meta': label,
      'aria-label': `${label}，${station.title}`,
    });
    const { x, y } = badges[index];
    const anchor = element('circle', {
      class: 'map-reading-route-anchor',
      cx: station.x,
      cy: station.y,
      r: 3.5,
    });
    if (x !== station.x || y !== station.y)
      leaders.append(element('line', { x1: station.x, y1: station.y, x2: x, y2: y }));
    const badge = element('circle', {
      class: 'map-reading-route-badge',
      cx: x,
      cy: y,
      r: BADGE_RADIUS,
    });
    const number = element('text', { x, y, 'aria-hidden': 'true' });
    number.textContent = String(index + 1);
    marker.append(anchor, badge, number);
    layer.append(marker);
  }
  svg.append(layer);
  return { layer, badges };
}
