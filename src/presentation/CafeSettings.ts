import type { CafeVisit } from '../features/story/application/CafeJournal.js';
import { forgetCafeJournal } from '../features/story/application/CafeJournalAdmin.js';
import type {
  CafeMemoryStore,
  CafePreferences,
  CafePreferencesStore,
  CafeReactionLogStore,
} from '../features/story/application/CafeChatPorts.js';
import type { CafeJournalStore } from '../features/story/application/CafeJournal.js';

export interface CafeSettingsDeps {
  journal: CafeJournalStore;
  memory: CafeMemoryStore;
  traces: CafeReactionLogStore;
  preferences: CafePreferencesStore;
}

function entryCopy(entry: CafeVisit['entries'][number]): string {
  if (entry.kind === 'action') return entry.text;
  return (entry.kind === 'player' ? '你：' : '少女：') + entry.text;
}

/** Non-immersive cafe administration: visibility, developer tools and journal deletion. */
export class CafeSettings {
  readonly element = document.createElement('section');
  private readonly memoryToggle: HTMLInputElement;
  private readonly readingToggle: HTMLInputElement;
  private readonly richToggle: HTMLInputElement;
  private readonly developerToggle: HTMLInputElement;
  private readonly cadence = document.createElement('select');
  private readonly records = document.createElement('div');
  private readonly status = document.createElement('div');
  private preferences: CafePreferences;
  private readonly deps: CafeSettingsDeps;
  private pending = false;
  private pendingDelete?: HTMLButtonElement;

  constructor(
    journal: CafeJournalStore,
    memoryStore: CafeMemoryStore,
    traces: CafeReactionLogStore,
    preferencesStore: CafePreferencesStore,
    private readonly onChange?: () => void,
  ) {
    this.deps = { journal, memory: memoryStore, traces, preferences: preferencesStore };
    this.preferences = preferencesStore.read();
    this.element.className = 'cafe-settings';
    this.element.setAttribute('aria-labelledby', 'cafe-settings-heading');
    const heading = document.createElement('h2');
    heading.id = 'cafe-settings-heading';
    heading.textContent = '咖啡屋记录';
    const note = document.createElement('p');
    note.className = 'privacy';
    note.textContent =
      '来访记录可随思源工作空间同步，记忆和反应保存在当前设备。可以调整她能看到什么，或删除一句话、一次来访。';
    const memory = this.toggle('cafeShareMemory', '她的记忆');
    const reading = this.toggle('cafeShareReadingWindow', '最近读写的页面');
    const rich = this.toggle('cafeRichReply', '请她用更丰富的话回应（实验）');
    const developer = this.toggle('cafeDeveloperTools', '显示开发工具');
    this.memoryToggle = memory.input;
    this.readingToggle = reading.input;
    this.richToggle = rich.input;
    this.developerToggle = developer.input;
    this.memoryToggle.onchange = () =>
      this.save({ ...this.preferences, shareMemory: this.memoryToggle.checked });
    this.readingToggle.onchange = () =>
      this.save({ ...this.preferences, shareReadingWindow: this.readingToggle.checked });
    this.richToggle.onchange = () =>
      this.save({ ...this.preferences, richReplyEnabled: this.richToggle.checked });
    this.developerToggle.onchange = () =>
      this.save({ ...this.preferences, developerTools: this.developerToggle.checked });
    const richNote = document.createElement('p');
    richNote.className = 'privacy';
    richNote.textContent =
      '打开后，进店等有效开场会通过上方配置的 OpenAI-compatible API 生成 1–3 句回应，失败时保留本地台词。';
    const developerNote = document.createElement('p');
    developerNote.className = 'privacy';
    developerNote.textContent =
      '打开「显示开发工具」后，咖啡屋里才会出现「她能看到什么」的快速面板和页面预览。';
    const cadenceLabel = document.createElement('label');
    cadenceLabel.className = 'cafe-cadence';
    cadenceLabel.append('主动留话', this.cadence);
    this.cadence.append(
      new Option('安静 · 不主动提醒', 'quiet'),
      new Option('自然 · 间隔至少 12 小时', 'natural'),
      new Option('活跃 · 间隔至少 4 小时', 'lively'),
    );
    this.cadence.onchange = () =>
      this.save({ ...this.preferences, cadence: this.cadence.value as CafePreferences['cadence'] });
    this.records.className = 'cafe-records';
    this.status.className = 'form-status';
    this.status.setAttribute('role', 'status');
    this.element.append(
      heading,
      note,
      memory.label,
      reading.label,
      rich.label,
      richNote,
      cadenceLabel,
      developer.label,
      developerNote,
      this.records,
      this.status,
    );
    this.refresh();
  }

