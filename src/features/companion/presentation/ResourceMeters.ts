import { required } from '../../../presentation/elements.js';
import { resourceLimits } from '../application/projections.js';
import type { CompanionContent, CompanionUser } from '../domain/types.js';

const resources = [
  ['xp', '经验值', 'M7 0 9 5 14 7 9 9 7 14 5 9 0 7 5 5Z'],
  ['mp', '法力值', 'M7 0 13 7 7 14 1 7ZM7 3 4 7 7 11Z'],
] as const;

export function mountResources(root: ShadowRoot) {
  const coins = required(root, '.coins');
  for (const [kind, label, path] of resources) {
    coins.insertAdjacentHTML(
      'beforebegin',
      `
      <div class="extra-vital resource-${kind}">
        <div class="bar-label">
          <strong><svg aria-hidden="true" viewBox="0 0 14 14"><path fill-rule="evenodd" d="${path}"/></svg>${label}</strong>
          <span class="${kind}-hint"></span>
          <span class="${kind}-text"></span>
        </div>
        <div class="track ${kind}" aria-label="${label}"><span></span></div>
      </div>`,
    );
  }
}

export function updateResources(
  root: ShadowRoot,
  user: CompanionUser,
  content?: CompanionContent | null,
) {
  const limits = resourceLimits(user, content);
  for (const [kind, label] of resources) {
    const current = Math.max(0, (kind === 'xp' ? user.stats?.exp : user.stats?.mp) || 0);
    const max = limits[kind];
    const known = max !== null && max > 0;
    const amount = Math.floor(current);
    const value = `${amount} / ${known ? max : '—'}`;
    const hint = !known
      ? '上限未知'
      : current >= max
        ? '已满'
        : kind === 'xp'
          ? `还差 ${Math.ceil(max - current)} 升级`
          : `待恢复 ${Math.ceil(max - current)} MP`;
    required(root, '.' + kind + '-text').textContent = value;
    required(root, '.' + kind + '-hint').textContent = hint;
    const bar = required(root, '.' + kind);
    required(bar, 'span').style.width = known ? `${Math.min(100, (current / max) * 100)}%` : '0%';
    if (!known) {
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', `${label} ${amount}，${hint}`);
      for (const key of ['min', 'max', 'now', 'text']) bar.removeAttribute('aria-value' + key);
      continue;
    }
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', label);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(max));
    bar.setAttribute('aria-valuenow', String(Math.min(current, max)));
    bar.setAttribute('aria-valuetext', value + '，' + hint);
  }
}
