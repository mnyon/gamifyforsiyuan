/**
 * Standalone, offline writer. Drafts tolerate unfinished ideas.
 * Only marked scenes leave the notebook when publishing.
 * A failed load locks autosave until the original has been rescued.
 */
import {
  exact,
  themes,
  parsePack,
  packLimit,
  type Theme,
} from '../../src/features/story/domain/StoryPack.js';
interface Fragment {
  words: string;
  action: string;
  theme: Theme | '';
  include: boolean;
}
interface Draft {
  kind: 'vast-draft';
  version: 1;
  name: string;
  fragments: Fragment[];
}
const id = <T extends HTMLElement = HTMLElement>(key: string) => document.getElementById(key) as T;
const input = (key: string) => id<HTMLInputElement>(key);
const title = input('title'),
  words = id<HTMLTextAreaElement>('words'),
  action = id<HTMLTextAreaElement>('action'),
  theme = id<HTMLSelectElement>('theme'),
  include = input('include'),
  filter = input('search');
const storageKey = 'vast-soul:creative-notebook:v1';
const fresh = (): Fragment => ({ words: '', theme: '', action: '', include: false });
let draft: Draft = { kind: 'vast-draft', version: 1, name: '', fragments: [fresh()] };
let pos = 0;
let locked = false;
let original: string | null = null;
const active = () => draft.fragments[pos];
function status(text: string, error = false) {
  id('status').classList.toggle('error', error);
  id('status').textContent = text;
}
function readDraft(value: unknown): Draft {
  if (
    !exact(value, ['version', 'kind', 'name', 'fragments']) ||
    value.kind !== 'vast-draft' ||
    value.version !== 1 ||
    typeof value.name !== 'string' ||
    value.name.length > 48 ||
    !Array.isArray(value.fragments) ||
    !value.fragments.length ||
    value.fragments.length > 1000
  )
    throw new Error('草稿格式不兼容。');
  const fragments: Fragment[] = value.fragments.map((item) => {
    if (
      !exact(item, ['words', 'action', 'theme', 'include']) ||
      typeof item.words !== 'string' ||
      item.words.length > 280 ||
      typeof item.action !== 'string' ||
      item.action.length > 120 ||
      typeof item.include !== 'boolean' ||
      typeof item.theme !== 'string' ||
      (item.theme !== '' && !Object.hasOwn(themes, item.theme))
    )
      throw new Error('无法识别的碎片。');
    return {
      words: item.words,
      action: item.action,
      theme: item.theme as Theme | '',
      include: item.include,
    };
  });
  return { kind: 'vast-draft', version: 1, name: value.name, fragments };
}
function backup(data: unknown, name: string) {
  const raw = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  link.download = name + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 20000);
}
function save() {
  if (locked) {
    status('原稿已保护，当前编辑请用「备份草稿」保存。', true);
    return;
  }
  try {
    if (localStorage.getItem(storageKey) !== original) {
      locked = true;
      status('其他窗口已更新，请备份当前草稿后刷新。', true);
      return;
    }
    const text = JSON.stringify({ version: 2, position: pos, draft: readDraft(draft) });
    localStorage.setItem(storageKey, text);
    original = text;
    status('本机已保存 · ' + draft.fragments.length + ' 个碎片');
  } catch {
    status('暂时不能自动保存，请备份草稿。', true);
  }
}
function renderList() {
  const q = filter.value.trim().toLowerCase();
  const list = id('list');
  list.replaceChildren();
  draft.fragments.forEach((frag, i) => {
    if (q && !(frag.words + ' ' + frag.action).toLowerCase().includes(q)) return;
    const b = document.createElement('button');
    const meta = document.createElement('small');
    meta.textContent = (frag.include ? '◆ ' : '') + (frag.theme ? themes[frag.theme] : '灵感碎片');
    b.setAttribute('aria-current', String(i === pos));
    b.append(meta, frag.words || frag.action || '未命名');
    b.onclick = () => {
      pos = i;
      render();
      save();
      words.focus();
    };
    list.append(b);
  });
  if (!list.children.length) list.textContent = '没有匹配的碎片。';
}
function preview() {
  const item = active();
  id('condition').textContent = item.theme ? themes[item.theme] : '还没有指定时刻';
  id('stage').textContent = item.action;
  id('line').textContent = item.words || '……';
  renderList();
}
function render() {
  const item = active();
  title.value = draft.name;
  words.value = item.words;
  action.value = item.action;
  include.checked = item.include;
  theme.value = item.theme;
  id('number').textContent =
    '碎片 ' + String(pos + 1).padStart(2, '0') + ' / ' + draft.fragments.length;
  id<HTMLDetailsElement>('compose').open = !!(item.theme || item.include || item.action);
  input('up').disabled = pos === 0;
  input('down').disabled = pos === draft.fragments.length - 1;
  preview();
}
function add(item: Fragment) {
  if (draft.fragments.length >= 1000) {
    status('本册最多 1000 个碎片。', true);
    return;
  }
  filter.value = '';
  draft.fragments.splice(++pos, 0, item);
  render();
  save();
  words.focus();
}
function move(delta: number) {
  const next = pos + delta;
  if (next < 0 || next >= draft.fragments.length) return;
  draft.fragments.splice(next, 0, ...draft.fragments.splice(pos, 1));
  pos = next;
  render();
  save();
}
for (const [k, label] of Object.entries(themes)) theme.add(new Option(label, k));
for (const control of [title, words, action, theme, include])
  control.oninput = () => {
    draft.name = title.value;
    draft.fragments[pos] = {
      words: words.value,
      action: action.value,
      theme: theme.value as Theme | '',
      include: include.checked,
    };
    preview();
    save();
  };
