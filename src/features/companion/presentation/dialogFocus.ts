import { required } from '../../../presentation/elements.js';
import type { AdventureView } from './AdventureView.js';

/** Account refreshes may replace the original button while the dialog is open. */
export function rememberDialogFocus(host: AdventureView) {
  const origin = host.root.activeElement;
  const scroll = host.view.card.scrollTop;
  const page = host.page;
  return () => {
    if (page !== host.page) return;
    host.view.card.scrollTop = scroll;
    if (!(origin instanceof HTMLElement)) return;
    if (origin.isConnected) {
      origin.focus();
      return;
    }
    if (page === 'bag') {
      const slot = host.element.querySelector<HTMLElement>('.bag-slot.selected');
      (slot ?? required(host.element, '.adventure-bag .back')).focus();
    } else if (page === 'shop') {
      const card = [...host.element.querySelectorAll<HTMLElement>('.product')].find(
        (button) => button.dataset.key === origin.dataset.key,
      );
      (card ?? required(host.element, '.adventure-shop .back')).focus();
    }
  };
}
