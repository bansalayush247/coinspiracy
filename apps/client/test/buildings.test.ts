import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CITY_BUILDINGS, ELECTRONICS_STORE, SHOP_TRADES, frontDoorBySeed, type CityBuilding } from '@byzantine-council/shared/city';
import { styleOf } from '../src/city/buildingStyles.js';
import { drawBuilding } from '../src/city/cityArt.js';
import { hasLandmarkStyle, landmarkTop } from '../src/city/landmarkStyles.js';
import { planFor } from '../src/city/signArt.js';
import { glimpseOf, ROOM_GLIMPSES, TRADE_GLIMPSES } from '../src/city/windowGlimpses.js';
import { MeshWriter, MATERIALS, packMaterial, packWall } from '../src/drive/mesh.js';
import { HOMES, PEOPLE, ROOM_LOOKS, ROOM_PICTURES, SHEET, roomPlan, sheetLayer } from '../src/drive/roomSheets.js';
import { buildSolid, solidSteps } from '../src/drive/solidBuild.js';
import { SolidPen, type Shape } from '../src/drive/solidPen.js';
import { GLIMPSES, type Finish, type Glimpse, type Material } from '../src/game/solid.js';
import type { V3 } from '../src/drive/types.js';
import { TALL } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

const STYLED = CITY_BUILDINGS.filter((b) => styleOf(b) !== null);
const OVERHANG = 0.62;
const MOST_TRIANGLES = 16_000;
const LANDMARK_TRIANGLES = 12_000;
const ALL_LANDMARK_TRIANGLES = 42_000;
const LANDMARKS = CITY_BUILDINGS.filter(hasLandmarkStyle);
const MADE_OF: Readonly<Partial<Record<CityBuilding['kind'], readonly Material[]>>> = {
  hospital: ['stucco', 'tiles', 'planks', 'shop', 'glow'],
  mintHall: ['ashlar', 'slates', 'metal'],
  cityHall: ['ashlar', 'slates', 'room', 'glow'],
  chapel: ['ashlar', 'slates', 'glow'],
  arcade: ['boards', 'shop', 'glow'],
  fishMarket: ['brick', 'slates', 'shop'],
  gateTower: ['ashlar', 'planks', 'curtain', 'glow'],
};

const drawn = new Map<number, readonly Shape[]>();
const shapesOf = (b: CityBuilding): readonly Shape[] => {
  const known = drawn.get(b.seed) ?? new SolidPen().draw((g) => { drawBuilding(g, b); }).shapes;
  drawn.set(b.seed, known);
  return known;
};
const pointsOf = (s: Shape): readonly V3[] => (s.kind === 'patch' ? s.pts : s.kind === 'rod' ? [s.a, s.b] : [s.at]);
const gap = (a: CityBuilding, b: CityBuilding): number => Math.max(a.box.c0 - b.box.c1, b.box.c0 - a.box.c1, a.box.r0 - b.box.r1, b.box.r0 - a.box.r1) - 1;
const name = (b: CityBuilding): string => `${String(b.seed)} ${styleOf(b)?.style ?? b.kind}`;

