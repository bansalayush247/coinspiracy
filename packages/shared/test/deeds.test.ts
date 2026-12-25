import { describe, expect, it } from 'vitest';
import {
  BUILDING_DOORS,
  DEED_TUNING,
  DISHES,
  DeedLineSchema,
  DeedSchema,
  DeedTuningSchema,
  HELD_BEATS,
  INTERIOR_TUNING,
  PLAIN_DEEDS,
  ROOM_KINDS,
  SCRIPTS,
  MINT_ENTRANCE,
  VAULT_GATE,
  barberSeats,
  deedDurationMs,
  deedFits,
  keeperOf,
  layoutFor,
  layoutProblems,
  roomMap,
  scriptOf,
  shopIn,
  spotAt,
  toWorld,
  type Deed,
  type PlainDeed,
  type RoomKind,
  type ScriptId,
  type SpotKind,
} from '../src/city/index.js';
import { CATALOG, SHOPS, itemsInShop, type ItemId } from '../src/economy/index.js';
import { atStallFor, shopCounter } from '../src/hub/index.js';
import { canStand } from '../src/pathfinding.js';

const PLACES: Readonly<Partial<Record<SpotKind, readonly PlainDeed[]>>> = {
  bed: ['nap'],
  reception: ['patchUp'],
  candles: ['candle'],
  diya: ['diya'],
  cushion: ['breathe'],
  bell: ['bell'],
  books: ['read'],
  board: ['notice'],
  wardrobe: ['dress'],
  tv: ['watch'],
  arcade: ['play'],
  trade: ['trade'],
  friend: ['chat'],
  keys: ['save', 'spend'],
};
const AT_THE_MINT: readonly PlainDeed[] = ['vault', 'collect', 'withdraw'];

const spotsIn = (door: (typeof BUILDING_DOORS)[number]) => {
  const layout = layoutFor(door.room, door.building.seed);
  return layout.spots.map((spot) => ({ spot, layout, seed: door.building.seed, at: toWorld({ x: spot.c + 0.5, y: spot.r + 0.5 }) }));
};
const firstItem = (shop: string): ItemId => {
  const item = itemsInShop(shop as never)[0];
  if (item === undefined) throw new Error(`nothing sold at ${shop}`);
  return item.id;
};

