import defaultChronicle from './defaultChronicle.json';
import { parseChronicleConfig, type ChronicleConfig } from './ChronicleConfig.js';

/** Bundled narrative material; the developer editor writes this JSON source. */
export const DEFAULT_CHRONICLE_CONFIG: ChronicleConfig = parseChronicleConfig(defaultChronicle);
