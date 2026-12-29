/**
 * The fitting room owns a temporary set independent of the live player.
 * A change of account closes it. Remote updates never silently rebase the draft.
 * Only the final confirmation runs the serialized operation.
 */
import { required, errorMessage } from '../../../presentation/elements.js';
import { paintPreview } from './OutfitPreview.js';
import { inventoryItems } from '../application/projections.js';
import type { WardrobePort } from '../application/ports.js';
import {
  changedSlots,
  currentOutfit,
  outfitProblem,
  slotNames,
  slotOf,
  tryGear,
  type GearSet,
  type OutfitPlan,
  type Preset,
} from '../domain/Outfit.js';
import type { AdventureView } from './AdventureView.js';

export class Wardrobe {
  private readonly root: HTMLElement;
  private readonly trigger: HTMLButtonElement;
  private readonly search: HTMLInputElement;
  private readonly name: HTMLInputElement;
  private readonly grid: HTMLElement;
  private readonly apply: HTMLButtonElement;
  private readonly modeButtons: HTMLButtonElement[];
  private readonly status: HTMLElement;
  private plan?: OutfitPlan;
  private drafts: Partial<Record<GearSet, OutfitPlan>> = {};
  private owner = '';
  private editing = false;
  private items: ReturnType<typeof inventoryItems> = [];
  constructor(
    private readonly host: AdventureView,
    private readonly port: WardrobePort,
  ) {
    const bag = required(host.root, '.adventure-bag');
    this.trigger = host.node('button', 'wardrobe-entry', '✧ 试衣间');
    this.trigger.type = 'button';
    this.trigger.setAttribute('aria-label', '打开试衣间');
    this.trigger.onclick = () => this.open();
    required(bag, '.back').after(this.trigger);
    this.root = host.node('section', 'wardrobe');
    this.root.hidden = true;
    this.root.innerHTML = `<div class="wardrobe-head"><button type="button" class="wardrobe-close">‹ 返回背包</button><strong>试衣间</strong></div>
      <div class="outfit-modes"><button type="button">战斗装备</button><button type="button">外观装扮</button></div>
      <div class="outfit-pair"></div><div class="outfit-stats"></div><div class="outfit-note"></div>
      <input type="search" aria-label="搜索试穿装备" placeholder="搜索试穿装备">
      <div class="outfit-grid"></div><div class="outfit-changes"></div>
      <div class="outfit-actions"><button type="button">恢复原样</button><button type="button" class="primary">应用</button></div>
      <p role="status"></p>
      <details><summary>我的搭配 · 保存在本机</summary>
      <div class="outfit-save"><input maxlength="32" aria-label="搭配名称" placeholder="给这套搭配起名"><button type="button">保存</button></div>
      <div class="outfit-saved"></div></details>`;
    bag.append(this.root);
    this.search = required(this.root, 'input');
    this.name = required(required(this.root, '.outfit-save'), 'input');
    this.grid = required(this.root, '.outfit-grid');
    this.apply = required(this.root, '.primary');
    this.status = required(this.root, 'p');
    this.modeButtons = [...this.root.querySelectorAll<HTMLButtonElement>('.outfit-modes button')];
    this.modeButtons.forEach(
      (button, i) =>
        (button.onclick = () => {
          const set = i ? 'costume' : 'equipped';
          if (this.plan && this.plan.set !== set) {
            this.drafts[this.plan.set] = this.plan;
            this.reset(set, true);
          }
        }),
    );
    this.search.oninput = () => this.renderGrid();
    required(this.root, '.wardrobe-close').onclick = () => this.close(true);
    required(this.root, '.outfit-actions button').onclick = () => this.reset();
    this.apply.onclick = () => this.confirm();
    required(this.root, '.outfit-save button').onclick = () => this.save();
    this.root.onkeydown = (e) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      if (e.target === this.search && this.search.value) {
        this.search.value = '';
        this.renderGrid();
      } else this.close(true);
    };
  }
  scope() {
    return this.port.scope();
  }
  open(key?: string) {
    if (!this.host.user || !this.host.content || !this.scope()) return;
    this.owner = this.scope();
    this.root.hidden = false;
    this.root.parentElement?.classList.add('fitting');
    this.host.view.card.scrollTop = 0;
    this.reset('equipped');
    if (key) this.toggle(key);
    required(this.root, '.wardrobe-close').focus();
  }
  close(focus = false) {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.root.parentElement?.classList.remove('fitting');
    this.plan = undefined;
    this.drafts = {};
    this.owner = '';
    this.items = [];
    this.grid.replaceChildren();
    for (const selector of ['.outfit-pair', '.outfit-saved', '.outfit-changes', '.outfit-stats'])
      required(this.root, selector).replaceChildren();
    this.name.value = this.search.value = this.status.textContent = '';
    required(this.root, 'details').open = false;
    if (focus) this.trigger.focus();
  }
  refresh() {
    this.trigger.disabled = !this.host.content || !this.scope();
    if (!this.plan) return;
    if (this.owner !== this.scope() || !this.host.user || !this.host.content) {
      this.close();
      return;
    }
    if (this.editing) return;
    this.items = inventoryItems(this.host.user, this.host.content).filter(
      (i) => i.category === 'gear' && slotOf(i.key.slice(5)),
    );
    this.renderGrid();
    this.paint();
  }
  private reset(set: GearSet = this.plan?.set ?? 'equipped', restore = false) {
    if (!this.host.user) return;
    const original = currentOutfit(this.host.user, set);
    this.plan = (restore && this.drafts[set]) || { set, original, desired: { ...original } };
    this.search.value = this.name.value = this.status.textContent = '';
    this.modeButtons.forEach((b, i) =>
      b.setAttribute('aria-pressed', String((i === 0) === (set === 'equipped'))),
    );
    this.refresh();
    this.saved();
  }
  private toggle(key: string) {
    if (!this.plan || !this.host.content) return;
    try {
      this.plan.desired = tryGear(this.plan.desired, key, this.host.content);
      this.status.textContent = '';
      this.paint();
    } catch (e) {
      this.status.textContent = errorMessage(e);
    }
  }
  private renderGrid() {
    const query = this.search.value.trim().normalize('NFKC').toLowerCase();
    const rows = this.items.filter((i) =>
      (i.name + ' ' + i.key).normalize('NFKC').toLowerCase().includes(query),
    );
    this.grid.replaceChildren(
      ...rows.map((i) => {
        const key = i.key.slice(5);
        const b = this.host.node('button', 'outfit-piece');
        b.type = 'button';
        b.dataset.item = key;
        b.title = i.name;
        b.setAttribute('aria-label', i.name + '，' + slotNames[slotOf(key)!]);
        b.append(
          this.host.image(i.image),
          this.host.node('span', '', i.name),
          this.host.node('small', '', slotNames[slotOf(key)!]),
        );
        b.onclick = () => this.toggle(key);
        return b;
      }),
    );
    if (!rows.length) this.grid.textContent = '没有匹配的装备';
    this.mark();
  }
  private mark() {
    const keys = Object.values(this.plan?.desired ?? {});
    for (const b of this.grid.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(keys.includes(b.dataset.item!)));
  }
  private changes(plan: OutfitPlan) {
    const title = (key?: string) =>
      key ? this.host.content?.gear?.flat?.[key]?.text || key : '空';
    return changedSlots(plan.original, plan.desired).map(
      (slot) =>
        slotNames[slot] + ' · ' + title(plan.original[slot]) + ' → ' + title(plan.desired[slot]),
    );
  }
  private paint() {
    const { user, content, blocked, busy } = this.host;
    if (!this.plan || !user || !content) return;
    const plan = this.plan;
    this.mark();
    paintPreview(this.host, this.root, plan, user, content);
    const changes = this.changes(plan);
    const problem = blocked || outfitProblem(plan, user, content);
    required(this.root, '.outfit-changes').textContent = [...changes, problem]
      .filter(Boolean)
      .join('\n');
    this.apply.disabled = !!problem || busy || !changes.length;
    this.apply.textContent = changes.length ? '应用 ' + changes.length + ' 项更改' : '尚无更改';
  }
  private save() {
    if (!this.plan || this.owner !== this.scope()) return;
    const name = this.name.value.trim();
    if (!name) {
      this.name.focus();
      this.status.textContent = '请填写搭配名称';
      return;
    }
    try {
      this.port.save({ name, set: this.plan.set, items: { ...this.plan.desired } });
      this.name.value = '';
      this.saved();
      this.status.textContent = '已保存到本机';
    } catch (e) {
      this.status.textContent =
        e instanceof Error && e.message.startsWith('搭配名称')
          ? e.message
          : '无法保存，原搭配已保留。';
    }
  }
  private saved() {
    const list = required(this.root, '.outfit-saved');
    list.replaceChildren();
    try {
      for (const preset of this.port.list().filter((p) => p.set === this.plan?.set)) {
        const row = this.host.node('div');
        const restore = this.host.node('button', '', preset.name);
        restore.type = 'button';
        restore.onclick = () => {
          if (!this.plan || this.owner !== this.scope()) return;
          this.plan.desired = { ...preset.items };
          this.paint();
          this.status.textContent = '已载入试穿，尚未应用';
        };
        const remove = this.host.node('button', '', '移除');
        remove.type = 'button';
        remove.onclick = () => this.remove(preset);
        row.append(restore, remove);
        list.append(row);
      }
    } catch {
      this.status.textContent = '暂时无法读取本机搭配。';
    }
  }
  private remove(preset: Preset) {
    this.host.dialog('移除搭配', preset.name, '确认移除', async () => {
      if (this.owner !== this.scope()) throw new Error('账号已改变');
      this.port.remove(preset);
      this.saved();
      this.host.dismiss(true);
    });
  }
  private confirm() {
    if (!this.plan || this.owner !== this.scope() || this.apply.disabled) return;
    const plan = this.plan;
    const snapshot = { ...plan, desired: { ...plan.desired } };
    const changes = this.changes(plan);
    const set = plan.set === 'costume' ? '外观装扮' : '战斗装备';
    this.host.dialog(
      '应用' + set,
      changes.join('\n') + '\n将逐件提交，已完成的更改不会自动撤销。',
      '确认应用',
      async () => {
        if (this.plan !== plan || this.owner !== this.scope())
          throw new Error('账号或搭配已改变，请重新试穿。');
        this.editing = true;
        let completed = 0;
        try {
          await this.port.apply(snapshot, (done, total) => {
            completed = done;
            const status = this.host.overlay.querySelector('.dialog-status');
            if (status) status.textContent = '已核实 ' + done + ' / ' + total + ' 项';
          });
          if (this.host.view.destroyed || this.plan !== plan) return;
          this.host.dismiss(true);
          this.editing = false;
          this.reset(plan.set);
          this.status.textContent = '已核实 ' + completed + ' 项更改';
        } catch (error) {
          if (this.plan === plan) {
            this.status.textContent =
              '已核实 ' +
              completed +
              ' / ' +
              changes.length +
              ' 项。请核对 ' +
              changes.slice(completed, completed + 1).join('') +
              '，其余 ' +
              Math.max(0, changes.length - completed - 1) +
              ' 项未执行。';
            throw new Error(this.status.textContent + errorMessage(error));
          }
        } finally {
          this.editing = false;
          this.refresh();
        }
      },
    );
  }
}
