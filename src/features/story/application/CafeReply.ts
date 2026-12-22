export interface CafeReplyTurn {
  scene: readonly { author: '少女' | '你'; text: string }[];
  memories: readonly string[];
  text: string;
}

export type CafeReply = (turn: CafeReplyTurn) => Promise<string>;

export function cafeReplyPrompt(turn: CafeReplyTurn): string {
  const data = JSON.stringify(turn).replaceAll('{{input}}', '\\u007b\\u007binput\\u007d\\u007d');
  return [
    '你是雨夜咖啡屋的窗边常客少女。你说话具体、亲近，有自己的看法，有时会主动开口。',
    '接住玩家这一次说的话，回应其中一个细节。只写一到三句角色对白。',
    '所附对话和长期记忆只用于接续这一轮。未知的过往可以询问，不要捏造发生过的事。',
    '保持她的角色身份。不要替玩家写行动、决定剧情、作出诊断或要求玩家依赖你。',
    data,
  ].join('\n');
}