describe('how the city is built', () => {
  it('styles every home, shop and office', () => {
    const plain = CITY_BUILDINGS.filter((b) => ['house', 'mansion', 'shop', 'office', 'tower'].includes(b.kind) && b.district !== 'gullmoor' && styleOf(b) === null);
    expect(plain).toEqual([]);
    expect(new Set(STYLED.map((b) => styleOf(b)?.style)).size).toBeGreaterThanOrEqual(28);
  });

  it('never puts two of the same style side by side', () => {
    const alike = STYLED.flatMap((a) => STYLED.filter((b) => b.seed > a.seed && gap(a, b) <= 2 && styleOf(a)?.style === styleOf(b)?.style).map((b) => `${name(a)} and ${name(b)}`));
    expect(alike).toEqual([]);
  });

  it('builds at least three kinds in every district with three or more buildings', () => {
    for (const district of new Set(STYLED.map((b) => b.district))) {
      const here = STYLED.filter((b) => b.district === district);
      if (here.length >= 3) expect(new Set(here.map((b) => styleOf(b)?.style)).size, district).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives two of one style different colours', () => {
    const main = (b: CityBuilding): number => {
      const areas = new Map<number, number>();
      for (const s of shapesOf(b)) {
        if (s.kind !== 'patch' || !s.body || s.side !== 'south') continue;
        const [xs, zs] = [s.pts.map((p) => p[0]), s.pts.map((p) => p[2])];
        areas.set(s.color, (areas.get(s.color) ?? 0) + (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)));
      }
      return [...areas].reduce((p, q) => (q[1] > p[1] ? q : p))[0];
    };
    for (const a of STYLED) {
      const twin = STYLED.find((b) => styleOf(b)?.style === styleOf(a)?.style && styleOf(b)?.nth === (styleOf(a)?.nth ?? 0) + 1);
      if (twin !== undefined) expect(main(a), `${name(a)} and ${name(twin)}`).not.toBe(main(twin));
    }
  });

  it('draws a building the same way every time', () => {
    for (const b of STYLED.slice(0, 12)) expect(new SolidPen().draw((g) => { drawBuilding(g, b); }).shapes).toEqual(shapesOf(b));
  });

  it('keeps every piece over its own ground, but for small overhangs, and out of the earth', () => {
    for (const b of STYLED) {
      const { c0, r0, c1, r1 } = b.box;
      const astray = shapesOf(b).flatMap(pointsOf).filter(([x, y, z]) => !(x > c0 - OVERHANG && x < c1 + 1 + OVERHANG && y > r0 - OVERHANG && y < r1 + 1 + OVERHANG && z > -0.02));
      expect(astray, name(b)).toEqual([]);
    }
  });

  it('hangs nothing flat before a front door or its sign', () => {
    for (const b of STYLED) {
      const door = frontDoorBySeed(b.seed);
      if (door === null) continue;
      const front = b.box.r1 + 0.95 - (b.kind === 'house' || b.kind === 'mansion' ? 0.1 : 0);
      const places: (readonly [string, number, number, number, number])[] = [['door', door.at.x - 0.1, door.at.x + 0.1, 0.25, 0.85]];
      for (const f of planFor(door).faces) if (f.kind === 'south') places.push(['sign', f.at.x + 0.06, f.at.x + f.w - 0.06, (f.at.z - f.h + 2) / TALL, (f.at.z - 2) / TALL]);
      for (const s of shapesOf(b)) {
        if (s.kind !== 'patch') continue;
        const [xs, ys, zs] = [s.pts.map((p) => p[0]), s.pts.map((p) => p[1]), s.pts.map((p) => p[2])];
        if (Math.max(...ys) - Math.min(...ys) > 0.01 || Math.min(...ys) < front + 0.12) continue;
        for (const [what, x0, x1, z0, z1] of places) {
          const over = Math.min(x1, Math.max(...xs)) - Math.max(x0, Math.min(...xs));
          const up = Math.min(z1, Math.max(...zs)) - Math.max(z0, Math.min(...zs));
          expect(over > 0.08 && up > 0.08, `${name(b)} ${what}: ${s.color.toString(16)} at ${Math.min(...xs).toFixed(2)}, ${Math.min(...zs).toFixed(2)}`).toBe(false);
        }
      }
    }
  });

  it('stays light enough to draw', () => {
    for (const b of STYLED) {
      const out = new MeshWriter();
      buildSolid(out, shapesOf(b), { x: 0, y: 0, z: 0 });
      expect(out.indices / 3, name(b)).toBeLessThan(MOST_TRIANGLES);
    }
  });
});

describe('the landmarks', () => {
  it('builds each of them in a style of its own', () => {
    expect(LANDMARKS.map((b) => b.kind).sort()).toEqual(['arcade', 'chapel', 'cityHall', 'fishMarket', 'gateTower', 'hospital', 'mintHall']);
    for (const b of LANDMARKS) {
      const made = new Set(shapesOf(b).flatMap((s) => (s.kind === 'rod' || s.finish === undefined ? [] : [s.finish.made])));
      for (const want of MADE_OF[b.kind] ?? []) expect(made.has(want), `${b.kind} ${want}`).toBe(true);
    }
  });

  it('keeps their doors in the middle of their fronts, one step out on the street', () => {
    for (const b of LANDMARKS) {
      const door = frontDoorBySeed(b.seed);
      if (door === null) continue;
      expect(door.at, b.kind).toEqual({ x: (b.box.c0 + b.box.c1 + 1) / 2, y: b.box.r1 + 1.5 });
    }
  });

  it('keeps every piece over its own ground, out of the earth and under its top', () => {
    for (const b of LANDMARKS) {
      const { c0, r0, c1, r1 } = b.box;
      const top = (landmarkTop(b) ?? 0) / TALL;
      for (const [x, y, z] of shapesOf(b).flatMap(pointsOf)) {
        expect(x > c0 - OVERHANG && x < c1 + 1 + OVERHANG && y > r0 - OVERHANG && y < r1 + 1 + OVERHANG, `${b.kind} at ${[x, y, z].map((v) => v.toFixed(2)).join()}`).toBe(true);
        expect(z, b.kind).toBeGreaterThan(-0.02);
        expect(z, b.kind).toBeLessThan(top);
      }
    }
  });

  it('hangs nothing flat before a front door or its sign', () => {
    for (const b of LANDMARKS) {
      const door = frontDoorBySeed(b.seed);
      if (door === null) continue;
      const places: (readonly [string, number, number, number, number])[] = [['door', door.at.x - 0.1, door.at.x + 0.1, 0.25, 0.85]];
      for (const f of planFor(door).faces) if (f.kind === 'south') places.push(['sign', f.at.x + 0.06, f.at.x + f.w - 0.06, (f.at.z - f.h + 2) / TALL, (f.at.z - 2) / TALL]);
      for (const s of shapesOf(b)) {
        if (s.kind !== 'patch') continue;
        const [xs, ys, zs] = [s.pts.map((p) => p[0]), s.pts.map((p) => p[1]), s.pts.map((p) => p[2])];
        if (Math.max(...ys) - Math.min(...ys) > 0.01 || Math.min(...ys) < b.box.r1 + 1.07) continue;
        for (const [what, x0, x1, z0, z1] of places) {
          const over = Math.min(x1, Math.max(...xs)) - Math.max(x0, Math.min(...xs));
          const up = Math.min(z1, Math.max(...zs)) - Math.max(z0, Math.min(...zs));
          expect(over > 0.08 && up > 0.08, `${b.kind} ${what}: ${s.color.toString(16)} at ${Math.min(...xs).toFixed(2)}, ${Math.min(...zs).toFixed(2)}`).toBe(false);
        }
      }
    }
  });

  it('stays light enough to draw', () => {
    let all = 0;
    for (const b of LANDMARKS) {
      const out = new MeshWriter();
      buildSolid(out, shapesOf(b), { x: 0, y: 0, z: 0 });
      expect(out.indices / 3, b.kind).toBeLessThan(LANDMARK_TRIANGLES);
      all += out.indices / 3;
    }
    expect(all).toBeLessThan(ALL_LANDMARK_TRIANGLES);
  });
});