  refresh(): void {
    this.preferences = this.deps.preferences.read();
    this.cadence.value = this.preferences.cadence ?? 'natural';
    this.memoryToggle.checked = this.preferences.shareMemory;
    this.readingToggle.checked = this.preferences.shareReadingWindow;
    this.richToggle.checked = this.preferences.richReplyEnabled === true;
    this.developerToggle.checked = this.preferences.developerTools;
    this.renderRecords();
  }

  private toggle(name: string, text: string) {
    const label = document.createElement('label');
    label.className = 'sound';
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.name = name;
    label.append(control, ' ' + text);
    return { label, input: control };
  }

  private async save(next: CafePreferences): Promise<void> {
    if (this.pending) return;
    this.pending = true;
    this.cadence.disabled = true;
    const previous = this.preferences;
    try {
      await this.deps.preferences.update(() => next);
      this.preferences = next;
      this.status.removeAttribute('data-error');
      this.status.textContent = '已保存。';
    } catch {
      this.preferences = previous;
      this.cadence.value = previous.cadence ?? 'natural';
      this.memoryToggle.checked = previous.shareMemory;
      this.readingToggle.checked = previous.shareReadingWindow;
      this.richToggle.checked = previous.richReplyEnabled === true;
      this.developerToggle.checked = previous.developerTools;
      this.status.setAttribute('data-error', '');
      this.status.textContent = '设置暂时没能保存。';
    } finally {
      this.pending = false;
      this.cadence.disabled = false;
      this.onChange?.();
    }
  }

  private renderRecords(): void {
    this.pendingDelete = undefined;
    const visits = [...this.deps.journal.read()].sort((a, b) => b.startedAt - a.startedAt);
    if (!visits.length) {
      const empty = document.createElement('p');
      empty.className = 'cafe-records-empty';
      empty.textContent = '还没有来访记录。';
      this.records.replaceChildren(empty);
      return;
    }
    this.records.replaceChildren(...visits.map((visit) => this.renderVisit(visit)));
  }

  private renderVisit(visit: CafeVisit): HTMLElement {
    const section = document.createElement('section');
    section.className = 'cafe-record-visit';
    const header = document.createElement('header');
    header.className = 'cafe-record-date';
    const date = document.createElement('span');
    date.textContent = new Date(visit.startedAt).toLocaleString('zh-CN');
    header.append(
      date,
      this.deleteButton('删除本次来访', () => this.forget(visit.id)),
    );
    section.append(header);
    for (const entry of visit.entries) {
      const row = document.createElement('div');
      row.className = 'cafe-record-row';
      const text = document.createElement('p');
      text.textContent = entryCopy(entry);
      row.append(
        text,
        this.deleteButton('删除这句', () => this.forget(visit.id, entry.id)),
      );
      section.append(row);
    }
    return section;
  }

  private deleteButton(label: string, run: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = label;
    button.onclick = () => {
      if (this.pendingDelete === button) {
        this.pendingDelete = undefined;
        run();
        return;
      }
      if (this.pendingDelete) this.pendingDelete.textContent = this.pendingDelete.title;
      this.pendingDelete = button;
      button.textContent = '确认删除';
    };
    return button;
  }

  private async forget(visitId: string, entryId?: string): Promise<void> {
    if (this.pending) return;
    this.pending = true;
    this.status.removeAttribute('data-error');
    this.status.textContent = '正在删除……';
    try {
      await forgetCafeJournal(this.deps, visitId, entryId);
      this.renderRecords();
      this.status.textContent = '已删除。';
    } catch {
      this.status.setAttribute('data-error', '');
      this.status.textContent = '暂时没能删除记录。';
    } finally {
      this.pending = false;
      this.cadence.disabled = false;
      this.onChange?.();
    }
  }
}
