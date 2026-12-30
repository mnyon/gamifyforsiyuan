import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { prepareTestBuilds } from './test-builds.js';
import { pluginDirectory } from '../tools/plugin-build.js';
import { invalidFixture } from './support.js';
import type TestPlugin from './fixtures/plugin-simulation/TestPlugin.js';
import type { HabiticaClient } from '../src/adapters/habitica/HabiticaClient.js';
import type { GamifyView } from '../src/presentation/GamifyView.js';
import type { SiYuanProgressRepository } from '../src/features/progress/adapters/SiYuanProgressRepository.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';

const directory = process.env.GAMIFY_TEST_BUILD_DIR ?? (await prepareTestBuilds());
export const testOutput = (testBuild: boolean) => pluginDirectory(directory, testBuild);

export const clientStub = (value: Partial<HabiticaClient>): HabiticaClient => invalidFixture(value);

export const viewStub = (value: Partial<GamifyView>): GamifyView => invalidFixture(value);

export const progressStub = (value: Partial<SiYuanProgressRepository>): SiYuanProgressRepository =>
  invalidFixture(value);

export function plugin(testBuild = true, extra: Record<string, unknown> = {}) {
  const memory = new Map<string, string>();
  const context = {
    HTMLElement: class {
      static [Symbol.hasInstance](value: unknown) {
        return !!value && typeof value === 'object';
      }
    },
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
    module: { exports: {} },
    require: () => ({
      Plugin: class {
        kernel = { rpc: {} };
      },
    }),
    console,
    crypto: globalThis.crypto,
    structuredClone,
    TextEncoder,
    TextDecoder,
    Blob,
    FormData,
    AbortSignal,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  Object.assign(context, extra);
  vm.runInNewContext(
    fs.readFileSync(path.join(testOutput(testBuild), 'index.js'), 'utf8'),
    context,
  );
  const PluginClass = invalidFixture<new () => TestPlugin>(context.module.exports);
  const p = new PluginClass();
  p.engine = invalidFixture({
    state: {
      ...newProgress(),
      alias: 'demo',
      credits: [],
      pending: {},
      rewards: [{ id: 'one', status: 'queued', created: Date.now(), count: 1, sources: [] }],
      total: 0,
    },
  });
  p.persist = async () => {};
  p.render = () => {};
  p.view = viewStub({
    feedback: () => {},
    rewardFeedback: () => {},
    requestProgressRecovery: async () => 'backup',
    progressRecoveryFailed: async () => {},
    closeProgressRecovery: () => {},
    cancelProgressRecovery: () => {},
    destroy: () => {},
  });
  p.user = { stats: { hp: 32, gp: 1 } };
  return p;
}
