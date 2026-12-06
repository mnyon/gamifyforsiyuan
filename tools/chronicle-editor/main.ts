import {
  parseChronicleConfig,
  type ChronicleConfig,
} from '../../src/features/world/application/chronicle/ChronicleConfig.js';
import { renderWorldChronicle } from '../../src/features/world/application/chronicle/RenderWorldChronicle.js';
import { AtomEditor } from './atomEditor.js';
import { renderJson, renderNames, renderTemplates } from './configEditor.js';
import { clear, el } from './dom.js';
import { SAMPLE_CHRONICLE_FACTS } from './sampleFacts.js';

interface ConfigResponse {
  path: string;
  text: string;
  hash: string;
}

interface SaveResponse {
  savedAt: string;
  hash: string;
}

type Tab = 'atoms' | 'templates' | 'names' | 'json';

const token = new URLSearchParams(location.search).get('token') ?? '';
const targetPath = required('#target-path');
const saveStatus = required('#save-status');
const saveButton = required('#save-button') as HTMLButtonElement;
const panels: Record<Tab, HTMLElement> = {
  atoms: required('#panel-atoms'),
  templates: required('#panel-templates'),
  names: required('#panel-names'),
  json: required('#panel-json'),
};
const previewSummary = required('#preview-summary');
const previewBody = required('#preview-body');
const previewTitle = required('#preview-title');
const seedInput = required('#preview-seed') as HTMLInputElement;
let config: ChronicleConfig | undefined;
let selectedAtomId: string | undefined;
let saveTimer: number | undefined;
let saving = false;
let dirty = false;

const atoms = new AtomEditor({
  container: panels.atoms,
  config: () => requireConfig(),
  selectedId: () => selectedAtomId,
  select: (id) => {
    selectedAtomId = id;
  },
  changed: () => changed(),
});

function required(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error('编辑器缺少元素：' + selector);
  return node;
}

function requireConfig(): ChronicleConfig {
  if (!config) throw new Error('配置尚未载入');
  return config;
}

function setStatus(message: string, tone: 'ok' | 'error' | 'busy' = 'ok'): void {
  saveStatus.textContent = message;
  saveStatus.dataset.tone = tone;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      'x-chronicle-token': token,
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === 'object' && body && 'error' in body
        ? String((body as { error: unknown }).error)
        : `请求失败（HTTP ${response.status}）`;
    throw new Error(message);
  }
  return body as T;
}

function renderPreview(): void {
  if (!config) return;
  try {
    const facts = structuredClone(SAMPLE_CHRONICLE_FACTS);
    const seed = Number(seedInput.value);
    if (Number.isFinite(seed)) facts.world.seed = seed;
    const chronicle = renderWorldChronicle(facts, config);
    previewTitle.textContent = chronicle.title;
    previewSummary.textContent = chronicle.summary;
    clear(previewBody);
    previewBody.append(...chronicle.paragraphs.map((text) => el('p', undefined, text)));
  } catch (error) {
    previewTitle.textContent = '预览失败';
    previewSummary.textContent = error instanceof Error ? error.message : String(error);
    clear(previewBody);
  }
}

function validate(): boolean {
  if (!config) return false;
  try {
    parseChronicleConfig(config);
    return true;
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), 'error');
    return false;
  }
}

function scheduleSave(): void {
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    void save();
  }, 700);
}

async function save(): Promise<void> {
  if (!config || saving) return;
  if (!validate()) return;
  saving = true;
  saveButton.disabled = true;
  setStatus('正在保存……', 'busy');
  try {
    const result = await api<SaveResponse>('/api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(config),
    });
    dirty = false;
    setStatus(`已保存 ${result.savedAt} · ${result.hash}`, 'ok');
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), 'error');
  } finally {
    saving = false;
    saveButton.disabled = false;
  }
}

function changed(): void {
  dirty = true;
  if (validate()) setStatus('有未保存修改', 'busy');
  renderPreview();
  scheduleSave();
}

function renderTab(tab: Tab): void {
  for (const item of document.querySelectorAll<HTMLElement>('[data-tab]')) {
    item.classList.toggle('selected', item.dataset.tab === tab);
  }
  for (const [name, panel] of Object.entries(panels)) {
    panel.hidden = name !== tab;
  }
  if (!config) return;
  if (tab === 'atoms') atoms.render();
  if (tab === 'templates') renderTemplates(panels.templates, config, changed);
  if (tab === 'names') renderNames(panels.names, config, changed);
  if (tab === 'json') {
    renderJson(panels.json, config, (text) => {
      try {
        const parsed: unknown = JSON.parse(text);
        config = parseChronicleConfig(parsed);
        selectedAtomId = config.atoms[0]?.id;
        setStatus('JSON 已应用', 'ok');
        renderTab('atoms');
        changed();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error), 'error');
      }
    });
  }
}

async function load(): Promise<void> {
  if (!token) throw new Error('缺少编辑器访问 token，请从终端提示的地址打开。');
  setStatus('正在读取配置……', 'busy');
  const response = await api<ConfigResponse>('/api/config');
  targetPath.textContent = response.path;
  config = parseChronicleConfig(JSON.parse(response.text));
  selectedAtomId = config.atoms[0]?.id;
  saveButton.onclick = () => void save();
  seedInput.oninput = () => renderPreview();
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((item) => {
    item.onclick = () => renderTab(item.dataset.tab as Tab);
  });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save();
    }
  });
  renderTab('atoms');
  renderPreview();
  setStatus(dirty ? '有未保存修改' : '已载入', 'ok');
}

load().catch((error: unknown) => {
  setStatus(error instanceof Error ? error.message : String(error), 'error');
  previewTitle.textContent = '无法载入配置';
  clear(previewBody);
});
