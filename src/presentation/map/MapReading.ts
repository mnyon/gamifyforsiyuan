import type { ReadingDirector } from '../../features/story/application/ReadingDirector.js';
import {
  readingCharacterIds,
  type ReadingCharacterId,
} from '../../features/story/domain/ReadingTypes.js';
import type { MapPresence } from '../../features/story/domain/ReadingPresence.js';
import {
  defaultReadingCharacters,
  readingReasonCopy,
} from '../../features/story/presentation/readingCopy.js';
import { storyImage } from '../../features/story/presentation/StoryArt.js';
import type { ReadingCharacterVisuals } from '../../features/story/application/StoryContent.js';
import type { WorldSemantics } from '../../features/world/application/semantics/WorldSemantics.js';
import type { SemanticSettlement } from '../../features/world/application/semantics/WorldSemantics.js';

interface MarkerBounds {
  pageId: string;
  x: number;
  y: number;
  width: number;
}

const markerHeight = 32;
const markerSpacing = 34;

function placeMarker(
  svg: SVGSVGElement,
  anchor: SVGCircleElement,
  pageId: string,
  width: number,
  placed: readonly MarkerBounds[],
): MarkerBounds {
  const mapWidth = Number(svg.getAttribute('width')) || 640;
  const mapHeight = Number(svg.getAttribute('height')) || 360;
  const anchorX = Number(anchor.getAttribute('cx'));
  const right = Math.min(mapWidth - width, anchorX + 8);
  const left = Math.max(0, anchorX - width - 8);
  const horizontal = anchorX + 8 + width > mapWidth ? [left, right] : [right, left];
  const top = Math.max(
    0,
    Math.min(mapHeight - 2 * markerSpacing, Number(anchor.getAttribute('cy')) - 30),
  );
  const sharedAnchor = placed.some((marker) => marker.pageId === pageId);
  const rows = sharedAnchor ? [1, -1, 2, -2, 0] : [0, 1, -1, 2, -2];
  for (const row of rows) {
    const y = Math.max(0, Math.min(mapHeight - markerHeight, top + row * markerSpacing));
    for (const x of horizontal) {
      const overlaps = placed.some(
        (other) =>
          x < other.x + other.width &&
          x + width > other.x &&
          y < other.y + markerHeight &&
          y + markerHeight > other.y,
      );
      if (!overlaps) return { pageId, x, y, width };
    }
  }
  return { pageId, x: horizontal[0], y: top, width };
}

/** Projects frozen ReadingItems onto visible settlements in the live map. */
export class MapReading {
  private readonly card = document.createElement('section');
  private markers: SVGForeignObjectElement[] = [];
  private activeTrigger?: HTMLButtonElement;
  private stage?: HTMLElement;
  private semantics?: WorldSemantics;
  private run = 0;

  constructor(
    panel: HTMLElement,
    private readonly director: Pick<ReadingDirector, 'resolveMap' | 'consumeMap'>,
    private readonly characters: ReadingCharacterVisuals = defaultReadingCharacters,
    private readonly openNote: (pageId: string) => boolean,
    private readonly say?: (message: string) => void,
  ) {
    this.card.className = 'map-story-card map-reading-card';
    this.card.hidden = true;
    this.card.setAttribute('aria-label', '地图阅读邀约');
    this.card.setAttribute('aria-live', 'polite');
    const stage = panel.querySelector('.map-stage');
    stage?.setAttribute('role', 'region');
    stage?.after(this.card);
  }

  clear(): void {
    this.run++;
    this.stage = undefined;
    this.semantics = undefined;
    this.clearMarkers();
  }

  async show(stage: HTMLElement, semantics?: WorldSemantics): Promise<void> {
    const run = ++this.run;
    this.clearMarkers();
    this.stage = stage;
    this.semantics = semantics;
    const svg = stage.querySelector<SVGSVGElement>('.map-canvas svg');
    if (!svg || !semantics) return;
    const anchors = new Map<string, SVGCircleElement>();
    for (const hit of svg.querySelectorAll('.map-hit[data-page-id]:not(.map-site)')) {
      const pageId = hit.getAttribute('data-page-id');
      const circle = hit.querySelector('circle');
      if (pageId && circle) anchors.set(pageId, circle);
    }
    if (!anchors.size) return;
    try {
      const presence = await this.director.resolveMap([...anchors.keys()]);
      if (run !== this.run) return;
      const placed: MarkerBounds[] = [];
      for (const characterId of readingCharacterIds) {
        const current = presence.map[characterId];
        const settlement = current && this.settlementFor(current);
        const anchor = current && anchors.get(current.item.pageId);
        if (!current || !settlement || !anchor || current.consumedAt !== undefined) continue;
        placed.push(this.addMarker(svg, anchor, current, settlement, placed));
      }
    } catch {
      // A failed reading lookup leaves the map usable.
    }
  }

