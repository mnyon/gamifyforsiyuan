import {
  changedSlots,
  currentOutfit,
  outfitProblem,
  tryGear,
  type OutfitPlan,
} from '../domain/Outfit.js';
import type { CompanionContent } from '../domain/types.js';
import { executeAction } from './executeAction.js';
import type { ExecuteActionPorts } from './ports.js';

/** Apply one confirmed snapshot. Each toggle is protected by the same journal as single equips. */
export async function applyOutfit(
  plan: OutfitPlan,
  content: CompanionContent,
  ports: ExecuteActionPorts,
  progress: (done: number, total: number) => void,
) {
  const { set, desired, original } = plan;
  const changes = changedSlots(original, desired);
  // Remove conflicting off-hand gear before switching to a two-handed weapon.
  const order = [...changes.filter((s) => !desired[s]), ...changes.filter((s) => desired[s])];
  let expected = original;
  let done = 0;
  progress(done, order.length);
  for (const slot of order) {
    if (!ports.isCurrent()) throw new Error('连接已改变，已停止换装。');
    const key = desired[slot] || expected[slot];
    if (!key) throw new Error('搭配已变化，已停止换装。');
    const next = tryGear(expected, key, content);
    if (changedSlots(expected, next).length !== 1 || next[slot] !== desired[slot])
      throw new Error('装备存在冲突，已停止换装。');
    await executeAction(
      { kind: 'equip', key, set },
      ports,
      (fresh) => {
        const problem = outfitProblem({ set, original: expected, desired }, fresh, content);
        if (problem) throw new Error(problem);
      },
      (updated) => changedSlots(next, currentOutfit(updated, set)).length === 0,
    );
    expected = next;
    progress(++done, order.length);
  }
}
