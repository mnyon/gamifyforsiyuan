import { elevationAt } from './terrain.js';
import { stableHash } from './stable-hash.js';
import type {
  City,
  Note,
  NotePlacement,
  Point,
  TerrainSurface,
  World,
  WorldInput,
} from './world.js';

export function generateCities(
  input: WorldInput,
  terrain: TerrainSurface,
): Pick<World, 'cities' | 'notes'> {
  const notes: NotePlacement[] = [];
  const books = new Map<string, Note[]>();
  for (const page of input.notes) {
    if (!books.has(page.book)) books.set(page.book, []);
    books.get(page.book)!.push(page);
  }
  const cities = new Map<string, City>();
  const cityRows = [...books.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );
  const land: Point[] = [];
  for (let i = 0; i < terrain.heights.length; i++) {
    if (!terrain.heights[i]) continue;
    land.push({
      x: ((i % terrain.size) + 0.5) * terrain.cellSize - terrain.extent / 2,
      z: (Math.floor(i / terrain.size) + 0.5) * terrain.cellSize - terrain.extent / 2,
    });
  }
  const centers: (Point & { radius: number })[] = [];
  cityRows.forEach(([box, pages], index) => {
    const phase = stableHash(box);
    const angle = index * 2.39996 + phase * 0.8;
    const spread = 30 + Math.sqrt(index / cityRows.length) * 104;
    const preferred = { x: Math.cos(angle) * spread, z: Math.sin(angle) * spread };
    const radius = 0.58 * Math.sqrt(pages.length);
    let center = preferred;
    let bestScore = Infinity;
    for (const point of land) {
      const distance = Math.hypot(point.x - preferred.x, point.z - preferred.z);
      if (distance >= bestScore) continue;
      let score = distance;
      for (const other of centers)
        score +=
          Math.max(
            0,
            radius + other.radius + 8 - Math.hypot(point.x - other.x, point.z - other.z),
          ) * 4;
      if (score < bestScore) {
        center = point;
        bestScore = score;
      }
    }
    centers.push({ ...center, radius });
    pages.sort((a, b) => a.id.localeCompare(b.id));
    cities.set(box, { book: box, notes: pages, name: input.bookNames.get(box), ...center });
    pages.forEach((page, pageIndex) => {
      const direction = pageIndex * 2.39996 + phase * Math.PI * 2;
      const offset = 0.58 * Math.sqrt(pageIndex);
      let x = center.x + Math.cos(direction) * offset;
      let z = center.z + Math.sin(direction) * offset;
      let ground = elevationAt(terrain, x, z);
      for (let attempt = 1; ground <= 0 && attempt <= 8; attempt++) {
        const rotation = direction + attempt * 2.39996;
        const reach = offset * (1 - attempt / 8);
        x = center.x + Math.cos(rotation) * reach;
        z = center.z + Math.sin(rotation) * reach;
        ground = elevationAt(terrain, x, z);
      }
      const marker = {
        x,
        z,
        y: ground,
        note: page,
        onLand: ground > 0,
      };
      notes.push(marker);
    });
  });
  return { cities: [...cities.values()], notes };
}
