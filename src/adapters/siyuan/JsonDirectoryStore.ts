import type { FileFetcher } from './JsonFileStore.js';
import { beginTransport, failedTransportOutcome, siyuanEndpoint } from '../TransportObserver.js';

export interface DirectoryEntry {
  name: string;
  isDir: boolean;
  isSymlink: boolean;
  updated: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function entry(value: unknown): DirectoryEntry {
  if (
    !record(value) ||
    typeof value.name !== 'string' ||
    !value.name ||
    typeof value.isDir !== 'boolean' ||
    typeof value.isSymlink !== 'boolean' ||
    typeof value.updated !== 'number'
  )
    throw new Error('目录项格式不正确');
  return {
    name: value.name,
    isDir: value.isDir,
    isSymlink: value.isSymlink,
    updated: value.updated,
  };
}

/** Read-only directory listing used by low-frequency, conflict-free ledgers. */
export class JsonDirectoryStore {
  readonly path: string;
  constructor(
    name: string,
    folder: string,
    public fetcher: FileFetcher = (input, init) => fetch(input, init),
  ) {
    if (!/^[a-z0-9-]+$/i.test(name)) throw new Error('插件存储名称不正确');
    if (!/^[a-z0-9-]+$/i.test(folder)) throw new Error('插件存储目录不正确');
    this.path = '/data/storage/petal/' + name + '/' + folder;
  }
  async list(): Promise<DirectoryEntry[]> {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'dir.list',
      endpoint: siyuanEndpoint('/api/file/readDir'),
      method: 'POST',
      timeoutMs: 15000,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const response = await this.fetcher('/api/file/readDir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: this.path }),
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      if (response.status === 202 || response.status === 404) {
        finish('ok', { status });
        return [];
      }
      if (!response.ok) throw new Error('活动目录读取失败（HTTP ' + response.status + '）');
      const value: unknown = await response.json();
      if (record(value) && typeof value.code === 'number') {
        code = value.code;
        if (value.code !== 0)
          throw new Error(
            typeof value.msg === 'string' ? value.msg : '活动目录读取失败（' + value.code + '）',
          );
        if (!Array.isArray(value.data)) throw new Error('活动目录格式不正确');
        finish('ok', { status, code });
        return value.data.map(entry);
      }
      if (!Array.isArray(value)) throw new Error('活动目录格式不正确');
      finish('ok', { status });
      return value.map(entry);
    } catch (error) {
      finish(failedTransportOutcome(error, status, code), {
        ...(status !== undefined && { status }),
        ...(code !== undefined && { code }),
      });
      throw error;
    }
  }
  async ensure(): Promise<void> {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'dir.ensure',
      endpoint: siyuanEndpoint('/api/file/putFile'),
      method: 'POST',
      timeoutMs: 15000,
    });
    let status: number | undefined;
    let code: number | undefined;
    try {
      const form = new FormData();
      form.append('path', this.path);
      form.append('isDir', 'true');
      const response = await this.fetcher('/api/file/putFile', {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(15000),
      });
      status = response.status;
      if (!response.ok) throw new Error('活动目录创建失败（HTTP ' + response.status + '）');
      const value: unknown = await response.json();
      if (record(value) && typeof value.code === 'number') code = value.code;
      if (!record(value) || value.code !== 0)
        throw new Error(
          record(value) && typeof value.msg === 'string' ? value.msg : '活动目录创建失败',
        );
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
