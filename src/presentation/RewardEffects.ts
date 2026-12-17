import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import type { EffectEntry, FeedbackContext, Point } from './types.js';
import { CoinEffect, coinDestination, goldCounter, COIN_SELECTORS } from './CoinEffect.js';
import { resolveCoinSkin } from './coin-skins/skins.js';

/**
 * Reward and completion feedback: line effects, toasts, sparkles and the
 * settlement reward. The coin burst itself (timings, geometry, DOM, counter
 * flash) lives in CoinEffect; this class only decides *when* it runs, where it
 * starts and what it says. Caret coordination goes through the host's
 * delegating methods so previews can override them.
 */
export class RewardEffects {
  effects = new Set<EffectEntry>();
  readonly coin: CoinEffect;
  coinSkin = resolveCoinSkin();
  toastTimer?: number;
  constructor(private readonly host: GamifyView) {
    this.coin = new CoinEffect(host);
  }
  visibleTodo({ blockId, element }: FeedbackContext = {}) {
    const candidates = element?.isConnected
      ? [element]
      : blockId
        ? document.querySelectorAll<HTMLElement>(`[data-node-id="${CSS.escape(blockId)}"]`)
        : [];
    return [...candidates].find((node) => {
      const r = node.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.bottom > 0 &&
        r.top < innerHeight &&
        r.right > 0 &&
        r.left < innerWidth
      );
    });
  }
  completeTodo(context: FeedbackContext = {}) {
    if (this.effects.size >= 16) return;
    const element = this.visibleTodo(context);
    const label = '完成了一件事';
    if (!element) {
      this.feedback(label, false, context.point);
      return;
    }
    this.host.chime(false);
    required(this.host.root, '.announcer').textContent = '完成了一件事';
    const field = required(this.host.root, '.line-effects');
    // These overlays never become children of the editor or change note content.
    const effect = document.createElement('div');
    effect.className = 'line-complete';
    effect.innerHTML =
      '<span class="line-sweep"></span><span class="success-mark"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13"/><path d="m10 16 4 4 8-9"/></svg></span><span class="line-label">完成了一件事</span>';
    required(effect, '.line-label').textContent = label;
    field.append(effect);
    const entry: EffectEntry = { effect, element, blockId: context.blockId, frame: 0 };
    this.effects.add(entry);
    const position = () => {
      const target = this.visibleTodo(entry);
      if (!target) {
        effect.hidden = true;
        return;
      }
      entry.element = target;
      const r = target.getBoundingClientRect();
      const action = target.querySelector('.protyle-action--task')?.getBoundingClientRect();
      const height = Math.min(54, r.height),
        cy = action ? action.top + action.height / 2 - r.top : height / 2;
      effect.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${height}px;--cy:${cy}px;--cx:${action ? action.left + action.width / 2 - r.left : 14}px;--label-x:${Math.max(40, Math.min(r.width - 146, 180))}px`;
    };
    position();
    const r = effect.getBoundingClientRect();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.sparkles({ x: r.left + 18, y: r.top + Math.min(27, r.height / 2) }, 14);
    const follow = () => {
      if (this.effects.has(entry)) {
        position();
        entry.frame = requestAnimationFrame(follow);
      }
    };
    entry.frame = requestAnimationFrame(follow);
    this.host.later(() => {
      this.effects.delete(entry);
      cancelAnimationFrame(entry.frame);
      effect.remove();
    }, 1350);
  }
  cancelTodo(blockId: string) {
    for (const entry of [...this.effects]) {
      if (entry.blockId !== blockId) continue;
      this.effects.delete(entry);
      cancelAnimationFrame(entry.frame);
      entry.effect.remove();
    }
  }
  rewardFeedback(gold: number | null | undefined, context: FeedbackContext = {}) {
    const host = this.host;
    const known = typeof gold === 'number' && Number.isFinite(gold) && gold >= 0;
    const rewardMessage = host.testMode ? '已模拟 1 次 Habitica 奖励' : '获得 1 次 Habitica 奖励';
    const goldLabel = host.testMode ? '模拟金币' : '金币';
    const message = known ? `获得 ${gold.toFixed(2)} ${goldLabel}` : rewardMessage;
    const amount = known ? `+${gold.toFixed(2)} ${goldLabel}` : rewardMessage;
    const caret = context.caret ? host.caretPoint(context) : null;
    const origin = caret || this.rewardOrigin(context);
    // Editing and TODO rewards share the same settlement feedback. The caret
    // also keeps its brief gold sweep; approaching a reward never calls here.
    if (caret) {
      required(host.root, '.announcer').textContent = message;
      host.caretFeedback(caret, true, 0, !!context.maintenance);
    }
    this.feedback(message, true, undefined, false);
    // The gold toast skin belongs to the coin effect, so it is applied after
    // the base toast render: feedback() resets the toast class list.
    const toast = required(host.root, '.toast');
    toast.classList.add(COIN_SELECTORS.toast.slice(1));
    this.coinSkin.decorate(toast);
    const counter = goldCounter(host.root, host.card, host.isSettings);
    // The loot label always appears; coins and the counter flash respect motion.
    this.coin.loot(amount, origin, this.coinSkin);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    host.reportDiagnostic({
      event: 'reward.effect',
      effect: 'coin',
      shown: !reducedMotion,
      ...(reducedMotion && { reason: 'reduced-motion' }),
    });
    if (reducedMotion) return;
    this.sparkles(origin, 24, true);
    this.coin.burst({ origin, end: coinDestination(counter), counter }, this.coinSkin);
  }
  /**
   * Guild commission completion: a short two-cannon confetti burst over the
   * task panel. The caller owns the timing that returns to the guild board;
   * this method only renders feedback and never changes task state.
   */
  guildComplete(panel: HTMLElement) {
    const host = this.host;
    if (host.destroyed) return;
    required(host.root, '.announcer').textContent = '本次委托已完成';
    host.chime(true);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const field = required(host.root, '.particles');
    const rect = panel.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const top = Math.max(
      70,
      Math.min(innerHeight - 100, rect.top + Math.min(110, rect.height / 3)),
    );
    this.confettiBurst(field, { x: rect.left + rect.width * 0.18, y: top }, 34);
    this.confettiBurst(field, { x: rect.left + rect.width * 0.82, y: top }, 34);
  }
  private confettiBurst(field: HTMLElement, point: Point, count: number) {
    const colors = ['#a8e8c9', '#d5c1ff', '#ffe3a0', '#f6aac4', '#9bd6ff'];
    for (let i = 0; i < count; i++) {
      if (field.childElementCount > 140) break;
      const piece = document.createElement('i');
      piece.className = 'confetti';
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
      const reach = 70 + Math.random() * 135;
      const midX = Math.cos(angle) * reach * 0.65;
      const midY = Math.sin(angle) * reach * 0.7;
      const endX = midX * 1.9 + (Math.random() - 0.5) * 70;
      const endY = 120 + Math.random() * 260;
      const ribbon = Math.random() < 0.3;
      piece.style.cssText = `left:${point.x}px;top:${point.y}px;--mx:${midX.toFixed(1)}px;--my:${midY.toFixed(1)}px;--ex:${endX.toFixed(1)}px;--ey:${endY.toFixed(1)}px;--mr:${(Math.random() * 300 - 150).toFixed(0)}deg;--er:${(Math.random() * 540 - 270).toFixed(0)}deg;--w:${(ribbon ? 3 : 4 + Math.random() * 4).toFixed(1)}px;--h:${(ribbon ? 9 + Math.random() * 6 : 3 + Math.random() * 3).toFixed(1)}px;--c:${colors[i % colors.length]};--delay:${(Math.random() * 180).toFixed(0)}ms;--duration:${(1350 + Math.random() * 650).toFixed(0)}ms`;
      field.append(piece);
      this.host.later(() => piece.remove(), 2550);
    }
    const flash = document.createElement('span');
    flash.className = 'guild-flash';
    flash.style.cssText = `left:${point.x}px;top:${point.y}px;color:${colors[Math.floor(Math.random() * colors.length)]}`;
    field.append(flash);
    this.host.later(() => flash.remove(), 900);
  }
  /** Where the reward is fired from when the caret is not involved. */
  private rewardOrigin(context: FeedbackContext): Point {
    const source = this.visibleTodo(context)?.getBoundingClientRect();
    if (source && !context.caret)
      return {
        x: Math.min(innerWidth - 90, source.left + Math.min(190, source.width / 2)),
        y: Math.max(35, source.top + Math.min(28, source.height / 2)),
      };
    if (this.host.card.hidden) return { x: innerWidth - 150, y: innerHeight - 140 };
    const cardRect = this.host.card.getBoundingClientRect();
    return { x: cardRect.left + cardRect.width / 2, y: cardRect.top + 145 };
  }
  sparkles(point: Point, count = 9, gold = false) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const field = required(this.host.root, '.particles');
    const colors = gold ? this.coinSkin.sparkles : ['#a8e8c9', '#d5c1ff', '#e4fff1'];
    for (let i = 0; i < count; i++) {
      if (field.childElementCount > 72) break;
      const particle = document.createElement('i');
      particle.className = 'spark';
      particle.textContent = i % 3 ? '✦' : '·';
      particle.style.cssText = `left:${point.x}px;top:${point.y}px;--dx:${Math.cos(i * 2.4) * (gold ? 100 : 56)}px;--dy:${Math.sin(i * 2.4) * (gold ? 85 : 42) - 24}px;--delay:${i * 8}ms;color:${colors[i % colors.length]}`;
      field.append(particle);
      this.host.later(() => particle.remove(), 1200);
    }
  }
  feedback(message: string, celebrate = false, point?: Point, emitStars = true) {
    const host = this.host;
    const toast = required(host.root, '.toast');
    required(toast, 'span').textContent = message;
    toast.hidden = false;
    toast.classList.toggle('celebrate', celebrate);
    toast.classList.remove('coin-toast');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 2800);
    host.chime(celebrate);
    if (!emitStars) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = host.card.getBoundingClientRect(),
      x = point?.x ?? (host.card.hidden ? innerWidth - 44 : rect.left + rect.width / 2),
      y = point?.y ?? (host.card.hidden ? innerHeight - 70 : rect.top + 155);
    this.sparkles({ x, y }, celebrate ? 30 : 9);
  }
  destroy() {
    clearTimeout(this.toastTimer);
    for (const entry of this.effects) cancelAnimationFrame(entry.frame);
    this.effects.clear();
  }
}
