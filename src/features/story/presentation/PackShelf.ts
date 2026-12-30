import { LocalStoryPacks } from '../adapters/LocalStoryPacks.js';
import { packLimit, themes } from '../domain/StoryPack.js';
import { cafeButton } from './CafeEchoStream.js';

function download(raw: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vast-soul.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The settings surface can install data, never code. A new pack stays off until reviewed. */
export function mountPackShelf(parent: HTMLElement, store: LocalStoryPacks) {
  const shelf = document.createElement('details');
  shelf.className = 'pack-shelf';
  shelf.innerHTML = `<summary>回声内容包</summary>
 <p>只在本机保存。导入后先预览，启用后才会在合适的时刻出现。已说过的话会留在来访记录里。</p>
 <input aria-label="导入内容包" type="file" accept="application/json,.json">
 <p role="status"></p><div></div>`;
  parent.append(shelf);
  const input = shelf.querySelector('input')!;
  const status = shelf.querySelector<HTMLElement>('[role=status]')!;
  const list = shelf.querySelector('div')!;
  function run(action: () => void) {
    try {
      action();
      status.textContent = '';
      render();
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : '操作失败，请检查存储。';
    }
  }
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    if (file.size > packLimit) {
      status.textContent = '文件超过 512 KB。';
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(await file.text());
    } catch {
      status.textContent = '请使用有效的 JSON 文件。';
      return;
    }
    run(() => store.add(value));
  };
  function render() {
    list.replaceChildren();
    try {
      for (const { pack, enabled } of store.list()) {
        const card = document.createElement('section');
        const title = document.createElement('strong');
        title.textContent = pack.name + ' · ' + pack.beats.length + ' 幕';
        const preview = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = '预览';
        preview.append(summary);
        for (const beat of pack.beats) {
          const p = document.createElement('p');
          p.textContent = themes[beat.theme] + ' · ' + beat.action + ' ' + beat.words;
          preview.append(p);
        }
        const remove = cafeButton('移除', () => {
          remove.textContent = '确认移除';
          remove.onclick = () => run(() => store.change(pack.name, null));
        });
        card.append(
          title,
          preview,
          cafeButton(enabled ? '停用' : '启用', () => run(() => store.change(pack.name, !enabled))),
          cafeButton('导出', () => download(JSON.stringify(pack, null, 2))),
          remove,
        );
        list.append(card);
      }
      if (!list.children.length) list.textContent = '尚未导入作品。';
      if (store.previousEdition() !== null)
        list.append(
          cafeButton('找回旧版缺失作品（默认停用）', () => run(() => store.restorePrevious())),
        );
    } catch {
      status.textContent = '内容库无法读取，未覆盖原件。';
      list.append(
        cafeButton('备份原件', () =>
          run(() => {
            const raw = store.raw();
            if (raw !== null) download(raw);
          }),
        ),
      );
    }
  }
  shelf.ontoggle = () => {
    if (shelf.open) render();
  };
}
