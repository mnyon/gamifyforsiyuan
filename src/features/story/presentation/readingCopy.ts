import type { ReadingItem } from '../domain/ReadingTypes.js';
import type { ReadingCharacterVisuals } from '../application/StoryContent.js';

export const defaultReadingCharacters: ReadingCharacterVisuals = {
  'cafe-regular': {
    name: '少女',
    avatar: { character: 'cafe-regular', view: 'avatar' },
    label: '查看少女',
  },
};

export function readingReasonCopy(reason: ReadingItem['reason']): string {
  switch (reason) {
    case 'structure-gap':
      return '这页段落较多，标题较少。';
    case 'visual-density':
      return '这页有图片或表格。';
    case 'emotional':
      return '想读时再翻开就好。';
    case 'recent':
      return '最近读写过的页面。';
  }
}