describe('deeds', () => {
  it('reads every kind of deed and refuses anything else', () => {
    const good: unknown[] = [{ deed: 'buy', item: 'food:coffee' }, { deed: 'haircut', item: 'hair:curls' }, ...DISHES.map((dish) => ({ deed: 'cook', dish })), ...PLAIN_DEEDS.map((deed) => ({ deed }))];
    for (const what of good) expect(DeedSchema.safeParse(what).success, JSON.stringify(what)).toBe(true);
    const bad: unknown[] = [null, {}, { deed: 'fly' }, { deed: 'buy' }, { deed: 'buy', item: 'food:moon' }, { deed: 'cook', dish: 'stones' }, { deed: 'nap', item: 'food:coffee' }, { deed: 'done', extra: 1 }];
    for (const what of bad) expect(DeedSchema.safeParse(what).success, JSON.stringify(what)).toBe(false);
    expect(DeedLineSchema.safeParse({ from: 'abc_DEF-1', what: { deed: 'nap' } }).success).toBe(true);
    expect(DeedLineSchema.safeParse({ from: 'abc_DEF-1', what: { deed: 'read' }, elapsedMs: 1200 }).success).toBe(true);
    expect(DeedLineSchema.safeParse({ from: 'abc_DEF-1', what: { deed: 'read' }, elapsedMs: -1 }).success).toBe(false);
    expect(DeedLineSchema.safeParse({ from: '<b>', what: { deed: 'nap' } }).success).toBe(false);
  });

  it('gives timed deeds a finite duration and leaves held deeds open until finished', () => {
    for (const deed of PLAIN_DEEDS) {
      if (deed === 'done') {
        expect(deedDurationMs({ deed }, false)).toBeNull();
        continue;
      }
      const script = scriptOf({ deed }, false);
      const dur = deedDurationMs({ deed }, false);
      if (script !== null && HELD_BEATS[script] !== undefined) expect(dur, deed).toBeNull();
      else expect(dur, deed).toBeGreaterThan(0);
    }
    expect(deedDurationMs({ deed: 'buy', item: 'food:coffee' }, false)).toBeGreaterThan(0);
    expect(deedDurationMs({ deed: 'haircut', item: 'hair:curls' }, true)).toBeGreaterThan(0);
  });

  it('has a length for every beat, and waits in a beat that each waiting script has, with one to follow it', () => {
    for (const [id, beats] of Object.entries(SCRIPTS)) {
      expect(Object.keys(DEED_TUNING.beats[id as ScriptId]), id).toEqual([...beats]);
      const held = HELD_BEATS[id as ScriptId];
      if (held !== undefined) expect((beats as readonly string[]).indexOf(held), id).toBeLessThan(beats.length - 1);
    }
    const { eat, ...rest } = DEED_TUNING.beats;
    expect(DeedTuningSchema.safeParse({ gapMs: 450, beats: rest }).success).toBe(false);
    expect(DeedTuningSchema.safeParse({ gapMs: 450, beats: { ...rest, eat: { ...eat, pay: 5 } } }).success).toBe(false);
  });

  it('gives every deed a script but the one that ends another', () => {
    const all: Deed[] = [...CATALOG.map((i) => ({ deed: 'buy' as const, item: i.id })), { deed: 'haircut', item: 'hair:curls' }, ...DISHES.map((dish) => ({ deed: 'cook' as const, dish })), ...PLAIN_DEEDS.map((deed) => ({ deed }))];
    for (const deed of all) for (const chairs of [true, false]) expect(scriptOf(deed, chairs) === null, JSON.stringify(deed)).toBe(deed.deed === 'done');
    expect(scriptOf({ deed: 'buy', item: 'food:coffee' }, false)).toBe('eat');
    expect(scriptOf({ deed: 'buy', item: 'gear:hardware-wallet' }, false)).toBe('gear');
    expect(scriptOf({ deed: 'buy', item: 'hat:straw' }, true)).toBe('wear');
    expect(scriptOf({ deed: 'buy', item: 'hair:curls' }, true)).toBe('order');
    expect(scriptOf({ deed: 'buy', item: 'beard:trim' }, false)).toBe('trim');
  });

  it('lets each deed be done at its own spot in every room, and nowhere else', () => {
    const seen = new Set<SpotKind>();
    for (const door of BUILDING_DOORS) {
      for (const { spot, seed, at } of spotsIn(door)) {
        seen.add(spot.kind);
        const here = spot.kind === 'counter' ? (door.room === 'mintHall' ? AT_THE_MINT : []) : (PLACES[spot.kind] ?? []);
        for (const deed of PLAIN_DEEDS) {
          if (deed === 'done') continue;
          expect(deedFits({ deed }, at, seed), `${deed} at the ${spot.kind} of a ${door.room}`).toBe(here.includes(deed));
        }
        for (const dish of DISHES) expect(deedFits({ deed: 'cook', dish }, at, seed)).toBe(spot.kind === 'kitchen');
      }
    }
    for (const kind of Object.keys(PLACES)) expect(seen, kind).toContain(kind);
  });

  it('sells only what a shop sells, at its own counter', () => {
    let shops = 0;
    for (const door of BUILDING_DOORS) {
      const shop = shopIn(door.room, door.building.seed);
      for (const { spot, seed, at, layout } of spotsIn(door)) {
        if (spot.kind !== 'counter') continue;
        for (const { id } of SHOPS) {
          const item = itemsInShop(id)[0];
          if (item !== undefined) expect(deedFits({ deed: 'buy', item: item.id }, at, seed), `${item.id} at ${door.room}`).toBe(id === shop);
        }
        if (shop === null) continue;
        shops += 1;
        const away = toWorld({ x: layout.w / 2, y: layout.d - 1.6 });
        if (spotAt(away, layout) === null) expect(deedFits({ deed: 'buy', item: firstItem(shop) }, away, seed)).toBe(false);
      }
    }
    expect(shops).toBeGreaterThan(5);
  });

  it('cuts hair in a barber’s chair and only there', () => {
    const barber = BUILDING_DOORS.find((d) => shopIn(d.room, d.building.seed) === 'barber');
    if (barber === undefined) throw new Error('no barber');
    const seed = barber.building.seed;
    const layout = layoutFor(barber.room, seed);
    const seats = barberSeats(layout);
    expect(seats.length).toBeGreaterThan(0);
    for (const { stand } of seats) {
      expect(canStand(roomMap(layout), stand)).toBe(true);
      expect(deedFits({ deed: 'haircut', item: 'hair:curls' }, toWorld(stand), seed)).toBe(true);
      expect(deedFits({ deed: 'haircut', item: 'hat:straw' }, toWorld(stand), seed)).toBe(false);
      expect(deedFits({ deed: 'haircut', item: 'hair:curls' }, toWorld(stand), 0)).toBe(false);
    }
    const counter = layout.spots.find((s) => s.kind === 'counter');
    if (counter !== undefined && seats.every(({ chair }) => Math.hypot(chair.c - counter.c, chair.r - counter.r) > 2.3)) {
      expect(deedFits({ deed: 'haircut', item: 'hair:curls' }, toWorld({ x: counter.c + 0.5, y: counter.r + 0.5 }), seed)).toBe(false);
    }
  });

  it('empties a pocket at the vault’s gate on the street too, not at the hall’s entrance, and sells nothing there', () => {
    for (const deed of AT_THE_MINT) {
      expect(deedFits({ deed }, VAULT_GATE, 0)).toBe(true);
      expect(deedFits({ deed }, MINT_ENTRANCE, 0)).toBe(false);
    }
    expect(deedFits({ deed: 'vault' }, { x: VAULT_GATE.x, y: VAULT_GATE.y + 12 }, 0)).toBe(false);
    expect(deedFits({ deed: 'buy', item: 'food:coffee' }, VAULT_GATE, 0)).toBe(false);
    expect(deedFits({ deed: 'nap' }, VAULT_GATE, 0)).toBe(false);
    expect(deedFits({ deed: 'done' }, { x: 0, y: 0 }, 0)).toBe(true);
  });

  it('sells at Beach Town only at the stall that has the item', () => {
    for (const item of CATALOG) {
      if (item.source.kind !== 'shop') continue;
      const { shop } = item.source;
      expect(atStallFor(item.id, shopCounter('cafe')), item.id).toBe(shop === 'cafe');
    }
    expect(atStallFor('food:coffee', { x: 40, y: 30 })).toBe(false);
  });
});

