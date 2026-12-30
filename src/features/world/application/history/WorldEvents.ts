import type { Observation } from './WorldHistory.js';

export type WorldEventKind = 'bridge-growth' | 'page-growth' | 'time-span';
export interface WorldEvent {
  readonly id: string;
  readonly kind: WorldEventKind;
  readonly observedAt: number;
  readonly fromAt: number;
  readonly amount: number;
  readonly summary: string;
}
export function deriveWorldEvents(
  previous: Observation | undefined,
  current: Observation,
): readonly WorldEvent[] {
  if (!previous || previous.at >= current.at || previous.notebooks !== current.notebooks) return [];
  const out: WorldEvent[] = [];
  const add = (kind: WorldEventKind, amount: number, summary: string) => {
    if (amount <= 0) return;
    out.push({
      id: [kind, previous.at, current.at, amount].join(':'),
      kind,
      observedAt: current.at,
      fromAt: previous.at,
      amount,
      summary,
    });
  };
  if (previous.bridges !== null && current.bridges !== null)
    add('bridge-growth', current.bridges - previous.bridges, '跨笔记本关联增加');
  add('page-growth', current.pages - previous.pages, '收录笔记增加');
  if (
    previous.oldest !== null &&
    current.oldest !== null &&
    previous.newest !== null &&
    current.newest !== null
  )
    add(
      'time-span',
      Math.max(0, current.newest - current.oldest - (previous.newest - previous.oldest)),
      '历史跨度扩大',
    );
  return out;
}
