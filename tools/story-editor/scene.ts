import {
  storyGuestIds,
  storyGuildCompletions,
  isStoryAssetLayer,
  storyLayerAt,
  type StoryAssetLayer,
  type StoryCharacter,
  type StoryContent,
  type StoryLayer,
  type StoryPlacement,
  type StoryFollowUp,
  type MapVisitorContent,
  type MapInvitationCopy,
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
  const { cafe, sheep, partner } = content;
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
  const visitor = (name: string, { guest, dialogues }: MapVisitorContent) =>
    character(
      name,
      guest,
      selectField(
        '选定起点前的屋内招呼',
        dialogues.beforeStartingPage ?? '',
        [['', '选定起点后才出现'], ...dialogueOptions(content)],
        (value) => {
          if (value) dialogues.beforeStartingPage = value;
          else delete dialogues.beforeStartingPage;
          context.changed();
        },
      ),
      selectField(
        '阅读模式招呼（可留空，沿用选定起点前）',
        dialogues.reading ?? '',
        [['', '沿用选定起点前'], ...dialogueOptions(content)],
        (value) => {
          if (value) dialogues.reading = value;
          else delete dialogues.reading;
          context.changed();
        },
      ),
      set('选定起点后的招呼', dialogues.invited, (value) => {
        dialogues.invited = value;
      }),
      set('回报整理后的招呼', dialogues.reported, (value) => {
        dialogues.reported = value;
      }),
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
    visitor('羊女士', sheep),
    visitor('旅伴', partner),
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
  const { cafe, sheep, partner } = content;
  const labels = { todo: '待办', write: '写作', tidy: '整理' };
  const names = {
    'cafe-regular': cafe.regular.name ?? '窗边常客',
    'map-visitor': sheep.guest.name ?? '羊女士',
    'trail-partner': partner.guest.name ?? '旅伴',
  };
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
          selectField(
            `回应角色 ${index + 1}`,
            topic.guest,
            storyGuestIds.map((id) => [id, names[id]]),
            (value) => {
              const guest = storyGuestIds.find((id) => id === value);
              if (!guest) return;
              topic.guest = guest;
              context.changed();
            },
          ),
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

function editRevisit(copy: MapInvitationCopy, context: FormContext): HTMLElement {
  return textField(
    '重访起点时的台词（可留空，{title} 为起点标题）',
    copy.revisit ?? '',
    (value) => {
      if (value.trim()) copy.revisit = value;
      else delete copy.revisit;
      context.changed();
    },
    true,
  );
}

export function editMap(content: StoryContent, context: FormContext): HTMLElement[] {
  const editVisitor = (name: string, visitor: MapVisitorContent) =>
    fieldset(
      name,
      avatarField('地图头像', visitor.map.avatar, context, (value) => {
        if (value !== undefined) visitor.map.avatar = value;
      }),
      ...(
        [
          ['label', '头像按钮名称'],
          ['nearby', '现身时的招呼（{title} 会替换为聚落标题）'],
          ['recalled', '重开地图时的招呼'],
          ['confirmed', '选定起点后的回应'],
        ] as const
      ).map(([key, label]) =>
        textField(
          label,
          visitor.map[key],
          (value) => {
            visitor.map[key] = value;
            context.changed();
          },
          key !== 'label',
        ),
      ),
      textField(
        '笔记约定（可留空）',
        visitor.map.agreement ?? '',
        (value) => {
          if (value.trim()) visitor.map.agreement = value;
          else delete visitor.map.agreement;
          context.changed();
        },
        true,
      ),
      textField(
        '完成后回看初次约定（可留空）',
        visitor.map.completed ?? '',
        (value) => {
          if (value.trim()) visitor.map.completed = value;
          else delete visitor.map.completed;
          context.changed();
        },
        true,
      ),
      editRevisit(visitor.map, context),
      ...editFollowUps(content, visitor, context),
    );
  return [
    element('h2', '地图气泡'),
    editVisitor('羊女士', content.sheep),
    editVisitor('旅伴', content.partner),
  ];
}

function editFollowUps(
  content: StoryContent,
  visitor: MapVisitorContent,
  context: FormContext,
): HTMLElement[] {
  const editFollowUp = (followUp: StoryFollowUp, index: number) =>
    fieldset(
      `后续约定 ${index + 1}`,
      textField('约定编号', followUp.id, (value) => {
        followUp.id = value.trim();
        context.changed();
      }),
      ...(
        [
          ['nearby', '再次相遇的招呼（{title} 会替换为聚落标题）'],
          ['agreement', '约定内容'],
          ['confirmed', '再次选定起点后的回应'],
          ['recalled', '回看这次约定时的招呼'],
          ['completed', '完成后回看时的招呼'],
        ] as const
      ).map(([key, label]) =>
        textField(
          label,
          followUp.map[key],
          (value) => {
            followUp.map[key] = value;
            context.changed();
          },
          true,
        ),
      ),
      ...(
        [
          ['available', '可再次赴约时的屋内招呼'],
          ['invited', '选定新起点后的屋内对话'],
          ['reported', '回报此次约定后的屋内招呼'],
        ] as const
      ).map(([key, label]) =>
        selectField(label, followUp.dialogues[key], dialogueOptions(content), (value) => {
          followUp.dialogues[key] = value;
          context.changed();
        }),
      ),
      editRevisit(followUp.map, context),
      action('移除这条约定', () => {
        visitor.followUps?.splice(index, 1);
        context.changed();
        context.render();
      }),
    );
  return [
    ...(visitor.followUps ?? []).map(editFollowUp),
    action('添加后续约定', () => {
      const followUps = (visitor.followUps ??= []);
      let index = 1;
      while (followUps.some(({ id }) => id === `follow-up-${index}`)) index++;
      followUps.push({
        id: `follow-up-${index}`,
        map: { nearby: '', agreement: '', confirmed: '', recalled: '', completed: '' },
        dialogues: { available: '', invited: '', reported: '' },
      });
      context.changed();
      context.render();
    }),
  ];
}
