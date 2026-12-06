import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';

/**
 * Developer-only notebook/tag filter UI and its selected sets.
 * Regeneration is delegated to the owning `MapPanel` through `onChange`.
 */
export class MapFilterControls {
  private selectedNotebooks = new Set<string>();
  private selectedTags = new Set<string>();
  private visible = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly onChange: (atlas: NoteAtlas) => void,
  ) {}

  get notebooks(): ReadonlySet<string> {
    return this.selectedNotebooks;
  }

  get tags(): ReadonlySet<string> {
    return this.selectedTags;
  }

  hide(): void {
    this.element.hidden = true;
  }

  show(value = true): void {
    this.visible = value;
    this.element.hidden = !value;
  }

  render(atlas: NoteAtlas): void {
    const tagCounts = new Map<string, number>();
    for (const page of atlas.pages) {
      for (const tag of page.tags ?? []) {
        const value = tag.trim();
        if (value) tagCounts.set(value, (tagCounts.get(value) ?? 0) + 1);
      }
    }
    const tags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .slice(0, 10);
    const show = atlas.notebooks.length > 1 || tags.length > 0;
    if (!show) {
      this.element.hidden = true;
      return;
    }

    this.selectedNotebooks = new Set(atlas.notebooks.map((notebook) => notebook.id));
    this.selectedTags = new Set();
    this.element.replaceChildren();

    const row = (
      title: string,
      entries: { id: string; name: string }[],
      selected: Set<string>,
    ): void => {
      const line = document.createElement('div');
      line.className = 'map-filter-row';
      const heading = document.createElement('strong');
      heading.textContent = title;
      line.append(heading);
      for (const entry of entries) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = selected.has(entry.id);
        input.addEventListener('change', () => {
          if (input.checked) selected.add(entry.id);
          else selected.delete(entry.id);
          this.onChange(atlas);
        });
        const text = document.createElement('span');
        text.textContent = entry.name;
        label.append(input, text);
        line.append(label);
      }
      this.element.append(line);
    };

    row(
      '笔记本',
      atlas.notebooks.map((notebook) => ({ id: notebook.id, name: notebook.name })),
      this.selectedNotebooks,
    );
    if (tags.length) {
      row(
        '标签',
        tags.map(([tag]) => ({ id: tag, name: tag })),
        this.selectedTags,
      );
    }
    this.element.hidden = !this.visible;
  }

  options(atlas: NoteAtlas): unknown {
    const tags = new Set<string>();
    for (const page of atlas.pages) {
      for (const tag of page.tags ?? []) {
        const value = tag.trim();
        if (value) tags.add(value);
      }
    }
    return {
      notebooks: atlas.notebooks.map((notebook) => ({
        id: notebook.id,
        name: notebook.name,
      })),
      tags: [...tags].sort(),
    };
  }

  set(atlas: NoteAtlas, notebooks?: string[], tags?: string[]): void {
    this.selectedNotebooks = new Set(notebooks ?? atlas.notebooks.map((notebook) => notebook.id));
    this.selectedTags = new Set(tags ?? []);
    this.show(true);
    this.onChange(atlas);
  }
}
