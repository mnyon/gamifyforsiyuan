import type { CafeEntry, CafeVisit } from '../application/CafeJournal.js';

export interface CafeTranscriptTrace {
  entryId: string;
  lines: readonly string[];
}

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
  private readonly manage = cafeButton('管理记录', () => this.toggleManagement());
  private readonly visitsToShow = new Set<string>();
  private visits: readonly CafeVisit[] = [];
  private traces: readonly CafeTranscriptTrace[] = [];
  private managing = false;
  private pendingDelete?: HTMLButtonElement;
  private busy = false;

  constructor(
    private readonly visitId: string,
    private readonly remove: (visitId: string, entryId?: string) => void,
  ) {
    this.element.className = 'cafe-transcript';
    this.element.tabIndex = 0;
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', '来访记录');
    this.current.setAttribute('role', 'log');
    this.current.setAttribute('aria-label', '这次来访');
    this.manage.setAttribute('aria-pressed', 'false');
    this.element.append(this.more, this.earlier, this.current);
  }

  get managementControl(): HTMLButtonElement {
    return this.manage;
  }

  update(
    visits: readonly CafeVisit[],
    followLatest: boolean,
    traces: readonly CafeTranscriptTrace[] = [],
  ): void {
    const restoreManagementFocus = this.managing && this.element.matches(':focus-within');
    this.visits = visits;
    this.traces = traces;
    this.render();
    if (restoreManagementFocus) this.manage.focus({ preventScroll: true });
    if (followLatest) this.element.scrollTop = this.element.scrollHeight;
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
    this.manage.disabled = busy;
    for (const button of this.element.querySelectorAll('button')) button.disabled = busy;
  }

  private toggleManagement(): void {
    this.managing = !this.managing;
    this.manage.setAttribute('aria-pressed', String(this.managing));
    this.manage.textContent = this.managing ? '完成管理' : '管理记录';
    this.render();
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
    this.pendingDelete = undefined;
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
    if (earlier || this.managing) {
      const heading = document.createElement('header');
      heading.className = 'cafe-visit-date';
      heading.textContent = earlier
        ? new Date(visit.startedAt).toLocaleString('zh-CN')
        : '这次来访';
      if (earlier) section.tabIndex = -1;
      if (this.managing)
        heading.append(this.deleteButton('删除本次来访', () => this.remove(visit.id)));
      section.append(heading);
    }
    for (const entry of visit.entries) section.append(this.renderEntry(visit.id, entry));
    return section;
  }

  private renderEntry(visitId: string, entry: CafeEntry): HTMLElement {
    const row = document.createElement('div');
    row.className = 'cafe-entry-row cafe-entry-' + entry.kind;
    const text = document.createElement('p');
    if (entry.kind === 'reaction') {
      const name = document.createElement('span');
      name.className = 'cafe-entry-speaker';
      name.textContent = '少女';
      const emoji = document.createElement('span');
      emoji.className = 'cafe-entry-emoji';
      emoji.textContent = entry.text;
      text.append(name, emoji);
    } else {
      text.textContent = entry.text;
      if (entry.kind !== 'action') {
        const name = document.createElement('span');
        name.className = 'cafe-entry-speaker';
        name.textContent = entry.kind === 'girl' ? '少女' : '你';
        text.prepend(name);
      }
    }
    row.append(text);
    if (entry.kind === 'reaction' || entry.kind === 'girl') {
      const trace = this.traces.find((item) => item.entryId === entry.id);
      if (trace) {
        row.classList.add('cafe-entry-has-trace');
        const details = document.createElement('details');
        details.className = 'cafe-entry-trace';
        const summary = document.createElement('summary');
        summary.textContent = '她这次看到了什么';
        const list = document.createElement('ul');
        for (const line of trace.lines) {
          const item = document.createElement('li');
          item.textContent = line;
          list.append(item);
        }
        details.append(summary, list);
        row.append(details);
      }
    }
    if (this.managing)
      row.append(this.deleteButton('删除这句', () => this.remove(visitId, entry.id)));
    return row;
  }

  private deleteButton(label: string, run: () => void): HTMLButtonElement {
    const button = cafeButton(label, () => {
      if (this.pendingDelete === button) {
        this.pendingDelete = undefined;
        button.textContent = label;
        run();
      } else {
        if (this.pendingDelete) this.pendingDelete.textContent = this.pendingDelete.title;
        this.pendingDelete = button;
        button.textContent = '确认删除';
      }
    });
    button.title = label;
    button.disabled = this.busy;
    return button;
  }
}
