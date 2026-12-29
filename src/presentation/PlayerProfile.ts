import type { CompanionUser } from '../features/companion/domain/types.js';
import { storyLampIcon } from '../features/story/presentation/StoryLamp.js';
import { required } from './elements.js';

export const PROFILE_MARKUP = `
  <section class="identity" aria-label="冒险者档案">
    <div class="player-profile">
      <span class="player-crest" aria-hidden="true" hidden></span>
      <div class="player-copy">
        <h2 class="player-name" dir="auto"><span>冒险，从这里开始</span></h2>
        <button class="name-toggle" type="button" hidden aria-label="显示完整昵称" aria-controls="player-full-name" aria-expanded="false"></button>
        <div class="player-meta" hidden><span class="player-level"></span><span class="player-class"></span></div>
      </div>
      <div class="dashboard-actions">
        <button type="button" class="primary cafe-entry" aria-haspopup="dialog" hidden>${storyLampIcon('cafe-mobile-lamp', 'cafe-lamp-icon')}去咖啡屋</button>
        <button type="button" class="habitica-entry" aria-controls="connection-settings">Habitica 角色 ›</button>
      </div>
    </div>
    <div id="player-full-name" dir="auto" hidden></div>
    <nav class="player-destinations" aria-label="冒险地点"></nav>
  </section>`;

// Observe the text and its available space, including font loads and the mobile café action.
export function mountProfile(root: ShadowRoot) {
  const heading = required(root, '.player-name');
  const name = required(heading, 'span');
  const toggle = required(root, '.name-toggle');
  const full = required(root, '#player-full-name');
  function show(expanded: boolean) {
    full.hidden = !expanded;
    full.textContent = expanded ? name.textContent : '';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? '收起完整昵称' : '显示完整昵称');
  }
  toggle.onclick = () => show(!!full.hidden);
  toggle.onkeydown = (event) => {
    if (event.key !== 'Escape' || event.isComposing || full.hidden) return;
    event.preventDefault();
    show(false);
  };
  const observer =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(() => {
          const clipped = heading.clientWidth > 0 && name.offsetWidth > heading.clientWidth;
          toggle.hidden = !clipped;
          if (!clipped && !full.hidden) show(false);
        });
  heading.classList.toggle('can-collapse', !!observer);
  observer?.observe(name);
  observer?.observe(heading);
  const profile = required(root, '.player-profile');
  const actions = required(profile, '.dashboard-actions');
  const crest = required(profile, '.player-crest');
  return {
    destroy: () => observer?.disconnect(),
    update(user: CompanionUser | null | undefined, hasCafe: boolean) {
      profile.classList.toggle('is-connected', !!user);
      actions.hidden = !!user && !hasCafe;
      required(actions, '.habitica-entry').hidden = !!user;
      const nextName = user ? user.profile?.name?.trim() || '冒险者' : '冒险，从这里开始';
      if (name.textContent !== nextName) {
        name.textContent = nextName;
        show(false);
      }
      required(profile, '.player-meta').hidden = crest.hidden = !user;
      if (user) updateEmblem(profile, crest, user);
    },
  };
}

const emblems = {
  warrior: ['战士', '#ffad93', 'M11 3h2v2h2v10h-2V6h-2v9H9V5h2zM6 14h12v2H6zM11 16h2v5h-2z'],
  wizard: [
    '法师',
    '#a4ceff',
    'M14 2h4v3h3v4h-3v3h-4V9h-3V5h3zM11 10l3 3-9 9-3-3zM4 4h2v2h2v2H6v2H4V8H2V6h2z',
  ],
  healer: ['医者', '#9be6ba', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'],
  rogue: ['盗贼', '#d0b2ff', 'M20 3v6l-7 7-5-5 7-7zM5 10l9 9-2 2-9-9zM7 15l2 2-5 5-2-2z'],
  traveler: ['冒险者', '#ffdb93', 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'],
} as const;

function updateEmblem(profile: HTMLElement, crest: HTMLElement, user: CompanionUser) {
  const key = user.stats?.class;
  const role =
    key === 'warrior' || key === 'wizard' || key === 'healer' || key === 'rogue' ? key : 'traveler';
  const [label, tint, path] = emblems[role];
  if (crest.dataset.role !== role) {
    crest.dataset.role = role;
    crest.innerHTML = `<svg viewBox="0 0 36 40" shape-rendering="crispEdges">
      <path fill="#30263f" stroke="${tint}" stroke-width="2" d="M2 2h32v24h-4v4h-6v4h-4v3h-4v-3h-4v-4H6v-4H2z"/>
      <path fill="${tint}" opacity=".16" d="M5 5h26v18H5z"/>
      <path fill="${tint}" transform="translate(6 4)" d="${path}"/>
    </svg>`;
  }
  required(profile, '.player-class').textContent = label;
  const level = user.stats?.lvl;
  required(profile, '.player-level').textContent = level && level > 0 ? `Lv. ${level}` : 'Lv. —';
}
