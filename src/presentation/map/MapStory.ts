import type { Story, StoryMapEncounter } from '../../features/story/application/Story.js';
import { storyImage } from '../../features/story/presentation/StoryArt.js';
import type { WorldSemantics } from '../../features/world/application/semantics/WorldSemantics.js';

/** Projects encounters onto rendered settlements, outside the exported map. */
export class MapStory {
  private readonly card = document.createElement('section');
  private markers: SVGForeignObjectElement[] = [];
  private activeTrigger?: HTMLButtonElement;

  constructor(
    panel: HTMLElement,
    private readonly story: Story,
  ) {
    this.card.className = 'map-story-card';
    this.card.hidden = true;
    this.card.setAttribute('aria-label', '地图相遇');
    const stage = panel.querySelector('.map-stage');
    stage?.setAttribute('role', 'region');
    stage?.after(this.card);
  }

  clear(): void {
    for (const marker of this.markers) marker.remove();
    this.markers = [];
    this.close();
    this.card.replaceChildren();
  }

  show(stage: HTMLElement, semantics?: WorldSemantics): void {
    this.clear();
    const svg = stage.querySelector<SVGSVGElement>('.map-canvas svg');
    if (!svg || !semantics) return;
    const anchors = new Map<string, SVGCircleElement>();
    for (const hit of svg.querySelectorAll('.map-hit[data-page-id]:not(.map-site)')) {
      const id = hit.getAttribute('data-page-id');
      const circle = hit.querySelector('circle');
      if (id && circle) anchors.set(id, circle);
    }
    try {
      const encounters = this.story.map(
        semantics.settlements
          .filter((settlement) => anchors.has(settlement.pageId))
          .map(({ pageId, regionId, title, incomingReferences, childCount }) => ({
            pageId,
            regionId,
            title,
            incomingReferences,
            childCount,
          })),
      );
      const occupied = new Set<string>();
      for (const encounter of encounters) {
        const pageId = encounter.anchor.pageId;
        const anchor = anchors.get(pageId);
        if (!anchor) continue;
        this.addMarker(svg, anchor, encounter, occupied.has(pageId));
        occupied.add(pageId);
      }
    } catch {
      // An unavailable story record should leave the map usable.
    }
  }

  private addMarker(
    svg: SVGSVGElement,
    anchor: SVGCircleElement,
    encounter: StoryMapEncounter,
    sharedAnchor: boolean,
  ): void {
    const marker = document.createElementNS(
      svg.namespaceURI,
      'foreignObject',
    ) as SVGForeignObjectElement;
    marker.setAttribute('class', 'map-story-marker');
    marker.setAttribute('data-anchor-page-id', encounter.anchor.pageId);
    marker.setAttribute('data-story-visitor', encounter.visitor);
    const anchorX = Number(anchor.getAttribute('cx'));
    const width = Number(svg.getAttribute('width')) || 640;
    marker.setAttribute('x', String(anchorX + (anchorX + 40 > width ? -40 : 8)));
    const height = Number(svg.getAttribute('height')) || 360;
    const top = Math.max(0, Math.min(height - 66, Number(anchor.getAttribute('cy')) - 30));
    marker.setAttribute('y', String(top + (sharedAnchor ? 34 : 0)));
    marker.setAttribute('width', '32');
    marker.setAttribute('height', '32');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'story-avatar';
    trigger.setAttribute('aria-label', encounter.label);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.append(storyImage(encounter.avatar, 'story-avatar-art'));
    let hasStartingPage = encounter.selected;
    trigger.onclick = (event) => {
      event.stopPropagation();
      const wasActive = this.activeTrigger === trigger;
      this.close();
      if (!wasActive)
        this.open(encounter, hasStartingPage, trigger, () => {
          hasStartingPage = true;
        });
    };
    marker.append(trigger);
    svg.append(marker);
    this.markers.push(marker);
  }

  private close(): void {
    this.card.hidden = true;
    this.activeTrigger?.setAttribute('aria-expanded', 'false');
    this.activeTrigger = undefined;
  }

  private open(
    encounter: StoryMapEncounter,
    selected: boolean,
    trigger: HTMLButtonElement,
    markSelected: () => void,
  ): void {
    const line = document.createElement('p');
    line.setAttribute('role', 'status');
    this.card.replaceChildren(line);
    this.card.hidden = false;
    this.activeTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    if (selected) {
      line.textContent = encounter.recalled;
      return;
    }
    line.textContent = encounter.introduction;
    const form = document.createElement('form');
    const picker = document.createElement('select');
    picker.setAttribute('aria-label', '选一篇起点笔记');
    for (const page of encounter.pages)
      picker.add(new Option(page.title || '未命名笔记', page.pageId));
    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.textContent = '就从这页开始';
    form.append(picker, confirm);
    this.card.append(form);
    picker.focus({ preventScroll: true });
    form.onsubmit = async (event) => {
      event.preventDefault();
      confirm.disabled = true;
      try {
        await this.story.select(encounter, picker.value);
        markSelected();
        if (this.card.contains(form)) {
          line.textContent = encounter.confirmed;
          form.remove();
          trigger.focus({ preventScroll: true });
        }
      } catch {
        line.textContent = '起点没能记下来。可以再试一次。';
        confirm.disabled = false;
      }
    };
  }
}
