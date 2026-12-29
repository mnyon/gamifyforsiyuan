import { required } from '../../../presentation/elements.js';
import { plainNotes, skillBlockReason } from '../application/projections.js';
import type { CatalogSkill } from '../domain/types.js';
import type { AdventureView } from './AdventureView.js';

type Spell = CatalogSkill & { key: string; lvl: number; mana: number };
/** Class skills on the home page. Shared state and the dialog live on the host. */
export class SkillPanel {
  private signature = '';
  private selected?: string;
  private readonly section: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly prepare: HTMLButtonElement;

  constructor(private readonly host: AdventureView) {
    this.section = required(host.root, '.skill-section');
    this.detail = host.node('section', 'skill-detail');
    this.detail.id = 'skill-detail';
    this.detail.hidden = true;
    this.detail.setAttribute('aria-labelledby', 'skill-title');
    this.detail.innerHTML = `<div class="skill-heading"><strong id="skill-title"></strong><span class="skill-target"></span><button type="button" aria-label="收起技能详情">×</button></div>
      <p class="skill-notes"></p><div class="skill-cost" role="status"></div>
      <button type="button" class="primary">施放技能</button>`;
    this.section.append(this.detail);
    this.prepare = required(this.detail, '.primary');
    this.prepare.onclick = () => {
      const spell = this.spells().find((item) => item.key === this.selected);
      if (spell && !this.state(spell).disabled) this.confirm(spell);
    };
    required(this.detail, 'button').onclick = () => this.collapse(true);
    this.section.onkeydown = (event) => {
      if (event.key === 'Escape' && !event.isComposing && this.selected) {
        event.preventDefault();
        this.collapse(true);
      }
    };
  }

  collapse(focus = false) {
    const current = this.section.querySelector<HTMLButtonElement>('.skill[aria-expanded="true"]');
    current?.setAttribute('aria-expanded', 'false');
    this.selected = undefined;
    this.detail.hidden = true;
    required(this.section, '.skill-guidance').hidden = !this.spells().length;
    if (focus) current?.focus();
  }

  update() {
    const { user, content } = this.host;
    const klass = user?.stats?.class || '';
    const signature = JSON.stringify([klass, !!content, this.spells()]);
    if (signature !== this.signature) {
      this.signature = signature;
      this.collapse();
      this.section.dataset.profession = klass;
      this.render();
    }
    this.refreshStates();
  }
  private spells(): Spell[] {
    const { user, content } = this.host;
    return Object.values(content?.spells?.[user?.stats?.class || ''] || {}).filter(
      (s): s is Spell =>
        typeof s.key === 'string' && typeof s.lvl === 'number' && typeof s.mana === 'number',
    );
  }
  private state(spell: Spell) {
    const reason = skillBlockReason(spell, this.host.user),
      disabled = reason || this.host.blocked || (this.host.busy ? '正在处理，请稍候' : ''),
      hint =
        spell.target === 'task'
          ? '任务定向'
          : !['self', 'party'].includes(spell.target || '')
            ? '成员定向'
            : reason || '暂不可用';
    return { disabled, hint };
  }
  refreshStates() {
    const spells = this.spells();
    for (const button of this.host.root.querySelectorAll<HTMLButtonElement>('[data-skill-key]')) {
      const spell = spells.find((item) => item.key === button.dataset.skillKey);
      if (!spell) continue;
      const { disabled, hint } = this.state(spell),
        wrapper = button.parentElement;
      button.classList.toggle('skill-limited', !!disabled);
      button.classList.toggle('mana-low', skillBlockReason(spell, this.host.user) === '法力不足');
      button.classList.toggle(
        'buff-active',
        spell.key === 'frost' && !!this.host.user?.stats?.buffs?.streaks,
      );
      button.setAttribute('aria-expanded', String(this.selected === spell.key));
      button.setAttribute(
        'aria-label',
        `${spell.text}，${spell.mana} 法力${disabled ? '；' + disabled : ''}`,
      );
      if (!wrapper) continue;
      wrapper.title = disabled || plainNotes(spell.notes);
      const existing = wrapper.querySelector<HTMLElement>('.skill-unavailable');
      if (disabled) {
        if (existing) existing.textContent = hint;
        else wrapper.append(this.host.node('small', 'skill-unavailable', hint));
      } else existing?.remove();
    }
    const chosen = spells.find((s) => s.key === this.selected);
    if (chosen) this.showDetail(chosen);
  }

