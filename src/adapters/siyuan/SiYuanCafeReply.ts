import {
  cafeMapReasonPrompt,
  cafeReplyPrompt,
  parseCafeMapReason,
  parseCafeModelReply,
  type CafeMapReasonTurn,
  type CafeModelReply,
  type CafeReplyTurn,
} from '../../features/story/application/CafeReply.js';
import { SiYuanKernelClient } from './SiYuanKernelClient.js';

/** Use the single-turn editor action verified for each supported kernel. */
export class SiYuanCafeReply {
  constructor(private readonly client = new SiYuanKernelClient(undefined, 35_000)) {}

  async reply(turn: CafeReplyTurn): Promise<CafeModelReply> {
    return parseCafeModelReply(await this.ask(cafeReplyPrompt(turn), '对白'));
  }

  async mapReason(turn: CafeMapReasonTurn): Promise<string> {
    return parseCafeMapReason(await this.ask(cafeMapReasonPrompt(turn), '理由'));
  }

  private async ask(action: string, label: string): Promise<string> {
    const version = await this.client.post<unknown>('/api/system/version', {});
    let data: unknown;
    switch (version) {
      case '3.8.5':
        data = await this.client.post('/api/ai/chatGPTWithAction', { ids: [], action });
        break;
      case '3.9.0':
        data = await this.client.post('/api/ai/chatWithAction', {
          ids: [],
          action,
          background: true,
        });
        break;
      default:
        throw new Error('这个思源版本暂未通过咖啡屋发送验证。');
    }
    if (typeof data !== 'string' || !data.trim()) throw new Error(`思源 AI 没有返回${label}。`);
    return data.trim();
  }
}
