/**
 * Compact pixel-art QA: reports enclosed transparent holes and stray dark
 * pixels inside face/avatar parts, and applies surgical glyph edits from a
 * small JSON list so repairs never need whole matrices in context.
 * Usage: npm run art:audit -- [--character id] [--all-parts] [--stray]
 *        npm run art:audit -- --fix --file <ts> --edits <json>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pixelCharacters } from '../src/features/story/application/PixelCharacters.js';
import { pixelGlyphRole, type PixelPalette } from '../src/features/story/domain/PixelCharacter.js';

interface Finding {
  character: string;
  part: string;
  x: number;
  y: number;
  kind: 'hole' | 'stray-dark';
  glyph: string;
  /** Most common opaque neighbour glyph; a blend-safe surgical fill candidate. */
  suggested?: string;
}

interface Edit {
  part: string;
  x: number;
  y: number;
  glyph: string;
}

function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function audit(stray: boolean, allParts: boolean, characterId?: string): Finding[] {
  const findings: Finding[] = [];
  for (const character of pixelCharacters) {
    if (characterId && character.id !== characterId) continue;
    for (const [part, rows] of Object.entries(character.parts)) {
      if (!allParts && !part.startsWith('face-') && part !== 'avatar') continue;
      const height = rows.length;
      const width = rows[0]?.length ?? 0;
      const fill = (x: number, y: number): string | undefined => {
        const glyph = rows[y]?.[x];
        if (!glyph || glyph === '.') return undefined;
        const role = pixelGlyphRole(glyph);
        return role ? character.palette[role] : undefined;
      };
      // Transparent components that never touch the part border are holes.
      const seen = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (rows[y]![x] !== '.' || seen[y * width + x]) continue;
          const stack = [[x, y]];
          const pixels: [number, number][] = [];
          let touchesBorder = false;
          seen[y * width + x] = 1;
          while (stack.length) {
            const [cx, cy] = stack.pop()!;
            pixels.push([cx, cy]);
            if (cx === 0 || cy === 0 || cx === width - 1 || cy === height - 1) touchesBorder = true;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                if (rows[ny]![nx] !== '.' || seen[ny * width + nx]) continue;
                seen[ny * width + nx] = 1;
                stack.push([nx, ny]);
              }
          }
          if (!touchesBorder)
            for (const [hx, hy] of pixels)
              findings.push({
                character: character.id,
                part,
                x: hx,
                y: hy,
                kind: 'hole',
                glyph: '.',
                suggested: suggestFill(rows, hx, hy, character.palette),
              });
        }
      }
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const neighbours: (string | undefined)[] = [];
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) if (dx || dy) neighbours.push(fill(x + dx, y + dy));
          const own = fill(x, y);
          if (!stray || !own) continue;
          const ownLum = luminance(own);
          if (
            ownLum < 100 &&
            neighbours.every((hex) => hex !== undefined && luminance(hex) > ownLum + 60)
          )
            findings.push({
              character: character.id,
              part,
              x,
              y,
              kind: 'stray-dark',
              glyph: rows[y]![x]!,
            });
        }
      }
    }
  }
  return findings;
}

function suggestFill(
  rows: readonly string[],
  x: number,
  y: number,
  palette: PixelPalette,
): string | undefined {
  const counts = new Map<string, number>();
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const glyph = rows[y + dy]?.[x + dx];
      if (!glyph || glyph === '.') continue;
      counts.set(glyph, (counts.get(glyph) ?? 0) + 1);
    }
  const lum = (glyph: string): number => {
    const role = pixelGlyphRole(glyph);
    const hex = role ? palette[role] : undefined;
    if (!hex) return -1;
    return (
      0.2126 * parseInt(hex.slice(1, 3), 16) +
      0.7152 * parseInt(hex.slice(3, 5), 16) +
      0.0722 * parseInt(hex.slice(5, 7), 16)
    );
  };
  return [...counts].sort((a, b) => b[1] - a[1] || lum(b[0]) - lum(a[0])).map(([g]) => g)[0];
}

export function applyFix(file: string, edits: readonly Edit[]): number {
  const source = fs.readFileSync(file, 'utf8');
  const matrixFiles = new Map<string, string[]>();
  const root = source.split('\n');
  // Resolve only explicitly imported parts of the production portrait.
  // Validate every edit before writing any changed file.
  for (const edit of edits) {
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(edit.part) ||
      !Number.isSafeInteger(edit.x) ||
      !Number.isSafeInteger(edit.y) ||
      edit.x < 0 ||
      edit.y < 0
    )
      throw new Error('无效的部件或像素坐标');
    const split =
      path.basename(file) === 'cafeRegularV2.ts' &&
      source.includes("from './cafeRegularV2/" + edit.part + ".js'");
    const target = split ? path.join(path.dirname(file), 'cafeRegularV2', edit.part + '.ts') : file;
    const lines =
      matrixFiles.get(target) ?? (split ? fs.readFileSync(target, 'utf8').split('\n') : root);
    matrixFiles.set(target, lines);
    const start = lines.findIndex(
      (line) => line.match(/^\s*['"]?([a-z0-9-]+)['"]?\s*:\s*\[/)?.[1] === edit.part,
    );
    if (start < 0) throw new Error('找不到部件 ' + edit.part);
    const end = lines.findIndex((line, i) => i > start && /^\s*\]/.test(line));
    if (end < 0 || start + 1 + edit.y >= end) throw new Error('像素行越界');
    const rowLine = start + 1 + edit.y;
    const row = lines[rowLine];
    const match = row?.match(/^(\s*')(.*)(',?)$/);
    if (!match) throw new Error(`部件 ${edit.part} 第 ${edit.y} 行不是矩阵行`);
    const glyphs = match[2]!;
    if (edit.x >= glyphs.length) throw new Error(`部件 ${edit.part} 第 ${edit.y} 行越界`);
    if (typeof edit.glyph !== 'string' || edit.glyph.length !== 1 || !pixelGlyphRole(edit.glyph))
      throw new Error(`未知字符 ${edit.glyph}`);
    lines[rowLine] =
      match[1]! + glyphs.slice(0, edit.x) + edit.glyph + glyphs.slice(edit.x + 1) + match[3]!;
  }
  for (const [target, lines] of matrixFiles) fs.writeFileSync(target, lines.join('\n'), 'utf8');
  return edits.length;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const argv = process.argv.slice(2);
  const value = (key: string): string | undefined => {
    const index = argv.indexOf(`--${key}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  if (argv.includes('--fix')) {
    const file = path.resolve(value('file') ?? '');
    const edits = JSON.parse(fs.readFileSync(path.resolve(value('edits') ?? ''), 'utf8')) as Edit[];
    console.log(JSON.stringify({ file: path.relative('.', file), applied: applyFix(file, edits) }));
  } else {
    const findings = audit(
      argv.includes('--stray'),
      argv.includes('--all-parts'),
      value('character'),
    );
    console.log(JSON.stringify({ count: findings.length, findings }));
  }
}