describe('walls made of something', () => {
  it('keeps a material apart from the glow of a street lamp', () => {
    for (const made of Object.keys(MATERIALS) as (keyof typeof MATERIALS)[]) {
      const byte = (packMaterial(made) >>> 8) & 255;
      expect(byte).toBeGreaterThan(0);
      expect(byte).toBeLessThan(242);
    }
  });

  it('tells the glass which room is behind it, without moving the window', () => {
    const pen = new SolidPen();
    pen.sheet(0x7fb0bc, [[4, 2, 39], [5, 2, 39], [5, 2, 78], [4, 2, 78]], 1, { made: 'room', left: 3.75, floor: 0.5, cell: 8, lit: true });
    const out = new MeshWriter();
    buildSolid(out, pen.shapes, { x: 0, y: 0, z: 0 });
    const mesh = out.finish();
    const at = new Float32Array(mesh?.vertices.slice().buffer ?? new ArrayBuffer(0));
    expect(at[0]).toBeCloseTo(4);
    expect(at[3]).toBeCloseTo(8.25);
    expect(at[4]).toBeCloseTo(39 / TALL - 0.5);
    expect(mesh?.box.x1).toBeCloseTo(5);
  });

  it('builds the same mesh in steps as in one go', () => {
    const b = STYLED[0];
    if (b === undefined) throw new Error('no building');
    const [whole, parts] = [new MeshWriter(), new MeshWriter()];
    buildSolid(whole, shapesOf(b), { x: 1, y: 2, z: 0 });
    let turns = 0;
    for (const steps = solidSteps(parts, shapesOf(b), { x: 1, y: 2, z: 0 }); steps.next().done !== true;) turns++;
    expect(turns).toBeGreaterThan(1);
    expect(parts.finish()).toEqual(whole.finish());
  });
});

const glassOf = (b: CityBuilding): readonly Finish[] => shapesOf(b).flatMap((s) => (s.kind !== 'rod' && (s.finish?.made === 'room' || s.finish?.made === 'shop') ? [s.finish] : []));
const glimpseIn = (f: Finish): Glimpse => f.glimpse ?? (f.made === 'shop' ? 'goods' : 'home');

// A WebP picture's width and height, as its header tells them when it has clear parts.
const sizeOf = (name: string): readonly [number, number] => {
  const file = readFileSync(join(import.meta.dirname, `../src/art/glimpses/${name}.webp`));
  expect(file.toString('latin1', 8, 16), name).toBe('WEBPVP8X');
  return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
};

