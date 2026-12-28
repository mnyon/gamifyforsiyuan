import { mapVisitorIds } from '../domain/StoryProgress.js';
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

export type StoryCodeVisual = StoryCodePortrait | StoryCodeAvatar;
export type StoryVisual = string | StoryCodeVisual;
export type StoryPortraitVisual = string | StoryCodePortrait;

/** Reference to a code-drawn full-canvas background, dual-tracked with PNG names. */
export interface StoryCodeBackground {
  background: string;
}

export type StoryBackgroundVisual = string | StoryCodeBackground;

export function isStoryCodeBackground(
  visual: StoryBackgroundVisual,
): visual is StoryCodeBackground {
  return typeof visual !== 'string';
}

export interface StoryPixelLayer extends StoryPlacement, StoryCodePortrait {}
export type StoryLayer = StoryAssetLayer | StoryPixelLayer;

export function isStoryCodeVisual(visual: StoryVisual): visual is StoryCodeVisual {
  return typeof visual !== 'string';
}

export function isStoryCodeAvatar(visual: StoryVisual): visual is StoryCodeAvatar {
  return isStoryCodeVisual(visual) && 'view' in visual && visual.view === 'avatar';
}

export function isStoryCodePortrait(visual: StoryVisual): visual is StoryCodePortrait {
  return isStoryCodeVisual(visual) && !('view' in visual);
}

export function isStoryAssetLayer(layer: StoryLayer): layer is StoryAssetLayer {
  return 'asset' in layer;
}

export function storyLayerVisual(layer: StoryLayer): StoryPortraitVisual {
  return isStoryAssetLayer(layer)
    ? layer.asset
    : { character: layer.character, pose: layer.pose, expression: layer.expression };
}

export function storyLayerAt(placement: StoryPlacement, visual: StoryPortraitVisual): StoryLayer {
  const { x, y, width } = placement;
  return typeof visual === 'string' ? { asset: visual, x, y, width } : { ...visual, x, y, width };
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
export const storyGuestIds = ['cafe-regular', ...mapVisitorIds] as const;

interface StoryGuildTopic {
  guest: StoryGuest['id'];
  label: string;
  dialogue: string;
}

export interface StoryCharacter {
  label: string;
  name?: string;
  /** Optional map avatar; cafe art is used when omitted. */
  mapAvatar?: StoryVisual;
  /** Static foreground art for conversations in reading mode. */
  dialoguePortrait?: StoryPortraitVisual;
  art: StoryLayer;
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
  background: StoryBackgroundVisual;
  props: readonly StoryLayer[];
  guests: readonly StoryGuest[];
  note?: StoryRoomNote;
  /** Reading-mode narration shown when the cafe host is away. */
  narration?: string;
}

export interface StoryLine {
  id: string;
  text: string;
  sprite?: StoryPortraitVisual;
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
  guildTopics?: readonly { label: string; dialogue: StoryDialogue }[];
  writingTopic?: { label: string; dialogue: StoryDialogue };
  rememberAfterLastLine?: string;
}

export interface MapInvitationCopy {
  nearby: string;
  recalled: string;
  confirmed: string;
  agreement?: string;
  completed?: string;
  revisit?: string;
}

export interface StoryFollowUp {
  id: string;
  map: MapInvitationCopy & { agreement: string; completed: string };
  dialogues: { available: string; invited: string; reported: string };
}

export interface MapVisitorContent {
  guest: StoryCharacter;
  map: MapInvitationCopy & {
    avatar: StoryVisual;
    label: string;
  };
  dialogues: {
    beforeStartingPage?: string;
    reading?: string;
    invited: string;
    reported: string;
  };
  followUps?: StoryFollowUp[];
}

export interface StoryContent {
  version: 2;
  cafe: {
    background: StoryBackgroundVisual;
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
      sprite: StoryPortraitVisual;
      props: StoryLayer[];
    };
    guildNote?: StoryRoomNote;
    guildTopics?: Partial<Record<StoryGuildCompletion, StoryGuildTopic[]>>;
  };
  sheep: MapVisitorContent;
  partner: MapVisitorContent;
  dialogues: StoryDialogue[];
}
