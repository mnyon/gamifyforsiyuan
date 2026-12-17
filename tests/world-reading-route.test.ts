import test from 'node:test';
import assert from 'node:assert/strict';
import { planReadingRoute } from '../src/features/world/application/semantics/PlanReadingRoute.js';

const places = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
const link = (sourceId: string, targetId: string, count = 1, directCount = 0) => ({
  sourceId,
  targetId,
  count,
  directCount,
});

test('reading routes follow outbound references without revisiting a page or exceeding four stops', () => {
  const references = [
    link('A', 'A', 100),
    link('A', 'B', 20),
    link('B', 'A'),
    link('A', 'C'),
    link('C', 'D'),
    link('D', 'E'),
    link('E', 'F'),
    link('G', 'A', 31),
  ];
  assert.deepEqual(planReadingRoute('A', places, references), ['A', 'C', 'D', 'E']);
  assert.deepEqual(planReadingRoute('F', places, references), []);
  assert.deepEqual(planReadingRoute('B', new Set(['B', 'D']), references), []);
  assert.deepEqual(planReadingRoute('missing', places, references), []);
});

test('equally long routes prefer direct references, then count and stable page identity', () => {
  const references = [
    link('A', 'B', 30, 0),
    link('A', 'C', 2, 1),
    link('A', 'G', 3, 1),
    link('A', 'D', 3, 1),
  ];
  assert.deepEqual(planReadingRoute('A', places, references), ['A', 'D']);
  assert.deepEqual(planReadingRoute('A', places, [...references].reverse()), ['A', 'D']);
});