describe('the people at their posts', () => {
  const STAFFED: readonly RoomKind[] = ['shop', 'fishMarket', 'electronics', 'mintHall', 'hospital'];

  it('puts a keeper right behind the counter of every staffed room, where nobody can walk into them', () => {
    for (const door of BUILDING_DOORS) {
      if (!STAFFED.includes(door.room)) continue;
      const layout = layoutFor(door.room, door.building.seed);
      const post = layout.spots.find((s) => s.kind === 'counter' || s.kind === 'reception');
      const keeper = keeperOf(layout);
      expect(keeper, door.room).not.toBeNull();
      if (keeper === null || post === undefined) throw new Error(`nobody serves in the ${door.room}`);
      expect(Math.abs(keeper.c - post.c), door.room).toBeLessThanOrEqual(1);
      expect(post.r - keeper.r, door.room).toBe(2);
      expect(canStand(roomMap(layout), { x: keeper.c + 0.5, y: keeper.r + 0.5 }), door.room).toBe(false);
      expect(layoutProblems(door.room, layout)).toEqual([]);
    }
    for (const kind of STAFFED) for (const layout of INTERIOR_TUNING.layouts[kind]) expect(keeperOf(layout), kind).not.toBeNull();
  });

  it('keeps nobody at a post in the other rooms', () => {
    for (const kind of ROOM_KINDS) if (!STAFFED.includes(kind)) for (const layout of INTERIOR_TUNING.layouts[kind]) expect(keeperOf(layout), kind).toBeNull();
  });
});
