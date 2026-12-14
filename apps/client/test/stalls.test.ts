import { CITY_BUILDINGS } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { drawMarketStall } from '../src/city/stallArt.js';
import { SEAT } from '../src/drive/look.js';
import { PERSON_SCALE } from '../src/drive/movers.js';
import { SolidPen, type Shape } from '../src/drive/solidPen.js';
import type { V3 } from '../src/drive/types.js';

const STALLS = CITY_BUILDINGS.filter((b) => b.kind === 'stall');
// Over the awning's posts, so that only the counter, the goods and what hangs over them are measured.
const POST_REACH = 0.14;

function corners(shape: Shape): readonly V3[] {
  if (shape.kind === 'rod') return [shape.a, shape.b];
  if (shape.kind === 'patch') return shape.pts;
  return shape.pts.map(([u, v]): V3 => [shape.at[0] + u, shape.at[1], shape.at[2] + v]);
}

const drawn = (b: (typeof STALLS)[number], people: number): readonly Shape[] => new SolidPen().draw((g) => { drawMarketStall(g, b.box, b.seed, people); }).shapes;

describe.each(STALLS.map((b) => [b.seed, b] as const))('market stall %i', (_, b) => {
  const inside = ([x, y]: V3): boolean => x > b.box.c0 + POST_REACH && x < b.box.c1 + 1 - POST_REACH && y > b.box.r0 + POST_REACH && y < b.box.r1 + 1 - POST_REACH;
  const heights = (people: number): { readonly low: number; readonly high: number }[] => drawn(b, people)
    .map(corners)
    .filter((pts) => pts.some(inside))
    .map((pts) => ({ low: Math.min(...pts.map((p) => p[2])), high: Math.max(...pts.map((p) => p[2])) }));

  it('can be looked over from the driver’s seat, under its awning', () => {
    for (const { low, high } of heights(PERSON_SCALE)) expect(high < SEAT.up || low > SEAT.up + 0.5).toBe(true);
  });

  it('stands waist-high to a guardian on the map', () => {
    const counter = Math.max(...heights(1).filter(({ low }) => low < 0.1).map(({ high }) => high));
    expect(counter).toBeGreaterThan(0.5);
    expect(counter).toBeLessThan(0.8);
  });

  it('keeps to its own ground', () => {
    for (const p of drawn(b, 1).flatMap(corners)) {
      expect(p[0]).toBeGreaterThan(b.box.c0 - 0.3);
      expect(p[0]).toBeLessThan(b.box.c1 + 1.3);
      expect(p[1]).toBeGreaterThan(b.box.r0 - 0.3);
      expect(p[1]).toBeLessThan(b.box.r1 + 1.3);
    }
  });
});

describe('the market', () => {
  it('sells something else at every stall', () => {
    const colours = STALLS.map((b) => [...new Set(drawn(b, 1).map((s) => s.color))].sort((p, q) => p - q).join());
    expect(new Set(colours).size).toBe(STALLS.length);
  });

  it('lays a stall out the same way every time', () => {
    const [first] = STALLS;
    if (first === undefined) throw new Error('no stalls');
    expect(drawn(first, 1)).toEqual(drawn(first, 1));
  });
});
