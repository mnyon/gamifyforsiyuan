import type { DayPeriod } from '../domain/ReadingSchedule.js';
import type { ReadingCharacterId } from '../domain/ReadingTypes.js';

export interface StoryPlacement {
  x: number;
  y: number;
  width: number;
}

export interface StoryAssetLayer extends StoryPlacement {
  asset: string;
}

export interface StoryCodePortrait {
  character: string;
  pose: string;
  expression: string;
}

export interface StoryCodeAvatar {
  character: string;
  view: 'avatar';
}

export type StoryVisual = StoryCodePortrait | StoryCodeAvatar;

/** Reference to a code-drawn full-canvas background. */
export interface StoryCodeBackground {
  background: string;
}

export interface StoryPixelLayer extends StoryPlacement, StoryCodePortrait {}
export type StoryLayer = StoryAssetLayer | StoryPixelLayer;

export function isStoryCodeAvatar(visual: StoryVisual): visual is StoryCodeAvatar {
  return 'view' in visual;
}

export function isStoryAssetLayer(layer: StoryLayer): layer is StoryAssetLayer {
  return 'asset' in layer;
}

export function storyLayerVisual(layer: StoryPixelLayer): StoryCodePortrait {
  return { character: layer.character, pose: layer.pose, expression: layer.expression };
}

export function storyLayerAt(
  placement: StoryPlacement,
  visual: StoryCodePortrait,
): StoryPixelLayer {
  const { x, y, width } = placement;
  return { ...visual, x, y, width };
}

export interface StoryRoomNote extends StoryPlacement {
  label: string;
  text: string;
}

export interface StoryRoomFacts {
  guildCommissionCompleted: boolean;
  guildCompletedTypes: readonly StoryGuildCompletion[];
}

export const storyGuildCompletions = ['todo', 'write', 'tidy'] as const;
export type StoryGuildCompletion = (typeof storyGuildCompletions)[number];
export const storyGuestIds = ['cafe-regular'] as const;

interface StoryGuildTopic {
  guest: StoryGuest['id'];
  label: string;
  dialogue: string;
}

export interface StoryCharacter {
  label: string;
  name?: string;
  /** Optional map avatar; cafe art is used when omitted. */
  mapAvatar?: StoryCodeAvatar;
  /** Static foreground art for conversations in reading mode. */
  dialoguePortrait?: StoryCodePortrait;
  art: StoryPixelLayer;
}

export interface ReadingCharacterVisual {
  name: string;
  avatar: StoryVisual;
  label: string;
  firstReadingLine?: string;
}

export type ReadingCharacterVisuals = Readonly<Record<ReadingCharacterId, ReadingCharacterVisual>>;

export interface StoryGuest extends StoryCharacter {
  id: (typeof storyGuestIds)[number];
}

export interface StoryRoomView {
  background: StoryCodeBackground;
  props: readonly StoryLayer[];
  guests: readonly StoryGuest[];
  note?: StoryRoomNote;
  /** Reading-mode narration shown when the cafe host is away. */
  narration?: string;
}

export interface StoryLine {
  id: string;
  text: string;
  sprite?: StoryCodePortrait;
}

export const storyChoiceKinds = ['open-dialogue', 'remember-dialogue'] as const;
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
): ReadonlySet<string> {
  const reachable = new Set(roots);
  for (const key of reachable)
    for (const choice of byId.get(key)?.choices ?? []) reachable.add(choice.target);
  return reachable;
}

export interface StoryConversation extends StoryDialogue {
  guildTopics?: readonly { label: string; dialogue: StoryDialogue }[];
  writingTopic?: { label: string; dialogue: StoryDialogue };
  rememberAfterLastLine?: string;
}

export interface StoryContent {
  version: 2;
  cafe: {
    background: StoryCodeBackground;
    firstDialogue: string;
    regular: StoryCharacter;
    /** Optional period-specific reunion dialogues; empty periods fall back to `reunion.dialogue`. */
    reunionByPeriod?: Partial<Record<DayPeriod, string>>;
    /** Optional greeting used when a strong emotional interrupt forces the visit. */
    interruptDialogue?: string;
    /** Optional single-beat dialogue appended after the recommended page was read. */
    readAcknowledgement?: string;
    firstMapReadingLine?: string;
    writingTopic?: { label: string; dialogue: string };
    reunionNote?: StoryRoomNote & { afterDialogue: string; narration?: string };
    reunion: {
      afterDialogue: string;
      dialogue: string;
      sprite: StoryCodePortrait;
      props: StoryLayer[];
    };
    guildNote?: StoryRoomNote;
    guildTopics?: Partial<Record<StoryGuildCompletion, StoryGuildTopic[]>>;
  };
  dialogues: StoryDialogue[];
}
