import {
  storyGuildCompletions,
  isStoryAssetLayer,
  storyLayerAt,
  type StoryAssetLayer,
  type StoryCharacter,
  type StoryContent,
  type StoryPlacement,
} from '../../src/features/story/application/StoryContent.js';
import { dialogueOptions } from './dialogues.js';
import { dayPeriods } from '../../src/features/story/domain/ReadingSchedule.js';
import {
  action,
  assetField,
  element,
  fieldset,
  numberField,
  selectField,
  textField,
  type FormContext,
} from './form.js';
import { avatarField, backgroundField, portraitField, portraitLayerField } from './visuals.js';

function placementFields(layer: StoryPlacement, context: FormContext): HTMLElement {
  const placement = element('div', '', 'row');
  for (const [key, label] of [
    ['x', '左边距 %'],
    ['y', '上边距 %'],
    ['width', '宽度 %'],
  ] as const)
    placement.append(
      numberField(label, layer[key], (value) => {
        layer[key] = value;
        context.changed();
      }),
    );
  return placement;
}

function layerFields(layer: StoryAssetLayer, context: FormContext): HTMLElement[] {
  return [
    assetField('图层图片', layer.asset, context, (asset) => {
      layer.asset = asset;
    }),
    placementFields(layer, context),
  ];
}

export function editScene(content: StoryContent, context: FormContext): HTMLElement[] {
  const { cafe } = content;
  const { reunion } = cafe;
  const set = (title: string, value: string, action: (value: string) => void) =>
    selectField(title, value, dialogueOptions(content), (next) => {
      action(next);
      context.changed();
    });
  const character = (name: string, guest: StoryCharacter, ...dialogues: HTMLElement[]) =>
    fieldset(
      name,
      textField('角色按钮名称', guest.label, (value) => {
        guest.label = value;
        context.changed();
      }),
      textField('显示名称（可留空）', guest.name ?? '', (value) => {
        if (value.trim()) guest.name = value;
        else delete guest.name;
        context.changed();
      }),
      portraitField(
        '阅读模式对话半身立绘',
        guest.dialoguePortrait,
        context,
        (value) => {
          if (value !== undefined) guest.dialoguePortrait = value;
          else delete guest.dialoguePortrait;
        },
        true,
      ),
      portraitLayerField('角色立绘', guest.art, context, (visual) => {
        guest.art = storyLayerAt(guest.art, visual);
      }),
      placementFields(guest.art, context),
      ...dialogues,
    );
  return [
    element('h2', '咖啡屋'),
    backgroundField('室内背景', cafe.background, context, (value) => {
      cafe.background = value;
    }),
    character(
      '窗边常客',
      cafe.regular,
      set('常客招呼', cafe.firstDialogue, (value) => {
        cafe.firstDialogue = value;
      }),
    ),
    avatarField(
      '窗边常客地图头像（可留空，沿用立绘）',
      cafe.regular.mapAvatar,
      context,
      (value) => {
        if (value !== undefined) cafe.regular.mapAvatar = value;
        else delete cafe.regular.mapAvatar;
      },
      true,
    ),
    fieldset(
      '窗边常客重逢',
      set('完成哪段交谈后重逢', reunion.afterDialogue, (value) => {
        reunion.afterDialogue = value;
      }),
      set('重逢招呼', reunion.dialogue, (value) => {
        reunion.dialogue = value;
      }),
      portraitField('重逢立绘', reunion.sprite, context, (value) => {
        if (value) reunion.sprite = value;
      }),
      ...reunion.props.map((prop, index) =>
        isStoryAssetLayer(prop)
          ? fieldset(
              `道具 ${index + 1}`,
              ...layerFields(prop, context),
              action('移除道具', () => {
                reunion.props.splice(index, 1);
                context.changed();
                context.render();
              }),
            )
          : fieldset(`道具 ${index + 1}`, element('p', '此道具使用代码图层，请在源码中调整。')),
      ),
      action('添加重逢道具', () => {
        reunion.props.push({ asset: '', x: 50, y: 50, width: 8 });
        context.changed();
        context.render();
      }),
    ),
    fieldset(
      '重逢时段变体（留空沿用经典重逢）',
      ...dayPeriods.map((period) =>
        selectField(
          { dawn: '清晨', afternoon: '午后', dusk: '黄昏', night: '深夜' }[period],
          cafe.reunionByPeriod?.[period] ?? '',
          [['', '沿用经典重逢'], ...dialogueOptions(content)],
          (value) => {
            if (value) (cafe.reunionByPeriod ??= {})[period] = value;
            else if (cafe.reunionByPeriod) delete cafe.reunionByPeriod[period];
            context.changed();
          },
        ),
      ),
    ),
    selectField(
      '强情感打断招呼（留空沿用普通招呼/重逢）',
      cafe.interruptDialogue ?? '',
      [['', '沿用普通招呼/重逢'], ...dialogueOptions(content)],
      (value) => {
        if (value) cafe.interruptDialogue = value;
        else delete cafe.interruptDialogue;
        context.changed();
      },
    ),
    selectField(
      '已读回应（留空不追加）',
      cafe.readAcknowledgement ?? '',
      [['', '不追加'], ...dialogueOptions(content)],
      (value) => {
        if (value) cafe.readAcknowledgement = value;
        else delete cafe.readAcknowledgement;
        context.changed();
      },
    ),
    editGuildNote(cafe, context),
    editGuildTopics(content, context),
  ];
}

