import { mapInvitation } from '../../features/story/domain/CafeVoice.js';
import type { ReadingDirector } from '../../features/story/application/ReadingDirector.js';
import type { CafeMapNarrator } from '../../features/story/application/CafeMapNarrator.js';
import type { ReadingCharacterId } from '../../features/story/domain/ReadingTypes.js';
import type { MapPresence } from '../../features/story/domain/ReadingPresence.js';
import {
  defaultReadingCharacters,
  readingReasonCopy,
} from '../../features/story/presentation/readingCopy.js';
import { storyVisual } from '../../features/story/presentation/StoryArt.js';
import type { ReadingCharacterVisuals } from '../../features/story/application/StoryContent.js';
import type { WorldSemantics } from '../../features/world/application/semantics/WorldSemantics.js';
import type { SemanticSettlement } from '../../features/world/application/semantics/WorldSemantics.js';

import {
  createMapStoryMarkerPlacer,
  MAP_STORY_MARKER_HEIGHT,
  type MapStoryMarkerBounds,
} from './MapStoryMarkerPlacement.js';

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
    private readonly narrator?: Pick<CafeMapNarrator, 'lineFor'>,
    private readonly follow?: (id: string, accept: () => void) => boolean,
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
    const svg = stage.querySelector<SVGSVGElement>('.map-canvas > svg');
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
      const placeMarker = createMapStoryMarkerPlacer(svg);
      const characterId: ReadingCharacterId = 'cafe-regular';
      const current = presence.map[characterId];
      const settlement = current && this.settlementFor(current);
      const anchor = current && anchors.get(current.item.pageId);
      if (!current || !settlement || !anchor || current.consumedAt !== undefined) return;
      const bounds = placeMarker(anchor, current.item.pageId, MAP_STORY_MARKER_HEIGHT);
      this.addMarker(svg, current, settlement, bounds, !presence.regularMapReadingOpened);
    } catch {
      // A failed reading lookup leaves the map usable.
    }
  }

  private settlementFor(presence: MapPresence): SemanticSettlement | undefined {
    return this.semantics?.settlements.find(({ pageId }) => pageId === presence.item.pageId);
  }

  private addMarker(
    svg: SVGSVGElement,
    presence: MapPresence,
    settlement: SemanticSettlement,
    bounds: MapStoryMarkerBounds,
    firstReading: boolean,
  ): void {
    const visual = this.characters[presence.characterId];
    const trigger = document.createElement('button');
    trigger.className = 'story-avatar map-reading-avatar';
    if (presence.characterId === 'cafe-regular') trigger.classList.add('map-reading-avatar-girl');
    trigger.title = `${visual.label}：${settlement.title}`;
    trigger.setAttribute('aria-label', trigger.title);
    trigger.append(storyVisual(visual.avatar, 'story-avatar-art'));
    const marker = this.addForeignObject(svg, bounds, trigger, () =>
      this.openReadingCard(trigger, presence, settlement, firstReading),
    );
    marker.setAttribute('data-reading-character', presence.characterId);
  }

  private addForeignObject(
    svg: SVGSVGElement,
    bounds: MapStoryMarkerBounds,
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
    marker.setAttribute('height', String(MAP_STORY_MARKER_HEIGHT));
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
    firstReading: boolean,
  ): void {
    const visual = this.characters[presence.characterId];
    this.card.replaceChildren();
    const speaker = document.createElement('p');
    speaker.className = 'story-speaker';
    speaker.textContent = visual.name;
    const line = document.createElement('p');
    line.setAttribute('role', 'status');
    const title = settlement.title || '这一页';
    line.textContent =
      (firstReading && visual.firstReadingLine?.replaceAll('{title}', () => title)) ||
      mapInvitation(presence.item.reason, title);
    if (presence.characterId === 'cafe-regular' && this.narrator) {
      void this.narrator
        .lineFor({
          characterId: presence.characterId,
          pageId: presence.item.pageId,
          selectedAt: presence.selectedAt,
          revisitTitle: firstReading ? undefined : title,
        })
        .then(
          (text) => {
            if (text && this.activeTrigger === trigger && this.card.contains(line))
              line.textContent = text;
          },
          () => {},
        );
    }
    const copy = document.createElement('p');
    copy.className = 'map-reading-copy';
    copy.textContent = readingReasonCopy(presence.item.reason);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'map-control story-open-note';
    open.textContent = '去读这一页';
    open.onclick = () => {
      open.disabled = true;
      const guide = this.card.querySelector<HTMLButtonElement>('.story-follow');
      if (guide) guide.disabled = true;
      let opened = false;
      try {
        opened = this.openNote(presence.item.pageId);
      } catch {
        opened = false;
      }
      if (!opened) {
        status.textContent = '这一页暂时打不开了。';
        if (guide) guide.disabled = false;
        open.disabled = false;
        return;
      }
      void this.director.consumeMap(presence.characterId, presence.item.pageId).then(
        () => {
          this.say?.('已记下这次阅读邀约。');
          if (this.stage && this.semantics) void this.show(this.stage, this.semantics);
        },
        () => {
          status.textContent = '已打开笔记。这次邀约暂时没能记下来。';
          if (guide) guide.disabled = false;
          open.disabled = false;
        },
      );
    };
    this.card.append(speaker, line, copy, open);
    const outgoing = this.semantics?.routes.filter(
      (route) =>
        route.kind === 'reference' &&
        route.sourcePageId === presence.item.pageId &&
        route.targetPageId !== presence.item.pageId,
    );
    if (this.follow && outgoing?.length) {
      const guide = document.createElement('button');
      guide.type = 'button';
      guide.className = 'map-control story-follow';
      guide.textContent = '沿着她的书签走';
      guide.onclick = () => {
        const started = this.follow?.(presence.item.pageId, () => {
          void this.director.consumeMap(presence.characterId, presence.item.pageId).then(
            () => {
              this.say?.('已记下这次阅读邀约。');
              if (this.stage && this.semantics) void this.show(this.stage, this.semantics);
            },
            () => this.say?.('已打开笔记。这次邀约暂时没能记下来。'),
          );
        });
        if (!started) status.textContent = '当前视野没有可走的路线。';
      };
      this.card.append(guide);
    }
    this.card.append(status);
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
