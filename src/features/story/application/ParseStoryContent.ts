import {
  reachableDialogues,
  storyChoiceKinds,
  storyGuestIds,
  storyGuildCompletions,
  type MapVisitorContent,
  type StoryBackgroundVisual,
  type StoryCharacter,
  type StoryCodeAvatar,
  type StoryCodeBackground,
  type StoryCodePortrait,
  type StoryContent,
  type StoryDialogue,
  type StoryFollowUp,
  type StoryLayer,
  type StoryPortraitVisual,
  type StoryPlacement,
  type StoryRoomNote,
  type StoryVisual,
} from './StoryContent.js';
import { findPixelCharacter } from './PixelCharacters.js';
import { findPixelBackground } from './PixelBackgrounds.js';
import { dayPeriods, type DayPeriod } from '../domain/ReadingSchedule.js';

export const storyAssetName = /^story-[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;

function invalid(path: string, message: string): never {
  throw new Error(`${path} · ${message}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid(path, '应为对象');
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) return invalid(path, '请填写文字');
  return value;
}

function id(value: unknown, path: string): string {
  const name = text(value, path);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
    return invalid(path, '编号只能用小写英文字母、数字和连字符');
  return name;
}

function percent(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)
    return invalid(path, '百分比应在 0 到 100 之间');
  return value;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) return invalid(path, '应为列表');
  return value;
}

function unique(entries: readonly { id: string }[], path: string): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) invalid(path, `编号重复「${entry.id}」`);
    seen.add(entry.id);
  }
}

export function parseStoryContent(value: unknown, assets?: ReadonlySet<string>): StoryContent {
  function asset(value: unknown, path: string): string {
    const name = text(value, path);
    if (!storyAssetName.test(name)) return invalid(path, '请使用 story- 开头的 PNG 文件名');
    if (assets && !assets.has(name)) return invalid(path, `找不到素材「${name}」`);
    return name;
  }

  function codeCharacter(value: unknown, path: string): ReturnType<typeof findPixelCharacter> {
    const name = id(value, path);
    const character = findPixelCharacter(name);
    if (!character) return invalid(path, `找不到代码角色「${name}」`);
    return character;
  }

  function codePortrait(value: unknown, path: string): StoryCodePortrait {
    const entry = record(value, path);
    for (const key of Object.keys(entry))
      if (key !== 'character' && key !== 'pose' && key !== 'expression')
        return invalid(`${path}.${key}`, '代码立绘只接受 character、pose、expression');
    const character = codeCharacter(entry.character, path + '.character');
    if (!character) return invalid(path + '.character', '找不到代码角色');
    const pose = id(entry.pose, path + '.pose');
    if (!character.poses[pose])
      return invalid(path + '.pose', `角色「${character.id}」没有姿势「${pose}」`);
    const expression = id(entry.expression, path + '.expression');
    if (!character.expressions[expression])
      return invalid(path + '.expression', `角色「${character.id}」没有表情「${expression}」`);
    return { character: character.id, pose, expression };
  }

  function codeAvatar(value: unknown, path: string): StoryCodeAvatar {
    const entry = record(value, path);
    for (const key of Object.keys(entry))
      if (key !== 'character' && key !== 'view')
        return invalid(`${path}.${key}`, '代码头像只接受 character、view');
    const character = codeCharacter(entry.character, path + '.character');
    if (!character) return invalid(path + '.character', '找不到代码角色');
    if (entry.view !== 'avatar') return invalid(path + '.view', '代码头像应使用 view: "avatar"');
    return { character: character.id, view: 'avatar' };
  }

  function portraitVisual(value: unknown, path: string): StoryPortraitVisual {
    return typeof value === 'string' ? asset(value, path) : codePortrait(value, path);
  }

  function avatarVisual(value: unknown, path: string): StoryVisual {
    return typeof value === 'string' ? asset(value, path) : codeAvatar(value, path);
  }

  function backgroundVisual(value: unknown, path: string): StoryBackgroundVisual {
    if (typeof value === 'string') return asset(value, path);
    const entry = record(value, path);
    for (const key of Object.keys(entry))
      if (key !== 'background') return invalid(`${path}.${key}`, '代码背景只接受 background');
    const name = id(entry.background, path + '.background');
    if (!findPixelBackground(name))
      return invalid(path + '.background', `找不到代码背景「${name}」`);
    return { background: name } satisfies StoryCodeBackground;
  }

  function placement(value: Record<string, unknown>, path: string): StoryPlacement {
    const x = percent(value.x, path + '.x');
    const y = percent(value.y, path + '.y');
    const width = percent(value.width, path + '.width');
    if (width === 0 || x + width > 100 || y === 100)
      return invalid(path, '请将图层放在画面内，并设置大于零的宽度');
    return { x, y, width };
  }

  function layer(value: unknown, path: string): StoryLayer {
    const art = record(value, path);
    const position = placement(art, path);
    const hasCode = 'character' in art || 'pose' in art || 'expression' in art;
    if ('asset' in art && hasCode) return invalid(path, '图层不能同时填写图片与代码角色');
    if ('asset' in art) return { asset: asset(art.asset, path + '.asset'), ...position };
    if (hasCode)
      return {
        ...codePortrait(
          { character: art.character, pose: art.pose, expression: art.expression },
          path,
        ),
        ...position,
      };
    return invalid(path + '.asset', '请选择图层图片或填写代码角色');
  }

  function roomNote(value: unknown, path: string): StoryRoomNote {
    const note = record(value, path);
    return {
      label: text(note.label, path + '.label'),
      text: text(note.text, path + '.text'),
      ...placement(note, path),
    };
  }

  function character(value: unknown, path: string): StoryCharacter {
    const guest = record(value, path);
    return {
      label: text(guest.label, path + '.label'),
      ...(guest.name !== undefined && { name: text(guest.name, path + '.name') }),
      ...(guest.mapAvatar !== undefined && {
        mapAvatar: avatarVisual(guest.mapAvatar, path + '.mapAvatar'),
      }),
      ...(guest.dialoguePortrait !== undefined && {
        dialoguePortrait: portraitVisual(guest.dialoguePortrait, path + '.dialoguePortrait'),
      }),
      art: layer(guest.art, path + '.art'),
    };
  }

  function dialogue(value: unknown, index: number): StoryDialogue {
    const raw = record(value, `dialogues[${index}]`);
    const key = id(raw.id, `dialogues[${index}].id`);
    const path = `对话「${key}」`;
    const lines = list(raw.lines, path + '的台词').map((value, index) => {
      const field = `${path}台词 ${index + 1}`;
      const line = record(value, field);
      return {
        id: id(line.id, field + '.id'),
        text: text(line.text, field + '.text'),
        ...(line.sprite !== undefined && {
          sprite: portraitVisual(line.sprite, field + '.sprite'),
        }),
      };
    });
    if (!lines.length) invalid(path, '至少需要一句台词');
    const choices = list(raw.choices, path + '的选项').map((value, index) => {
      const field = `${path}选项 ${index + 1}`;
      const choice = record(value, field);
      const kind = storyChoiceKinds.find((candidate) => candidate === choice.kind);
      if (!kind) return invalid(field, '请选择已有的选项动作');
      return {
        id: id(choice.id, field + '.id'),
        label: text(choice.label, field + '.label'),
        kind,
        target: id(choice.target, field + '.target'),
      };
    });
    unique(lines, path + '的台词');
    unique(choices, path + '的选项');
    return { id: key, lines, choices };
  }

  const root = record(value, '故事');
  if (root.version !== 2) invalid('version', '故事配置版本应为 2');
  const dialogues = list(root.dialogues, 'dialogues').map(dialogue);
  unique(dialogues, '对话');
  const byId = new Map(dialogues.map((entry) => [entry.id, entry] as const));
  function dialogueId(value: unknown, path: string): string {
    const key = id(value, path);
    if (!byId.has(key)) invalid(path, `找不到对话「${key}」`);
    return key;
  }
  for (const entry of dialogues)
    for (const choice of entry.choices)
      dialogueId(choice.target, `对话「${entry.id}」的选项「${choice.id}」`);

  const cafe = record(root.cafe, 'cafe');
  const reunion = record(cafe.reunion, 'cafe.reunion');
  const firstDialogue = dialogueId(cafe.firstDialogue, 'cafe.firstDialogue');
  const reunionDialogue = dialogueId(reunion.dialogue, 'cafe.reunion.dialogue');
  const reunionTrigger = dialogueId(reunion.afterDialogue, 'cafe.reunion.afterDialogue');
  if (!byId.get(reunionTrigger)?.choices.some((choice) => choice.kind === 'remember-dialogue'))
    invalid('cafe.reunion.afterDialogue', '触发重逢的对话需要有「记住交谈」选项');

  function checkForReportChoices(roots: readonly string[], context: string): void {
    for (const key of reachableDialogues(roots, byId)) {
      for (const choice of byId.get(key)?.choices ?? []) {
        if (choice.kind === 'report-tidying')
          invalid(`对话「${key}」的选项「${choice.id}」`, context + '不能使用「回报整理后继续」。');
      }
    }
  }
  function periodDialogues(value: unknown): Partial<Record<DayPeriod, string>> | undefined {
    if (value === undefined) return undefined;
    const entry = record(value, 'cafe.reunionByPeriod');
    const result: Partial<Record<DayPeriod, string>> = {};
    for (const key of Object.keys(entry)) {
      const period = dayPeriods.find((candidate) => candidate === key);
      if (!period)
        return invalid(`cafe.reunionByPeriod.${key}`, '时段应为 dawn、afternoon、dusk 或 night');
      result[period] = dialogueId(entry[key], `cafe.reunionByPeriod.${key}`);
    }
    return result;
  }
  const reunionByPeriod = periodDialogues(cafe.reunionByPeriod);
  const interruptDialogue =
    cafe.interruptDialogue !== undefined
      ? dialogueId(cafe.interruptDialogue, 'cafe.interruptDialogue')
      : undefined;
  const readAcknowledgement =
    cafe.readAcknowledgement !== undefined
      ? dialogueId(cafe.readAcknowledgement, 'cafe.readAcknowledgement')
      : undefined;
  const writing =
    cafe.writingTopic === undefined ? undefined : record(cafe.writingTopic, 'cafe.writingTopic');
  const writingTopic = writing && {
    label: text(writing.label, 'cafe.writingTopic.label'),
    dialogue: dialogueId(writing.dialogue, 'cafe.writingTopic.dialogue'),
  };
  const note =
    cafe.reunionNote === undefined ? undefined : record(cafe.reunionNote, 'cafe.reunionNote');
  const reunionNote = note && {
    ...roomNote(note, 'cafe.reunionNote'),
    ...(note.narration !== undefined && {
      narration: text(note.narration, 'cafe.reunionNote.narration'),
    }),
    afterDialogue: dialogueId(note.afterDialogue, 'cafe.reunionNote.afterDialogue'),
  };
  if (
    reunionNote &&
    !reachableDialogues([reunionDialogue, ...Object.values(reunionByPeriod ?? {})], byId).has(
      reunionNote.afterDialogue,
    )
  )
    invalid('cafe.reunionNote.afterDialogue', '请选择重逢时能够听到的对话');
  checkForReportChoices(
    [
      firstDialogue,
      reunionDialogue,
      ...Object.values(reunionByPeriod ?? {}),
      ...(interruptDialogue ? [interruptDialogue] : []),
      ...(readAcknowledgement ? [readAcknowledgement] : []),
      ...(writingTopic ? [writingTopic.dialogue] : []),
    ],
    '窗边常客的对话',
  );

  function guildTopics(value: unknown): NonNullable<StoryContent['cafe']['guildTopics']> {
    const topics = record(value, 'cafe.guildTopics');
    const result: NonNullable<StoryContent['cafe']['guildTopics']> = {};
    for (const key of Object.keys(topics)) {
      const path = `cafe.guildTopics.${key}`;
      const completion = storyGuildCompletions.find((candidate) => candidate === key);
      if (!completion) return invalid(path, '请选择待办、写作或整理印记');
      const entries = Array.isArray(topics[key]) ? list(topics[key], path) : [topics[key]];
      if (!entries.length) return invalid(path, '至少保留一条话题，或整类删除');
      result[completion] = entries.map((entry, index) => {
        const field = Array.isArray(topics[key]) ? `${path}[${index}]` : path;
        const topic = record(entry, field);
        const guest = storyGuestIds.find((candidate) => candidate === topic.guest);
        if (!guest) return invalid(field + '.guest', '请选择咖啡屋已有角色');
        const dialogue = dialogueId(topic.dialogue, field + '.dialogue');
        for (const id of reachableDialogues([dialogue], byId)) {
          if (byId.get(id)?.choices.some(({ kind }) => kind !== 'open-dialogue'))
            invalid(field + '.dialogue', `对话「${id}」只能使用「进入下一段」选项`);
        }
        return { guest, label: text(topic.label, field + '.label'), dialogue };
      });
    }
    return result;
  }

  function requireReportChoice(invited: string, path: string): void {
    for (const key of reachableDialogues([invited], byId, true)) {
      if (byId.get(key)?.choices.some((choice) => choice.kind === 'report-tidying')) return;
    }
    invalid(path, '选页后的对话需要能走到「回报整理后继续」选项');
  }

  function followUp(value: unknown, path: string, name: string): StoryFollowUp {
    const entry = record(value, path);
    const map = record(entry.map, path + '.map');
    const visits = record(entry.dialogues, path + '.dialogues');
    const available = dialogueId(visits.available, path + '.dialogues.available');
    const invited = dialogueId(visits.invited, path + '.dialogues.invited');
    const reported = dialogueId(visits.reported, path + '.dialogues.reported');
    checkForReportChoices([available, reported], name + '等候再次选页或已回报的对话');
    requireReportChoice(invited, path + '.dialogues.invited');
    return {
      id: id(entry.id, path + '.id'),
      map: {
        nearby: text(map.nearby, path + '.map.nearby'),
        agreement: text(map.agreement, path + '.map.agreement'),
        confirmed: text(map.confirmed, path + '.map.confirmed'),
        recalled: text(map.recalled, path + '.map.recalled'),
        completed: text(map.completed, path + '.map.completed'),
        ...(map.revisit !== undefined && { revisit: text(map.revisit, path + '.map.revisit') }),
      },
      dialogues: { available, invited, reported },
    };
  }

  function visitor(value: unknown, path: string, name: string): MapVisitorContent {
    const entry = record(value, path);
    const map = record(entry.map, path + '.map');
    const visits = record(entry.dialogues, path + '.dialogues');
    const beforeStartingPage =
      visits.beforeStartingPage === undefined
        ? undefined
        : dialogueId(visits.beforeStartingPage, path + '.dialogues.beforeStartingPage');
    const reading =
      visits.reading === undefined
        ? undefined
        : dialogueId(visits.reading, path + '.dialogues.reading');
    if (beforeStartingPage) checkForReportChoices([beforeStartingPage], name + '选定起点前的对话');
    if (reading) checkForReportChoices([reading], name + '阅读模式对话');
    const followUps =
      entry.followUps === undefined
        ? undefined
        : list(entry.followUps, path + '.followUps').map((value, index) =>
            followUp(value, `${path}.followUps[${index}]`, name),
          );
    if (followUps) unique(followUps, path + '.followUps');
    const invited = dialogueId(visits.invited, path + '.dialogues.invited');
    if (followUps?.length) requireReportChoice(invited, path + '.dialogues.invited');
    return {
      guest: character(entry.guest, path + '.guest'),
      map: {
        avatar: avatarVisual(map.avatar, path + '.map.avatar'),
        label: text(map.label, path + '.map.label'),
        nearby: text(map.nearby, path + '.map.nearby'),
        recalled: text(map.recalled, path + '.map.recalled'),
        confirmed: text(map.confirmed, path + '.map.confirmed'),
        ...(map.agreement !== undefined && {
          agreement: text(map.agreement, path + '.map.agreement'),
        }),
        ...(map.completed !== undefined && {
          completed: text(map.completed, path + '.map.completed'),
        }),
        ...(map.revisit !== undefined && { revisit: text(map.revisit, path + '.map.revisit') }),
      },
      dialogues: {
        ...(beforeStartingPage && { beforeStartingPage }),
        ...(reading && { reading }),
        invited,
        reported: dialogueId(visits.reported, path + '.dialogues.reported'),
      },
      ...(followUps && { followUps }),
    };
  }
  return {
    version: 2,
    cafe: {
      background: backgroundVisual(cafe.background, 'cafe.background'),
      firstDialogue,
      regular: character(cafe.regular, 'cafe.regular'),
      ...(reunionByPeriod && { reunionByPeriod }),
      ...(interruptDialogue && { interruptDialogue }),
      ...(readAcknowledgement && { readAcknowledgement }),
      ...(cafe.firstMapReadingLine !== undefined && {
        firstMapReadingLine: text(cafe.firstMapReadingLine, 'cafe.firstMapReadingLine'),
      }),
      ...(writingTopic && { writingTopic }),
      ...(reunionNote && { reunionNote }),
      reunion: {
        afterDialogue: reunionTrigger,
        dialogue: reunionDialogue,
        sprite: portraitVisual(reunion.sprite, 'cafe.reunion.sprite'),
        props: list(reunion.props, 'cafe.reunion.props').map((value, index) =>
          layer(value, `cafe.reunion.props[${index}]`),
        ),
      },
      ...(cafe.guildNote !== undefined && {
        guildNote: roomNote(cafe.guildNote, 'cafe.guildNote'),
      }),
      ...(cafe.guildTopics !== undefined && { guildTopics: guildTopics(cafe.guildTopics) }),
    },
    sheep: visitor(root.sheep, 'sheep', '羊女士'),
    partner: visitor(root.partner, 'partner', '旅伴'),
    dialogues,
  };
}
