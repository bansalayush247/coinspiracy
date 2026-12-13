import { describe, expect, it } from 'vitest';
import {
  AERIAL,
  AERIAL_REACH,
  CITY_BUILDINGS,
  CITY_MAP,
  CITY_SPAWNS,
  DOCK_CAFE,
  DIG_REACH,
  GATE_SPOT,
  HEAPS,
  PATROL,
  SALVAGE_SHOP,
  SCRAP,
  SCRAP_KINDS,
  TIP_GROUND,
  TIP_PARTS,
  buildingName,
  districtAt,
  doorBySeed,
  shopTradeOf,
  tipPartAt,
  type Scrap,
} from '../src/city/index.js';
import { tileAt } from '../src/map.js';
import { canStand, findPath, isClearSegment } from '../src/pathfinding.js';

const tiles = ({ box }: Pick<Scrap, 'box'>): [number, number][] => {
  const out: [number, number][] = [];
  for (let r = box.r0; r <= box.r1; r++) for (let c = box.c0; c <= box.c1; c++) out.push([c, r]);
  return out;
};

describe('Gullmoor', () => {
  it('lays its four blocks out inside the district without overlaps', () => {
    const owner = new Map<string, string>();
    for (const part of TIP_PARTS) {
      for (const [c, r] of tiles({ box: TIP_GROUND[part] })) {
        expect(owner.has(`${String(c)},${String(r)}`), `${part} ${String(c)},${String(r)}`).toBe(false);
        owner.set(`${String(c)},${String(r)}`, part);
        expect(tipPartAt(c, r)).toBe(part);
        expect(districtAt({ x: c + 0.5, y: r + 0.5 })?.id).toBe('gullmoor');
      }
    }
    expect(tipPartAt(30, 14)).toBeNull();
    expect(tipPartAt(60, 60)).toBeNull();
  });

  it('makes every piece of big scrap solid on its own tiles of the moor or the yard, and nothing else there', () => {
    const owner = new Set<string>();
    expect(new Set(SCRAP.map((s) => s.kind))).toEqual(new Set(SCRAP_KINDS));
    for (const s of SCRAP) {
      for (const [c, r] of tiles(s)) {
        expect(tileAt(CITY_MAP, c, r), `${s.kind} ${String(c)},${String(r)}`).toBe('S');
        expect(['moor', 'yard']).toContain(tipPartAt(c, r));
        expect(owner.has(`${String(c)},${String(r)}`)).toBe(false);
        owner.add(`${String(c)},${String(r)}`);
      }
    }
    const solid = CITY_MAP.rows.flatMap((row, r) => Array.from(row, (t, c) => ({ t, c, r }))).filter(({ t, c, r }) => t === 'S' && districtAt({ x: c + 0.5, y: r + 0.5 })?.id === 'gullmoor');
    expect(solid.length).toBe(owner.size);
  });

  it('opens the salvage shop onto the yard, on foot from the seafront', () => {
    const shop = CITY_BUILDINGS.find((b) => b.seed === SALVAGE_SHOP.seed);
    const door = doorBySeed(SALVAGE_SHOP.seed);
    const start = CITY_SPAWNS[0];
    if (door === null || start === undefined) throw new Error('no salvage shop door');
    expect(shop?.kind).toBe('shop');
    expect(shopTradeOf(SALVAGE_SHOP.seed)).toBe('tailor');
    expect(buildingName(SALVAGE_SHOP.seed)).toBe('Gullmoor Salvage');
    expect(tipPartAt(Math.floor(door.at.x), Math.floor(door.at.y))).toBe('yard');
    expect(findPath(CITY_MAP, start, door.at).ok).toBe(true);
  });

  it('adds the shop without renumbering any other building', () => {
    const added: readonly number[] = [SALVAGE_SHOP.seed, DOCK_CAFE.seed];
    const others = CITY_BUILDINGS.filter((b) => !added.includes(b.seed)).map((b) => b.seed);
    expect(others).toEqual(others.map((_, i) => i + 1));
    expect(Math.max(...others)).toBeLessThan(SALVAGE_SHOP.seed);
  });

  it('keeps the story ground: every heap can be dug, the patrol lanes are open and the aerial stands by its spot', () => {
    for (const h of HEAPS) {
      const [c, r] = h.tile;
      expect(tileAt(CITY_MAP, c, r), h.label).toBe('M');
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc = 0, dr = 0]) => ({ x: c + 0.5 + dc, y: r + 0.5 + dr }));
      expect(beside.some((p) => canStand(CITY_MAP, p) && Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= DIG_REACH && findPath(CITY_MAP, GATE_SPOT, p).ok), h.label).toBe(true);
    }
    PATROL.forEach((p, i) => {
      expect(isClearSegment(CITY_MAP, p, PATROL[(i + 1) % PATROL.length] ?? p)).toBe(true);
    });
    const mast = SCRAP.find((s) => s.kind === 'aerial');
    if (mast === undefined) throw new Error('no aerial');
    expect(canStand(CITY_MAP, AERIAL)).toBe(true);
    expect(Math.hypot(mast.box.c0 + 0.5 - AERIAL.x, mast.box.r0 + 0.5 - AERIAL.y)).toBeLessThanOrEqual(AERIAL_REACH);
  });
});