describe('what the windows show', () => {
  it('gives every trade and every landmark that opens a room of its own', () => {
    const own = [...Object.values(TRADE_GLIMPSES), ...Object.values(ROOM_GLIMPSES)];
    expect(Object.keys(TRADE_GLIMPSES).sort()).toEqual([...SHOP_TRADES].sort());
    expect(new Set(own).size).toBe(own.length);
    expect(own).not.toContain('home');
    expect(own).not.toContain('goods');
    for (const kind of ['arcade', 'fishMarket', 'hospital', 'cityHall', 'electronics'] as const) expect(ROOM_GLIMPSES[kind], kind).toBeDefined();
  });

  it('shows each building\'s own room through its windows, and homes only in the flats over a shop', () => {
    const seen = new Set<Glimpse>();
    for (const b of CITY_BUILDINGS) {
      const own = glimpseOf(b);
      if (own === undefined || b.district === 'gullmoor') continue;
      const glass = glassOf(b);
      const theirs = glass.filter((f) => f.made === ROOM_LOOKS[own].glass);
      expect(theirs.length, `${name(b)} has windows`).toBeGreaterThan(0);
      expect([...new Set(theirs.map(glimpseIn))], name(b)).toEqual([own]);
      const others = glass.filter((f) => !theirs.includes(f)).map(glimpseIn);
      expect(others.every((g) => g === 'home') && (others.length === 0 || b.kind === 'shop'), name(b)).toBe(true);
      seen.add(own);
    }
    expect(glimpseOf(ELECTRONICS_STORE)).toBe('electronics');
    expect([...seen].sort()).toEqual(GLIMPSES.filter((g) => g !== 'home' && g !== 'goods').sort());
  });

  it('keeps homes and plain shop fronts as they were, and puts no room behind the Mint Hall, the temples or the chapel', () => {
    const offices = CITY_BUILDINGS.filter((b) => b.kind === 'office' || b.kind === 'tower' || b.kind === 'house' || b.kind === 'mansion');
    for (const b of offices) for (const f of glassOf(b)) expect(glimpseIn(f), name(b)).toBe(f.made === 'shop' ? 'goods' : 'home');
    for (const b of CITY_BUILDINGS.filter((v) => ['mintHall', 'temple', 'mandir', 'chapel'].includes(v.kind))) expect(glassOf(b), name(b)).toEqual([]);
  });

  it('paints every kind for the glass it is seen through, which decides how tall its room is', () => {
    for (const b of CITY_BUILDINGS) for (const f of glassOf(b)) expect(f.made, `${name(b)} ${glimpseIn(f)}`).toBe(ROOM_LOOKS[glimpseIn(f)].glass);
  });

  it('never lets two kinds share a sheet, and keeps the people apart from them all', () => {
    expect(GLIMPSES[0]).toBe('home');
    const taken = GLIMPSES.flatMap((g) => Array.from({ length: g === 'home' ? HOMES * 2 : 2 }, (_, i) => sheetLayer(g) + i));
    expect(taken).toEqual(Array.from({ length: PEOPLE.layer }, (_, i) => i));
    expect(roomPlan(false).layers).toBe(PEOPLE.layer + PEOPLE.sheets);
    expect(PEOPLE.across * PEOPLE.wide).toBe(SHEET.tiles);
    for (const look of Object.values(ROOM_LOOKS)) expect(look.middle).toBeGreaterThan(0);
  });

  it('has a picture with two sheets for every kind of room, and one of the people', () => {
    for (const name of [...ROOM_PICTURES, PEOPLE.picture]) expect(sizeOf(name), name).toEqual([SHEET.width, SHEET.height * 2]);
  });

  it('shows each room in its own colour until its picture has come', () => {
    const { layers, standIn } = roomPlan(false);
    for (const glimpse of GLIMPSES) {
      const { walls } = ROOM_LOOKS[glimpse];
      expect([...standIn(sheetLayer(glimpse)).subarray(0, 3)], glimpse).toEqual([walls >> 16, (walls >> 8) & 255, walls & 255]);
    }
    // Nothing gives light or stands in the way before that.
    for (let layer = 0; layer < layers; layer++) expect(standIn(layer)[3]).toBeLessThan(10);
  });

  it('tells the shader which room is behind the glass, and keeps that glass still in the wind', () => {
    const traitsOf = (finish: Finish): number => {
      const pen = new SolidPen();
      pen.sheet(0xf0d8a8, [[4, 2, 10], [5, 2, 10], [5, 2, 40], [4, 2, 40]], 1, finish);
      const out = new MeshWriter();
      buildSolid(out, pen.shapes, { x: 0, y: 0, z: 0 });
      return new Uint32Array(out.finish()?.vertices.slice().buffer ?? new ArrayBuffer(0))[7] ?? 0;
    };
    const kind = (traits: number): number => (traits >>> 16) & 255;
    for (const glimpse of GLIMPSES) expect(kind(traitsOf({ made: 'shop', glimpse })), glimpse).toBe(GLIMPSES.indexOf(glimpse));
    expect(kind(traitsOf({ made: 'room' }))).toBe(GLIMPSES.indexOf('home'));
    expect(kind(traitsOf({ made: 'shop' }))).toBe(GLIMPSES.indexOf('goods'));
    expect(kind(traitsOf({ made: 'brick' }))).toBe(packWall(0, 1));
    expect(GLIMPSES.length).toBeLessThan(256);
  });
});
