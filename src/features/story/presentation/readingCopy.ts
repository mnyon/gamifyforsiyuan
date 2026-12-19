import type { ReadingItem } from '../domain/ReadingTypes.js';
import type { ReadingCharacterVisuals } from '../application/StoryContent.js';

export const defaultReadingCharacters: ReadingCharacterVisuals = {
  'cafe-regular': {
    name: '少女',
    avatar: { character: 'cafe-regular', view: 'avatar' },
    label: '查看少女',
  },
  'map-visitor': {
    name: '羊女士',
    avatar: 'story-sheep-avatar.png',
    label: '查看羊女士',
  },
  'trail-partner': {
    name: '旅伴',
    avatar: 'story-partner-avatar.png',
    label: '查看旅伴',
  },
};

export function readingReasonCopy(reason: ReadingItem['reason']): string {
  switch (reason) {
    case 'structure-gap':
      return '这页堆了很多块，却没有足够的路标。';
    case 'visual-density':
      return '这页有图片或表格，可以先从那里看起。';
    case 'long-note':
      return '这页很长，可以慢慢走一段。';
    case 'emotional':
      return '这页读起来有些沉。';
    case 'sparse':
      return '这页很轻，几乎还空着。';
    case 'recent':
      return '这页你最近翻过，也许可以再看一眼。';
  }
}
