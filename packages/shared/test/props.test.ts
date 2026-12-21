import { describe, expect, it } from 'vitest';
import { isBlocked, tileAt, type CitadelMap, type Vec2 } from '../src/map.js';
import { PLAYER_RADIUS, TICK_SECONDS, stepMovement } from '../src/movement.js';
import { SPOT_STEP, canStand, findPath, reachableSpots, reachableTiles } from '../src/pathfinding.js';
import {
  BUILDING_DOORS,
  CAR_RADIUS,
  CITY_BUILDINGS,
  CITY_MAP,
  CITY_PROPS,
  CITY_SPAWNS,
  CITY_WALKABLE,
  COURIER_ROUTE,
  CROWD_ROUTE,
  DUMP_START,
  FERRY_TUNING,
  LOCKED_DOORS,
  MINT_ENTRANCE,
  PARKING,
  PROP_GIVE,
  PROP_KINDS,
  PropGrid,
  PropsFileSchema,
  TINY_ROUTE,
  VARNISH_ROUTE,
  VAULT_GATE,
  WATCH_ROUTE,
  carBlockedByMap,
  propBounds,
  propsFile,
  propsOf,
  shopTradeOf,
  touchesProp,
  type CityProp,
} from '../src/city/index.js';
import { BREAKWATER, LIGHTHOUSE_DOOR } from '../src/city/ransom.js';

const BARE: CitadelMap = { width: CITY_MAP.width, height: CITY_MAP.height, rows: CITY_MAP.rows };
const BODY = PLAYER_RADIUS - PROP_GIVE;
const open = (c: number, r: number): boolean => CITY_WALKABLE.includes(tileAt(CITY_MAP, c, r)) || tileAt(CITY_MAP, c, r) === 'L';
const middle = (p: CityProp): Vec2 => {
  const [x0, y0, x1, y1] = propBounds(p);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
};

function walk(map: CitadelMap, from: Vec2, dir: Vec2, seconds: number): Vec2[] {
  const trail = [from];
  let at = from;
  for (let t = 0; t < seconds; t += TICK_SECONDS) {
    at = stepMovement(at, dir, TICK_SECONDS, map);
    trail.push(at);
  }
  return trail;
}

const cafe = CITY_BUILDINGS.find((b) => b.kind === 'shop' && b.district === 'saltmarket' && shopTradeOf(b.seed) === 'cafe');
const frontOf = (box: { c0: number; c1: number; r1: number }, p: CityProp): boolean => {
  const [x0, y0, x1] = propBounds(p);
  return p.kind === 'building' && y0 >= box.r1 + 1 && y0 < box.r1 + 1.5 && x0 >= box.c0 && x1 <= box.c1 + 1;
};

