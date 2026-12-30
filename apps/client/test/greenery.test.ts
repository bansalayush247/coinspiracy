import { describe, expect, it, vi } from 'vitest';
import { CITY_BUILDINGS, CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import listed from '../src/art/foliage/foliage.json' with { type: 'json' };
import greenPlaces from '../src/art/greens/places.json' with { type: 'json' };
import { tuft } from '../src/city/facadeKit.js';
import { flowerBedAt, greeneryAt, roomAt, treeAt, type TreeName } from '../src/city/planting.js';
import { FOLIAGE, LAYER_TONES, cellsOf, type CellName } from '../src/drive/foliage.js';
import { standIn } from '../src/drive/foliageSheet.js';
import { addTree } from '../src/drive/greenery.js';
import { MeshWriter } from '../src/drive/mesh.js';
import { addFlowerBed, addPit, addSprig, addVerge } from '../src/drive/plants.js';
import { SolidPen, type Sticker } from '../src/drive/solidPen.js';
import { VERTEX_BYTES, type MeshData } from '../src/drive/types.js';
import { ART_SCALE, TALL } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

type G = Parameters<Parameters<SolidPen['draw']>[0]>[0];

interface Leaf {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly u: number;
  readonly v: number;
  readonly layer: number;
}

const MOST_TRIANGLES = 500;
const PICTURED = { least: 0.85, most: 1.15 } as const;
const WIDEST = 1.75;
const BARK = new Set((['bark-broad', 'bark-birch', 'bark-pine', 'bark-palm'] as const).flatMap((name) => cellsOf(name).map(({ layer }) => layer)));
const SPOT = [40.5, 60.5, 0.1] as const;

const tiles = Array.from({ length: CITY_WIDTH * CITY_HEIGHT }, (_, i) => [i % CITY_WIDTH, Math.floor(i / CITY_WIDTH)] as const);
const names = [...new Set(tiles.map(([c, r]) => treeAt(c, r)))].filter((name): name is TreeName => name !== null);

function made(build: (out: MeshWriter) => void): MeshData {
  const out = new MeshWriter();
  build(out);
  const mesh = out.finish();
  if (mesh === null) throw new Error('nothing was made');
  return mesh;
}

const tree = (name: TreeName, seed: number): MeshData => made((out) => { addTree(out, name, ...SPOT, seed); });

function leavesOf(mesh: MeshData): Leaf[] {
  const data = new DataView(mesh.vertices.buffer);
  const used = new Set(mesh.indices.subarray(mesh.solid + mesh.fine + mesh.clear));
  return [...used].map((i) => {
    const [x = 0, y = 0, z = 0, u = 0, v = 0, layer = 0] = [0, 4, 8, 12, 16, 20].map((at) => data.getFloat32(i * VERTEX_BYTES + at, true));
    return { x, y, z, u, v, layer };
  });
}

describe('trees in the street view', () => {
  it('grows every kind the city has', () => {
    expect(names).toHaveLength(20);
  });

  it.each(names)('keeps %s within its size and its triangles', (name) => {
    for (const seed of [1, 22, 333]) {
      const mesh = tree(name, seed);
      const leaves = leavesOf(mesh);
      expect(mesh.leaf / 3).toBeGreaterThan(150);
      expect(mesh.leaf / 3).toBeLessThanOrEqual(MOST_TRIANGLES);
      const share = (Math.max(...leaves.map((p) => p.z)) - SPOT[2]) / (-greenPlaces[name].y / (TALL * ART_SCALE));
      expect(share).toBeGreaterThan(PICTURED.least);
      expect(share).toBeLessThan(PICTURED.most);
      expect(Math.max(...leaves.map((p) => Math.hypot(p.x - SPOT[0], p.y - SPOT[1])))).toBeLessThan(name === 'palm-3' ? WIDEST + 0.6 : WIDEST);
      expect(leaves.every((p) => [p.x, p.y, p.z, p.u, p.v].every(Number.isFinite))).toBe(true);
    }
  });

  it.each(names)('stands %s where the city has it', (name) => {
    const foot = leavesOf(tree(name, 7)).filter((p) => BARK.has(Math.floor(p.layer)) && p.z < SPOT[2] + 0.01);
    expect(foot.length).toBeGreaterThan(4);
    const middle = foot.reduce<readonly [number, number]>((sum, p) => [sum[0] + p.x / foot.length, sum[1] + p.y / foot.length] as const, [0, 0]);
    expect(Math.hypot(middle[0] - SPOT[0], middle[1] - SPOT[1])).toBeLessThan(0.1);
  });

  it.each(names)('cuts every leaf of %s from inside the sheet', (name) => {
    for (const { u, v, layer } of leavesOf(tree(name, 5))) {
      expect(Math.floor(layer)).toBeLessThan(FOLIAGE.layers);
      if (BARK.has(Math.floor(layer))) continue;
      expect(Math.min(u, v)).toBeGreaterThanOrEqual(0);
      expect(Math.max(u, v)).toBeLessThanOrEqual(1);
    }
  });

  it.each(names)('grows %s the same way from the same seed only', (name) => {
    expect(tree(name, 9).vertices).toEqual(tree(name, 9).vertices);
    expect(tree(name, 9).vertices).not.toEqual(tree(name, 10).vertices);
  });

  it('keeps every tree in the city out of the walls beside it', () => {
    for (const [c, r] of tiles) {
      const name = treeAt(c, r);
      if (name === null) continue;
      const mesh = made((out) => { addTree(out, name, c + 0.5, r + 0.5, 0, c * 31 + r * 17, roomAt(c + 0.5, r + 0.5)); });
      const inWall = leavesOf(mesh).filter((p) => CITY_BUILDINGS.some(({ box }) => p.x > box.c0 && p.x < box.c1 + 1 && p.y > box.r0 && p.y < box.r1 + 1));
      expect(inWall, `${name} at ${String(c)}, ${String(r)}`).toHaveLength(0);
    }
  });

  it('leaves a tree with room on every side as it is', () => {
    const open = { west: 9, east: 9, north: Infinity, south: Infinity };
    for (const name of names) expect(made((out) => { addTree(out, name, ...SPOT, 3, open); }).vertices).toEqual(tree(name, 3).vertices);
  });

  it('names the same tree as the picture from above', () => {
    for (const [c, r] of tiles) {
      const name = treeAt(c, r);
      if (name !== null) expect(greeneryAt(c, r).at(-1)).toBe(name);
    }
  });
});

describe('low plants in the street view', () => {
  it('keeps every flower bed on its tile', () => {
    const beds = new Set(tiles.map(([c, r]) => flowerBedAt(c, r)));
    beds.delete(null);
    expect(beds.size).toBe(8);
    for (const name of beds) {
      if (name === null) continue;
      const mesh = made((out) => { addFlowerBed(out, name, ...SPOT, 4); });
      expect(mesh.leaf / 3).toBeLessThan(140);
      for (const { x, y, z } of leavesOf(mesh)) {
        expect(Math.max(Math.abs(x - SPOT[0]), Math.abs(y - SPOT[1]))).toBeLessThan(0.7);
        expect(z - SPOT[2]).toBeLessThan(0.5);
      }
    }
  });

  it('lays a kerb round street trees and grass round the others', () => {
    const pit = made((out) => { addPit(out, ...SPOT, 3); });
    const verge = made((out) => { addVerge(out, ...SPOT, 0.07, 3); });
    expect(pit.solid).toBeGreaterThan(0);
    expect(pit.leaf).toBeGreaterThan(0);
    expect(verge.solid).toBe(0);
    expect(verge.box.x1 - verge.box.x0).toBeLessThan(1);
  });

  it('puts leaves where a tuft was drawn', () => {
    const mesh = made((out) => { addSprig(out, { at: SPOT, radius: 0.1, color: 0x5f8f5a, flower: false }); });
    for (const { x, y, z } of leavesOf(mesh)) expect(Math.hypot(x - SPOT[0], y - SPOT[1], z - SPOT[2])).toBeLessThan(0.3);
  });

  it('tells leaves and the flowers among them from knobs', () => {
    const drawn = (art: (g: G) => void): (string | undefined)[] => new SolidPen().draw(art).shapes.filter((s): s is Sticker => s.kind === 'sticker').map((s) => s.grows);
    expect(drawn((g) => {
      tuft(g, [1, 1, 10], 0.1, 0x5f8f5a);
      tuft(g, [1.05, 1, 14], 0.03, 0xf2708a);
      tuft(g, [5, 1, 14], 0.03, 0xf2d04a);
    })).toEqual(['leaf', 'flower', undefined]);
  });
});

describe('the foliage sheet', () => {
  it('cuts every picture out of its own part of a layer', () => {
    const cells = (Object.keys(listed.cells) as CellName[]).flatMap((name) => cellsOf(name));
    cells.forEach((one, i) => {
      expect(Math.min(one.x, one.y, 1 - one.x - one.w, 1 - one.y - one.h)).toBeGreaterThanOrEqual(-1e-3);
      expect(Math.min(one.foot, one.tip, one.wide, one.high)).toBeGreaterThan(0);
      expect(Math.max(one.foot, one.tip)).toBeLessThanOrEqual(1);
      const over = cells.slice(i + 1).filter((two) => two.layer === one.layer && Math.min(one.x + one.w, two.x + two.w) - Math.max(one.x, two.x) > 1e-3 && Math.min(one.y + one.h, two.y + two.h) - Math.max(one.y, two.y) > 1e-3);
      expect(over).toEqual([]);
    });
  });

  it('has a colour and something to show for every layer until its pictures come', () => {
    expect(LAYER_TONES).toHaveLength(FOLIAGE.layers);
    for (let layer = 0; layer < FOLIAGE.layers; layer++) {
      const cover = standIn(layer).filter((_, i) => i % 4 === 3);
      const share = cover.reduce((sum, a) => sum + a / 255, 0) / cover.length;
      if (BARK.has(layer)) expect(share).toBe(1);
      else {
        expect(share).toBeGreaterThan(0.15);
        expect(share).toBeLessThan(0.7);
      }
    }
  });
});
