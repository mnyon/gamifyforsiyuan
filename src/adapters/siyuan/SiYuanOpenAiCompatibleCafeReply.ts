import type {
  CafeAiConfigStore,
  CafeAiConnectionTester,
  CafeRichReplyPort,
} from '../../features/story/application/CafeChatPorts.js';
import {
  CafeModelRequestError,
  cafeOpeningReplyPrompt,
  parseCafeModelReply,
  type CafeModelReply,
  type CafeOpeningReplyTurn,
} from '../../features/story/application/CafeReply.js';
import {
  cafeAiConfigIssue,
  cafeChatCompletionsUrl,
  normalizeCafeAiConfig,
  type CafeAiConfig,
} from '../../features/story/domain/CafeAiConfig.js';
import { SiYuanKernelClient } from './SiYuanKernelClient.js';

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function messageText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return undefined;
  const text = value
    .map((part) => (record(part) && typeof part.text === 'string' ? part.text : ''))
    .join('');
  return text || undefined;
}

function upstreamError(error: unknown): CafeModelRequestError {
  if (error instanceof CafeModelRequestError) return error;
  const name = record(error) && typeof error.name === 'string' ? error.name : '';
  return new CafeModelRequestError(
    name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network',
  );
}

/** Calls one OpenAI-compatible chat completion through the authenticated SiYuan forward proxy. */
export class SiYuanOpenAiCompatibleCafeReply implements CafeRichReplyPort, CafeAiConnectionTester {
  constructor(
    private readonly config: CafeAiConfigStore,
    private readonly client = new SiYuanKernelClient(undefined, 50_000),
  ) {}

  async ready(): Promise<boolean> {
    try {
      return cafeAiConfigIssue(await this.config.read()) === undefined;
    } catch {
      return false;
    }
  }

  async reply(turn: CafeOpeningReplyTurn): Promise<CafeModelReply> {
    const config = normalizeCafeAiConfig(await this.config.read());
    const issue = cafeAiConfigIssue(config);
    if (issue) throw new CafeModelRequestError('config');
    return this.complete(config, [{ role: 'user', content: cafeOpeningReplyPrompt(turn) }]);
  }

  async test(config: CafeAiConfig): Promise<void> {
    const value = normalizeCafeAiConfig(config);
    const issue = cafeAiConfigIssue(value);
    if (issue) throw new CafeModelRequestError('config');
    await this.complete(value, [
      {
        role: 'system',
        content: '你是连接测试。不要调用工具，不要解释。',
      },
      {
        role: 'user',
        content: '只返回 JSON：{"reply":"好。","expression":"smiling"}',
      },
    ]);
  }

  private async complete(config: CafeAiConfig, messages: ChatMessage[]): Promise<CafeModelReply> {
    let response: unknown;
    try {
      response = await this.client.post('/api/network/forwardProxy', {
        url: cafeChatCompletionsUrl(config.baseUrl),
        method: 'POST',
        timeout: 45_000,
        headers: [{ Authorization: `Bearer ${config.apiKey}` }, { Accept: 'application/json' }],
        contentType: 'application/json',
        payload: {
          model: config.model,
          messages,
          stream: false,
        },
      });
    } catch (error) {
      throw upstreamError(error);
    }
    if (!record(response) || typeof response.status !== 'number') {
      throw new CafeModelRequestError('schema');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new CafeModelRequestError('http', response.status);
    }
    if (typeof response.body !== 'string') throw new CafeModelRequestError('schema');
    let envelope: unknown;
    try {
      envelope = JSON.parse(response.body);
    } catch {
      throw new CafeModelRequestError('schema');
    }
    const choices = record(envelope) && Array.isArray(envelope.choices) ? envelope.choices : [];
    const first = choices[0];
    const message = record(first) && record(first.message) ? first.message : undefined;
    const content = message ? messageText(message.content) : undefined;
    if (!content) throw new CafeModelRequestError('schema');
    try {
      return parseCafeModelReply(content);
    } catch {
      throw new CafeModelRequestError('schema');
    }
  }
}
