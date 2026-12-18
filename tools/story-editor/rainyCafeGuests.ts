import type { ReadingCharacterId } from '../../src/features/story/domain/ReadingTypes.js';
import type {
  StoryCharacter,
  StoryContent,
  StoryDialogue,
} from '../../src/features/story/application/StoryContent.js';

export interface RainyCafeGuest {
  id: ReadingCharacterId;
  name: string;
  portrait: string;
  greeting: readonly string[];
  choice: string;
  reply: string;
}

export const rainyCafeGuests: readonly RainyCafeGuest[] = [
  {
    id: 'map-visitor',
    name: '阿栗',
    portrait: 'story-ali-illustration.png',
    greeting: [
      '坐吧。我这一页读了三遍，每次都停在同一句。',
      '你看，书签底下还夹着封信。上次读到这里的时候，我写了一半。',
    ],
    choice: '信要寄给谁？',
    reply: '寄给借我这本书的人。她的书签还在，我的地址倒是换了三次。',
  },
  {
    id: 'cafe-regular',
    name: '鸢尾',
    portrait: 'story-iris-illustration.png',
    greeting: [
      '坐近点。刚泡的红茶，你闻得出我往里放了什么吗？',
      '给你个提示，我只放了一小片。上回放多了，一整壶都像在喝果汁。',
    ],
    choice: '是橘皮吗？',
    reply: '猜对了。糖在碟子底下，我给你留了一块。趁热喝。',
  },
  {
    id: 'trail-partner',
    name: '路岑',
    portrait: 'story-luchen-illustration.png',
    greeting: [
      '你看这张地图。这座桥被我描了两遍。',
      '第一次过桥是白天。昨晚回来，河已经涨到桥板底下了。',
    ],
    choice: '还能从哪儿走？',
    reply: '沿河往上有座石桥。我画个圈。你哪天走这条路，记得天黑前过桥。',
  },
];

export function rainyCafeContent(content: StoryContent, guest: RainyCafeGuest): StoryContent {
  const withArtwork = (character: StoryCharacter): StoryCharacter => ({
    ...character,
    name: guest.name,
    dialoguePortrait: guest.portrait,
  });
  const greetingId = `rainy-cafe-preview-${guest.id}`;
  const reply: StoryDialogue = {
    id: `${greetingId}-reply`,
    lines: [{ id: 'reply', text: guest.reply }],
    choices: [],
  };
  const greeting: StoryDialogue = {
    id: greetingId,
    lines: guest.greeting.map((text, index) => ({ id: `greeting-${index + 1}`, text })),
    choices: [{ id: 'ask', label: guest.choice, kind: 'open-dialogue', target: reply.id }],
  };
  const { cafe, sheep, partner } = content;
  return {
    ...content,
    cafe: {
      ...cafe,
      background: 'story-rainy-cafe-room.png',
      ...(guest.id === 'cafe-regular'
        ? { regular: withArtwork(cafe.regular), firstDialogue: greetingId }
        : {}),
    },
    sheep:
      guest.id === 'map-visitor'
        ? {
            ...sheep,
            guest: withArtwork(sheep.guest),
            dialogues: { ...sheep.dialogues, reading: greetingId },
          }
        : sheep,
    partner:
      guest.id === 'trail-partner'
        ? {
            ...partner,
            guest: withArtwork(partner.guest),
            dialogues: { ...partner.dialogues, reading: greetingId },
          }
        : partner,
    dialogues: [...content.dialogues, greeting, reply],
  };
}
