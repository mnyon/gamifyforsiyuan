import {
  canDrawGuildRound,
  guildCard,
  guildOffer,
  guildTypesEnabled,
} from '../application/guildRound.js';
import type { GuildCommand, GuildPreferences, GuildRound } from '../application/guildRound.js';
import { guildTypes, type GuildHistoryEntry, type GuildType } from '../domain/GuildProgress.js';
import type { ObjectiveProgress, TaskRun } from '../domain/objectives.js';
import type { RewardSpec } from '../domain/rewards.js';

const guildTypeLabels = { todo: '待办', write: '写作', tidy: '整理' } as const;
const guildTypeIcons = { todo: '✓', write: '✎', tidy: '✦' } as const;
const historyDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' });

const NOTICE_BOARD = `<span class="guild-board" aria-hidden="true"><span class="guild-paper"></span><span class="guild-paper"></span><span class="guild-seal"></span></span>`;

export const GUILD_ENTRY = `${NOTICE_BOARD}<span class="guild-plaque">冒险家协会 <span aria-hidden="true">›</span></span>`;

const PREVIEW_OFFERS = [
  {
    icon: '✓',
    title: '清理积压待办',
    goal: '领取后完成任意 3 条已积压至少 180 天的未完成 Todo。',
    reward: '1 次 Habitica 奖励',
  },
  {
    icon: '✎',
    title: '续写今日笔记',
    goal: '在「今日笔记」新增至少 200 字。',
    reward: '30 分钟内，前 3 次编辑奖励各额外获得 1 次 Habitica 奖励',
  },
  {
    icon: '✦',
    title: '整理旧笔记',
    goal: '在「读书笔记」编辑 2 个不同的块，并删除至少 80 字。',
    reward: '1 次 Habitica 奖励',
  },
];

export const GUILD_PANEL = `<section id="guild-panel" class="adventure-guild" aria-labelledby="guild-heading" hidden>
  <button class="back" type="button">← 返回角色</button>
  <div class="guild-heading">
    <div><h2 id="guild-heading">任务委托</h2><p>任务预览，暂不可领取。</p></div>
    ${NOTICE_BOARD}
  </div>
  <ul class="guild-offers">
    ${PREVIEW_OFFERS.map(
      ({ icon, title, goal, reward }) => `<li class="guild-offer">
      <span class="guild-offer-icon" aria-hidden="true">${icon}</span>
      <div><h3>${title}</h3><p>${goal}</p><p class="guild-reward">${reward}</p></div>
    </li>`,
    ).join('')}
  </ul>
  <div class="guild-actions"></div>
  <div class="guild-preferences" hidden></div>
  <p class="guild-status" role="status"></p>
  <section class="guild-marks" aria-labelledby="guild-marks-heading" hidden>
    <h3 id="guild-marks-heading">协会印记</h3>
    <p>首次完成各类委托时获得。</p>
    <ul></ul>
  </section>
  <details class="guild-history" hidden>
    <summary>近期已完成的委托</summary>
    <ul></ul>
  </details>
</section>`;

export interface GuildSnapshot {
  day: string;
  round?: GuildRound;
  run?: TaskRun;
  preferences?: GuildPreferences;
  history?: readonly Pick<GuildHistoryEntry, 'type' | 'completedAt'>[];
  completedTypes?: readonly GuildType[];
  busy: boolean;
  enabled: boolean;
  localOnly: boolean;
}

export interface GuildRenderOptions {
  /** Hide the completed run card after its celebration and show the guild board instead. */
  completedRunDismissed?: boolean;
}

function progressOf(goal: ObjectiveProgress): string {
  if ('items' in goal) return goal.items.map(progressOf).join(' · ');
  if ('matchedIds' in goal)
    return `${goal.matchedIds.length} / ${goal.count} ${goal.kind === 'complete-todos' ? '条 Todo' : '个块'}`;
  return `${goal.value} / ${goal.count} 字`;
}

function blockLink(id: string, openBlock: (id: string) => boolean): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = `siyuan://blocks/${encodeURIComponent(id)}`;
  link.onclick = (event) => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && openBlock(id))
      event.preventDefault();
  };
  return link;
}

function rewardText(reward: RewardSpec): string {
  return reward.kind === 'habitica-score'
    ? '1 次 Habitica 奖励'
    : `${reward.durationMs / 60000} 分钟内，前 ${reward.maxBonusScores} 次${reward.appliesTo.includes('text-edit') ? '编辑' : 'Todo'}奖励各额外获得 1 次 Habitica 奖励`;
}

