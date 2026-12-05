export type MapErrorPhase = 'collect' | 'generate';

export interface MapErrorContext {
  phase: MapErrorPhase;
  online?: boolean;
}

export function mapErrorMessage(error: unknown, context: MapErrorContext): string {
  const message = error instanceof Error ? error.message : String(error);
  const online =
    context.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  if (!online) return '当前处于离线状态，无法读取思源数据。';
  if (error instanceof Error && error.name === 'AbortError') return '已取消';
  if (/Failed to fetch|NetworkError|Load failed/i.test(message))
    return '无法连接思源接口，请确认思源正在运行。';
  if (/SiYuan HTTP 401|SiYuan HTTP 403/.test(message))
    return '思源接口拒绝访问，请检查工作空间权限。';
  if (/SiYuan HTTP|SiYuan API error/.test(message)) return `思源接口暂时不可用：${message}`;
  if (context.phase === 'collect') return `笔记采集失败：${message}`;
  return `地图生成失败：${message}`;
}
