import type { LocalWorldHistory } from '../../features/world/adapters/LocalWorldHistory.js';
import { describeObservation } from '../../features/world/application/history/WorldHistory.js';
import { required } from '../elements.js';

export function mountHistory(dialog: HTMLDialogElement, history: LocalWorldHistory) {
  const section = document.createElement('details');
  section.className = 'world-history';
  section.innerHTML = `<summary>编年史</summary><div class="history-sheet">
 <strong></strong><p>只记录本机完整绘图时的汇总。创建年份来自现存笔记，变化为两次观察之间的净差。关闭笔记本也会改变范围。</p>
 <ol></ol><div class="history-actions"><button class="secondary" type="button" data-pause></button><button class="secondary" type="button" data-clear>清空本机编年史</button></div><p role="status"></p></div>`;
  required(dialog, 'nav').after(section);
  const list = required(section, 'ol');
  const pause = section.querySelector<HTMLButtonElement>('[data-pause]')!;
  const clear = section.querySelector<HTMLButtonElement>('[data-clear]')!;
  const status = required(section, '[role=status]');
  function render() {
    if (!section.open) return;
    list.replaceChildren();
    try {
      const { entries, paused } = history.read();
      const latest = entries.at(-1);
      const span = latest?.oldest
        ? (latest.oldest === latest.newest
            ? latest.oldest
            : latest.oldest + ' — ' + latest.newest) + ' 年 · '
        : '';
      required(section, 'strong').textContent = latest
        ? span + latest.pages + ' 篇笔记 · ' + latest.links + ' 条引用'
        : '尚无完整观察';
      for (let i = entries.length - 1; i >= 0; i--) {
        const item = document.createElement('li');
        const date = document.createElement('time');
        date.textContent = new Date(entries[i].at).toLocaleString('zh-CN', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        item.append(date, describeObservation(entries[i], entries[i - 1]));
        list.append(item);
      }
      pause.textContent = paused ? '继续记录' : '暂停记录';
      pause.disabled = false;
      clear.disabled = !entries.length;
      pause.onclick = () => history.change(paused ? 'resume' : 'pause');
      clear.textContent = '清空本机编年史';
      clear.onclick = () => {
        clear.textContent = '确认清空';
        clear.onclick = () => history.change('reset');
      };
      status.textContent =
        history.message ||
        (paused ? '已暂停，保留已有记录。' : '缓存命中、筛选和导入快照不产生新记录。');
    } catch {
      pause.disabled = clear.disabled = true;
      required(section, 'strong').textContent = '暂时无法读取编年史';
      status.textContent = '已有记录未覆盖。';
    }
  }
  section.ontoggle = render;
  history.subscribe(render);
  dialog.addEventListener('close', () => (section.open = false));
}

export type TravelNotes = () => readonly { title: string; at: number; words: string }[];
export function mountTravelNotes(dialog: HTMLDialogElement, read: TravelNotes) {
  const section = document.createElement('details');
  section.className = 'world-history travel-notes';
  section.innerHTML =
    '<summary>旅人札记</summary><div class="history-sheet"><p>摘自窗边手记，仅在此处翻阅，不写入离线图册。</p><ol></ol></div>';
  required(dialog, 'nav').after(section);
  const list = required(section, 'ol');
  section.ontoggle = () => {
    list.replaceChildren();
    if (!section.open) return;
    try {
      for (const note of read()) {
        const li = document.createElement('li');
        const date = document.createElement('time');
        date.textContent = new Date(note.at).toLocaleDateString('zh-CN') + ' · ' + note.title;
        li.append(date, note.words);
        list.append(li);
      }
      if (!list.children.length) list.textContent = '这一页还空着。';
    } catch {
      list.textContent = '这次没能翻开手记。';
    }
  };
  dialog.addEventListener('close', () => {
    section.open = false;
    list.replaceChildren();
  });
}
