import { currentMoment } from '../application/WindowJournal.js';
import type { CafeEntry, CafeVisit } from '../application/CafeJournal.js';

export interface CafeEchoTrace {
  entryId: string;
  lines: readonly string[];
}

export interface CafeEchoMemory {
  afterEntryId: string;
  text: string;
}

export function cafeButton(label: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = run;
  return button;
}

/** Echo stream of one visit: narration, her short voice, reactions and recalled memory. */
export class CafeEchoStream {
  readonly element = document.createElement('div');
  private visits: readonly CafeVisit[] = [];
  private traces: readonly CafeEchoTrace[] = [];
  private memory?: CafeEchoMemory;

  constructor(private readonly visitId: string) {
    this.element.className = 'cafe-echo';
    this.element.tabIndex = 0;
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-live', 'polite');
    this.element.setAttribute('aria-atomic', 'true');
    this.element.setAttribute('aria-label', '窗边此刻');
  }

  update(
    visits: readonly CafeVisit[],
    followLatest: boolean,
    traces: readonly CafeEchoTrace[] = [],
    memory?: CafeEchoMemory,
  ): void {
    this.visits = visits;
    this.traces = traces;
    this.memory = memory;
    this.render();
    if (followLatest) this.element.scrollTop = 0;
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  private render(): void {
    const entries = currentMoment(this.visits.find(({ id }) => id === this.visitId)?.entries ?? []);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'cafe-echo-line cafe-echo-empty';
      empty.textContent = '雨声很轻，她安静地坐着。';
      this.element.replaceChildren(empty);
      return;
    }
    const nodes: HTMLElement[] = [];
    for (const entry of entries) {
      nodes.push(this.renderEntry(entry));
      if (this.memory?.afterEntryId === entry.id) {
        const memory = document.createElement('p');
        memory.className = 'cafe-echo-line cafe-echo-memory';
        memory.textContent = this.memory.text;
        nodes.push(memory);
      }
    }
    this.element.replaceChildren(...nodes);
  }

  private renderEntry(entry: CafeEntry): HTMLElement {
    const row = document.createElement('div');
    row.className = 'cafe-echo-line cafe-echo-' + entry.kind;
    if (entry.kind === 'reaction') {
      const emoji = document.createElement('span');
      emoji.className = 'cafe-echo-emoji';
      emoji.textContent = entry.text;
      row.append(emoji);
    } else {
      const text = document.createElement('p');
      text.textContent = entry.text;
      row.append(text);
    }
    if (entry.kind === 'reaction' || entry.kind === 'girl') {
      const trace = this.traces.find((item) => item.entryId === entry.id);
      if (trace) {
        const details = document.createElement('details');
        details.className = 'cafe-echo-trace';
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
    return row;
  }
}
