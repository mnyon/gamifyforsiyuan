import base from './styles.css';
import coin from './styles.coin.css';
import skins from './coin-skins/styles.css';
import map from './map/styles.css';
import guild from '../features/task/presentation/guild.css';
import mobile from './mobile.css';

/** Load shared styles before feature styles and apply mobile overrides last. */
export const PLUGIN_CSS = [base, coin, skins, map, guild, mobile].join('\n');
