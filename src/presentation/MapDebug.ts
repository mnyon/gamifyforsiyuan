const entries: string[] = [];
const MAX_ENTRIES = 200;

function render(value: unknown): string {
  if (value === undefined) return '';
  try {
    return ' ' + JSON.stringify(value);
  } catch {
    return ' ' + String(value);
  }
}

/** Local-only diagnostic log for map interaction debugging. */
export function mapDebug(message: string, detail?: unknown): void {
  const line = '[gamify-map] ' + message + render(detail);
  entries.push(line);
  if (entries.length > MAX_ENTRIES) entries.shift();
  console.debug(line);
  (globalThis as { __gamifyMapLog?: string[] }).__gamifyMapLog = entries;
}
