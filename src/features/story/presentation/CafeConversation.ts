import { windowPages } from '../application/WindowJournal.js';
import { WindowBook } from './WindowBook.js';
import { createUuid } from '../../progress/domain/uuid.js';
import { CafeChat, type CafeChatContext, type CafeChatDeps } from '../application/CafeChat.js';
import type { CafeVisit } from '../application/CafeJournal.js';
import type { CafePreferences } from '../application/CafeChatPorts.js';
import type { StoryCodePortrait } from '../application/StoryContent.js';
import {
  cafeButton,
  CafeEchoStream,
  type CafeEchoMemory,
  type CafeEchoTrace,
} from './CafeEchoStream.js';
import { describeCafeTrace } from './CafeTraceCopy.js';

function reactionSprite(expression: string): StoryCodePortrait {
  return { character: 'cafe-regular', pose: 'bust', expression };
}

function shorten(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > limit ? clean.slice(0, limit) + '…' : clean;
}

const idleStatus = '她合上书，正在看雨。';

export type CafeConversationDeps = Omit<CafeChatDeps, 'newId'> & { newId?: () => string };

/** Her corner: status, echo stream and low-pressure controls for one cafe visit. */
export class CafeConversation {
  readonly element = document.createElement('div');
  private readonly chat: CafeChat;
  private readonly statusMain = document.createElement('span');
  private readonly statusExtra = document.createElement('span');
  private readonly visibility = document.createElement('div');
  private readonly visibilityButton: HTMLButtonElement;
  private readonly memoryToggle = document.createElement('input');
  private readonly windowToggle = document.createElement('input');
  private readonly preview = document.createElement('div');
  readonly book = new WindowBook(this.element);
  private readonly echo: CafeEchoStream;
  private readonly status = document.createElement('div');
  private readonly bookmark = document.createElement('details');
  private visits: readonly CafeVisit[] = [];
  private pending?: Promise<void>;
  private preferences: CafePreferences;

  constructor(
    private readonly deps: CafeConversationDeps,
    private readonly showPortrait: (sprite?: StoryCodePortrait) => void,
    private readonly onStarted?: () => void,
  ) {
    this.chat = new CafeChat({ ...deps, newId: deps.newId ?? createUuid }, createUuid());
    this.preferences = deps.preferences.read();
    this.element.className = 'cafe-conversation';
    const header = document.createElement('header');
    header.className = 'cafe-corner-header';
    const title = document.createElement('span');
    title.className = 'cafe-corner-title';
    title.textContent = '她的角落';
    const tools = document.createElement('div');
    tools.className = 'cafe-corner-tools';
    this.visibilityButton = cafeButton('她能看到什么', () => this.toggleVisibility());
    this.visibilityButton.className = 'cafe-text-button';
    this.visibilityButton.setAttribute('aria-expanded', 'false');
    this.visibilityButton.setAttribute('aria-controls', 'cafe-visibility');
    tools.append(this.visibilityButton);
    header.append(title, tools);

    const statusLine = document.createElement('p');
    statusLine.className = 'cafe-status';
    statusLine.setAttribute('aria-live', 'polite');
    this.statusMain.className = 'cafe-status-main';
    this.statusExtra.className = 'cafe-status-extra';
    this.statusExtra.hidden = true;
    statusLine.append(this.statusMain, this.statusExtra);

    this.visibility.id = 'cafe-visibility';
    this.visibility.className = 'cafe-visibility';
    this.visibility.hidden = true;
    const note = document.createElement('p');
    note.className = 'cafe-visibility-note';
    note.textContent = '这两个开关控制她能使用的记忆和页面片段。';
    const memoryLabel = document.createElement('label');
    this.memoryToggle.type = 'checkbox';
    this.memoryToggle.onchange = () =>
      this.savePreferences(
        { ...this.preferences, shareMemory: this.memoryToggle.checked },
        () => (this.memoryToggle.checked = this.preferences.shareMemory),
      );
    memoryLabel.append(this.memoryToggle, ' 她的记忆');
    const windowLabel = document.createElement('label');
    this.windowToggle.type = 'checkbox';
    this.windowToggle.onchange = () =>
      this.savePreferences(
        { ...this.preferences, shareReadingWindow: this.windowToggle.checked },
        () => (this.windowToggle.checked = this.preferences.shareReadingWindow),
      );
    windowLabel.append(this.windowToggle, ' 最近读写的页面');
    this.preview.className = 'cafe-visibility-preview';
    this.visibility.append(note, memoryLabel, windowLabel, this.preview);

    this.echo = new CafeEchoStream(this.chat.visitId);
    this.status.className = 'cafe-conversation-status';
    this.status.setAttribute('role', 'status');
    this.element.append(
      header,
      statusLine,
      this.visibility,
      this.echo.element,
      this.bookmark,
      this.book.element,
      this.status,
    );
    this.bookmark.className = 'cafe-bookmark';
    this.bookmark.hidden = true;
    this.syncPreferences();
    this.updateStatus();
    this.updateControls();
  }

