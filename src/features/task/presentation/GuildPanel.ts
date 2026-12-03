const NOTICE_BOARD = `<span class="guild-board" aria-hidden="true"><span class="guild-paper"></span><span class="guild-paper"></span><span class="guild-seal"></span></span>`;

export const GUILD_ENTRY = `${NOTICE_BOARD}<span class="guild-plaque">冒险家协会 <span aria-hidden="true">›</span></span>`;

const PREVIEW_OFFERS = [
  {
    icon: '✓',
    title: '清理积压待办',
    goal: '在最早创建的 10 条未完成 Todo 中完成 3 条。',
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
</section>`;
