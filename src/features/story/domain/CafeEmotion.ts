import { tokenize } from './TextStatistics.js';

export type CafeEmotion =
  'joy' | 'affection' | 'sadness' | 'anxiety' | 'anger' | 'tired' | 'neutral';

export interface CafeEmotionScore {
  emotion: CafeEmotion;
  score: number;
}

const emotionWords: Readonly<Record<Exclude<CafeEmotion, 'neutral'>, readonly string[]>> = {
  joy: [
    '开心',
    '高兴',
    '快乐',
    '温暖',
    '幸福',
    '期待',
    '兴奋',
    '太好了',
    '好耶',
    '棒',
    '谢谢',
    '感谢',
    '笑',
    'happy',
    'glad',
    'joy',
    'great',
    'thanks',
    'thank',
  ],
  affection: ['想你', '喜欢你', '抱抱', '亲爱', '爱', 'miss you', 'love you', 'love'],
  sadness: [
    '难过',
    '伤心',
    '悲伤',
    '哭',
    '眼泪',
    '孤独',
    '失落',
    '遗憾',
    '后悔',
    '心碎',
    '失去',
    'sad',
    'cry',
    'lonely',
    'grief',
    'heartbreak',
    'regret',
  ],
  anxiety: [
    '焦虑',
    '紧张',
    '害怕',
    '恐惧',
    '担心',
    '不安',
    '压力',
    '崩溃',
    '无助',
    '绝望',
    '痛苦',
    'anxious',
    'afraid',
    'fear',
    'worried',
    'stress',
    'overwhelmed',
  ],
  anger: ['生气', '愤怒', '讨厌', '烦', '气死', '恼火', 'angry', 'annoyed', 'furious'],
  tired: ['累', '疲惫', '困', '没力气', '休息', '倦', 'tired', 'exhausted', 'sleepy', 'rest'],
};

const topicWords: readonly { emoji: string; words: readonly string[] }[] = [
  { emoji: '🌧️', words: ['雨', '下雨', '雨天', '雷', 'rain', 'rainy'] },
  { emoji: '🌤️', words: ['晴', '晴天', '阳光', '太阳', 'sunny'] },
  { emoji: '🌙', words: ['夜', '深夜', '月亮', '星星', '晚安', 'night', 'moon'] },
  { emoji: '☕', words: ['咖啡', '茶', '杯子', '喝', 'coffee', 'tea'] },
  {
    emoji: '✍️',
    words: ['写', '写作', '稿', '文章', '笔记', '日记', '开头', '结尾', 'write', 'writing', 'note'],
  },
  { emoji: '📖', words: ['读', '读书', '书', '页', '翻', 'read', 'reading', 'book', 'page'] },
  { emoji: '🎵', words: ['歌', '音乐', '听歌', 'music', 'song'] },
  { emoji: '🍵', words: ['吃', '饭', '饿', '甜', '蛋糕', 'food', 'hungry'] },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countSubstring(text: string, term: string): number {
  let count = 0;
  let offset = 0;
  while ((offset = text.indexOf(term, offset)) !== -1) {
    count++;
    offset += term.length;
  }
  return count;
}

function termHits(text: string, tokens: readonly string[], term: string): number {
  if (/^[a-z][a-z -]*$/i.test(term))
    return text.match(new RegExp('\\b' + escapeRegex(term) + '\\b', 'gi'))?.length ?? 0;
  if (term.length <= 1) return tokens.filter((token) => token === term).length;
  return countSubstring(text, term);
}

export function cafeEmotionScore(text: string): CafeEmotionScore {
  const lower = text.toLocaleLowerCase();
  const tokens = tokenize(text);
  let emotion: CafeEmotion = 'neutral';
  let best = 0;
  for (const [category, words] of Object.entries(emotionWords) as [
    Exclude<CafeEmotion, 'neutral'>,
    readonly string[],
  ][]) {
    let score = 0;
    for (const word of words) score += termHits(lower, tokens, word.toLocaleLowerCase());
    if (score > best) {
      emotion = category;
      best = score;
    }
  }
  return { emotion, score: best };
}

export function dominantTopic(text: string, tokens: readonly string[]): string | undefined {
  const lower = text.toLocaleLowerCase();
  let emoji: string | undefined;
  let best = 0;
  for (const topic of topicWords) {
    let score = 0;
    for (const word of topic.words) score += termHits(lower, tokens, word.toLocaleLowerCase());
    if (score > best) {
      emoji = topic.emoji;
      best = score;
    }
  }
  return emoji;
}

export function isQuestion(text: string): boolean {
  return (
    /[?？]/.test(text) ||
    /(吗|呢|么)[。！!？?]*$/.test(text) ||
    /^(为什么|怎么|什么|哪|谁|几|多少|是不是|能不能|可不可以)/.test(text.trim())
  );
}

export function isSurprise(text: string): boolean {
  return /[!！]{2,}/.test(text) || /(居然|竟然|没想到|天哪|哇|震惊|surprise|wow)/i.test(text);
}

export function isGreeting(text: string): boolean {
  return /^(你好|嗨|hi|hello|早上好|上午好|下午好|晚上好|早|在吗)/i.test(text.trim());
}
