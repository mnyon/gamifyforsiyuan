import type {
  Story,
  StoryMapEncounter,
  StoryMapRevisit,
  StoryStartingPage,
} from '../../features/story/application/Story.js';
import { storyImage } from '../../features/story/presentation/StoryArt.js';
import type { WorldSemantics } from '../../features/world/application/semantics/WorldSemantics.js';

interface StoryMarkerBounds {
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
  placed: readonly StoryMarkerBounds[],
): StoryMarkerBounds {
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

/** Projects encounters and revisits onto rendered settlements in the live map. */
export class MapStory {
  private readonly card = document.createElement('section');
  private markers: SVGForeignObjectElement[] = [];
  private activeTrigger?: HTMLButtonElement;

  constructor(
    panel: HTMLElement,
    private readonly story: Story,
    private readonly openNote: (pageId: string) => boolean,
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
      const locations = semantics.settlements.filter(({ pageId }) => anchors.has(pageId));
      const placed: StoryMarkerBounds[] = [];
      for (const encounter of this.story.map(locations)) {
        const pageId = encounter.anchor.pageId;
        const anchor = anchors.get(pageId);
        if (!anchor) continue;
        placed.push(this.addEncounterMarker(svg, anchor, encounter, placed));
      }
      for (const revisit of this.story.mapRevisits(locations)) {
        const anchor = anchors.get(revisit.page.pageId);
        if (!anchor) continue;
        placed.push(this.addRevisitMarker(svg, anchor, revisit, placed));
      }
    } catch {
      // An unavailable story record should leave the map usable.
    }
  }

  private addEncounterMarker(
    svg: SVGSVGElement,
    anchor: SVGCircleElement,
    encounter: StoryMapEncounter,
    placed: readonly StoryMarkerBounds[],
  ): StoryMarkerBounds {
    const newInvitation = !!encounter.followUpId && !encounter.startingPage;
    const width = newInvitation ? 148 : encounter.name ? 90 : 32;
    const bounds = placeMarker(svg, anchor, encounter.anchor.pageId, width, placed);
    const trigger = document.createElement('button');
    trigger.className = 'story-avatar';
    trigger.setAttribute(
      'aria-label',
      newInvitation ? encounter.label + ' · 新约定' : encounter.label,
    );
    trigger.append(storyImage(encounter.avatar, 'story-avatar-art'));
    if (encounter.name) {
      trigger.classList.add('story-avatar-named');
      const name = document.createElement('span');
      name.className = 'story-avatar-name';
      name.textContent = encounter.name;
      trigger.append(name);
    }
    if (newInvitation) {
      trigger.classList.add('story-avatar-invitation');
      const badge = document.createElement('span');
      badge.className = 'story-invitation-label';
      badge.textContent = '新约定';
      trigger.append(badge);
    }
    let startingPage = encounter.startingPage;
    const marker = this.addMarker(svg, bounds, trigger, () => {
      const line = this.openCard(trigger, encounter.name);
      this.openEncounter(encounter, startingPage, line, trigger, (page) => {
        startingPage = page;
        trigger.querySelector('.story-invitation-label')?.remove();
        trigger.classList.remove('story-avatar-invitation');
        trigger.setAttribute('aria-label', encounter.label);
      });
    });
    marker.setAttribute('data-story-visitor', encounter.visitor);
    return bounds;
  }

  private addRevisitMarker(
    svg: SVGSVGElement,
    anchor: SVGCircleElement,
    { page, speaker, text }: StoryMapRevisit,
    placed: readonly StoryMarkerBounds[],
  ): StoryMarkerBounds {
    const bounds = placeMarker(svg, anchor, page.pageId, 72, placed);
    const trigger = document.createElement('button');
    trigger.className = 'story-revisit';
    trigger.textContent = '旧约定';
    trigger.setAttribute('aria-label', `重访「${page.title || '未命名笔记'}」的旧约定`);
    this.addMarker(svg, bounds, trigger, () => {
      const line = this.openCard(trigger, speaker);
      line.textContent = text;
      this.addStartingPageButton(page, line);
    });
    return bounds;
  }

  private addMarker(
    svg: SVGSVGElement,
    bounds: StoryMarkerBounds,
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

  private close(): void {
    this.card.hidden = true;
    this.activeTrigger?.setAttribute('aria-expanded', 'false');
    this.activeTrigger = undefined;
  }

  private openCard(trigger: HTMLButtonElement, speaker?: string): HTMLElement {
    const line = document.createElement('p');
    line.setAttribute('role', 'status');
    this.card.replaceChildren(line);
    if (speaker) {
      const name = document.createElement('p');
      name.className = 'story-speaker';
      name.textContent = speaker;
      this.card.prepend(name);
    }
    this.card.hidden = false;
    this.activeTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    return line;
  }

  private openEncounter(
    encounter: StoryMapEncounter,
    startingPage: StoryStartingPage | undefined,
    line: HTMLElement,
    trigger: HTMLButtonElement,
    rememberPage: (page: StoryStartingPage) => void,
  ): void {
    if (encounter.agreement) {
      const agreement = document.createElement('p');
      agreement.className = 'story-agreement';
      agreement.textContent = encounter.agreement;
      this.card.append(agreement);
    }
    if (encounter.task) {
      const task = encounter.task;
      const progress = document.createElement('p');
      progress.className = 'story-task-progress';
      progress.textContent = task.completed
        ? `${task.label}已完成，可以回咖啡屋回报。`
        : `${task.label}进度：${task.current} / ${task.target}`;
      this.card.append(progress);
    }
    if (startingPage) {
      line.textContent = encounter.completed ?? encounter.recalled;
      this.addStartingPageButton(startingPage, line);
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
      const page = encounter.pages.find(({ pageId }) => pageId === picker.value);
      if (!page) return;
      confirm.disabled = true;
      try {
        await this.story.select(encounter, page.pageId);
        rememberPage(page);
        if (this.card.contains(form)) {
          line.textContent = encounter.confirmed;
          form.remove();
          this.addStartingPageButton(page, line);
          trigger.focus({ preventScroll: true });
        }
      } catch (error) {
        line.textContent =
          error instanceof Error && error.message
            ? error.message
            : '起点没能记下来。可以再试一次。';
        confirm.disabled = false;
      }
    };
  }

  private addStartingPageButton(page: StoryStartingPage, line: HTMLElement): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = page.title ? `打开起点笔记「${page.title}」` : '打开起点笔记';
    button.className = 'story-open-note';
    button.onclick = () => {
      try {
        if (this.openNote(page.pageId)) return;
      } catch {
        // The host can reject a page that is no longer available.
      }
      line.textContent = '暂时无法打开这篇笔记。';
    };
    this.card.append(button);
  }
}
