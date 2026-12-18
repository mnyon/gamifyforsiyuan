import { parseStoryContent } from '../../src/features/story/application/ParseStoryContent.js';
import {
  storyGuildCompletions,
  type StoryContent,
} from '../../src/features/story/application/StoryContent.js';
import { storyAssetUrl } from '../../src/features/story/presentation/StoryArt.js';
import { dialogueRoutePanel } from './dialogueRoutes.js';
import { editDialogues } from './dialogues.js';
import type { FormContext } from './form.js';
import { Playtest } from './playtest.js';
import { playtestPresets } from './playtestPresets.js';
import { rainyCafeGuests } from './rainyCafeGuests.js';
import { editMap, editScene } from './scene.js';

function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error('编辑器缺少控件 ' + selector);
  return node;
}

const fields = required('#fields');
const status = required('#status');
const saveButton = required<HTMLButtonElement>('#save');
const validateButton = required<HTMLButtonElement>('#validate');
const exportButton = required<HTMLButtonElement>('#export-draft');
const art = required<HTMLImageElement>('#room-art');
const preset = required<HTMLSelectElement>('#preset');
const playtest = new Playtest(required('#room'), required('#map-preview'));
const token = new URLSearchParams(location.search).get('token') ?? '';
let draft: StoryContent;
let assets: string[];
let revision: string;
let changes = 0;
let saved = 0;
let saving = false;
let page = 'dialogues';
let selected = '';
let routes: ReturnType<typeof dialogueRoutePanel> | undefined;

function message(text: string, error = false): void {
  status.textContent = text;
  status.dataset.error = String(error);
}

function explain(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function validated(): StoryContent {
  return parseStoryContent(draft, new Set(assets));
}

function showMap(): void {
  try {
    playtest.showMap(validated());
  } catch {
    playtest.showMap();
  }
}

function changed(): void {
  changes++;
  saveButton.disabled = saving;
  message('草稿有未保存的修改。');
  if (art.getAttribute('src') !== storyAssetUrl(draft.cafe.background))
    art.src = storyAssetUrl(draft.cafe.background);
  refreshPresetOptions();
  routes?.refresh();
  if (required<HTMLDetailsElement>('.playtest details').open) showMap();
}

function refreshPresetOptions(): void {
  const selectedPreset = preset.value;
  const presets = playtestPresets(draft);
  preset.replaceChildren(...Array.from(presets, ([key, { label }]) => new Option(label, key)));
  preset.value = presets.has(selectedPreset) ? selectedPreset : 'fresh';
}

function render(): void {
  const context: FormContext = { assets, changed, render };
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-page]'))
    button.setAttribute('aria-pressed', String(button.dataset.page === page));
  const routesOpen = routes?.panel.open ?? false;
  routes = undefined;
  if (page === 'scene') {
    fields.replaceChildren(...editScene(draft, context));
    return;
  }
  if (page === 'map') {
    fields.replaceChildren(...editMap(draft, context));
    return;
  }
  const select = (id: string) => {
    selected = id;
    render();
  };
  const current = draft.dialogues.find(({ id }) => id === selected) ?? draft.dialogues[0];
  if (current) {
    routes = dialogueRoutePanel(
      draft,
      current.id,
      routesOpen,
      ({ preset: start, completion }) => {
        try {
          const content = validated();
          playtest.reset(content, start);
          preset.value = start;
          for (const type of storyGuildCompletions)
            guildCheckbox(type).checked = type === completion;
          playtest.open(content, completion ? [completion] : []);
        } catch (error) {
          message(explain(error), true);
        }
      },
      select,
    );
  }
  fields.replaceChildren(
    ...editDialogues(draft, selected, select, routes?.panel, context, (error) =>
      message(error, true),
    ),
  );
}

function guildCheckbox(type: (typeof storyGuildCompletions)[number]): HTMLInputElement {
  return required<HTMLInputElement>(`#guild-${type}`);
}

function exportDraft(): void {
  const blob = new Blob([JSON.stringify(draft, null, 2) + '\n'], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = 'story-draft.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}

async function request<T>(options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  headers.set('x-story-token', token);
  const response = await fetch('/api/story', { ...options, headers });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? '无法访问故事源码。');
  return payload as T;
}

async function save(): Promise<void> {
  if (saving || changes === saved) return;
  saving = true;
  saveButton.disabled = true;
  const generation = changes;
  try {
    const content = validated();
    message('正在保存……');
    const result = await request<{ revision: string }>({
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'if-match': '"' + revision + '"' },
      body: JSON.stringify(content),
    });
    revision = result.revision;
    saved = generation;
    message(saved === changes ? '已保存到故事源码。' : '已保存上一版草稿。还有新的修改未保存。');
  } catch (error) {
    message(explain(error), true);
  } finally {
    saving = false;
    saveButton.disabled = changes === saved;
  }
}

function resetPlaytest(): void {
  try {
    playtest.reset(validated(), preset.value);
    message('试玩已从所选状态重新开始。');
  } catch (error) {
    message(explain(error), true);
  }
}

async function main(): Promise<void> {
  const source = await request<{ content: StoryContent; assets: string[]; revision: string }>();
  ({ content: draft, assets, revision } = source);
  art.src = storyAssetUrl(draft.cafe.background);
  refreshPresetOptions();
  render();
  showMap();
  required('main').hidden = false;
  validateButton.disabled = false;
  exportButton.disabled = false;
  exportButton.onclick = exportDraft;
  message('已载入故事源码。');

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-page]')) {
    button.onclick = () => {
      page = button.dataset.page ?? 'dialogues';
      render();
    };
  }
  validateButton.onclick = () => {
    try {
      validated();
      message('草稿通过校验。');
    } catch (error) {
      message(explain(error), true);
    }
  };
  saveButton.onclick = () => void save();
  required<HTMLDetailsElement>('.playtest details').ontoggle = showMap;
  required('#preview').onclick = () => {
    try {
      const guildCompletedTypes = storyGuildCompletions.filter(
        (type) => guildCheckbox(type).checked,
      );
      playtest.open(validated(), guildCompletedTypes);
    } catch (error) {
      message(explain(error), true);
    }
  };
  required('#reset').onclick = resetPlaytest;
  const rainyCafeGuest = required<HTMLSelectElement>('#rainy-cafe-guest');
  for (const { id, name } of rainyCafeGuests) rainyCafeGuest.add(new Option(name, id));
  required('#rainy-cafe-preview').onclick = () => {
    try {
      const guest = rainyCafeGuests.find(({ id }) => id === rainyCafeGuest.value);
      if (guest) playtest.openRainyCafe(validated(), guest);
    } catch (error) {
      message(explain(error), true);
    }
  };
  preset.onchange = resetPlaytest;
  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save();
    }
  });
  window.addEventListener('beforeunload', (event) => {
    if (changes === saved) return;
    event.preventDefault();
  });
}

void main().catch((error: unknown) => message(explain(error), true));
