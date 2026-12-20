import { pixelCharacters } from '../../src/features/story/application/PixelCharacters.js';
import { pixelBackgrounds } from '../../src/features/story/application/PixelBackgrounds.js';
import {
  isStoryCodeBackground,
  storyLayerVisual,
  type StoryBackgroundVisual,
  type StoryCodeAvatar,
  type StoryLayer,
  type StoryPortraitVisual,
  type StoryVisual,
} from '../../src/features/story/application/StoryContent.js';
import { selectField, type FormContext } from './form.js';

interface VisualCandidate<T extends StoryVisual> {
  readonly key: string;
  readonly label: string;
  readonly visual: T;
}

function visualKey(visual: StoryVisual): string {
  return typeof visual === 'string' ? `asset:${visual}` : `code:${JSON.stringify(visual)}`;
}

function portraitCandidates(): readonly VisualCandidate<StoryPortraitVisual>[] {
  return pixelCharacters.flatMap((character) =>
    Object.keys(character.poses).flatMap((pose) =>
      Object.keys(character.expressions).map((expression) => ({
        key: visualKey({ character: character.id, pose, expression }),
        label: `代码立绘 · ${character.name} · ${pose} · ${expression}`,
        visual: { character: character.id, pose, expression },
      })),
    ),
  );
}

function avatarCandidates(): readonly VisualCandidate<StoryCodeAvatar>[] {
  return pixelCharacters.map((character) => ({
    key: visualKey({ character: character.id, view: 'avatar' }),
    label: `代码头像 · ${character.name}`,
    visual: { character: character.id, view: 'avatar' },
  }));
}

function fieldOptions<T extends StoryVisual>(
  context: FormContext,
  candidates: readonly VisualCandidate<T>[],
  optional: boolean,
  emptyLabel: string,
): [string, string][] {
  return [
    ...(optional ? [['', emptyLabel] as [string, string]] : []),
    ...candidates.map(({ key, label }) => [key, label] as [string, string]),
    ...context.assets.map((asset) => [`asset:${asset}`, `图片 · ${asset}`] as [string, string]),
  ];
}

export function portraitField(
  title: string,
  value: StoryPortraitVisual | undefined,
  context: FormContext,
  set: (value: StoryPortraitVisual | undefined) => void,
  optional = false,
): HTMLElement {
  const candidates = portraitCandidates();
  return selectField(
    title,
    value === undefined ? '' : visualKey(value),
    fieldOptions(context, candidates, optional, '沿用角色此刻的立绘'),
    (next) => {
      if (!next) set(undefined);
      else if (next.startsWith('asset:')) set(next.slice('asset:'.length));
      else {
        const candidate = candidates.find(({ key }) => key === next);
        if (candidate) set(candidate.visual);
      }
      context.changed();
    },
  );
}

export function avatarField(
  title: string,
  value: StoryVisual | undefined,
  context: FormContext,
  set: (value: StoryVisual | undefined) => void,
  optional = false,
): HTMLElement {
  const candidates = avatarCandidates();
  return selectField(
    title,
    value === undefined ? '' : visualKey(value),
    fieldOptions(context, candidates, optional, '沿用角色立绘'),
    (next) => {
      if (!next) set(undefined);
      else if (next.startsWith('asset:')) set(next.slice('asset:'.length));
      else {
        const candidate = candidates.find(({ key }) => key === next);
        if (candidate) set(candidate.visual);
      }
      context.changed();
    },
  );
}

export function portraitLayerField(
  title: string,
  layer: StoryLayer,
  context: FormContext,
  set: (value: StoryPortraitVisual) => void,
): HTMLElement {
  return portraitField(title, storyLayerVisual(layer), context, (visual) => {
    if (visual) set(visual);
  });
}

export function backgroundField(
  title: string,
  value: StoryBackgroundVisual,
  context: FormContext,
  set: (value: StoryBackgroundVisual) => void,
): HTMLElement {
  const candidates = pixelBackgrounds.map((background) => ({
    key: `code:${background.id}`,
    label: `代码背景 · ${background.name}`,
    visual: { background: background.id } as StoryBackgroundVisual,
  }));
  const options: [string, string][] = [
    ...candidates.map(({ key, label }) => [key, label] as [string, string]),
    ...context.assets.map((asset) => [`asset:${asset}`, `图片 · ${asset}`] as [string, string]),
  ];
  const current = isStoryCodeBackground(value) ? `code:${value.background}` : `asset:${value}`;
  return selectField(title, current, options, (next) => {
    if (next.startsWith('asset:')) set(next.slice('asset:'.length));
    else {
      const candidate = candidates.find(({ key }) => key === next);
      if (candidate) set(candidate.visual);
    }
    context.changed();
  });
}
