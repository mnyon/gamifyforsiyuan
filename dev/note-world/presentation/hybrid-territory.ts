import { generateWorld } from '../application/generate-world.js';
import { toWorldInput } from '../adapters/world-input.js';
import type { CollectorSnapshot } from '../collector/snapshot.js';
import { mountVoxelRenderer } from './voxel-renderer.js';

const stats = document.querySelector<HTMLElement>('#stats')!;
const renderer = mountVoxelRenderer(
  document.querySelector<HTMLCanvasElement>('#map')!,
  document.querySelector<HTMLElement>('#labels')!,
  document.querySelector<HTMLOutputElement>('#selection')!,
);

function show(snapshot: CollectorSnapshot, source: string) {
  const input = toWorldInput(snapshot);
  renderer.show(generateWorld(input));
  stats.textContent = `${source} · ${input.notes.length.toLocaleString('zh-CN')} 篇笔记 · ${input.citations.length.toLocaleString('zh-CN')} 对引用`;
}

function sample(): CollectorSnapshot {
  const books = ['阅读', '创作', '自然', '项目', '研究'].map((name, i) => ({
    id: String(i),
    name,
  }));
  const pages = Array.from({ length: 540 }, (_, i) => ({
    id: `sample-${i}`,
    notebookId: books[i % books.length].id,
    title: `示例笔记 ${i + 1}`,
    characters: 600 + ((i * 131) % 32000),
  }));
  return {
    notebooks: books,
    pages,
    references: pages.slice(1, 110).map((page, i) => ({
      sourceId: pages[i].id,
      targetId: page.id,
      count: 1 + (i % 3),
    })),
  };
}

const refresh = document.querySelector<HTMLButtonElement>('#refresh')!;
const sampleButton = document.querySelector<HTMLButtonElement>('#sample')!;
async function load(action: 'cache' | 'collect') {
  refresh.disabled = sampleButton.disabled = true;
  if (action === 'collect') stats.textContent = '正在从思源采集笔记…';
  try {
    const response = await fetch('/api/note-world/' + action, { method: 'POST' });
    if (response.status === 204) return;
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error ?? '请通过 NoteWorld 本地服务打开 Demo');
    }
    const snapshot: CollectorSnapshot = await response.json();
    show(snapshot, action === 'collect' ? '思源' : '思源缓存');
  } catch (error) {
    stats.textContent = error instanceof Error ? error.message : '无法载入笔记';
  } finally {
    refresh.disabled = sampleButton.disabled = false;
  }
}
sampleButton.onclick = () => show(sample(), '示例');
refresh.onclick = () => void load('collect');
addEventListener('resize', renderer.resize);
show(sample(), '示例');
void load('cache');
