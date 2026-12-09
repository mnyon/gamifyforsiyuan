import type { MapVisitorId } from '../domain/StoryProgress.js';

export interface StoryLayer {
  asset: string;
  x: number;
  y: number;
  width: number;
}

export interface StoryCharacter {
  label: string;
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

export interface MapVisitorContent {
  guest: StoryCharacter;
  map: { avatar: string; label: string; nearby: string; recalled: string; confirmed: string };
  dialogues: { invited: string; reported: string };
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
