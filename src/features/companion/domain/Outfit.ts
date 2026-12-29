import type { CompanionContent, CompanionUser } from './types.js';

export const slots = [
  'weapon',
  'shield',
  'armor',
  'head',
  'headAccessory',
  'body',
  'back',
  'eyewear',
] as const;
export type Slot = (typeof slots)[number];
export type Outfit = Partial<Record<Slot, string>>;
export type GearSet = 'equipped' | 'costume';
export interface OutfitPlan {
  set: GearSet;
  original: Outfit;
  desired: Outfit;
}
export interface Preset {
  name: string;
  set: GearSet;
  items: Outfit;
}
export const slotNames: Record<Slot, string> = {
  weapon: '武器',
  shield: '副手',
  armor: '盔甲',
  head: '头饰',
  headAccessory: '头部配饰',
  body: '身体',
  back: '背部',
  eyewear: '眼镜',
};

export function slotOf(key: string) {
  return slots.find(
    (s) => key.startsWith(s + '_') && /^[a-zA-Z0-9_-]+$/.test(key) && key !== s + '_base_0',
  );
}
export function currentOutfit(user: CompanionUser, set: GearSet): Outfit {
  const gear = user.items?.gear?.[set];
  const result: Outfit = {};
  for (const slot of slots) {
    const key = gear?.[slot];
    if (key && key !== slot + '_base_0') result[slot] = key;
  }
  return result;
}
export function changedSlots(a: Outfit, b: Outfit) {
  return slots.filter((s) => a[s] !== b[s]);
}
export function tryGear(outfit: Outfit, key: string, content: CompanionContent): Outfit {
  const slot = slotOf(key);
  const item = content.gear?.flat?.[key];
  if (!slot || !item || (item.type !== undefined && item.type !== slot))
    throw new Error('装备目录不完整，请刷新背包。');
  const result = { ...outfit };
  if (outfit[slot] === key) delete result[slot];
  else {
    result[slot] = key;
    if (slot === 'weapon' && item.twoHanded === true) delete result.shield;
    if (
      slot === 'shield' &&
      result.weapon &&
      content.gear?.flat?.[result.weapon]?.twoHanded === true
    )
      delete result.weapon;
  }
  return result;
}
export function outfitProblem(plan: OutfitPlan, user: CompanionUser, content: CompanionContent) {
  const { original, desired, set } = plan;
  if (set !== 'equipped' && set !== 'costume') return '未知装备类型';
  if (changedSlots(currentOutfit(user, set), original).length)
    return '当前装备已变化，请恢复原样后重新试穿。';
  const catalog = content.gear?.flat;
  for (const slot of slots) {
    for (const key of [original[slot], desired[slot]]) {
      if (!key) continue;
      const item = catalog?.[key];
      if (!item || slotOf(key) !== slot || (item.type !== undefined && item.type !== slot))
        return '装备目录不完整，请刷新后核对。';
      if (user.items?.gear?.owned?.[key] !== true) return '存在未持有的装备，请重新搭配。';
    }
  }
  if (desired.weapon && desired.shield && catalog?.[desired.weapon]?.twoHanded)
    return '双手武器不能与副手同时装备。';
  return '';
}

// Raw catalog changes only. Do not guess class bonuses or timed effects.
export function statChanges(plan: OutfitPlan, content: CompanionContent) {
  if (plan.set === 'costume') return [];
  const changes = changedSlots(plan.original, plan.desired);
  return ['str', 'int', 'con', 'per'].map((stat) => {
    let delta = 0;
    for (const slot of changes) {
      for (const [gear, sign] of [
        [plan.original, -1],
        [plan.desired, 1],
      ] as const) {
        const key = gear[slot];
        if (!key) continue;
        const n = content.gear?.flat?.[key]?.[stat];
        if (typeof n !== 'number' || !Number.isFinite(n)) return null;
        delta += sign * n;
      }
    }
    return delta;
  });
}

export function parsePresets(raw: unknown): Preset[] {
  if (!Array.isArray(raw)) throw new Error('搭配数据格式不兼容');
  return raw.map((value) => {
    if (
      !value ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      value.name.length > 32 ||
      !['equipped', 'costume'].includes(value.set) ||
      !value.items ||
      typeof value.items !== 'object' ||
      Array.isArray(value.items) ||
      Object.entries(value.items).some(
        ([slot, key]) => typeof key !== 'string' || slotOf(key) !== slot,
      )
    )
      throw new Error('搭配数据不完整，已保留原记录。');
    return { name: value.name, set: value.set, items: { ...value.items } };
  });
}
