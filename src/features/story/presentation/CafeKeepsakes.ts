import type { WindowPage } from '../application/WindowJournal.js';
const art = {
  threads: [
    '绿线轴',
    `<path fill="#593133" d="M6 3h20v5h-3v15h3v5H6v-5h3V8H6z"/><path fill="#df9856" d="M7 4h18v3H7zm0 20h18v2H7z"/><path fill="#57967c" d="M8 8h16v15H8z"/><path fill="none" stroke="#bde1a7" stroke-width="2" d="M9 10l14 4-14 3 14 3-14 1M22 19q8 1 6 9"/>`,
  ],
  press: [
    '压花书签',
    `<path fill="#e3bf80" d="M7 3h17v26H7z"/><path fill="#fff2b9" d="M9 5h13v22H9z"/><path stroke="#517052" stroke-width="2" fill="none" d="M13 24l5-15m-3 10-4-4m5 1 5-2"/><path fill="#b4515c" d="M14 6h6v2h2v4h-8zM10 3V1h4v5h-4z"/><path fill="#ffe896" d="M17 8h2v2h-2z"/>`,
  ],
  margin: [
    '纸船',
    `<path fill="#f9d79d" d="M1 14l9 3 6-13 6 13 9-3-7 12H8z"/><path fill="#fff2ca" d="M16 5v14L2 14l7 10z"/><path fill="#ca8865" d="M16 19l15-5-7 11H8z"/><path fill="#efb978" d="M16 19v6H8z"/>`,
  ],
} as const;
export function keepsakeButton(kind: NonNullable<WindowPage['keepsake']>, open: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', '翻看' + art[kind][0] + '的手记');
  button.title = art[kind][0];
  button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 32 32" shape-rendering="crispEdges">${art[kind][1]}</svg>`;
  button.onclick = open;
  return button;
}
