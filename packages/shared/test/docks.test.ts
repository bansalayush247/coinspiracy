import { describe, expect, it } from 'vitest';
import {
  APRON,
  BERTH,
  BOATS,
  BREAKWATER,
  CITY_BUILDINGS,
  CITY_MAP,
  CITY_SPAWNS,
  CONTAINER_STACKS,
  COOP,
  COOP_YARD,
  DECKHAND_BACKS,
  DECKHAND_ROUTES,
  DOCK_CAFE,
  DOCK_GEAR,
  DOCK_GEAR_KINDS,
  DOCK_GROUND,
  DUMP_START,
  HARBOUR_OFFICE,
  JETTIES,
  LIGHTHOUSE_DOOR,
  LIGHT_ROCK,
  LOOKOUT_ROUTES,
  LOOSE_CARGO,
  LOOSE_KINDS,
  MOLES,
  MOORINGS,
  NONCE_SPOT,
  PARKING,
  SALVAGE_SHOP,
  SEA_WALL,
  SHIP_ROUTES,
  STUDIO_DOOR,
  TERMINAL,
  buildingName,
  carBlockedByMap,
  districtAt,
  dockDeckAt,
  doorBySeed,
  inCoop,
  inTerminal,
  onDocks,
  shopTradeOf,
} from '../src/city/index.js';
import { isWalkableTile, tileAt, type Box } from '../src/index.js';
import { canStand, findPath, isClearSegment } from '../src/pathfinding.js';

const tiles = ({ c0, r0, c1, r1 }: Box): [number, number][] => {
  const out: [number, number][] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r]);
  return out;
};
const key = ([c, r]: readonly [number, number]): string => `${String(c)},${String(r)}`;
const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const start = CITY_SPAWNS[0] ?? { x: 0, y: 0 };