  private settlementFor(presence: MapPresence): SemanticSettlement | undefined {
    return this.semantics?.settlements.find(({ pageId }) => pageId === presence.item.pageId);
  }

  private addMarker(
    svg: SVGSVGElement,
    anchor: SVGCircleElement,
    presence: MapPresence,
    settlement: SemanticSettlement,
    placed: readonly MarkerBounds[],
  ): MarkerBounds {
    const visual = this.characters[presence.characterId];
    const bounds = placeMarker(svg, anchor, presence.item.pageId, 90, placed);
    const trigger = document.createElement('button');
    trigger.className = 'story-avatar story-avatar-named map-reading-avatar';
    if (presence.characterId === 'cafe-regular') trigger.classList.add('map-reading-avatar-girl');
    trigger.setAttribute('aria-label', `${visual.label}：${settlement.title}`);
    trigger.append(storyImage(visual.avatar, 'story-avatar-art'));
    const name = document.createElement('span');
    name.className = 'story-avatar-name';
    name.textContent = visual.name;
    trigger.append(name);
    const marker = this.addForeignObject(svg, bounds, trigger, () =>
      this.openReadingCard(trigger, presence, settlement),
    );
    marker.setAttribute('data-reading-character', presence.characterId);
    return bounds;
  }

  private addForeignObject(
    svg: SVGSVGElement,
    bounds: MarkerBounds,
    trigger: HTMLButtonElement,
    open: () => void,
  ): SVGForeignObjectElement {
    const marker = document.createElementNS(
      svg.namespaceURI,
      'foreignObject',
    ) as SVGForeignObjectElement;
    marker.setAttribute('class', 'map-story-marker');
    marker.setAttribute('data-anchor-page-id', bounds.pageId);
    for (const key of ['x', 'y', 'width'] as const) marker.setAttribute(key, String(bounds[key]));
    marker.setAttribute('height', String(markerHeight));
    trigger.type = 'button';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.onclick = (event) => {
      event.stopPropagation();
      const wasActive = this.activeTrigger === trigger;
      this.close();
      if (!wasActive) open();
    };
    marker.append(trigger);
    svg.append(marker);
    this.markers.push(marker);
    return marker;
  }

  private openReadingCard(
    trigger: HTMLButtonElement,
    presence: MapPresence,
    settlement: SemanticSettlement,
  ): void {
    const visual = this.characters[presence.characterId];
    this.card.replaceChildren();
    const speaker = document.createElement('p');
    speaker.className = 'story-speaker';
    speaker.textContent = visual.name;
    const line = document.createElement('p');
    line.setAttribute('role', 'status');
    line.textContent = `我停在「${settlement.title || '这一页'}」旁边。`;
    const copy = document.createElement('p');
    copy.className = 'map-reading-copy';
    copy.textContent = readingReasonCopy(presence.item.reason);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'story-open-note';
    open.textContent = '去读这一页';
    open.onclick = () => {
      open.disabled = true;
      let opened = false;
      try {
        opened = this.openNote(presence.item.pageId);
      } catch {
        opened = false;
      }
      if (!opened) {
        status.textContent = '这一页暂时打不开了。';
        open.disabled = false;
        return;
      }
      void this.director
        .consumeMap(presence.characterId, presence.item.pageId)
        .catch(() => {})
        .finally(() => {
          this.say?.('她合上书，去下一处了。');
          if (this.stage && this.semantics) void this.show(this.stage, this.semantics);
        });
    };
    this.card.append(speaker, line, copy, open, status);
    this.card.hidden = false;
    this.activeTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
  }

  private clearMarkers(): void {
    for (const marker of this.markers) marker.remove();
    this.markers = [];
    this.close();
    this.card.replaceChildren();
  }

  private close(): void {
    this.card.hidden = true;
    this.activeTrigger?.setAttribute('aria-expanded', 'false');
    this.activeTrigger = undefined;
  }
}
