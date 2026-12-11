import { Story } from '../../src/features/story/application/Story.js';
import type { StoryContent } from '../../src/features/story/application/StoryContent.js';
import {
  chooseStartingPage,
  EMPTY_STORY_PROGRESS,
  recordEncounter,
  reportTidying,
  type MapVisitorId,
  type StoryLocation,
} from '../../src/features/story/domain/StoryProgress.js';

export const playtestLocations: readonly StoryLocation[] = [
  {
    pageId: 'sample-1',
    regionId: 'sample',
    title: '雨天读书笔记',
    incomingReferences: 4,
    childCount: 0,
  },
  {
    pageId: 'sample-2',
    regionId: 'sample',
    title: '待整理的书摘',
    incomingReferences: 1,
    childCount: 3,
  },
];

const stages = [
  ['available', '待选起点'],
  ['invited', '已选起点'],
  ['reported', '已回报'],
] as const;
type MapPreset = {
  visitors: readonly MapVisitorId[];
  stage: (typeof stages)[number][0];
  followUpId?: string;
};
type Preset = 'fresh' | 'reunion' | MapPreset;

export function playtestPresets(content: StoryContent) {
  const presets = new Map<string, { label: string; start: Preset }>();
  presets.set('fresh', { label: '刚到咖啡屋', start: 'fresh' });
  presets.set('reunion', { label: '已完成窗边常客的交谈', start: 'reunion' });
  presets.set('all', {
    label: '已选两位地图来客的起点',
    start: { visitors: ['map-visitor', 'trail-partner'], stage: 'invited' },
  });
  for (const [visitor, contentKey, name, prefix] of [
    ['map-visitor', 'sheep', '羊女士', ''],
    ['trail-partner', 'partner', '旅伴', 'partner-'],
  ] as const) {
    const character = content[contentKey];
    const display = character.guest.name ?? name;
    presets.set(prefix + 'available', {
      label: `${display} · 第 1 轮 · 待选起点`,
      start: { visitors: [visitor], stage: 'available' },
    });
    presets.set(prefix + 'met', {
      label: `${display} · 第 1 轮 · 已选起点`,
      start: { visitors: [visitor], stage: 'invited' },
    });
    presets.set(prefix + 'reported', {
      label: `${display} · 第 1 轮 · 已回报`,
      start: { visitors: [visitor], stage: 'reported' },
    });
    character.followUps?.forEach(({ id }, index) => {
      for (const [stage, label] of stages) {
        presets.set(`${visitor}:${id}:${stage}`, {
          label: `${display} · 第 ${index + 2} 轮 · ${label}`,
          start: { visitors: [visitor], followUpId: id, stage },
        });
      }
    });
  }
  return presets;
}

export function playtestProgress(
  content: StoryContent,
  locations: readonly StoryLocation[],
  preset: string,
) {
  const start = playtestPresets(content).get(preset)?.start ?? 'fresh';
  if (start === 'fresh') return EMPTY_STORY_PROGRESS;
  if (start === 'reunion')
    return {
      ...EMPTY_STORY_PROGRESS,
      completedConversations: [content.cafe.reunion.afterDialogue],
    };

  let progress = EMPTY_STORY_PROGRESS;
  const story = new Story(
    {
      read: () => progress,
      update: async (change) => {
        progress = change(progress);
      },
    },
    content,
  );
  for (const visitor of start.visitors) {
    while (true) {
      const encounter = story.map(locations).find((candidate) => candidate.visitor === visitor);
      if (!encounter || encounter.startingPage) throw new Error('无法构造这个试玩阶段。');
      const atTarget = encounter.followUpId === start.followUpId;
      if (atTarget && start.stage === 'available') break;
      const selected = chooseStartingPage(undefined, encounter, encounter.anchor.pageId);
      const record = atTarget && start.stage === 'invited' ? selected : reportTidying(selected);
      progress = recordEncounter(progress, visitor, record, encounter.followUpId);
      if (atTarget) break;
    }
  }
  return progress;
}
