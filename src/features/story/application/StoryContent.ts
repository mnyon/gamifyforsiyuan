import type { MapVisitorId } from '../domain/StoryProgress.js';

export interface StoryLayer {
  asset: string;
  x: number;
  y: number;
  width: number;
}

export interface StoryCharacter {
  label: string;
  name?: string;
  art: StoryLayer;
}

export interface StoryGuest extends StoryCharacter {
  id: 'cafe-regular' | MapVisitorId;
}

export interface StoryRoomView {
  background: string;
  props: readonly StoryLayer[];
  guests: readonly StoryGuest[];
}

export interface StoryLine {
  id: string;
  text: string;
  sprite?: string;
}

export const storyChoiceKinds = ['open-dialogue', 'remember-dialogue', 'report-tidying'] as const;
export type StoryChoiceKind = (typeof storyChoiceKinds)[number];

export interface StoryChoice {
  id: string;
  label: string;
  kind: StoryChoiceKind;
  target: string;
}

export interface StoryDialogue {
  id: string;
  lines: StoryLine[];
  choices: StoryChoice[];
}

export function reachableDialogues(
  roots: readonly string[],
  byId: ReadonlyMap<string, StoryDialogue>,
  beforeReport = false,
): ReadonlySet<string> {
  const reachable = new Set(roots);
  for (const key of reachable)
    for (const choice of byId.get(key)?.choices ?? [])
      if (!beforeReport || choice.kind !== 'report-tidying') reachable.add(choice.target);
  return reachable;
}

export interface StoryConversation extends StoryDialogue {
  followUpId?: string;
  agreement?: { pageId: string; text?: string };
}

export interface MapInvitationCopy {
  nearby: string;
  recalled: string;
  confirmed: string;
  agreement?: string;
  completed?: string;
}

export interface StoryFollowUp {
  id: string;
  map: MapInvitationCopy & { agreement: string; completed: string };
  dialogues: { available: string; invited: string; reported: string };
}

export interface MapVisitorContent {
  guest: StoryCharacter;
  map: MapInvitationCopy & {
    avatar: string;
    label: string;
  };
  dialogues: { beforeStartingPage?: string; invited: string; reported: string };
  followUps?: StoryFollowUp[];
}

export interface StoryContent {
  version: 2;
  cafe: {
    background: string;
    firstDialogue: string;
    regular: StoryCharacter;
    reunion: { afterDialogue: string; dialogue: string; sprite: string; props: StoryLayer[] };
  };
  sheep: MapVisitorContent;
  partner: MapVisitorContent;
  dialogues: StoryDialogue[];
}