  get settled(): Promise<void> | undefined {
    return this.pending;
  }

  private idle = idleStatus;
  start(context: CafeChatContext = {}): void {
    this.idle =
      context.weather === 'snow'
        ? '她在看窗外落雪。'
        : context.weather && context.weather !== 'rain'
          ? '她合上书，望向街角。'
          : idleStatus;
    this.perform(async () => {
      this.visits = await this.chat.start(context);
      this.render(true);
      this.showLatestPortrait();
      this.onStarted?.();
      const enriched = await this.chat.enrichOpening();
      if (enriched !== this.visits) {
        this.visits = enriched;
        this.render(false);
        this.showLatestPortrait();
      }
    }, '咖啡屋暂时没能打开这次来访。');
  }

  async receiveNotice(text: string, expression: string): Promise<boolean> {
    if (this.pending) await this.pending;
    if (!this.element.isConnected) return false;
    try {
      this.visits = await this.chat.receiveNotice(text, expression);
      this.render(true);
      this.showPortrait(reactionSprite(expression));
      return true;
    } catch {
      return false;
    }
  }

  restore(focus = false): void {
    this.showLatestPortrait();
    this.render(true);
    if (focus) this.echo.focus();
  }

  private render(followLatest: boolean): void {
    this.echo.update(
      this.visits,
      followLatest,
      this.preferences.developerTools ? this.traceViews() : [],
      this.memoryEcho(),
    );
    const impression = this.chat.impression;
    if (!impression) this.bookmark.open = false;
    this.bookmark.hidden = !impression;
    this.bookmark.ontoggle = () => {
      if (this.bookmark.open) this.bookmark.scrollIntoView({ block: 'nearest' });
    };
    this.bookmark.replaceChildren();
    if (impression) {
      const summary = document.createElement('summary');
      summary.textContent = '书签 · 她想起了什么';
      const reason = document.createElement('p');
      reason.textContent = '编年史里写着，' + impression.reason + ' 故事是她的联想。';
      const dismiss = cafeButton('这次联想不合适', () => {
        this.perform(async () => {
          this.visits = await this.chat.correctImpression();
          this.bookmark.open = false;
          this.render(false);
          this.echo.focus();
        }, '暂时无法更新这条联想。');
      });
      this.bookmark.append(summary, reason, dismiss);
    }
    this.book.update(
      windowPages(this.visits, this.chat.visitId, this.preferences),
      this.preferences.shareMemory,
    );
    this.updateStatus();
    if (!this.visibility.hidden) this.updateVisibilityPreview();
    this.updateControls();
  }

  refreshFromSettings() {
    this.preferences = this.deps.preferences.read();
    this.visits = this.deps.journal.read();
    this.syncPreferences();
    this.render(false);
  }

  dismissLayer() {
    if (this.book.close()) return true;
    if (this.visibility.hidden) return false;
    this.toggleVisibility();
    this.visibilityButton.focus();
    return true;
  }

  private updateStatus(): void {
    const pages = this.chat.pageList();
    const moment = this.chat.currentEntries.find((entry) =>
      entry.event?.startsWith('moment:'),
    )?.event;
    if (moment === 'moment:recall') this.statusMain.textContent = '她把书摊在桌上，指尖压着页角。';
    else if (moment === 'moment:opened-page')
      this.statusMain.textContent = '她把地图折好，往你这边挪了挪。';
    else this.statusMain.textContent = pages.length ? `她正看着《${pages[0].title}》` : this.idle;
    const prior = this.visits.filter(
      (visit) => visit.id !== this.chat.visitId && visit.entries.length > 0,
    );
    const last = prior.length ? Math.max(...prior.map(({ startedAt }) => startedAt)) : undefined;
    const days = last === undefined ? 0 : Math.floor((Date.now() - last) / 86_400_000);
    this.statusExtra.hidden = days < 1;
    this.statusExtra.textContent = days >= 1 ? `距上次见面已有 ${days} 天。` : '';
  }

