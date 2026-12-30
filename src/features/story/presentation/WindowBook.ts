import type { WindowPage } from '../application/WindowJournal.js';
import { keepsakeButton } from './CafeKeepsakes.js';
import { cafeButton } from './CafeEchoStream.js';

const bookArt = `<svg aria-hidden="true" viewBox="0 0 46 36" shape-rendering="crispEdges">
<path fill="#281c23" d="M4 8h31l9 17v5H7v-3H3z"/>
<path fill="#efd299" d="M7 17h29l5 9H8z"/>
<path fill="#86553c" d="M8 24h32v1H8z"/>
<path fill="#183532" d="M3 5h31l8 16H6v-2H3z"/>
<path fill="#376356" d="M5 6h27l7 13H6z"/>
<path stroke="#d7b66a" fill="none" d="M10 8h21l5 9H11z"/>
<path fill="#ffe1a2" d="M22 9l1 2 4 1-3 1-1 3-2-3-4-1 4-1z"/>
<path fill="#c94f5e" d="M29 22h5l2 11-4-2-3 3z"/></svg>`;

/** The green volume stays in the room. Only the reading surface changes. */
export class WindowBook {
  readonly trigger = cafeButton('', () => this.toggle());
  readonly element = document.createElement('section');
  readonly shelf = document.createElement('div');
  private readonly page = document.createElement('article');
  private readonly older = cafeButton('更早', () => this.turn(this.index + 1));
  private readonly newer = cafeButton('更近', () => this.turn(this.index - 1));
  private readonly back = cafeButton('合上手记', () => this.close());
  private pages: WindowPage[] = [];
  private index = 0;
  private enabled = true;
  constructor(private readonly corner: HTMLElement) {
    this.shelf.className = 'cafe-keepsakes';
    this.shelf.dataset.temporarilyHidden = '';
    this.trigger.className = 'window-book';
    this.trigger.dataset.temporarilyHidden = '';
    this.trigger.innerHTML = bookArt + '<span>窗边手记</span>';
    this.trigger.setAttribute('aria-controls', 'window-journal');
    this.trigger.setAttribute('aria-expanded', 'false');
    this.element.className = 'window-journal';
    this.element.id = 'window-journal';
    this.element.setAttribute('aria-label', '窗边手记');
    this.element.hidden = true;
    this.page.setAttribute('aria-live', 'polite');
    this.page.tabIndex = 0;
    const nav = document.createElement('nav');
    nav.append(this.older, this.back, this.newer);
    this.element.append(this.page, nav);
    this.element.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        this.turn(this.index + (e.key === 'ArrowLeft' ? 1 : -1));
      }
    };
  }
  update(pages: WindowPage[], enabled: boolean) {
    const last = this.pages[this.index];
    if (
      last &&
      enabled === this.enabled &&
      pages.length === this.pages.length &&
      pages.every(
        (p, i) =>
          p.at === this.pages[i].at &&
          p.words === this.pages[i].words &&
          p.action === this.pages[i].action &&
          p.keepsake === this.pages[i].keepsake,
      )
    )
      return;
    this.pages = pages;
    const seen = new Set<string>();
    this.shelf.replaceChildren();
    for (const [index, page] of pages.entries()) {
      if (!page.keepsake || seen.has(page.keepsake)) continue;
      seen.add(page.keepsake);
      const control = keepsakeButton(page.keepsake, () => {
        if (this.element.hidden) this.toggle();
        this.turn(index);
        this.page.focus({ preventScroll: true });
      });
      this.shelf.append(control);
    }
    this.enabled = enabled;
    if (!this.element.hidden)
      this.turn(
        Math.max(
          0,
          pages.findIndex((p) => p.at === last?.at && p.words === last.words),
        ),
      );
  }
  close() {
    if (this.element.hidden) return false;
    this.element.hidden = true;
    this.corner.classList.remove('reading-journal');
    this.page.replaceChildren();
    this.trigger.setAttribute('aria-expanded', 'false');
    this.trigger.focus({ preventScroll: true });
    return true;
  }
  private toggle() {
    if (this.close()) return;
    this.element.hidden = false;
    this.corner.classList.add('reading-journal');
    this.trigger.setAttribute('aria-expanded', 'true');
    this.turn(0);
    this.back.focus({ preventScroll: true });
  }
  private turn(index: number) {
    this.index = Math.min(Math.max(0, index), Math.max(0, this.pages.length - 1));
    const page = this.pages[this.index];
    const title = document.createElement('h3');
    title.textContent = page?.title ?? '窗边手记';
    const date = document.createElement('small');
    date.textContent = page
      ? new Date(page.at).toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '';
    const action = document.createElement('p');
    action.textContent = page?.action ?? '';
    const words = document.createElement('blockquote');
    words.textContent =
      page?.words ?? (this.enabled ? '纸页还是空的，里面夹着一枚书签。' : '已暂停使用记忆。');
    this.page.replaceChildren(date, title, action, words);
    this.page.scrollTop = 0;
    const focused = this.element.querySelector('button:focus');
    this.newer.disabled = this.index === 0;
    this.older.disabled = this.index >= this.pages.length - 1;
    if (focused?.matches(':disabled')) this.back.focus();
  }
}