describe('what stands in the city', () => {
  it('reads a well-formed file of footprints that all touch open ground', () => {
    expect(CITY_PROPS.length).toBeGreaterThan(200);
    expect(new Set(CITY_PROPS.map((p) => p.kind))).toEqual(new Set(['building', 'quay', 'pier', 'rocks']));
    for (const p of CITY_PROPS) {
      const [x0, y0, x1, y1] = propBounds(p);
      const tiles = [];
      for (let r = Math.floor(y0); r <= Math.floor(y1); r++) for (let c = Math.floor(x0); c <= Math.floor(x1); c++) tiles.push(open(c, r));
      expect(tiles.includes(true), JSON.stringify(p)).toBe(true);
    }
    expect(propsOf(PropsFileSchema.parse(propsFile(CITY_PROPS, 'again')))).toEqual(CITY_PROPS);
    expect(PROP_KINDS).not.toContain('flowerBed');
  });

  it('files every prop where a lookup finds it, and nothing where none stands', () => {
    const grid = CITY_MAP.solids as PropGrid;
    for (const p of CITY_PROPS) expect(grid.at(middle(p), 0.3), JSON.stringify(p)).toContain(p);
    expect(grid.blocks({ x: 61.5, y: 99.5 }, PLAYER_RADIUS)).toBe(false);
    const one = new PropGrid([{ kind: 'quay', shape: 'round', x: 5.5, y: 5.5, r: 0.2 }], 10, 10);
    expect(one.blocks({ x: 5.5, y: 5.5 + 0.2 + BODY - 0.01 }, PLAYER_RADIUS)).toBe(true);
    expect(one.blocks({ x: 5.5, y: 5.5 + 0.2 + BODY + 0.01 }, PLAYER_RADIUS)).toBe(false);
    expect(one.blocks({ x: 5.5, y: 5.6 }, PLAYER_RADIUS, { x: 5.5, y: 5.65 })).toBe(false);
    expect(one.near(0, 0, 4, 4)).toBe(false);
    expect(one.near(5, 5, 5, 5)).toBe(true);
    expect(touchesProp({ kind: 'quay', shape: 'box', x0: 1, y0: 1, x1: 2, y1: 1 }, { x: 1.5, y: 1.2 }, 0.25)).toBe(true);
  });

  it('stops a walker at a café table and its stools instead of letting them walk through', () => {
    if (cafe === undefined) throw new Error('no café in the Saltmarket');
    const things = CITY_PROPS.filter((p) => frontOf(cafe.box, p));
    const table = things.find((p) => p.shape === 'round' && p.r > 0.1);
    if (table?.shape !== 'round') throw new Error('no café table');
    const start = { x: table.x - 1.5, y: cafe.box.r1 + 1.5 };
    const bare = walk(BARE, start, { x: 1, y: 0 }, 1.5);
    expect(bare.some((p) => touchesProp(table, p, BODY))).toBe(true);
    const trail = walk(CITY_MAP, start, { x: 1, y: 0 }, 1.5);
    for (const p of trail) for (const t of things) expect(touchesProp(t, p, BODY), JSON.stringify([p, t])).toBe(false);
    expect(Math.max(...trail.map((p) => p.x))).toBeGreaterThan(start.x + 0.8);
  });

  it('stops a walker at porch posts and planters', () => {
    const posts = CITY_PROPS.filter((p) => p.kind === 'building' && p.shape === 'round' && p.r < 0.05);
    const planters = CITY_PROPS.filter((p) => p.kind === 'building' && p.shape === 'box' && Math.max(p.x1 - p.x0, p.y1 - p.y0) > 0.45 && Math.min(p.x1 - p.x0, p.y1 - p.y0) > 0.15);
    expect(posts.length).toBeGreaterThan(4);
    expect(planters.length).toBeGreaterThan(20);
    const stopsAt = (target: CityProp): boolean => {
      const at = middle(target);
      for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
        const from = { x: at.x - d.x, y: at.y - d.y };
        if (!canStand(CITY_MAP, from) || !walk(BARE, from, d, 1.2).some((p) => touchesProp(target, p, BODY))) continue;
        for (const p of walk(CITY_MAP, from, d, 1.2)) expect(touchesProp(target, p, BODY), JSON.stringify([target, p])).toBe(false);
        return true;
      }
      return false;
    };
    expect(posts.filter(stopsAt).length).toBeGreaterThan(4);
    expect(planters.filter(stopsAt).length).toBeGreaterThan(20);
  });

  it('keeps walkers off the quay bollards', () => {
    for (const kind of ['quay'] as const) {
      const one = CITY_PROPS.find((p) => p.kind === kind && !isBlocked(BARE, middle(p), PLAYER_RADIUS));
      if (one === undefined) throw new Error(kind);
      const at = middle(one);
      const dirs = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
      const dir = dirs.find((d) => canStand(CITY_MAP, { x: at.x - d.x * 1.2, y: at.y - d.y * 1.2 }));
      if (dir === undefined) throw new Error(`no way up to ${kind}`);
      const trail = walk(CITY_MAP, { x: at.x - dir.x * 1.2, y: at.y - dir.y * 1.2 }, dir, 1);
      for (const p of trail) expect(touchesProp(one, p, BODY)).toBe(false);
    }
  });

  it('walks exactly as before where nothing is drawn', () => {
    const roads = [{ from: { x: 31, y: 20 }, dir: { x: 0, y: 1 } }, { from: { x: 40, y: 47 }, dir: { x: 1, y: 0 } }, { from: { x: 87, y: 100 }, dir: { x: 0, y: -1 } }];
    for (const { from, dir } of roads) expect(walk(CITY_MAP, from, dir, 3)).toEqual(walk(BARE, from, dir, 3));
  });

  it('never holds someone put down on top of a prop: they can always walk off it', () => {
    for (const p of CITY_PROPS) {
      const at = middle(p);
      if (isBlocked(BARE, at, PLAYER_RADIUS)) continue;
      const away = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }].some((d) => {
        const end = walk(CITY_MAP, at, d, 0.5).at(-1) ?? at;
        return Math.hypot(end.x - at.x, end.y - at.y) > 0.5;
      });
      expect(away, JSON.stringify(p)).toBe(true);
    }
  });

  it('still lets a walker reach every door, the vault gate, the ferry, the spawns and the story spots', () => {
    const [spawn] = CITY_SPAWNS;
    if (spawn === undefined) throw new Error('no spawn');
    const { at, arrive } = FERRY_TUNING.stops.city;
    const spots: Vec2[] = [...CITY_SPAWNS, ...BUILDING_DOORS.map((d) => d.at), ...LOCKED_DOORS.map((d) => d.at), VAULT_GATE, MINT_ENTRANCE, at, arrive, DUMP_START, BREAKWATER, LIGHTHOUSE_DOOR];
    for (const spot of spots) {
      expect(canStand(CITY_MAP, spot), JSON.stringify(spot)).toBe(canStand(BARE, spot));
      if (canStand(BARE, spot)) expect(findPath(CITY_MAP, spawn, spot).ok, JSON.stringify(spot)).toBe(true);
    }
  });

  it('seals nothing off and walls nobody in: every spot reachable before and still free to stand on is reachable still', () => {
    const [spawn] = CITY_SPAWNS;
    if (spawn === undefined) throw new Error('no spawn');
    const before = reachableSpots(BARE, spawn);
    const after = reachableSpots(CITY_MAP, spawn);
    const n = Math.round(CITY_MAP.width / SPOT_STEP);
    const lost: string[] = [];
    for (let i = 0; i < before.length; i++) {
      const spot = { x: (i % n) * SPOT_STEP, y: Math.floor(i / n) * SPOT_STEP };
      if (before[i] === 1 && after[i] !== 1 && canStand(CITY_MAP, spot)) lost.push(JSON.stringify(spot));
    }
    expect(lost).toEqual([]);
    const count = (a: Uint8Array): number => a.reduce((sum, v) => sum + (v === 1 ? 1 : 0), 0);
    expect(count(after)).toBeGreaterThan(count(before) * 0.97);
  });

  it('keeps the routes story folk walk clear of everything standing in the city', () => {
    const grid = CITY_MAP.solids as PropGrid;
    for (const route of [CROWD_ROUTE, VARNISH_ROUTE, TINY_ROUTE, COURIER_ROUTE, WATCH_ROUTE]) {
      for (let i = 1; i < route.length; i++) {
        const [a, b] = [route[i - 1], route[i]];
        if (a === undefined || b === undefined) continue;
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05);
        for (let s = 0; s <= steps; s++) {
          const p = { x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps };
          expect(grid.at(p, PLAYER_RADIUS), JSON.stringify(p)).toEqual([]);
        }
      }
    }
  });

  it('leaves the tile paths bots and story folk take open everywhere but a few narrow places', () => {
    const [spawn] = CITY_SPAWNS;
    if (spawn === undefined) throw new Error('no spawn');
    const before = reachableTiles(BARE, spawn);
    const after = reachableTiles(CITY_MAP, spawn);
    const lost = before.reduce((n, v, i) => n + (v === 1 && after[i] !== 1 && canStand(CITY_MAP, { x: (i % CITY_MAP.width) + 0.5, y: Math.floor(i / CITY_MAP.width) + 0.5 }) ? 1 : 0), 0);
    expect(lost).toBeLessThanOrEqual(2);
  });

  it('keeps cars off them too, but every parking spot stays clear', () => {
    const solid = CITY_PROPS.find((p) => !isBlocked(BARE, middle(p), CAR_RADIUS));
    if (solid === undefined) throw new Error('no prop on open ground');
    expect(carBlockedByMap(middle(solid))).toBe(true);
    for (const p of PARKING) expect(carBlockedByMap(p)).toBe(false);
  });

  it('answers a collision test in well under a microsecond on average', () => {
    const grid = CITY_MAP.solids as PropGrid;
    const probes = Array.from({ length: 20_000 }, (_, i) => ({ x: 2 + ((i * 7.31) % 124), y: 2 + ((i * 3.17) % 124) }));
    let hits = 0;
    const t0 = performance.now();
    for (let k = 0; k < 10; k++) for (const p of probes) if (grid.blocks(p, PLAYER_RADIUS)) hits++;
    const each = ((performance.now() - t0) * 1000) / (probes.length * 10);
    expect(hits).toBeGreaterThan(0);
    expect(each).toBeLessThan(1);
  });
});
