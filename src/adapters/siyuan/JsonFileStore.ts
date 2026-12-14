import { beginTransport, failedTransportOutcome, siyuanEndpoint } from '../TransportObserver.js';

/** Low-level SiYuan file transport. Repositories own the document schema. */
export interface FileResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text?(): Promise<string>;
}
export type FileFetcher = (path: string, options: RequestInit) => Promise<FileResponse>;
export interface JsonDocument {
  value: unknown;
  text: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function propertyText(value: unknown, key: 'name' | 'message'): string {
  if (typeof value !== 'object' || value === null) return '';
  const text = Reflect.get(value, key);
  return typeof text === 'string' ? text : '';
}
export class JsonDocumentSyntaxError extends SyntaxError {
  constructor(readonly sourceText?: string) {
    super('文件 JSON 格式不正确，已停止读取以保护已有记录');
    this.name = 'JsonDocumentSyntaxError';
  }
}
export class JsonFileStore {
  readonly path: string;
  constructor(
    name: string,
    readonly filename: string,
    public fetcher: FileFetcher = (input, init) => fetch(input, init),
    folder = '',
  ) {
    if (!/^[a-z0-9-]+$/i.test(name)) throw new Error('插件存储名称不正确');
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(filename)) throw new Error('插件存储文件名不正确');
    if (folder && !/^[a-z0-9-]+$/i.test(folder)) throw new Error('插件存储目录不正确');
    this.path = '/data/storage/petal/' + name + '/' + (folder ? folder + '/' : '') + filename;
  }
  async readDocument(): Promise<JsonDocument | null> {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'file.read',
      endpoint: siyuanEndpoint('/api/file/getFile'),
      method: 'POST',
      timeoutMs: 15000,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const response = await this.fetcher('/api/file/getFile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: this.path }),
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      if (response.status === 202) {
        finish('ok', { status });
        return null;
      }
      if (!response.ok)
        throw new Error('进度读取失败（HTTP ' + response.status + '），未初始化新进度');
      let value: unknown;
      let text: string | undefined;
      try {
        if (response.text) {
          text = await response.text();
          value = JSON.parse(text);
        } else {
          value = await response.json();
          text = JSON.stringify(value);
        }
      } catch (error) {
        const name = propertyText(error, 'name');
        if (error instanceof SyntaxError || name === 'SyntaxError')
          throw new JsonDocumentSyntaxError(text);
        throw error;
      }
      if (record(value) && typeof value.code === 'number') {
        code = value.code;
        throw new Error(
          typeof value.msg === 'string' ? value.msg : '进度读取失败（' + value.code + '）',
        );
      }
      finish('ok', { status });
      return { value, text: text ?? JSON.stringify(value) };
    } catch (error) {
      finish(failedTransportOutcome(error, status, code), {
        ...(status !== undefined && { status }),
        ...(code !== undefined && { code }),
      });
      throw error;
    }
  }
  async read(): Promise<unknown | null> {
    const document = await this.readDocument();
    if (document?.value === null) throw new Error('文件内容不正确，已停止读取以保护已有记录');
    return document?.value ?? null;
  }
  async write(value: unknown): Promise<void> {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'file.write',
      endpoint: siyuanEndpoint('/api/file/putFile'),
      method: 'POST',
      timeoutMs: 15000,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const form = new FormData();
      form.append('path', this.path);
      form.append('isDir', 'false');
      form.append(
        'file',
        new Blob([JSON.stringify(value)], { type: 'application/json' }),
        this.filename,
      );
      const response = await this.fetcher('/api/file/putFile', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result: unknown = await response.json();
      if (!record(result) || result.code !== 0) {
        if (record(result) && typeof result.code === 'number') code = result.code;
        throw new Error(
          record(result) && typeof result.msg === 'string' ? result.msg : '文件写入失败',
        );
      }
      code = result.code;
      finish('ok', { status, code });
    } catch (error) {
      finish(failedTransportOutcome(error, status, code), {
        ...(status !== undefined && { status }),
        ...(code !== undefined && { code }),
      });
      throw error;
    }
  }
}
