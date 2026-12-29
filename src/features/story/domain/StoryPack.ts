/** Shared, strictly declarative interchange format. No executable fields or file references. */
export const themes = {
  threads: '跨本引用增加',
  press: '笔记跨越不同年份',
  margin: '收录笔记增加',
} as const;
export type Theme = keyof typeof themes;
export interface Beat {
  theme: Theme;
  action: string;
  words: string;
}
export interface StoryPack {
  kind: 'vast-soul';
  version: 1;
  name: string;
  beats: Beat[];
}
export interface PackRecord {
  enabled: boolean;
  pack: StoryPack;
}
export const packLimit = 512 * 1024;

export function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
function validText(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    !!value.trim() &&
    value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  );
}
export function parsePack(value: unknown): StoryPack {
  if (
    !exact(value, ['kind', 'version', 'name', 'beats']) ||
    value.kind !== 'vast-soul' ||
    value.version !== 1
  )
    throw new Error('内容包版本或格式不兼容。');
  if (!validText(value.name, 48)) throw new Error('请填写作品名，最多 48 字。');
  if (!Array.isArray(value.beats) || !value.beats.length || value.beats.length > 96)
    throw new Error('请选择 1 至 96 个时刻。');
  const beats = value.beats.map((item, i) => {
    if (
      !exact(item, ['theme', 'action', 'words']) ||
      typeof item.theme !== 'string' ||
      !Object.hasOwn(themes, item.theme) ||
      !validText(item.action, 120) ||
      !validText(item.words, 280)
    )
      throw new Error('第 ' + (i + 1) + ' 个时刻需要场景条件、动作和台词。');
    return { theme: item.theme as Theme, action: item.action.trim(), words: item.words.trim() };
  });
  return { kind: 'vast-soul', version: 1, name: value.name.trim(), beats };
}
export function parseShelf(value: unknown): PackRecord[] {
  if (!Array.isArray(value) || value.length > 24) throw new Error('最多同时收录 24 个内容包。');
  const names = new Set<string>();
  return value.map((record) => {
    if (!exact(record, ['enabled', 'pack']) || typeof record.enabled !== 'boolean')
      throw new Error('本机内容格式不兼容。');
    const pack = parsePack(record.pack);
    if (names.has(pack.name)) throw new Error('已有同名内容包，请先改名或移除旧包。');
    names.add(pack.name);
    return { enabled: record.enabled, pack };
  });
}