describe('The Reef Docks', () => {
  it('stacks its containers and cargo on their own tiles of open ground, with a way round each', () => {
    const owner = new Set<string>();
    const solid: { readonly name: string; readonly box: Box; readonly tile: string }[] = [
      ...CONTAINER_STACKS.map(({ box }) => ({ name: 'stack', box, tile: 'C' })),
      ...LOOSE_CARGO.map(({ kind, c, r }) => ({ name: kind, box: { c0: c, r0: r, c1: c, r1: r }, tile: 'C' })),
      ...DOCK_GEAR.map(({ kind, box }) => ({ name: kind, box, tile: 'S' })),
    ];
    for (const { name, box, tile } of solid) {
      const own = tiles(box);
      for (const spot of own) {
        expect(at(...spot), `${name} ${key(spot)}`).toBe(tile);
        expect(owner.has(key(spot)), `${name} ${key(spot)}`).toBe(false);
        expect(inTerminal(...spot)).toBe(false);
        expect(districtAt({ x: spot[0] + 0.5, y: spot[1] + 0.5 })?.id).toBe('docks');
        owner.add(key(spot));
      }
      const beside = own.flatMap(([c, r]) => [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]] as const);
      expect(beside.some(([c, r]) => isWalkableTile(CITY_MAP, c, r)), `${name} ${key(own[0] ?? [0, 0])}`).toBe(true);
    }
    expect(new Set(DOCK_GEAR.map((g) => g.kind))).toEqual(new Set(DOCK_GEAR_KINDS));
    expect(new Set(LOOSE_CARGO.map((g) => g.kind))).toEqual(new Set(LOOSE_KINDS));
    const standing = tiles(DOCK_GROUND).filter((spot) => 'CS'.includes(at(...spot)) && !inTerminal(...spot));
    expect(standing.length).toBe(owner.size);
  });

  it('keeps everyone off the terminal and its apron, and floats the ship beside it', () => {
    for (const spot of [...tiles(TERMINAL), ...tiles(APRON)]) expect(isWalkableTile(CITY_MAP, ...spot), key(spot)).toBe(false);
    for (const spot of tiles(APRON)) expect(at(...spot)).toBe('S');
    for (const spot of tiles(BERTH)) expect(at(...spot)).toBe('~');
    expect(BERTH.r0).toBe(APRON.r1 + 1);
  });

  it('builds every pier of its own from one of its jetties, moles or the breakwater', () => {
    for (const box of [...JETTIES, ...MOLES, SEA_WALL]) for (const spot of tiles(box)) expect(at(...spot), key(spot)).toBe('=');
    const shared = tiles(DOCK_GROUND).filter((spot) => at(...spot) === '=' && dockDeckAt(...spot) === null);
    expect(shared.every(([c, r]) => (c === 24 || c === 25) && r > 78)).toBe(true);
    expect(dockDeckAt(60, 60)).toBeNull();
    for (const spot of tiles(LIGHT_ROCK)) expect('.B').toContain(at(...spot));
  });

  it('leaves every story spot on the docks open and within a walk of the seafront', () => {
    const spots = { NONCE_SPOT, STUDIO_DOOR, DUMP_START, BREAKWATER, COOP_YARD, HARBOUR_OFFICE, LIGHTHOUSE_DOOR, ...Object.fromEntries(BOATS.map((b) => [b.label, b.at])), ...Object.fromEntries(DECKHAND_BACKS.map((p, i) => [`back ${String(i)}`, p])) };
    for (const [name, p] of Object.entries(spots)) {
      expect(canStand(CITY_MAP, p), name).toBe(true);
      expect(findPath(CITY_MAP, start, p).ok, name).toBe(true);
      expect(onDocks(Math.floor(p.x), Math.floor(p.y)), name).toBe(true);
    }
    for (const route of [...DECKHAND_ROUTES, ...LOOKOUT_ROUTES]) {
      route.forEach((p, i) => {
        expect(isClearSegment(CITY_MAP, p, route[(i + 1) % route.length] ?? p), JSON.stringify(p)).toBe(true);
      });
    }
  });

  it('keeps its parked cars where they can pull out', () => {
    const parked = PARKING.filter((p) => districtAt(p)?.id === 'docks');
    expect(parked.length).toBe(2);
    for (const p of parked) {
      expect(carBlockedByMap(p)).toBe(false);
      expect(carBlockedByMap({ x: p.x + Math.cos(p.heading) * 4, y: p.y + Math.sin(p.heading) * 4 })).toBe(false);
    }
  });

  it('opens the café onto the co-op yard, on foot from the seafront', () => {
    const cafe = CITY_BUILDINGS.find((b) => b.seed === DOCK_CAFE.seed);
    const door = doorBySeed(DOCK_CAFE.seed);
    if (door === null) throw new Error('no café door');
    expect(cafe?.kind).toBe('shop');
    expect(shopTradeOf(DOCK_CAFE.seed)).toBe('cafe');
    expect(buildingName(DOCK_CAFE.seed)).toBe('The Bollard Café');
    expect(inCoop(Math.floor(door.at.x), Math.floor(door.at.y))).toBe(true);
    expect(findPath(CITY_MAP, start, door.at).ok).toBe(true);
    for (const [c, r] of tiles(COOP)) expect(at(c, r)).not.toBe(',');
  });

  it('adds the café without renumbering any other building', () => {
    const added: readonly number[] = [SALVAGE_SHOP.seed, DOCK_CAFE.seed];
    const others = CITY_BUILDINGS.filter((b) => !added.includes(b.seed)).map((b) => b.seed);
    expect(others).toEqual(others.map((_, i) => i + 1));
    expect(Math.max(...others)).toBeLessThan(DOCK_CAFE.seed);
  });

  it('moors each of the co-op boats in open water within a step of the place it is searched from', () => {
    expect(MOORINGS.length).toBe(BOATS.length);
    for (const [i, { x, y }] of MOORINGS.entries()) {
      const spot = BOATS[i]?.at ?? start;
      expect(Math.hypot(x - spot.x, y - spot.y), BOATS[i]?.label).toBeLessThan(1.5);
      for (const dx of [-1.2, 0, 1.2]) for (const dy of [-0.4, 0.4]) expect(at(Math.floor(x + dx), Math.floor(y + dy)), BOATS[i]?.label).toBe('~');
    }
    const afloat = [...MOORINGS.map(({ x, y }) => ({ x0: x - 1.3, x1: x + 1.3, y0: y - 0.5, y1: y + 0.5 })), { x0: BERTH.c0, x1: BERTH.c1 + 1, y0: BERTH.r0, y1: BERTH.r1 + 1 }];
    for (const route of SHIP_ROUTES) {
      route.points.forEach((a, i) => {
        const b = route.points[(i + 1) % route.points.length] ?? a;
        for (let k = 0; k <= 60; k++) {
          const [x, y] = [a.x + ((b.x - a.x) * k) / 60, a.y + ((b.y - a.y) * k) / 60];
          expect(afloat.some((hull) => x > hull.x0 - 0.9 && x < hull.x1 + 0.9 && y > hull.y0 - 0.4 && y < hull.y1 + 0.4), `${route.kind} ${String(x)},${String(y)}`).toBe(false);
        }
      });
    }
  });
});