function renderHistory(panel: HTMLElement, history: GuildSnapshot['history']) {
  const details = panel.querySelector<HTMLDetailsElement>('.guild-history')!;
  const list = details.querySelector('ul')!;
  details.hidden = !history?.length;
  if (details.hidden) details.open = false;
  list.replaceChildren();
  for (const entry of [...(history ?? [])].reverse()) {
    const item = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = guildTypeLabels[entry.type] + '委托';
    item.append(title);
    if (entry.completedAt !== undefined) {
      const date = document.createElement('time');
      date.dateTime = new Date(entry.completedAt).toISOString();
      date.textContent = historyDate.format(entry.completedAt);
      item.append(date);
    }
    list.append(item);
  }
}

function renderMarks(panel: HTMLElement, completedTypes: readonly GuildType[] = []) {
  const section = panel.querySelector<HTMLElement>('.guild-marks')!;
  section.hidden = false;
  const marks = guildTypes.map((type) => {
    const earned = completedTypes.includes(type);
    const item = document.createElement('li');
    item.dataset.earned = String(earned);
    const icon = document.createElement('span');
    icon.ariaHidden = 'true';
    icon.className = 'guild-mark-icon';
    icon.textContent = guildTypeIcons[type];
    const label = document.createElement('span');
    label.textContent = guildTypeLabels[type];
    const status = document.createElement('small');
    status.textContent = earned ? '已获得' : '未获得';
    item.append(icon, label, status);
    return item;
  });
  section.querySelector('ul')!.replaceChildren(...marks);
}

