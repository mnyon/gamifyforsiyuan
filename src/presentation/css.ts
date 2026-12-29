import catalog from './styles.catalog.css';
import shell from './styles.shell.css';
import profile from './styles.profile.css';
import flow from './styles.flow.css';
import controls from './styles.controls.css';
import hillTown from './styles.town.css';
import scene from './styles.scene.css';
import avatar from './styles.avatar.css';
import adventure from './styles.adventure.css';
import adventureDetails from './styles.adventure.details.css';
import wardrobe from '../features/companion/presentation/wardrobe.css';
import skillStyles from '../features/companion/presentation/skills.css';
import layout from './styles.layout.css';
import shopPrices from './styles.shop-prices.css';
import coin from './styles.coin.css';
import skins from './coin-skins/styles.css';
import map from './map/styles.css';
import mapExploration from './map/exploration.css';
import mapEvolution from './map/evolution.css';
import mapAtlas from './map/atlas.css';
import mapAtlasFolio from './map/atlas-folio.css';
import guild from '../features/task/presentation/guild.css';
import recovery from './styles.recovery.css';
import story from '../features/story/presentation/story.css';
import cafeEntry from '../features/story/presentation/cafe-entry.css';
import cafeWindow from '../features/story/presentation/cafe-window.css';
import cafeConversation from '../features/story/presentation/cafe-conversation.css';
import cafeSettings from './cafe-settings.css';
import mobile from './mobile.css';

/** Load shared styles before feature styles and apply mobile overrides last. */
export const PLUGIN_CSS = [
  shell,
  profile,
  flow,
  controls,
  scene,
  avatar,
  adventure,
  adventureDetails,
  layout,
  skillStyles,
  wardrobe,
  shopPrices,
  catalog,
  coin,
  skins,
  map,
  mapExploration,
  mapEvolution,
  mapAtlas,
  mapAtlasFolio,
  guild,
  story,
  cafeEntry,
  cafeConversation,
  cafeWindow,
  cafeSettings,
  recovery,
  mobile,
  hillTown,
].join('\n');
