import {
  storyChoiceKinds,
  type StoryChoiceKind,
  type StoryContent,
} from '../../src/features/story/application/StoryContent.js';
import { action, element, selectField, textField, type FormContext } from './form.js';
import { portraitField } from './visuals.js';

const kindLabels: Record<StoryChoiceKind, string> = {
  'open-dialogue': '进入下一段',
  'remember-dialogue': '记住交谈后继续',
  'report-tidying': '回报整理后继续',
};

export function dialogueOptions(content: StoryContent): [string, string][] {
  return content.dialogues.map(({ id, lines }) => [
    id,
    `${id} · ${lines[0]?.text.slice(0, 22) || '新对话'}`,
  ]);
}

function nextId(prefix: string, entries: readonly { id: string }[]): string {
  let index = 1;
  while (entries.some((entry) => entry.id === `${prefix}-${index}`)) index++;
  return `${prefix}-${index}`;
}

export function editDialogues(
  content: StoryContent,
  selected: string,
  select: (id: string) => void,
  routes: HTMLElement | undefined,
  context: FormContext,
  showError: (message: string) => void,
): HTMLElement[] {
  const dialogue = content.dialogues.find((entry) => entry.id === selected) ?? content.dialogues[0];
  let newId = '';
  const add = element('div', '', 'row add-dialogue');
  add.append(
    textField('新对话编号（例如 evening-tea）', '', (value) => {
      newId = value;
    }),
    action('新建对话', () => {
      const id = newId.trim();
      if (
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
        content.dialogues.some((entry) => entry.id === id)
      )
        return showError('请输入未使用的编号，可用小写英文字母、数字和连字符。');
      content.dialogues.push({ id, lines: [{ id: 'line-1', text: '' }], choices: [] });
      context.changed();
      select(id);
    }),
  );
  const title = element('h2', '对话');
  if (!dialogue) return [title, add];
  const picker = selectField('当前对话', dialogue.id, dialogueOptions(content), select);
  const edit = (change: () => void) => {
    change();
    context.changed();
    context.render();
  };
  const lineList = element('section', '', 'stack');
  const lineHeader = element('div', '', 'section-heading');
  lineHeader.append(
    element('h3', '台词'),
    action('添加台词', () =>
      edit(() => {
        dialogue.lines.push({ id: nextId('line', dialogue.lines), text: '' });
      }),
    ),
  );
  lineList.append(lineHeader);
  dialogue.lines.forEach((line, index) => {
    const item = element('div', '', 'item');
    const row = element('div', '', 'section-heading');
    const actions = element('div', '', 'actions');
    const move = (offset: number) =>
      edit(() => {
        dialogue.lines.splice(index, 1);
        dialogue.lines.splice(index + offset, 0, line);
      });
    const up = action('上移', () => move(-1));
    up.disabled = index === 0;
    const down = action('下移', () => move(1));
    down.disabled = index === dialogue.lines.length - 1;
    const remove = action('删除台词', () =>
      edit(() => {
        dialogue.lines.splice(index, 1);
      }),
    );
    remove.disabled = dialogue.lines.length === 1;
    actions.append(up, down, remove);
    row.append(element('span', line.id, 'id'), actions);
    item.append(
      row,
      textField(
        `第 ${index + 1} 句台词`,
        line.text,
        (text) => {
          line.text = text;
          context.changed();
        },
        true,
      ),
      portraitField(
        '表情图',
        line.sprite,
        context,
        (sprite) => {
          if (sprite !== undefined) line.sprite = sprite;
          else delete line.sprite;
        },
        true,
      ),
    );
    lineList.append(item);
  });
  const choices = element('section', '', 'stack');
  const choiceHeader = element('div', '', 'section-heading');
  choiceHeader.append(
    element('h3', '选项'),
    action('添加选项', () =>
      edit(() => {
        dialogue.choices.push({
          id: nextId('choice', dialogue.choices),
          label: '',
          kind: 'open-dialogue',
          target: '',
        });
      }),
    ),
  );
  choices.append(choiceHeader);
  dialogue.choices.forEach((choice, index) => {
    const item = element('div', '', 'item');
    const row = element('div', '', 'section-heading');
    row.append(
      element('span', choice.id, 'id'),
      action('删除选项', () =>
        edit(() => {
          dialogue.choices.splice(index, 1);
        }),
      ),
    );
    item.append(
      row,
      textField(`第 ${index + 1} 个选项文字`, choice.label, (text) => {
        choice.label = text;
        context.changed();
      }),
      selectField(
        '选项动作',
        choice.kind,
        storyChoiceKinds.map((kind) => [kind, kindLabels[kind]]),
        (kind) => {
          const selectedKind = storyChoiceKinds.find((value) => value === kind);
          if (!selectedKind) return;
          choice.kind = selectedKind;
          context.changed();
        },
      ),
      selectField('目标对话', choice.target, dialogueOptions(content), (target) => {
        choice.target = target;
        context.changed();
      }),
    );
    choices.append(item);
  });
  const removeDialogue = action('删除当前对话', () => {
    if (!window.confirm(`从草稿中删除「${dialogue.id}」？`)) return;
    content.dialogues.splice(content.dialogues.indexOf(dialogue), 1);
    context.changed();
    select(content.dialogues[0]?.id ?? '');
  });
  const footer = element('div', '', 'actions');
  footer.append(removeDialogue);
  return [title, add, picker, ...(routes ? [routes] : []), lineList, choices, footer];
}
