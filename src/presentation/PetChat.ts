import content from './pet-chat.json';
import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';

export const PET_CHAT_MAX_LENGTH = 40;
const MAX_PHRASES = 200;
const FIRST_DELAY_MIN = 9000;
const FIRST_DELAY_RANGE = 5000;
const NEXT_DELAY_MIN = 50000;
const NEXT_DELAY_RANGE = 40000;
const HIDDEN_RETRY = 15000;
const SHOW_MS = 7000;
const FADE_MS = 260;

export function petChatPhrases(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const { version, phrases } = value as { version?: unknown; phrases?: unknown };
  if (version !== 1 || !Array.isArray(phrases)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of phrases) {
    if (result.length >= MAX_PHRASES) break;
    if (typeof item !== 'string') continue;
    const phrase = item.replace(/\s+/g, ' ').trim();
    if (!phrase || Array.from(phrase).length > PET_CHAT_MAX_LENGTH || seen.has(phrase)) continue;
    seen.add(phrase);
    result.push(phrase);
  }
  return result;
}

/** Build-time/test validation for the editable content file. Runtime parsing stays tolerant. */
export function validatePetChatContent(value: unknown): void {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('聊天内容不是对象');
  const { version, phrases } = value as { version?: unknown; phrases?: unknown };
  if (version !== 1) throw new Error('聊天内容版本不正确');
  if (!Array.isArray(phrases)) throw new Error('聊天内容缺少 phrases 数组');
  if (phrases.length > MAX_PHRASES) throw new Error(`聊天内容最多 ${MAX_PHRASES} 条`);
  const seen = new Set<string>();
  phrases.forEach((item, index) => {
    if (typeof item !== 'string') throw new Error(`聊天内容第 ${index + 1} 条不是文字`);
    const phrase = item.replace(/\s+/g, ' ').trim();
    if (!phrase) throw new Error(`聊天内容第 ${index + 1} 条为空`);
    if (Array.from(phrase).length > PET_CHAT_MAX_LENGTH)
      throw new Error(`聊天内容第 ${index + 1} 条超过 ${PET_CHAT_MAX_LENGTH} 字`);
    if (seen.has(phrase)) throw new Error(`聊天内容第 ${index + 1} 条重复`);
    seen.add(phrase);
  });
}

export const PET_CHAT_PHRASES = petChatPhrases(content);

/** Draw from a shuffled bag so a session does not repeat a phrase until it has used them all. */
export class PhraseBag {
  private remaining: string[] = [];
  private last?: string;
  constructor(
    private readonly phrases: readonly string[],
    private readonly random: () => number = Math.random,
  ) {}
  next(): string | undefined {
    if (!this.phrases.length) return undefined;
    if (!this.remaining.length) this.refill();
    let phrase = this.remaining.pop()!;
    if (phrase === this.last && this.remaining.length) {
      this.remaining.push(phrase);
      phrase = this.remaining.shift()!;
    }
    this.last = phrase;
    return phrase;
  }
  private refill() {
    const phrases = [...this.phrases];
    for (let index = phrases.length - 1; index > 0; index--) {
      const swap = Math.floor(this.random() * (index + 1));
      [phrases[index], phrases[swap]] = [phrases[swap], phrases[index]];
    }
    this.remaining = phrases;
  }
}

/**
 * Ambient pet speech. Phrases stay inside the scene, never announce through a
 * live region and only appear while the pet is equipped, awake and visible.
 */
export class PetChat {
  private readonly bubble: HTMLElement;
  private readonly text: HTMLElement;
  private readonly dashboard: HTMLElement;
  private readonly bag: PhraseBag;
  private readonly hasPhrases: boolean;
  private hasPet = false;
  private sleeping = false;
  private open = false;
  private nextTimer?: number;
  private hideTimer?: number;

  constructor(
    private readonly host: GamifyView,
    phrases: readonly string[] = PET_CHAT_PHRASES,
    random: () => number = Math.random,
  ) {
    this.bubble = required(host.root, '.pet-bubble');
    this.text = required(this.bubble, '.pet-bubble-text');
    this.dashboard = required(host.root, '.dashboard');
    this.bag = new PhraseBag(phrases, random);
    this.hasPhrases = phrases.length > 0;
  }

  private get active() {
    return !this.host.destroyed && this.hasPhrases && this.hasPet && !this.sleeping && this.open;
  }

  setPet(hasPet: boolean, sleeping: boolean) {
    const active = this.active;
    this.hasPet = hasPet;
    this.sleeping = sleeping;
    if (active === this.active) return;
    if (!this.active) {
      this.dismiss(true);
      return;
    }
    this.schedule(FIRST_DELAY_MIN + Math.random() * FIRST_DELAY_RANGE);
  }

  setOpen(open: boolean) {
    const active = this.active;
    this.open = open;
    if (active === this.active) return;
    if (!this.active) {
      this.dismiss(true);
      return;
    }
    this.schedule(FIRST_DELAY_MIN + Math.random() * FIRST_DELAY_RANGE);
  }

  destroy() {
    this.dismiss(true);
  }

  private schedule(delay: number) {
    if (!this.active || this.nextTimer !== undefined || this.hideTimer !== undefined) return;
    this.nextTimer = this.host.later(() => {
      this.nextTimer = undefined;
      if (!this.active || document.hidden || this.host.card.hidden || this.dashboard.hidden) {
        this.schedule(HIDDEN_RETRY);
        return;
      }
      this.show();
    }, delay);
  }

  private show() {
    const phrase = this.bag.next();
    if (!phrase) return;
    this.text.textContent = phrase;
    this.bubble.hidden = false;
    this.bubble.classList.remove('show');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('show');
    this.hideTimer = this.host.later(() => {
      this.hideTimer = undefined;
      this.dismiss(false);
      this.schedule(NEXT_DELAY_MIN + Math.random() * NEXT_DELAY_RANGE);
    }, SHOW_MS);
  }

  private dismiss(immediate: boolean) {
    this.bubble.classList.remove('show');
    if (immediate) {
      this.bubble.hidden = true;
      return;
    }
    this.host.later(() => {
      if (!this.bubble.classList.contains('show')) this.bubble.hidden = true;
    }, FADE_MS);
  }
}
