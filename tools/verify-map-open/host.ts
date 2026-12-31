import type { Page } from 'playwright-core';
import type {
  CafePresence,
  ReadingPresenceState,
} from '../../src/features/story/domain/ReadingPresence.js';
import type { ReadingCharacterId } from '../../src/features/story/domain/ReadingTypes.js';
export async function mountMapHost(page: Page, code: string) {
  await page.addInitScript(() => {
    Reflect.set(globalThis, '__name', (value: unknown) => value);
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 0x5e4a17c;
        return array;
      }
      return random(array);
    };
  });
  await page.goto('http://localhost:9876/');
  await page.evaluate(
    ({ code }) => {
      const lib = new Function('require', 'module', code + ';return GamifyPreview;')(
        () => ({ Plugin: class {} }),
        { exports: {} },
      ) as typeof import('../../tests/fixtures/plugin-simulation/preview.js');
      let seed: number | null = null;
      let layout: unknown = null;
      let cached: unknown = null;
      const writes = { seed: 0, layout: 0, cache: 0 };
      const openedNotes: string[] = [];
      let canOpenNotes = true;
      let connectionAttempts = 0;
      let view: InstanceType<typeof lib.GamifyView> | undefined;
      let noticeEdits: InstanceType<typeof lib.EditTracker> | undefined;
      let readingPresence: CafePresence | null = null;
      let cafePages: Record<string, { title: string; text: string }> = {};
      let cafeMapReasonEnabled = false;
      let pendingCafeLoads: ((value: CafePresence) => void)[] | undefined;
      let failReadingConsumption = false;
      let readingMapPresences: ReadingPresenceState['map'] = {};
      let cafeAiConfig = { baseUrl: '', model: '', apiKey: '' };
      let cafeAiReplyText = '雨声让我想起你写下的那一行。';
      let cafeAiReplyExpression: 'quiet' | 'smiling' | 'shy-blush' | 'surprised' | 'looking-room' =
        'shy-blush';
      let cafeAiFailure: {
        kind: 'http' | 'network' | 'schema' | 'timeout';
        status?: number;
      } | null = null;
      let cafeAiQuotaAllowed = true;
      let cafeAiReplyBlocked = false;
      let cafeAiLastTurn: unknown = null;
      let cafeAiLastTest: unknown = null;
      const cafeAiCalls = { reply: 0, test: 0, quota: 0 };
      const cafeAiReplyWaiters: (() => void)[] = [];
      const releaseCafeAiReply = () => {
        cafeAiReplyBlocked = false;
        for (const resolve of cafeAiReplyWaiters.splice(0)) resolve();
      };
      const awaitCafeAiReply = async () => {
        if (!cafeAiReplyBlocked) return;
        await new Promise<void>((resolve) => cafeAiReplyWaiters.push(resolve));
      };
      const fakeReadingDirector = {
        async resolveMap(pageIds?: readonly string[]): Promise<ReadingPresenceState> {
          const current = readingMapPresences['cafe-regular'];
          return {
            map:
              current && (!pageIds || pageIds.includes(current.item.pageId))
                ? { 'cafe-regular': current }
                : {},
            emotionalPageIds: [],
          };
        },
        async consumeMap(characterId: ReadingCharacterId, pageId: string): Promise<void> {
          if (failReadingConsumption) throw new Error('Fictional storage failure');
          const current = readingMapPresences[characterId];
          if (!current || current.item.pageId !== pageId) return;
          readingMapPresences = {
            ...readingMapPresences,
            [characterId]: { ...current, consumedAt: Date.now() },
          };
        },
      };
      const mount = (storyWorkspace: string) => {
        const cafeJournal = new lib.LocalCafeJournal(storyWorkspace, localStorage, navigator.locks);
        const cafeMemory = new lib.LocalCafeMemory(storyWorkspace, localStorage, navigator.locks);
        const cafeReactionLog = new lib.LocalCafeReactionLog(
          storyWorkspace,
          localStorage,
          navigator.locks,
        );
        const cafePreferences = new lib.LocalCafePreferences(
          storyWorkspace,
          localStorage,
          navigator.locks,
        );
        const cafeNotice = new lib.LocalCafeNotice(storyWorkspace, localStorage, navigator.locks);
        const noticeTracker = new lib.CafeNoticeTracker({
          store: cafeNotice,
          newId: () => 'verify-edit-notice',
        });
        const noticeFlow = new lib.CafeNoticeFlow(
          {
            now: Date.now,
            report: (error) => {
              throw error;
            },
            get view() {
              return view;
            },
          },
          { read: lib.emptyReadingState, update: async () => {} },
          noticeTracker,
          cafeMemory,
        );
        noticeEdits = new lib.EditTracker({
          lookup: async () => [],
          onEdit: (edits) => noticeFlow.recordEdits('page-rain', edits),
        });
        noticeEdits.start();
        const cafePageReader = {
          read: async (pageIds: readonly string[]) =>
            pageIds.flatMap((pageId) => {
              const page = cafePages[pageId];
              return page ? [{ pageId, title: page.title, text: page.text }] : [];
            }),
        };
        const cafeNarrator = cafeMapReasonEnabled
          ? new lib.CafeMapNarrator({
              memories: cafeMemory,
              preferences: cafePreferences,
              pages: cafePageReader,
              lines: new lib.LocalCafeMapLines(storyWorkspace, localStorage, navigator.locks),
              reason: async ({ title }) => `我在这页停了一会儿，因为「${title}」让我想起了雨。`,
            })
          : undefined;
        lib.createCafeExportApi({
          journal: cafeJournal,
          memory: cafeMemory,
          traces: cafeReactionLog,
          preferences: cafePreferences,
          version: '0.11.0',
          testMode: true,
        });
        const cafeAi = {
          config: {
            read: async () => ({ ...cafeAiConfig }),
            write: async (value: { baseUrl: string; model: string; apiKey: string }) => {
              cafeAiConfig = { ...value };
            },
          },
          connection: {
            test: async (value: { baseUrl: string; model: string; apiKey: string }) => {
              cafeAiCalls.test++;
              cafeAiLastTest = { ...value };
              if (value.apiKey === 'reject-key') throw new lib.CafeModelRequestError('http', 401);
            },
          },
          reply: {
            ready: async () =>
              Boolean(cafeAiConfig.baseUrl && cafeAiConfig.model && cafeAiConfig.apiKey),
            reply: async (turn: unknown) => {
              cafeAiCalls.reply++;
              cafeAiLastTurn = turn;
              await awaitCafeAiReply();
              if (cafeAiFailure)
                throw new lib.CafeModelRequestError(cafeAiFailure.kind, cafeAiFailure.status);
              return { reply: cafeAiReplyText, expression: cafeAiReplyExpression };
            },
          },
          quota: {
            consume: async () => {
              cafeAiCalls.quota++;
              return cafeAiQuotaAllowed;
            },
          },
        };
        return new lib.GamifyView({
          css: lib.PLUGIN_CSS,
          coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'verify-map'),
          story: new lib.Story(
            new lib.LocalStoryStore(storyWorkspace, localStorage, navigator.locks),
            lib.DEFAULT_STORY_CONTENT,
          ),
          cafeJournal,
          cafeMemory,
          cafeReactionLog,
          cafePreferences,
          cafeAi,
          cafeNotice,
          cafePageReader,
          cafeReadingWindow: () => Object.keys(cafePages),
          cafeNarrator,
          resolveCafe: () =>
            pendingCafeLoads
              ? new Promise<CafePresence>((resolve) => pendingCafeLoads?.push(resolve))
              : Promise.resolve(
                  readingPresence ?? {
                    slotKey: '2026-12-13:dawn',
                    characterId: 'cafe-regular',
                    item: null,
                    selectedAt: 1,
                    forced: false,
                  },
                ),
          readingDirector: fakeReadingDirector,
          onConnect: async ({ userId, token }) => {
            if (
              userId !== '11111111-1111-4111-8111-111111111111' ||
              token !== '22222222-2222-4222-8222-222222222222'
            ) {
              throw new Error('浏览器测试收到意外的连接信息');
            }
            connectionAttempts++;
            if (connectionAttempts === 1) throw new Error('User ID 或 API Token 不正确');
            if (connectionAttempts === 2) throw new Error('暂时无法连接 Habitica，请稍后重试');
            const name = '演示旅人';
            view?.update({ state: lib.newProgress(), user: { profile: { name } } });
            return name;
          },
          onSound: () => {},
          onOpenNote: (pageId) => {
            if (!canOpenNotes) return false;
            const editor = document.querySelector<HTMLElement>('.protyle-wysiwyg');
            editor?.focus();
            openedNotes.push(pageId);
            return true;
          },
          onAdventureLoad: async () => {},
          onAdventureAction: async () => undefined,
          worldSeed: {
            read: async () => seed,
            write: async (value: number) => {
              seed = value;
              writes.seed++;
            },
          },
          worldLayout: {
            read: async () => layout as never,
            write: async (value: unknown) => {
              layout = value;
              writes.layout++;
            },
          },
          mapCache: {
            read: async () => cached,
            write: async (value: unknown) => {
              cached = value;
              writes.cache++;
            },
          },
        });
      };
      function openView(storyWorkspace = 'verify-map') {
        noticeEdits?.stop();
        view?.destroy();
        view = mount(storyWorkspace);
        view.update({ state: lib.newProgress() });
        view.open();
        return view;
      }
      Object.assign(window, {
        __mapView: openView(),
        __openHabiticaPanel: () => view?.open(),
        __remountMapView: openView,
        __refreshSky: (hour?: number) =>
          view?.sky.refresh(hour === undefined ? new Date() : new Date(2026, 11, 16, hour)),
        __mapWrites: writes,
        __mapOpenedNotes: openedNotes,
        __allowMapNoteOpening: (allowed: boolean) => (canOpenNotes = allowed),
        __setReadingPresence: (value: CafePresence | null) => (readingPresence = value),
        __setCafePages: (value: Record<string, { title: string; text: string }>) =>
          (cafePages = value),
        __setCafeMapReason: (enabled: boolean) => (cafeMapReasonEnabled = enabled),
        __deliverCafeNotice: (text: string, expression = 'looking-room') =>
          view?.cafeNoticeUi?.deliver({ text, expression }),
        __refreshCafeNotice: () => view?.cafeNoticeUi?.refresh(),
        __deferCafeLoads: (enabled: boolean) => (pendingCafeLoads = enabled ? [] : undefined),
        __pendingCafeLoadCount: () => pendingCafeLoads?.length ?? 0,
        __resolveCafeLoad: (index: number, value: CafePresence) =>
          pendingCafeLoads?.[index]?.(value),
        __failReadingConsumption: (enabled: boolean) => (failReadingConsumption = enabled),
        __setReadingMapPresences: (value: ReadingPresenceState['map']) =>
          (readingMapPresences = value),
        __mapLayout: () => layout,
        __setCafeAiReply: (
          text: string,
          expression:
            'quiet' | 'smiling' | 'shy-blush' | 'surprised' | 'looking-room' = 'shy-blush',
        ) => {
          cafeAiReplyText = text;
          cafeAiReplyExpression = expression;
        },
        __setCafeAiFailure: (
          value: { kind: 'http' | 'network' | 'schema' | 'timeout'; status?: number } | null,
        ) => {
          cafeAiFailure = value;
        },
        __setCafeAiQuota: (allowed: boolean) => {
          cafeAiQuotaAllowed = allowed;
        },
        __deferCafeAiReply: (enabled: boolean) => {
          if (enabled) cafeAiReplyBlocked = true;
          else releaseCafeAiReply();
        },
        __releaseCafeAiReply: releaseCafeAiReply,
        __cafeAiState: () => ({
          calls: { ...cafeAiCalls },
          config: { ...cafeAiConfig },
          lastTurn: cafeAiLastTurn,
          lastTest: cafeAiLastTest,
        }),
      });
    },
    { code },
  );
}
