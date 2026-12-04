import base from './styles.css';
import coin from './styles.coin.css';
import skins from './coin-skins/styles.css';
import map from './map/styles.css';
import mobile from './mobile.css';

/** Full plugin stylesheet: base rules, the coin reward effect and the mobile
 * projection, in that order. Mobile selectors carry :host(.mobile) and outrank
 * the base rules; coin rules are ordinary base-level rules. */
export const PLUGIN_CSS = [base, coin, skins, map, mobile].join('\n');
