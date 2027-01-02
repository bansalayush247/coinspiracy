import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { PLAYER_RADIUS, tileAt, type Vec2 } from '@byzantine-council/shared';
import { canStand } from '@byzantine-council/shared/pathfinding';
import { SHOPS, isBeachShop } from '@byzantine-council/shared/economy';
import { BEACH_HEIGHT, BEACH_LANDMARKS, BEACH_MAP, BEACH_WIDTH, HOME_HUT, SHOP_BOOTHS } from '@byzantine-council/shared/hub';
import places from '../src/art/beach/places.json' with { type: 'json' };
import { beachDistance, isPaved, isTurf } from '../src/beach/beachGround.js';
import { BEACH_DESIGNS, DRIFTWOOD, STREWN, beachPicture, holdBeachPictures, releaseBeachPictures, standingAt } from '../src/beach/beachPictures.js';
import { BEACH_BUILDINGS, beachDepth, frontOf, hidesGuardian, type Footprint } from '../src/beach/beachProps.js';
import { DAY_BOAT, dayBoatAt } from '../src/beach/dayBoat.js';
import { FLAME, paintFlames } from '../src/beach/torchFlame.js';
import { TILE_H, TILE_W, isoDepth, worldToScreen } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

const tiles = Array.from({ length: BEACH_WIDTH * BEACH_HEIGHT }, (_, i) => ({ c: i % BEACH_WIDTH, r: Math.floor(i / BEACH_WIDTH) }));
const standing = tiles.flatMap(({ c, r }) => {
  const name = standingAt(c, r);
  return name === null ? [] : [{ c, r, name, kind: tileAt(BEACH_MAP, c, r) }];
});
const stalls = SHOPS.flatMap(({ id }) => (isBeachShop(id) ? [{ name: `${id}-back`, ...SHOP_BOOTHS[id] }, { name: `${id}-front`, ...SHOP_BOOTHS[id] }] : []));
const buildings = [
  ...stalls.map((s) => ({ ...s, width: 2, depth: 2 })),
  { name: 'hut', ...HOME_HUT, width: 2, depth: 2 },
  ...BEACH_LANDMARKS.map(({ id, col, row, width, depth }) => ({ name: id, col, row, width, depth })),
];
const REACH = 1.6;
// Two of a kind may stand this near, in tiles: no nearer.
const APART = 5;

