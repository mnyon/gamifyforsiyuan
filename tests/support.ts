/** Fixture transport deliberately permits malformed payloads: production decoders validate them. */
export interface StubResponse {
  ok?: boolean;
  status?: number;
  json?(): Promise<unknown>;
  text?(): Promise<string>;
  headers?: { get(name: string): string | null };
}
export interface RequestOptions extends RequestInit {
  body: string | FormData;
  headers: Record<string, string>;
}
export function stubFetch(
  handler: (url: string, options: RequestOptions) => Promise<StubResponse>,
): typeof fetch {
  return (async (input, init) => {
    const result = await handler(String(input), {
      body: '',
      headers: {},
      ...init,
    } as RequestOptions);
    const status = result.status ?? (result.ok === false ? 500 : 200);
    const response = new Response(null, { status });
    if (result.json) response.json = result.json;
    if (result.text) response.text = result.text;
    else if (result.json) response.text = async () => JSON.stringify(await result.json!());
    if (result.headers)
      response.headers.set('Retry-After', result.headers.get('Retry-After') || '');
    return response;
  }) as typeof fetch;
}
/** Runtime-invalid data is intentional in boundary tests, never in production sources. */
export function invalidFixture<T>(value: unknown): T {
  return value as T;
}
export interface MemoryPut {
  path: string;
  directory: boolean;
  text?: string;
}

export interface MemorySiYuan {
  files: Map<string, string>;
  directories: Set<string>;
  writes: MemoryPut[];
  fetcher: typeof fetch;
  setRaw(path: string, text: string): void;
  setJson(path: string, value: unknown): void;
}

/** Small in-memory SiYuan file API used by persistence tests. */
export function memorySiYuan(): MemorySiYuan {
  const files = new Map<string, string>();
  const directories = new Set<string>();
  const writes: MemoryPut[] = [];
  const parent = (path: string) => path.slice(0, path.lastIndexOf('/'));
  const rememberParent = (path: string) => {
    const folder = parent(path);
    if (folder) directories.add(folder);
  };
  const setRaw = (path: string, text: string) => {
    files.set(path, text);
    rememberParent(path);
  };
  const setJson = (path: string, value: unknown) => setRaw(path, JSON.stringify(value));
  const listing = (path: string) => {
    const rows = new Map<
      string,
      { name: string; isDir: boolean; isSymlink: boolean; updated: number }
    >();
    const prefix = path + '/';
    for (const file of files.keys()) {
      if (!file.startsWith(prefix)) continue;
      const name = file.slice(prefix.length);
      if (!name || name.includes('/')) continue;
      rows.set(name, { name, isDir: false, isSymlink: false, updated: 0 });
    }
    for (const folder of directories) {
      if (!folder.startsWith(prefix)) continue;
      const name = folder.slice(prefix.length);
      if (!name || name.includes('/')) continue;
      rows.set(name, { name, isDir: true, isSymlink: false, updated: 0 });
    }
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  };

  const fetcher = stubFetch(async (url, options) => {
    if (url === '/api/file/readDir') {
      const path = JSON.parse(String(options.body)).path as string;
      return directories.has(path)
        ? { ok: true, status: 200, json: async () => listing(path) }
        : { status: 202 };
    }
    if (url === '/api/file/getFile') {
      const path = JSON.parse(String(options.body)).path as string;
      const text = files.get(path);
      return text === undefined
        ? { status: 202 }
        : {
            ok: true,
            status: 200,
            json: async () => JSON.parse(text),
            text: async () => text,
          };
    }
    if (url === '/api/file/putFile') {
      const form = options.body as FormData;
      const path = String(form.get('path'));
      if (form.get('isDir') === 'true') {
        directories.add(path);
        writes.push({ path, directory: true });
        return { ok: true, status: 200, json: async () => ({ code: 0 }) };
      }
      const file = form.get('file');
      if (!(file instanceof Blob)) throw new Error('missing Blob');
      setRaw(path, await file.text());
      writes.push({ path, directory: false, text: files.get(path) });
      return { ok: true, status: 200, json: async () => ({ code: 0 }) };
    }
    return { ok: false, status: 404, json: async () => ({ code: 404 }) };
  });
  return { files, directories, writes, fetcher, setRaw, setJson };
}
