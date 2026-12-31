import { JsonFileStore, type FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import type { CafeAiConfigStore } from '../application/CafeChatPorts.js';
import {
  emptyCafeAiConfig,
  normalizeCafeAiConfig,
  type CafeAiConfig,
} from '../domain/CafeAiConfig.js';

function parseConfig(value: unknown): CafeAiConfig {
  if (value === null) return emptyCafeAiConfig();
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('baseUrl' in value) ||
    typeof value.baseUrl !== 'string' ||
    !('model' in value) ||
    typeof value.model !== 'string' ||
    !('apiKey' in value) ||
    typeof value.apiKey !== 'string'
  )
    throw new Error('丰富回应 API 配置格式不正确。');
  return normalizeCafeAiConfig({
    baseUrl: value.baseUrl,
    model: value.model,
    apiKey: value.apiKey,
  });
}

/** Workspace-synced OpenAI-compatible configuration, including the plain API key chosen by the user. */
export class SiYuanCafeAiConfig implements CafeAiConfigStore {
  private readonly file: JsonFileStore;

  constructor(workspaceName: string, fetcher?: FileFetcher) {
    this.file = new JsonFileStore(workspaceName, 'cafe-ai.json', fetcher);
  }

  get path(): string {
    return this.file.path;
  }

  async read(): Promise<CafeAiConfig> {
    return parseConfig(await this.file.read());
  }

  async write(config: CafeAiConfig): Promise<void> {
    await this.file.write({ version: 1, ...normalizeCafeAiConfig(config) });
  }
}