filter.oninput = renderList;
id('add').onclick = () => add(fresh());
id('duplicate').onclick = () => add({ ...active(), include: false });
id('up').onclick = () => move(-1);
id('down').onclick = () => move(1);
id('remove').onclick = () => {
  if (!confirm('删除当前碎片？其他碎片会保留。')) return;
  draft.fragments.splice(pos, 1);
  if (!draft.fragments.length) draft.fragments.push(fresh());
  pos = Math.min(pos, draft.fragments.length - 1);
  render();
  save();
};
id('backup').onclick = () => backup(draft, 'echo-draft');
id('publish').onclick = () => {
  try {
    const beats = draft.fragments
      .filter((f) => f.include)
      .map(({ words, action, theme }) => ({ words, action, theme }));
    const pack = parsePack({ kind: 'vast-soul', version: 1, name: draft.name, beats });
    backup(pack, 'echo-pack');
    status('已导出 ' + pack.beats.length + ' 幕。未勾选的碎片保留在草稿里。');
  } catch (e) {
    status(e instanceof Error ? e.message : '请检查作品格式。', true);
  }
};
const file = input('file');
id('restore').onclick = () => file.click();
file.onchange = async () => {
  const incoming = file.files?.[0];
  file.value = '';
  if (!incoming) return;
  try {
    if (incoming.size > packLimit * 8) throw new Error();
    const raw = JSON.parse(await incoming.text()) as unknown;
    let next: Draft;
    if (raw && typeof raw === 'object' && 'kind' in raw && raw.kind === 'vast-soul') {
      const pack = parsePack(raw);
      next = {
        kind: 'vast-draft',
        version: 1,
        name: pack.name,
        fragments: pack.beats.map((b) => ({ ...b, include: true })),
      };
    } else next = readDraft(raw);
    if (
      (draft.name || draft.fragments.some((f) => f.action || f.words || f.theme || f.include)) &&
      !confirm('导入会替换当前草稿，已备份需要保留的碎片吗？')
    )
      return;
    draft = next;
    pos = 0;
    filter.value = '';
    render();
    save();
  } catch {
    status('导入失败，已保留当前草稿。请检查版本、大小和文件格式。', true);
  }
};
try {
  original = localStorage.getItem(storageKey);
  if (original !== null) {
    const stored: unknown = JSON.parse(original);
    if (exact(stored, ['version', 'position', 'draft']) && stored.version === 2) {
      const restored = readDraft(stored.draft);
      if (
        typeof stored.position !== 'number' ||
        !Number.isSafeInteger(stored.position) ||
        stored.position < 0 ||
        stored.position >= restored.fragments.length
      )
        throw new Error();
      pos = stored.position;
      draft = restored;
    } else {
      draft = readDraft(stored);
      const backupKey = storageKey + ':original';
      if (localStorage.getItem(backupKey) === null) localStorage.setItem(backupKey, original);
      save();
    }
  }
  const previous = localStorage.getItem(storageKey + ':original');
  if (previous !== null) {
    const restore = document.createElement('button');
    restore.textContent = '导出升级前草稿';
    restore.onclick = () => backup(previous, 'echo-before-upgrade');
    document.querySelector('nav')!.append(restore);
  }
  status(original ? '已恢复本机草稿' : '写下第一句，就会自动保存。');
} catch {
  locked = true;
  status('本机存储不可用或版本不兼容。请用文件备份。', true);
  if (original !== null) {
    const rescue = document.createElement('button');
    rescue.textContent = '导出原始数据';
    rescue.onclick = () => backup(original, 'echo-original');
    document.querySelector('nav')!.append(rescue);
  }
}
render();
