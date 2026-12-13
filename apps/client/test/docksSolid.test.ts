import { describe, expect, it } from 'vitest';
import { CITY_BUILDINGS, CITY_MAP, JETTIES, MOLES, SEA_WALL } from '@byzantine-council/shared/city';
import type { Box } from '@byzantine-council/shared';
import { wallsOf, type Plan } from '../src/city/shedKit.js';
import { letters } from '../src/city/strokeFont.js';
import { drawDockWarehouse } from '../src/city/warehouseArt.js';
import { SolidPen, type Patch, type Shape } from '../src/drive/solidPen.js';
import { isMole, isRoadBridge, isWet } from '../src/drive/groundLevels.js';
import type { V3 } from '../src/drive/types.js';
import { P } from '../src/game/isoShapes.js';

type G = Parameters<Parameters<SolidPen['draw']>[0]>[0];

const PLAN: Plan = { x0: 10, y0: 20, x1: 16, y1: 24 };
const PAINT = 0x3366cc;
const WAREHOUSES = CITY_BUILDINGS.filter((b) => b.kind === 'warehouse');

const patches = (shapes: readonly Shape[]): Patch[] => shapes.filter((s): s is Patch => s.kind === 'patch');
const middle = (pts: readonly V3[]): V3 => [0, 1, 2].map((k) => pts.reduce((sum, p) => sum + (p[k] ?? 0), 0) / pts.length) as unknown as V3;
const drawn = (art: (g: G) => void): Shape[] => new SolidPen().draw(art).shapes;
const tilesOf = ({ c0, r0, c1, r1 }: Box): [number, number][] => Array.from({ length: (c1 - c0 + 1) * (r1 - r0 + 1) }, (_, i) => [c0 + (i % (c1 - c0 + 1)), r0 + Math.floor(i / (c1 - c0 + 1))]);

// Where the first and the last letter of a word lie, by the middle of their strokes.
function ends(shapes: readonly Shape[], strokes: number): readonly [V3, V3] {
  const spots = patches(shapes).map((p) => middle(p.pts));
  return [middle(spots.slice(0, strokes)), middle(spots.slice(-strokes))];
}

describe('the docks in 3D', () => {
  it('paints whatever is put on a wall on the one opposite too', () => {
    const shapes = drawn((g) => {
      const { south, east } = wallsOf(g, PLAN);
      south.quad(11, 12, 10, 30, PAINT);
      east.quad(1, 2, 10, 30, PAINT);
    });
    const places = patches(shapes).map((p) => middle(p.pts).map((v) => Math.round(v * 10) / 10));
    expect(places.map(([x, y]) => [x, y])).toEqual([[11.5, 24], [11.5, 20], [16, 22.5], [10, 22.5]]);
  });

  it('writes words so that they read from left to right on all four walls', () => {
    const word = (side: 'south' | 'east'): readonly Shape[] => drawn((g) => { wallsOf(g, PLAN)[side].words('IL', side === 'south' ? 13 : 2, 20, 12, PAINT); });
    const [south, north] = [word('south').slice(0, 3), word('south').slice(3)];
    const [east, west] = [word('east').slice(0, 3), word('east').slice(3)];
    // Someone looking at a wall has its left end to their left: west on a south wall, south on an east one.
    const [southI, southL] = ends(south, 1);
    const [northI, northL] = ends(north, 1);
    const [eastI, eastL] = ends(east, 1);
    const [westI, westL] = ends(west, 1);
    expect(southI[0]).toBeLessThan(southL[0]);
    expect(northI[0]).toBeGreaterThan(northL[0]);
    expect(eastI[1]).toBeGreaterThan(eastL[1]);
    expect(westI[1]).toBeLessThan(westL[1]);
  });

  it('lays letters flat on their board instead of standing them out from it', () => {
    const shapes = drawn((g) => { letters(g, 'ICE', (u, v) => P(11 + u, 24, 10 + v * 12), 2, PAINT); });
    expect(shapes.every((s) => s.kind === 'patch')).toBe(true);
    for (const { pts } of patches(shapes)) for (const p of pts) expect(p[1]).toBeCloseTo(24, 6);
  });

  it('gives every warehouse four painted walls round a solid core', () => {
    expect(WAREHOUSES.length).toBeGreaterThan(5);
    for (const b of WAREHOUSES) {
      const [x0, y0, x1, y1] = [b.box.c0 + 0.05, b.box.r0 + 0.05, b.box.c1 + 0.95, b.box.r1 + 0.95];
      const pen = new SolidPen().draw((g) => { drawDockWarehouse(g, b, { x0, y0, x1, y1 }); });
      const paint = patches(pen.shapes).filter((p) => !p.body);
      const on = (axis: 0 | 1, at: number): number => paint.filter((p) => p.pts.every((q) => Math.abs(q[axis] - at) < 0.05)).length;
      const [south, north, east, west] = [on(1, y1), on(1, y0), on(0, x1), on(0, x0)];
      expect(pen.blocks[0]).toMatchObject({ x0, y0, x1, y1 });
      expect([south > 10, east > 10]).toEqual([true, true]);
      expect(north).toBeGreaterThan(south * 0.8);
      expect(west).toBeGreaterThan(east * 0.5);
    }
  });

  it('shows the light of a coloured lamp only after dark, and foam by day as well', () => {
    const [lamp, foam] = [(g: G): void => {
      const p = P(5, 5, 40);
      g.fillStyle(0x86c6a0, 0.2);
      g.fillCircle(p.x, p.y, 30);
    }, (g: G): void => {
      const p = P(5, 5);
      g.fillStyle(0xe9f6f4, 0.4);
      g.fillEllipse(p.x, p.y, 92, 44);
    }].map((art) => drawn(art)[0]);
    expect(lamp).toMatchObject({ kind: 'sticker', halo: true });
    expect(foam?.kind).toBe('patch');
  });

  it('tells the moles of stone from the jetties of timber and the bridges that carry a street', () => {
    for (const [c, r] of [...MOLES, SEA_WALL].flatMap(tilesOf)) expect(isMole(c, r) && !isRoadBridge(c, r)).toBe(true);
    for (const [c, r] of JETTIES.flatMap(tilesOf)) expect(isMole(c, r) || isRoadBridge(c, r)).toBe(false);
    const decks = tilesOf({ c0: 0, r0: 0, c1: CITY_MAP.width - 1, r1: CITY_MAP.height - 1 }).filter(([c, r]) => isRoadBridge(c, r));
    expect(decks.length).toBeGreaterThan(0);
    for (const [c, r] of decks) expect(isWet(c, r)).toBe(false);
  });
});
