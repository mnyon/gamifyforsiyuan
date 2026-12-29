import {
  regionalDirectories,
  type RegionalDirectory,
} from '../../features/world/application/semantics/RegionalDirectories.js';
import type { RegionalNote } from '../../features/world/application/semantics/RegionalNotes.js';
import { required } from '../elements.js';

/** Complete directory navigation for the region, including pages outside the drawing budget. */
export class MapDirectoryPanel {
  private readonly element: HTMLElement;
  private groups: RegionalDirectory[] = [];
  private path: RegionalDirectory[] = [];
  private showRoot = true;

  constructor(
    private readonly panel: HTMLElement,
    private readonly openNote: (id: string) => void,
  ) {
    this.element = required(panel, '.map-directory-panel');
    panel.addEventListener('click', (event) => this.onMapAction(event));
    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') this.onMapAction(event);
    });
  }

  setPages(pages: readonly RegionalNote[], showRoot = true): void {
    this.groups = regionalDirectories(pages);
    this.path = [];
    this.showRoot = showRoot;
    this.render();
  }

  private onMapAction(event: Event): void {
    const marker = (event.target as Element | null)?.closest('[data-map-directory]');
    if (!marker) return;
    const group = this.groups.find(({ id }) => id === marker.getAttribute('data-map-directory'));
    if (!group) return;
    event.preventDefault();
    this.visit([group]);
  }

  private visit(path: RegionalDirectory[]): void {
    this.path = path;
    this.render();
    this.element.querySelector('h4')?.focus({ preventScroll: true });
  }

  private button(label: string, activate: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-control';
    button.textContent = label;
    button.onclick = activate;
    return button;
  }

  private noteButton(note: RegionalNote): HTMLButtonElement {
    return this.button(`▤ ${note.title}`, () => this.openNote(note.pageId));
  }

  private render(): void {
    const active = this.path.at(-1);
    for (const marker of this.panel.querySelectorAll('[data-map-directory]'))
      marker.classList.toggle(
        'is-selected',
        Boolean(active) && marker.getAttribute('data-map-directory') === this.path[0]?.id,
      );
    for (const note of this.panel.querySelectorAll('[data-directory-owner]'))
      note.classList.toggle(
        'is-selected',
        Boolean(active) && note.getAttribute('data-directory-owner') === active?.id,
      );
    this.element.hidden = !this.groups.length || (!this.showRoot && !active);
    this.element.replaceChildren();
    if (this.element.hidden) return;
    const heading = document.createElement('h4');
    heading.tabIndex = -1;
    heading.textContent = active ? this.path.map(({ title }) => title).join(' / ') : '区域目录';
    const list = document.createElement('ul');
    const add = (button: HTMLButtonElement) => {
      const row = document.createElement('li');
      row.append(button);
      list.append(row);
    };
    this.element.append(heading);
    if (active) {
      this.element.append(this.button('上一级目录', () => this.visit(this.path.slice(0, -1))));
      if (active.note) add(this.button('打开目录笔记', () => this.openNote(active.note!.pageId)));
    }
    for (const child of active?.children ?? this.groups) {
      add(
        this.button(`${child.title} · ${child.count} 篇`, () => this.visit([...this.path, child])),
      );
    }
    for (const note of active?.notes ?? []) add(this.noteButton(note));
    this.element.append(list);
  }
}