export function renderGuild(
  panel: HTMLElement,
  snapshot: GuildSnapshot,
  submit: (command: GuildCommand) => void,
  openBlock: (id: string) => boolean,
  { completedRunDismissed = false }: GuildRenderOptions = {},
) {
  const { day, round, run, busy, enabled, preferences, localOnly } = snapshot;
  const visibleRun = completedRunDismissed ? undefined : run;
  const list = panel.querySelector('.guild-offers')!;
  const actions = panel.querySelector('.guild-actions')!;
  const hint = panel.querySelector('.guild-heading p')!;
  const controls = panel.querySelector<HTMLElement>('.guild-preferences')!;
  panel.dataset.completed = String(completedRunDismissed);
  panel.querySelector('.back')!.textContent = localOnly ? '← 返回' : '← 返回角色';
  renderMarks(panel, snapshot.completedTypes);
  renderHistory(panel, snapshot.history);
  controls.hidden = localOnly;
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = '下次抽卡的任务类型';
  group.append(legend);
  for (const type of guildTypes) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = preferences?.[type] !== false;
    input.disabled = busy || !enabled;
    input.onchange = () => submit({ kind: 'prefer', type, enabled: input.checked });
    label.append(input, guildTypeLabels[type]);
    group.append(label);
  }
  controls.replaceChildren(group);
  list.replaceChildren();
  actions.replaceChildren();
  const button = (label: string, command: GuildCommand) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'guild-action';
    node.textContent = label;
    node.disabled = busy || !enabled;
    node.onclick = () => submit(command);
    return node;
  };
  const fresh = canDrawGuildRound(day, round, run);
  const completed = !!run?.completion;
  const drawLabel = completed ? '抽取下一轮委托' : '抽取今日委托';
  hint.textContent = !enabled
    ? '请等待主窗口的进度载入后再操作。'
    : completed && !completedRunDismissed
      ? '本次委托已完成，可以继续抽取下一轮。'
      : run && !completed
        ? '进行中的委托可以免费放弃。'
        : !round || fresh
          ? localOnly
            ? completed
              ? '从思源笔记和未完成的待办中抽取下一轮委托。'
              : '从思源笔记和未完成的待办中抽取今日委托。'
            : completed
              ? '抽取下一轮委托，选择其中一张。'
              : '抽取今日委托，选择其中一张。'
          : round.rerolled
            ? '本轮免费重抽已用完。'
            : '选择一张委托，本轮可免费重抽一次。';
  const localDraw = fresh ? localOnly : round?.local === true;
  const canDraw = localDraw || guildTypesEnabled(preferences).length > 0;
  if (fresh && canDraw) actions.append(button(drawLabel, { kind: 'draw' }));
  else if (!fresh && round && !run && !round.rerolled && canDraw)
    actions.append(button('免费重抽', { kind: 'reroll', roundId: round.id }));
  if (!canDraw && enabled && (!run || completed))
    hint.textContent = completed
      ? '开启至少一种任务类型才能抽取下一轮委托。'
      : '开启至少一种任务类型才能抽取新委托。';
  if (!round || (fresh && !run)) return;
  if (!run && round.cards && round.cards.length < 3 && canDraw)
    hint.textContent = '当前候选较少，可从现有任务中选择。';
  if (!run && !fresh && localOnly && !round.local && enabled)
    hint.textContent = '可继续领取本轮委托，Habitica 奖励将在重连后结算。';
  const offerIds = completedRunDismissed ? [] : run ? [run.definitionId] : round.offerIds;
  for (const id of offerIds) {
    const offer = guildOffer(id, round);
    const cardDetails = guildCard(round, id);
    if (!offer) continue;
    const card = document.createElement('li');
    card.className = 'guild-offer';
    const icon = document.createElement('span');
    icon.className = 'guild-offer-icon';
    icon.ariaHidden = 'true';
    const type = cardDetails?.type ?? id.split('-')[0];
    icon.textContent = guildTypeIcons[type as GuildType] ?? guildTypeIcons.tidy;
    const copy = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = offer.title;
    const description = document.createElement('p');
    description.textContent = offer.description;
    const reward = document.createElement('p');
    reward.className = 'guild-reward';
    reward.textContent = round.local
      ? '完成后记入本地进度'
      : offer.definition.rewards.map(rewardText).join(' · ');
    copy.append(title);
    if (cardDetails) {
      const meta = document.createElement('p');
      meta.className = 'guild-card-details';
      const difficulty = { light: '轻量', normal: '常规', challenge: '挑战' };
      meta.textContent =
        difficulty[cardDetails.difficulty] +
        (cardDetails.age ? (round.local ? ' · 积压待办' : ' · 积压加成') : '');
      copy.append(meta);
    }
    copy.append(description, reward);
    if (cardDetails?.todos?.length) {
      const preview = document.createElement('div');
      preview.className = 'guild-todo-preview';
      const label = document.createElement('p');
      label.className = 'guild-card-details';
      label.textContent = '符合条件的 Todo · 点击前往';
      const todos = document.createElement('ul');
      for (const todo of cardDetails.todos) {
        const item = document.createElement('li');
        const link = blockLink(todo.id, openBlock);
        link.className = 'guild-todo-link';
        link.textContent = todo.text;
        link.title = todo.text;
        link.setAttribute('aria-label', `前往 Todo：${todo.text}`);
        item.append(link);
        if (
          run?.objective.kind === 'complete-todos' &&
          run.objective.matchedIds.includes(todo.id)
        ) {
          const state = document.createElement('span');
          state.className = 'guild-todo-state';
          state.textContent = '已计入';
          item.append(state);
        }
        todos.append(item);
      }
      preview.append(label, todos);
      copy.append(preview);
    }
    if (cardDetails?.page) {
      const note = blockLink(cardDetails.page.id, openBlock);
      note.className = 'guild-page-link';
      note.textContent = '打开笔记';
      copy.append(note);
    }
    if (visibleRun) {
      const progress = document.createElement('p');
      progress.className = 'guild-progress';
      progress.textContent = visibleRun.completion
        ? visibleRun.accountId === null
          ? '任务已完成 · 已记入本地进度'
          : visibleRun.rewards.some((spec) => spec.kind === 'habitica-score')
            ? '任务已完成 · 已登记 Habitica 奖励'
            : '任务已完成 · 已登记限时奖励加成'
        : progressOf(visibleRun.objective);
      copy.append(progress);
      if (!visibleRun.completion)
        copy.append(button('放弃任务', { kind: 'abandon', runId: visibleRun.id }));
    } else if (round.skipped.includes(id)) {
      const skipped = document.createElement('p');
      skipped.className = 'guild-progress';
      skipped.textContent = '本轮已跳过';
      copy.append(skipped);
    } else {
      const choose = button('领取任务', { kind: 'choose', roundId: round.id, offerId: id });
      choose.setAttribute('aria-label', `领取${offer.title}`);
      copy.append(choose);
    }
    card.append(icon, copy);
    list.append(card);
  }
  if (!run && round.rerolled && round.skipped.length === round.offerIds.length)
    hint.textContent = '本轮委托已全部跳过，明天可再抽取。';
}
