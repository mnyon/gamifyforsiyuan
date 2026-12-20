import { Story } from '../../src/features/story/application/Story.js';
import {
  storyGuestIds,
  storyGuildCompletions,
  type StoryContent,
  type StoryGuildCompletion,
} from '../../src/features/story/application/StoryContent.js';
import { action, element } from './form.js';
import { playtestLocations, playtestPresets, playtestProgress } from './playtestPresets.js';

interface PreviewStart {
  preset: string;
  completion?: StoryGuildCompletion;
}

interface Entrance extends PreviewStart {
  dialogue: string;
  instructions: string[];
}

/** Derive greetings from the same fixtures and stages used by the café preview. */
function entrances(content: StoryContent): Entrance[] {
  const guests = {
    'cafe-regular': content.cafe.regular,
    'map-visitor': content.sheep.guest,
    'trail-partner': content.partner.guest,
  };
  const result = new Map<string, Entrance>();
  for (const [preset] of playtestPresets(content)) {
    if (preset === 'all') continue;
    try {
      const progress = playtestProgress(content, playtestLocations, preset);
      const story = new Story({ read: () => progress, update: async () => {} }, content);
      for (const guest of storyGuestIds) {
        let greeting: string | undefined;
        try {
          greeting = story.talk(guest)?.id;
        } catch {
          // A draft can temporarily point at a missing greeting.
          continue;
        }
        if (!greeting) continue;
        const key = `${guest}:${greeting}`;
        const instructions = [guests[guest].label];
        if (!result.has(key)) result.set(key, { preset, dialogue: greeting, instructions });
        for (const completion of storyGuildCompletions) {
          const topic = content.cafe.guildTopics?.[completion]?.find(
            (entry) => entry.guest === guest,
          );
          const topicKey = `${completion}:${guest}`;
          if (!topic || result.has(topicKey)) continue;
          result.set(topicKey, {
            preset,
            completion,
            dialogue: topic.dialogue,
            instructions: [...instructions, topic.label || '未命名话题'],
          });
        }
      }
    } catch {
      // An incomplete follow-up may not have a usable preview stage yet.
    }
  }
  return [...result.values()];
}

function pathsTo(content: StoryContent, target: string): ReadonlyMap<string, string[]> {
  const incoming = new Map<string, { parent: string; label: string }[]>();
  for (const dialogue of content.dialogues)
    for (const choice of dialogue.choices) {
      const sources = incoming.get(choice.target) ?? [];
      sources.push({ parent: dialogue.id, label: choice.label || '未命名选项' });
      incoming.set(choice.target, sources);
    }
  const paths = new Map<string, string[]>([[target, []]]);
  for (const [dialogue, path] of paths)
    for (const { parent, label } of incoming.get(dialogue) ?? [])
      if (!paths.has(parent)) paths.set(parent, [label, ...path]);
  return paths;
}

const completionNames = { todo: '待办印记', write: '写作印记', tidy: '整理印记' };

export function dialogueRoutePanel(
  content: StoryContent,
  dialogue: string,
  open: boolean,
  preview: (start: PreviewStart) => void,
  select: (dialogue: string) => void,
) {
  const panel = element('details', '', 'dialogue-routes');
  const body = element('div', '', 'stack');
  panel.append(element('summary', '对话入口与试玩'), body);
  panel.open = open;
  const refresh = () => {
    if (!panel.open) return;
    body.replaceChildren();
    const paths = pathsTo(content, dialogue);
    const presets = playtestPresets(content);
    const routes = element('ul');
    for (const entrance of entrances(content)) {
      const path = paths.get(entrance.dialogue);
      if (!path) continue;
      const heading = [presets.get(entrance.preset)?.label];
      if (entrance.completion) heading.push(completionNames[entrance.completion]);
      const row = element('li', '', 'item');
      row.append(
        element('strong', heading.join(' · ')),
        element('p', [...entrance.instructions, ...path].join(' → ')),
        action('从此入口试玩', () => preview(entrance)),
      );
      routes.append(row);
    }
    body.append(
      routes.childElementCount
        ? routes
        : element(
            'p',
            '从当前咖啡屋配置还走不到这段对话。可以把它接到屋内招呼、协会话题或已有对话的选项。',
          ),
    );
    const sources = content.dialogues.filter(({ choices }) =>
      choices.some(({ target }) => target === dialogue),
    );
    if (!sources.length) return;
    body.append(element('h3', '直接跳到这里的对话'));
    const sourceButtons = element('div', '', 'actions');
    for (const { id } of sources) sourceButtons.append(action(id, () => select(id)));
    body.append(sourceButtons);
  };
  panel.ontoggle = refresh;
  refresh();
  return { panel, refresh };
}
