export interface CafeAiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export function emptyCafeAiConfig(): CafeAiConfig {
  return { baseUrl: '', model: '', apiKey: '' };
}

export function normalizeCafeAiConfig(config: CafeAiConfig): CafeAiConfig {
  return {
    baseUrl: config.baseUrl.trim(),
    model: config.model.trim(),
    apiKey: config.apiKey.trim(),
  };
}

export function cafeAiConfigIssue(config: CafeAiConfig): string | undefined {
  const value = normalizeCafeAiConfig(config);
  if (!value.baseUrl) return '请填写 Base URL。';
  try {
    const url = new URL(value.baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      return 'Base URL 需要以 http:// 或 https:// 开头。';
    if (url.username || url.password) return 'Base URL 不能包含用户名或密码。';
  } catch {
    return 'Base URL 格式不正确。';
  }
  if (!value.model) return '请填写模型名称。';
  if (!value.apiKey) return '请填写 API Key。';
  return undefined;
}

export function cafeChatCompletionsUrl(baseUrl: string): string {
  const url = new URL(normalizeCafeAiConfig({ baseUrl, model: '', apiKey: '' }).baseUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported scheme');
  if (url.username || url.password) throw new Error('credentials in url');
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = /\/chat\/completions$/i.test(path) ? path : path + '/chat/completions';
  url.hash = '';
  return url.toString();
}
