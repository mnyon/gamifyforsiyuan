import { dominantTopic } from './CafeEmotion.js';
import { tokenize } from './TextStatistics.js';
import type { CafeMemoryEntry } from './CafeMemory.js';
import type { CafeMomentId } from './CafeReaction.js';
import type { ReadingItemReason } from './ReadingTypes.js';
import { periodAt } from './ReadingSchedule.js';

// Each invitation and its follow-up share a concrete detail, even offline.
const invitations: Record<ReadingItemReason, readonly [string, string]> = {
  'structure-gap': [
    '我在「{title}」里绕了一圈。要是只能夹一张书签，你会夹在哪儿？',
    '这么长的一页，我想给你一张书签。就夹在你刚才停下来的地方吧。',
  ],
  'visual-density': [
    '翻到「{title}」，我的目光先跑到图表上去了。你也从那儿看吗？',
    '刚才那页，我先看了图表，再读旁边的字。顺序一换，还挺有意思。',
  ],
  emotional: [
    '「{title}」这页，我想慢一点读。你愿意的话，我们就读一小段。',
    '刚才那一小段，就读到这里也好。窗边的位子还空着。',
  ],
  recent: [
    '「{title}」你最近翻过。我想再读一遍开头，看看这次会在哪儿停下。',
    '刚才那页的开头，你再读的时候，有没有哪个字忽然变得显眼了？',
  ],
};

export function mapInvitation(reason: ReadingItemReason, title: string) {
  return invitations[reason][0].replace('{title}', () => title);
}

const echoes: Record<string, string> = {
  '🌧️': '听，雨点打在遮雨篷上了。就是这个声音，让我又想起那句话。',
  '🌤️': '你说那句话的时候，我就想，等天晴了，要把这张桌子挪到有太阳的地方。',
  '🌙': '我喜欢夜里把灯调暗一点。纸上只照亮一行字，刚好够我再读一遍。',
  '☕': '刚才杯子碰了一下碟子。我一听见那声响，就想起你说的这句了。',
  '✍️': '这句话，换成我写，大概还会改好几次。我喜欢你原来的说法。',
  '📖': '有些话很像书签。隔了好久再看，还能翻回当时那一页。',
  '🎵': '这句我在心里念了一遍。念到最后，听着有点像歌。',
};

export function familiarMapLine(title: string, days: number): string {
  return days >= 3
    ? `「${title}」这条路我都快认得了。今天想从上次停下来的地方往下走。`
    : `又绕回「${title}」了。这次我想先看末尾，再回头读开头。`;
}

const greetings = {
  dawn: '早呀。窗边刚亮起来，这会儿读书不用开灯了。',
  afternoon: '这边还有个空位。你坐，我把书往里挪挪。',
  dusk: '你来得正好，街上的灯刚亮。我最喜欢这几分钟。',
  night: '窗上起雾了。我刚擦出一小块，正好能看见路灯。',
};
const quickReunions = [
  '你回来了。书还翻在刚才那一页，我也没走。',
  '又见面了。杯子还温着，正好再坐一会儿。',
] as const;

export function openingWords(input: {
  weather?: string;
  moment: CafeMomentId;
  now: number;
  reason?: ReadingItemReason;
  memory?: CafeMemoryEntry;
  previous?: string;
  lastVisitAt?: number;
}): string | undefined {
  const { moment, reason, previous, now, memory } = input;
  const greeting = greetings[periodAt(now).period];
  switch (moment) {
    case 'first-visit':
      if (input.weather === 'snow') return '你也喜欢靠窗坐吗？刚才有片雪，落在路灯上好久才化。';
      if (input.weather && input.weather !== 'rain')
        return '你也喜欢靠窗坐吗？从这里，刚好能看见街角的那盏灯。';
      return '你也喜欢靠窗坐吗？这边能听清雨点落在篷上的声音。';
    case 'opened-page':
      return reason ? invitations[reason][1] : '地图上隔得那么远，翻开来看，原来只隔着一页纸。';
    case 'recent-writing': {
      const first = '我刚才也写了两行。读给自己听的时候，才知道哪里该停一停。';
      return previous === first ? '你写你的。我想在这里把这杯咖啡慢慢喝完。' : first;
    }
    case 'recall':
      if (memory?.kind === 'remembered') return '有件事我还记着。过了这么久，不知道现在有没有变。';
      if (memory?.kind === 'note')
        return (memory.readingDays ?? 0) >= 3
          ? '这页我们碰见好几回了。要是纸书，大概一摊开就会停在这里了。'
          : '又见到这页了。上回没留意的地方，这回说不定会先看到。';
      if (memory) {
        const topic = dominantTopic(memory.text, tokenize(memory.text));
        if (topic && echoes[topic]) return echoes[topic];
      }
      return '有些话，隔一阵子再读，听起来又有一点不一样。';
    case 'reunion':
      if (input.lastVisitAt !== undefined && now - input.lastVisitAt < 30 * 60_000)
        return previous === quickReunions[0] ? quickReunions[1] : quickReunions[0];
      return previous === greeting ? '你来了。今天要不要换个方向，坐我这边看看窗外？' : greeting;
  }
}
