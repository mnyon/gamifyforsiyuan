import { pixelCharacters } from '../../src/features/story/application/PixelCharacters.js';
import { pixelBackgrounds } from '../../src/features/story/application/PixelBackgrounds.js';
import {
  storyLayerVisual,
  type StoryCodeBackground,
  type StoryCodeAvatar,
  type StoryPixelLayer,
  type StoryCodePortrait,
  type StoryVisual,
} from '../../src/features/story/application/StoryContent.js';
import { selectField, type FormContext } from './form.js';

interface VisualCandidate<T extends StoryVisual> {
  readonly key: string;
  readonly label: string;
  readonly visual: T;
}

function visualKey(visual: StoryVisual): string {
  return JSON.stringify(visual);
}

function portraitCandidates(): readonly VisualCandidate<StoryCodePortrait>[] {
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
  candidates: readonly VisualCandidate<T>[],
  optional: boolean,
  emptyLabel: string,
): [string, string][] {
  return [
    ...(optional ? [['', emptyLabel] as [string, string]] : []),
    ...candidates.map(({ key, label }) => [key, label] as [string, string]),
  ];
}

export function portraitField(
  title: string,
  value: StoryCodePortrait | undefined,
  context: FormContext,
  set: (value: StoryCodePortrait | undefined) => void,
  optional = false,
): HTMLElement {
  const candidates = portraitCandidates();
  return selectField(
    title,
    value === undefined ? '' : visualKey(value),
    fieldOptions(candidates, optional, '沿用角色此刻的立绘'),
    (next) => {
      if (!next) set(undefined);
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
  value: StoryCodeAvatar | undefined,
  context: FormContext,
  set: (value: StoryCodeAvatar | undefined) => void,
  optional = false,
): HTMLElement {
  const candidates = avatarCandidates();
  return selectField(
    title,
    value === undefined ? '' : visualKey(value),
    fieldOptions(candidates, optional, '沿用角色立绘'),
    (next) => {
      if (!next) set(undefined);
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
  layer: StoryPixelLayer,
  context: FormContext,
  set: (value: StoryCodePortrait) => void,
): HTMLElement {
  return portraitField(title, storyLayerVisual(layer), context, (visual) => {
    if (visual) set(visual);
  });
}

export function backgroundField(
  title: string,
  value: StoryCodeBackground,
  context: FormContext,
  set: (value: StoryCodeBackground) => void,
): HTMLElement {
  const candidates = pixelBackgrounds.map((background) => ({
    key: background.id,
    label: `代码背景 · ${background.name}`,
    visual: { background: background.id },
  }));
  return selectField(
    title,
    value.background,
    candidates.map(({ key, label }) => [key, label]),
    (next) => {
      const candidate = candidates.find(({ key }) => key === next);
      if (candidate) set(candidate.visual);
      context.changed();
    },
  );
}
