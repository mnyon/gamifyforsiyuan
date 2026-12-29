import { buildAvatar } from '../../../presentation/avatar.js';
import { required } from '../../../presentation/elements.js';
import { statChanges, type OutfitPlan, type Outfit } from '../domain/Outfit.js';
import type { CompanionContent, CompanionUser } from '../domain/types.js';
import type { AdventureView } from './AdventureView.js';

export function paintPreview(
  host: AdventureView,
  root: HTMLElement,
  plan: OutfitPlan,
  user: CompanionUser,
  content: CompanionContent,
) {
  const pair = required(root, '.outfit-pair');
  const costume = plan.set === 'costume';
  pair.replaceChildren(
    ...[plan.original, plan.desired].map((gear: Outfit, i) => {
      const fig = host.node('figure', 'gear-preview');
      const avatar = host.node('div', 'avatar gear-preview-avatar');
      avatar.setAttribute('aria-hidden', 'true');
      buildAvatar(avatar, {
        ...user,
        preferences: { ...user.preferences, costume },
        items: { gear: { [plan.set]: gear } },
      });
      fig.append(avatar, host.node('figcaption', '', i ? '试穿后' : '当前'));
      return fig;
    }),
  );
  const stats = statChanges(plan, content);
  required(root, '.outfit-stats').textContent = costume
    ? '仅改变装扮，不影响战斗属性'
    : '基础变化 · ' +
      stats
        .map(
          (n, i) =>
            ['力量', '智力', '体质', '感知'][i] + ' ' + (n === null ? '—' : (n > 0 ? '+' : '') + n),
        )
        .join('  ');
  required(root, '.outfit-note').textContent =
    costume !== !!user.preferences?.costume
      ? '主面板仍显示' + (costume ? '战斗装备' : '外观装扮') + '，不会自动切换显示模式。'
      : costume
        ? '当前主面板显示外观装扮。'
        : '不含职业加成。点选装备试穿，再点一次卸下。';
}
