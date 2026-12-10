import type {
  StoryCharacter,
  StoryContent,
  StoryLayer,
  StoryFollowUp,
  MapVisitorContent,
} from '../../src/features/story/application/StoryContent.js';
import { dialogueOptions } from './dialogues.js';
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

function layerFields(layer: StoryLayer, context: FormContext): HTMLElement[] {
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
  return [
    assetField('图层图片', layer.asset, context, (asset) => {
      layer.asset = asset;
    }),
    placement,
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
      ...layerFields(guest.art, context),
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
      set('选定起点后的招呼', dialogues.invited, (value) => {
        dialogues.invited = value;
      }),
      set('回报整理后的招呼', dialogues.reported, (value) => {
        dialogues.reported = value;
      }),
    );
  return [
    element('h2', '咖啡屋'),
    assetField('室内背景', cafe.background, context, (value) => {
      cafe.background = value;
    }),
    character(
      '窗边常客',
      cafe.regular,
      set('常客招呼', cafe.firstDialogue, (value) => {
        cafe.firstDialogue = value;
      }),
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
      assetField('重逢立绘', reunion.sprite, context, (value) => {
        reunion.sprite = value;
      }),
      ...reunion.props.map((prop, index) =>
        fieldset(
          `道具 ${index + 1}`,
          ...layerFields(prop, context),
          action('移除道具', () => {
            reunion.props.splice(index, 1);
            context.changed();
            context.render();
          }),
        ),
      ),
      action('添加重逢道具', () => {
        reunion.props.push({ asset: '', x: 50, y: 50, width: 8 });
        context.changed();
        context.render();
      }),
    ),
  ];
}

export function editMap(content: StoryContent, context: FormContext): HTMLElement[] {
  const editVisitor = (name: string, visitor: MapVisitorContent) =>
    fieldset(
      name,
      assetField('地图头像', visitor.map.avatar, context, (value) => {
        visitor.map.avatar = value;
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