  private showDetail(spell: Spell) {
    const { disabled } = this.state(spell);
    const current = this.host.user?.stats?.mp ?? 0;
    const target =
      spell.target === 'self'
        ? '自身'
        : spell.target === 'party'
          ? '队伍'
          : spell.target === 'task'
            ? '指定任务'
            : '指定成员';
    this.detail.hidden = false;
    required(this.section, '.skill-guidance').hidden = true;
    required(this.detail, '#skill-title').textContent = spell.text || spell.key;
    required(this.detail, '.skill-target').textContent = target;
    required(this.detail, '.skill-notes').textContent = plainNotes(spell.notes) || '暂无技能说明';
    const cost = required(this.detail, '.skill-cost');
    const projection =
      current >= spell.mana
        ? `法力 ${Math.floor(current)} → ${Math.floor(current - spell.mana)} MP`
        : `还差 ${Math.ceil(spell.mana - current)} MP`;
    const text = disabled
      ? `${spell.mana} MP · ${disabled === '法力不足' ? projection : disabled}`
      : projection;
    if (cost.textContent !== text) cost.textContent = text;
    this.prepare.disabled = !!disabled;
    this.prepare.textContent = disabled
      ? '暂不可施放'
      : '施放「' + (spell.text || spell.key) + '」';
  }

  private render() {
    const host = this.host;
    const list = required(host.root, '.skills');
    list.replaceChildren();
    const spells = this.spells();
    const guidance = required(host.root, '.skill-guidance');
    guidance.hidden = !spells.length;
    if (!spells.length) {
      list.append(
        host.node(
          'span',
          'empty-copy',
          host.content ? '等级 11 后解锁职业技能' : '正在读取职业技能…',
        ),
      );
      return;
    }
    for (const spell of spells) {
      const wrapper = host.node('div', 'skill-wrapper');
      const button = host.node('button', 'skill');
      button.setAttribute('aria-controls', this.detail.id);
      button.type = 'button';
      button.dataset.skillKey = spell.key;
      const icon = host.node('span', 'skill-icon');
      icon.append(host.image(`shop_${spell.key}`));
      icon.append(host.node('span', 'slot-glint'));
      button.append(
        icon,
        host.node('span', '', spell.text),
        host.node('small', '', `${spell.mana} MP`),
      );
      wrapper.append(button);
      button.onclick = () => {
        if (this.selected === spell.key) {
          this.collapse();
          return;
        }
        this.selected = spell.key;
        this.refreshStates();
        this.detail.scrollIntoView({ block: 'nearest' });
      };
      list.append(wrapper);
    }
  }
  private confirm(spell: Spell) {
    const host = this.host;
    host.dialog(
      spell.text || spell.key,
      `${plainNotes(spell.notes)}\n消耗 ${spell.mana} 点法力${spell.target === 'party' ? '，作用于当前队伍' : ''}。`,
      '确认施放',
      async () => {
        const latest = this.spells().find((item) => item.key === spell.key);
        if (!latest || this.selected !== spell.key || this.state(latest).disabled)
          throw new Error('技能状态已变化，请重新查看。');
        const result = await host.onAction('cast', spell.key);
        if (host.view.destroyed) return result;
        host.dismiss(true);
        host.view.feedback(`${spell.text}已施放`, true);
        return result;
      },
    );
  }
}
