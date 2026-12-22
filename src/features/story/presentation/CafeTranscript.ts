import type { CafeEntry, CafeVisit } from '../application/CafeJournal.js';

export function cafeButton(label: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = run;
  return button;
}

/** Earlier visits are opened in the same scroll area as the current dialogue. */
export class CafeTranscript {
  readonly element = document.createElement('div');
  private readonly earlier = document.createElement('div');
  private readonly current = document.createElement('div');
  private readonly more = cafeButton('查看上次来访', () => this.openEarlier());
  private readonly visitsToShow = new Set<string>();
  private visits: readonly CafeVisit[] = [];
  private busy = false;

  constructor(private readonly visitId: string) {
    this.element.className = 'cafe-transcript';
    this.element.tabIndex = 0;
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', '来访记录');
    this.current.setAttribute('role', 'log');
    this.current.setAttribute('aria-label', '这次来访');
    this.element.append(this.more, this.earlier, this.current);
  }

  update(visits: readonly CafeVisit[], followLatest: boolean): void {
    this.visits = visits;
    this.render();
    if (followLatest) this.element.scrollTop = this.element.scrollHeight;
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
    for (const button of this.element.querySelectorAll('button')) button.disabled = busy;
  }

  private openEarlier(): void {
    const visit = this.nextEarlier();
    if (!visit) return;
    this.visitsToShow.add(visit.id);
    this.render();
    const section = this.earlier.querySelector<HTMLElement>('section');
    section?.focus({ preventScroll: true });
    this.element.scrollTop = this.more.hidden ? 0 : this.more.offsetHeight;
  }

  private nextEarlier(): CafeVisit | undefined {
    return [...this.visits]
      .reverse()
      .find(({ id }) => id !== this.visitId && !this.visitsToShow.has(id));
  }

  private render(): void {
    this.more.hidden = !this.nextEarlier();
    this.more.disabled = this.busy;
    this.more.textContent = this.visitsToShow.size ? '查看更早的来访' : '查看上次来访';
    const earlier = this.visits.filter(({ id }) => this.visitsToShow.has(id));
    this.earlier.replaceChildren(...earlier.map((visit) => this.renderVisit(visit, true)));
    const current = this.visits.find(({ id }) => id === this.visitId);
    this.current.replaceChildren(...(current ? [this.renderVisit(current, false)] : []));
  }

  private renderVisit(visit: CafeVisit, earlier: boolean): HTMLElement {
    const section = document.createElement('section');
    if (earlier) {
      const heading = document.createElement('header');
      heading.className = 'cafe-visit-date';
      heading.textContent = new Date(visit.startedAt).toLocaleString('zh-CN');
      section.tabIndex = -1;
      section.append(heading);
    }
    for (const entry of visit.entries) section.append(this.renderEntry(entry));
    return section;
  }

  private renderEntry(entry: CafeEntry): HTMLElement {
    const row = document.createElement('div');
    row.className = 'cafe-entry-row cafe-entry-' + entry.kind;
    const text = document.createElement('p');
    text.textContent = entry.text;
    if (entry.kind !== 'action') {
      const name = document.createElement('span');
      name.className = 'cafe-entry-speaker';
      name.textContent = entry.kind === 'girl' ? '少女' : '你';
      text.prepend(name);
    }
    row.append(text);
    return row;
  }
}