function editGuildTopics(content: StoryContent, context: FormContext): HTMLElement {
  const { cafe } = content;
  const labels = { todo: '待办', write: '写作', tidy: '整理' };
  return fieldset(
    '协会委托话题',
    ...storyGuildCompletions.map((type) => {
      const topics = cafe.guildTopics?.[type] ?? [];
      const setTopics = (next: typeof topics) => {
        if (next.length) (cafe.guildTopics ??= {})[type] = next;
        else if (cafe.guildTopics) delete cafe.guildTopics[type];
        context.changed();
        context.render();
      };
      return fieldset(
        `${labels[type]}印记`,
        ...topics.flatMap((topic, index) => [
          textField(`话题按钮文字 ${index + 1}`, topic.label, (value) => {
            topic.label = value;
            context.changed();
          }),
          selectField(
            `回应对话 ${index + 1}`,
            topic.dialogue,
            dialogueOptions(content),
            (value) => {
              topic.dialogue = value;
              context.changed();
            },
          ),
          action(`移除话题 ${index + 1}`, () => setTopics(topics.filter((_, i) => i !== index))),
        ]),
        action('添加话题', () =>
          setTopics([...topics, { guest: 'cafe-regular', label: '', dialogue: '' }]),
        ),
      );
    }),
  );
}

function editGuildNote(cafe: StoryContent['cafe'], context: FormContext): HTMLElement {
  const update = (next: StoryContent['cafe']['guildNote']) => {
    if (next) cafe.guildNote = next;
    else delete cafe.guildNote;
    context.changed();
    context.render();
  };
  const note = cafe.guildNote;
  return fieldset(
    '协会委托便笺',
    ...(note
      ? [
          textField('便笺按钮名称', note.label, (value) => {
            note.label = value;
            context.changed();
          }),
          textField(
            '便笺正文',
            note.text,
            (value) => {
              note.text = value;
              context.changed();
            },
            true,
          ),
          placementFields(note, context),
          action('移除委托便笺', () => update(undefined)),
        ]
      : [
          action('添加委托便笺', () =>
            update({ label: '读桌上的便笺', text: '', x: 66, y: 62, width: 8 }),
          ),
        ]),
  );
}

export function editMap(content: StoryContent, context: FormContext): HTMLElement[] {
  return [
    element('h2', '地图气泡'),
    textField(
      '地图邀约招呼（{title} 会替换为页面标题）',
      content.cafe.firstMapReadingLine ?? '',
      (value) => {
        if (value.trim()) content.cafe.firstMapReadingLine = value;
        else delete content.cafe.firstMapReadingLine;
        context.changed();
      },
      true,
    ),
  ];
}
