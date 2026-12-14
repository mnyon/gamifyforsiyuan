import shell from './styles.shell.css';
import flow from './styles.flow.css';
import controls from './styles.controls.css';
import scene from './styles.scene.css';
import avatar from './styles.avatar.css';
import adventure from './styles.adventure.css';
import adventureDetails from './styles.adventure.details.css';
import layout from './styles.layout.css';
import coin from './styles.coin.css';
import skins from './coin-skins/styles.css';
import map from './map/styles.css';
import guild from '../features/task/presentation/guild.css';
import recovery from './styles.recovery.css';
import story from '../features/story/presentation/story.css';
import mobile from './mobile.css';

/** Load shared styles before feature styles and apply mobile overrides last. */
export const PLUGIN_CSS = [
  shell,
  flow,
  controls,
  scene,
  avatar,
  adventure,
  adventureDetails,
  layout,
  coin,
  skins,
  map,
  guild,
  story,
  recovery,
  mobile,
].join('\n');