  private memoryEcho(): CafeEchoMemory | undefined {
    const entries = this.chat.currentEntries;
    const recallIndex = entries.findIndex((entry) => entry.event === 'moment:recall');
    if (recallIndex === -1) return undefined;
    const memory = this.chat.recalledMemory();
    if (!memory) return undefined;
    const anchor = entries[recallIndex + 1] ?? entries[recallIndex];
    if (memory.kind === 'note' || memory.pageId) {
      const title =
        (memory.pageId
          ? this.chat.pageList().find((page) => page.pageId === memory.pageId)?.title
          : undefined) ??
        memory.title ??
        memory.text.split('：')[0] ??
        memory.text;
      return { afterEntryId: anchor.id, text: `《${title}》` };
    }
    if (memory.kind === 'remembered')
      return { afterEntryId: anchor.id, text: shorten(memory.text, 60) };
    return { afterEntryId: anchor.id, text: `「${shorten(memory.text, 60)}」` };
  }

  private traceViews(): readonly CafeEchoTrace[] {
    const memories = this.chat.memoryList();
    const pages = this.chat.pageList();
    return this.chat.traceList().map((trace) => ({
      entryId: trace.entryId,
      lines: describeCafeTrace(trace, memories, pages),
    }));
  }

  private toggleVisibility(): void {
    this.visibility.hidden = !this.visibility.hidden;
    this.visibilityButton.setAttribute('aria-expanded', String(!this.visibility.hidden));
    if (!this.visibility.hidden) this.updateVisibilityPreview();
  }

  private updateVisibilityPreview(): void {
    this.preview.replaceChildren();
    const memoryBlock = this.block('她的记忆');
    if (!this.preferences.shareMemory) memoryBlock.append(this.line('已关闭。'));
    else {
      const memories = [...this.chat.memoryList()].sort((a, b) => b.createdAt - a.createdAt);
      memoryBlock.append(this.line(`共 ${memories.length} 条`));
      for (const entry of memories.slice(0, 2))
        memoryBlock.append(this.line(shorten(entry.text, 36)));
    }
    const pageBlock = this.block('最近读写的页面');
    const pages = this.chat.pageList();
    if (!this.preferences.shareReadingWindow) pageBlock.append(this.line('已关闭。'));
    else if (!pages.length) pageBlock.append(this.line('她现在没有看到页面。'));
    else
      for (const page of pages.slice(0, 3))
        pageBlock.append(
          this.line(`《${page.title}》${page.text ? '：' + shorten(page.text, 36) : ''}`),
        );
    this.preview.append(memoryBlock, pageBlock);
  }

  private block(title: string): HTMLElement {
    const block = document.createElement('div');
    block.className = 'cafe-visibility-block';
    const heading = document.createElement('strong');
    heading.textContent = title;
    block.append(heading);
    return block;
  }

  private line(text: string): HTMLElement {
    const line = document.createElement('p');
    line.textContent = text;
    return line;
  }

  private savePreferences(next: CafePreferences, revert: () => void): void {
    this.perform(
      async () => {
        await this.chat.savePreferences(next);
        this.preferences = next;
        this.syncPreferences();
        this.render(false);
      },
      () => {
        revert();
        this.syncPreferences();
        return '设置暂时没能保存。';
      },
    );
  }

  private syncPreferences(): void {
    this.memoryToggle.checked = this.preferences.shareMemory;
    this.windowToggle.checked = this.preferences.shareReadingWindow;
    this.visibilityButton.hidden = !this.preferences.developerTools;
    if (!this.preferences.developerTools) {
      this.visibility.hidden = true;
      this.visibilityButton.setAttribute('aria-expanded', 'false');
    }
    if (!this.visibility.hidden) this.updateVisibilityPreview();
  }

  private showLatestPortrait(): void {
    const last = [...this.chat.currentEntries].reverse().find((entry) => entry.expression);
    this.showPortrait(last?.expression ? reactionSprite(last.expression) : undefined);
  }

  private perform(
    work: () => Promise<void>,
    error: string | (() => string) = '刚才的交谈暂时存不下来，可以重试。',
  ): void {
    if (this.pending) return;
    this.status.textContent = '';
    this.pending = Promise.resolve()
      .then(work)
      .catch(() => {
        this.status.textContent = typeof error === 'function' ? error() : error;
      })
      .finally(() => {
        this.pending = undefined;
        this.updateControls();
      });
    this.updateControls();
  }

  private updateControls(): void {
    const busy = !!this.pending;
    this.visibilityButton.disabled = busy;
    this.memoryToggle.disabled = busy;
    this.windowToggle.disabled = busy;
  }
}
