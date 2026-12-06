import type { ChronicleFacts } from '../../features/world/application/chronicle/ChronicleFacts.js';
import { DEFAULT_CHRONICLE_CONFIG } from '../../features/world/application/chronicle/DefaultChronicleConfig.js';
import {
  renderWorldChronicle,
  type WorldChronicle,
} from '../../features/world/application/chronicle/RenderWorldChronicle.js';

/** Single presentation-side entry point so cache and live generation agree. */
export function renderMapChronicle(facts?: ChronicleFacts): WorldChronicle | undefined {
  return facts ? renderWorldChronicle(facts, DEFAULT_CHRONICLE_CONFIG) : undefined;
}