describe('Beach Town pictures', () => {
  it('has a picture for every stall, landmark and the hut, over the ground it stands on', () => {
    for (const { name, width, depth } of buildings) {
      const place = beachPicture(name)?.place;
      expect(place, name).toBeDefined();
      if (place === undefined) continue;
      const [left, right, bottom] = [worldToScreen(0, depth).x, worldToScreen(width, 0).x, worldToScreen(width, depth).y];
      expect(place.x, name).toBeLessThan(0);
      expect(place.x, name).toBeGreaterThan(left - TILE_W * REACH);
      expect(place.x + place.w, name).toBeGreaterThan(0);
      expect(place.x + place.w, name).toBeLessThan(right + TILE_W * REACH);
      expect(place.y + place.h, name).toBeLessThan(bottom + TILE_H * REACH);
      expect(place.y, name).toBeLessThan(0);
    }
  });

  it('has every picture its palms, umbrellas, rocks, torches and small things ask for, and uses every one there is', () => {
    const used = new Set([...buildings.map(({ name }) => name), ...standing.map(({ name }) => name), ...STREWN.map(({ name }) => name), 'parcel']);
    for (const name of used) expect(beachPicture(name), name).not.toBeNull();
    expect(Object.values(places.sheets).flatMap((sheet) => Object.keys(sheet)).filter((name) => !used.has(name))).toEqual([]);
  });

  it('keeps the pieces apart on each sheet', () => {
    for (const sheet of Object.values(places.sheets)) {
      const boxes = Object.values(sheet).map(([x = 0, y = 0, w = 0, h = 0]) => ({ x, y, w, h }));
      for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  });

  it('puts up every design of each kind of scenery, never two alike side by side', () => {
    for (const [kind, names] of Object.entries(BEACH_DESIGNS)) expect(new Set(standing.filter((s) => s.kind === kind).map(({ name }) => name))).toEqual(new Set(names));
    for (const [i, a] of standing.entries()) {
      for (const b of standing.slice(i + 1)) if (a.name === b.name) expect(Math.hypot(a.c - b.c, a.r - b.r), `${a.name} at ${a.c},${a.r} and ${b.c},${b.r}`).toBeGreaterThan(APART);
    }
  });

  it('leaves every design of driftwood along the shore, never two alike near one another', () => {
    const logs = STREWN.filter(({ name }) => DRIFTWOOD.includes(name));
    expect(new Set(logs.map(({ name }) => name)).size).toBe(DRIFTWOOD.length);
    for (const [i, a] of logs.entries()) for (const b of logs.slice(i + 1)) if (a.name === b.name) expect(Math.hypot(a.x - b.x, a.y - b.y), a.name).toBeGreaterThan(APART * 2);
  });

  it('never turns round what stands, whose shadow would then fall the wrong way', () => {
    for (const { name, flat, turned } of STREWN) if (!flat) expect(turned, name).toBeGreaterThan(0);
  });

  it('strews things on dry ground only, clear of every stall, building and pier', () => {
    expect(STREWN.length).toBeGreaterThan(0);
    for (const { name, x, y } of STREWN) expect('~=#H', `${name} at ${x},${y}`).not.toContain(tileAt(BEACH_MAP, Math.floor(x), Math.floor(y)));
  });
});

describe('keeping Beach Town’s pictures', () => {
  const sceneWith = (keys: readonly string[]): { readonly scene: Phaser.Scene; readonly left: Set<string> } => {
    const left = new Set(keys);
    return { left, scene: { textures: { getTextureKeys: () => [...left], remove: (key: string) => left.delete(key) } } as unknown as Phaser.Scene };
  };
  const key = beachPicture('hut')?.key ?? '';

  it('lets go of them when the town closes, and of nothing else', () => {
    const { scene, left } = sceneWith([key, 'ship-sloop']);
    holdBeachPictures('town');
    releaseBeachPictures(scene, 'town');
    expect([...left]).toEqual(['ship-sloop']);
  });

  it('keeps them while the ferry still shows the shore', () => {
    const { scene, left } = sceneWith([key]);
    holdBeachPictures('town');
    holdBeachPictures('ferry');
    releaseBeachPictures(scene, 'town');
    expect(left.size).toBe(1);
    releaseBeachPictures(scene, 'ferry');
    expect(left.size).toBe(0);
  });
});

describe('the ground of Beach Town', () => {
  it('grows grass and lays paths under whatever stands on them, never both on one tile', () => {
    expect(tiles.some(({ c, r }) => isTurf(c, r))).toBe(true);
    expect(tiles.some(({ c, r }) => isPaved(c, r))).toBe(true);
    for (const { c, r } of tiles) {
      expect(isTurf(c, r) && isPaved(c, r), `${c},${r}`).toBe(false);
      if ('~=.'.includes(tileAt(BEACH_MAP, c, r))) expect(isTurf(c, r) || isPaved(c, r), `${c},${r}`).toBe(false);
    }
  });

  it('measures how far out to sea a point is from the nearest sand', () => {
    expect(beachDistance(5.5, 9.5)).toBe(0);
    expect(beachDistance(5.5, 17.5)).toBeCloseTo(0.5, 5);
    expect(beachDistance(5.5, 30)).toBe(6);
  });
});

describe('the sailing boat of Beach Town', () => {
  it('keeps to open water all the way round, without a jump', () => {
    const { left, right, top, bottom, speed } = DAY_BOAT;
    const lap = (2 * (right - left + bottom - top)) / speed;
    for (let s = 0; s < lap; s += 0.5) {
      const { x, y } = dayBoatAt(s);
      const next = dayBoatAt(s + 0.5);
      expect(beachDistance(x, y), `at ${x},${y}`).toBeGreaterThan(1);
      expect(tileAt(BEACH_MAP, Math.floor(x), Math.floor(y))).toBe('~');
      expect(Math.hypot(next.x - x, next.y - y)).toBeLessThan(speed);
    }
    expect(dayBoatAt(lap).x).toBeCloseTo(dayBoatAt(0).x, 5);
  });
});

describe('the torches’ flames', () => {
  const pixels = paintFlames();
  const { w, h, frames } = FLAME;
  const alpha = (f: number, x: number, y: number): number => pixels[(y * w * frames + f * w + x) * 4 + 3] ?? 0;
  const differ = (a: number, b: number): number => {
    let sum = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum += Math.abs(alpha(a, x, y) - alpha(b, x, y));
    return sum;
  };

  it('burn from the bowl up and stay inside their frame', () => {
    for (let f = 0; f < frames; f++) {
      expect(alpha(f, w / 2, h - 8)).toBeGreaterThan(200);
      for (let y = 0; y < h; y++) for (const x of [0, w - 1]) expect(alpha(f, x, y)).toBe(0);
      for (let x = 0; x < w; x++) expect(alpha(f, x, 0)).toBe(0);
    }
  });

  it('flicker without a jump where the loop starts again', () => {
    const steps = Array.from({ length: frames }, (_, f) => differ(f, (f + 1) % frames));
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(steps[frames - 1]).toBeLessThanOrEqual(Math.max(...steps.slice(0, -1)) * 1.05);
  });
});

describe('what hides a guardian', () => {
  const TALL = 112;
  const stall = { depth: 100, cover: { left: -128, right: 128, top: -184, bottom: 128, peak: 0 } };

  it('is only what stands in front of them and covers them on screen', () => {
    expect(hidesGuardian(stall, { x: 0, y: 0 }, TALL, 50)).toBe(true);
    expect(hidesGuardian(stall, { x: 0, y: 0 }, TALL, 150)).toBe(false);
    expect(hidesGuardian(stall, { x: 200, y: 0 }, TALL, 50)).toBe(false);
    expect(hidesGuardian(stall, { x: 0, y: 260 }, TALL, 50)).toBe(false);
  });

  it('reaches past their middle as far as their arms do', () => {
    expect(hidesGuardian(stall, { x: 150, y: 0 }, TALL, 50)).toBe(false);
    expect(hidesGuardian(stall, { x: 150, y: 0 }, TALL, 50, 40)).toBe(true);
    expect(hidesGuardian(stall, { x: -150, y: 0 }, TALL, 50, 40)).toBe(true);
    expect(hidesGuardian(stall, { x: 200, y: 0 }, TALL, 50, 40)).toBe(false);
  });

  it('is not a stall whose roof falls away below their feet', () => {
    expect(hidesGuardian(stall, { x: 0, y: -170 }, TALL, 50)).toBe(true);
    expect(hidesGuardian(stall, { x: 120, y: -170 }, TALL, 50)).toBe(false);
  });
});

describe('who is drawn in front of a building in Beach Town', () => {
  const OFF = PLAYER_RADIUS + 0.02;
  const STEPS = 12;
  const along = (from: number, long: number): number[] => Array.from({ length: STEPS + 1 }, (_, i) => from + (long * i) / STEPS);
  const free = (spots: readonly Vec2[]): readonly Vec2[] => spots.filter((spot) => canStand(BEACH_MAP, spot));
  const before = ({ col, row, width, depth }: Footprint): readonly Vec2[] =>
    free([...along(col, width).map((x) => ({ x, y: row + depth + OFF })), ...along(row, depth).map((y) => ({ x: col + width + OFF, y })), { x: col - OFF / 2, y: row + depth + OFF }, { x: col + width + OFF, y: row - OFF / 2 }]);
  const behind = ({ col, row, width, depth }: Footprint): readonly Vec2[] => free([...along(col, width).map((x) => ({ x, y: row - OFF })), ...along(row, depth).map((y) => ({ x: col - OFF, y }))]);
  const kinds = BEACH_BUILDINGS.map((at) => ({ at, name: `${String(at.col)},${String(at.row)}` }));

  it('is everyone along either front side of it, right up to the corners', () => {
    for (const { at, name } of kinds) {
      expect(before(at).length, name).toBeGreaterThan(STEPS);
      for (const spot of before(at)) expect(beachDepth(spot.x, spot.y), `${name} from ${JSON.stringify(spot)}`).toBeGreaterThan(frontOf(at));
    }
  });

  it('is nobody along either side behind it', () => {
    for (const { at, name } of kinds) {
      expect(behind(at).length, name).toBeGreaterThan(STEPS / 2);
      for (const spot of behind(at)) expect(beachDepth(spot.x, spot.y), `${name} from ${JSON.stringify(spot)}`).toBeLessThan(frontOf(at));
    }
  });

  it('is still behind a palm, torch or umbrella that stands before them', () => {
    const REACH_ACROSS = 0.8;
    for (const { at } of kinds) {
      for (const spot of before(at)) {
        for (const { c, r, name } of standing) {
          const [x, y] = [c + 0.5, r + 0.5];
          if (Math.abs(x - y - spot.x + spot.y) > REACH_ACROSS || isoDepth(x, y) <= isoDepth(spot.x, spot.y)) continue;
          expect(beachDepth(x, y), `${name} at ${String(c)},${String(r)}`).toBeGreaterThan(beachDepth(spot.x, spot.y));
        }
      }
    }
  });

  it('leaves everyone out in the open where they were', () => {
    expect(beachDepth(16, 9)).toBe(isoDepth(16, 9));
  });
});
