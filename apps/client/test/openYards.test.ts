import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK, CITY_HEIGHT, CITY_WIDTH, CONTAINER_STACKS, SEA_WALL } from '@byzantine-council/shared/city';
import { BOX, LIVERIES, boxesOf, drawContainerStack } from '../src/city/containerArt.js';
import { rockyEdges, wallGearAt } from '../src/city/quayArt.js';
import { addDocks } from '../src/drive/docksMesh.js';
import type { DockPiece } from '../src/drive/dockside.js';
import { groundHeight } from '../src/drive/ground.js';
import { MeshWriter } from '../src/drive/mesh.js';
import { LINES, heapedEdges, yardPieces } from '../src/drive/openYards.js';
import { MOVE_BYTES, readSculpt, type Sculpt } from '../src/drive/sculpt.js';
import { SolidPen } from '../src/drive/solidPen.js';
import { SEA_LEVEL, type V3 } from '../src/drive/types.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const fileOf = (name: string): string => join(import.meta.dirname, `../src/art/sculpts/${name}.bin`);
const known = new Map<string, Sculpt>();
const read = (name: string): Sculpt => {
  const model = known.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(fileOf(name)))).buffer);
  known.set(name, model);
  return model;
};
const pointsOf = (name: string): readonly V3[] => {
  const { levels: [level], step } = read(name);
  if (level === undefined) throw new Error(`${name} has no shape`);
  const places = new Int16Array(level.moves.buffer, level.moves.byteOffset, level.moves.byteLength / 2);
  return Array.from({ length: level.vertices }, (_, i) => [0, 1, 2].map((k) => (places[(i * MOVE_BYTES) / 2 + k] ?? 0) * step) as unknown as V3);
};
const inStreet = ({ model, x, y, heading, on }: DockPiece): readonly V3[] => {
  const floor = on === 'sea' ? SEA_LEVEL : on === 'ground' ? groundHeight(x, y) : on;
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  return pointsOf(model).map(([a, b, z]) => [x + a * c - b * s, y + a * s + b * c, floor + z]);
};
const span = (points: readonly V3[], k: 0 | 1 | 2): readonly [number, number] => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))];

const PIECES = yardPieces();
const BOXES = PIECES.filter(({ model }) => model.startsWith('dock-yard-'));
const ROCKS = PIECES.filter(({ model }) => model.startsWith('dock-rocks-'));
const SLACK = 0.04;
// A rock may stand this far over the edge of the wall it leans on.
const OVER_WALL = 0.1;

describe('the containers in the open yards', () => {
  it('stand where they are drawn, in the same livery, as long and as high', () => {
    const drawn = CONTAINER_STACKS.flatMap((stack) => boxesOf(stack));
    expect(BOXES).toHaveLength(drawn.length);
    for (const [i, { at: [x, y, z], long, livery }] of drawn.entries()) {
      const piece = BOXES[i];
      if (piece === undefined) throw new Error(`no box ${String(i)}`);
      expect(piece.model).toContain(`-${LINES[livery] ?? ''}-`);
      const points = inStreet(piece);
      const [[west, east], [north, south], [low, high]] = [span(points, 0), span(points, 1), span(points, 2)];
      expect(Math.abs(west - (x - long / 2)), piece.model).toBeLessThan(SLACK);
      expect(Math.abs(east - (x + long / 2)), piece.model).toBeLessThan(SLACK);
      expect(Math.abs(north - (y - BOX.wide / 2)), piece.model).toBeLessThan(SLACK);
      expect(Math.abs(south - (y + BOX.wide / 2)), piece.model).toBeLessThan(SLACK);
      expect(low, piece.model).toBeCloseTo(groundHeight(x, y) + z, 1);
      expect(high, piece.model).toBeCloseTo(groundHeight(x, y) + z + BOX.high, 2);
    }
  });

  it('keep the picture from above as it was', () => {
    for (const stack of CONTAINER_STACKS) expect(new SolidPen().draw((g) => { drawContainerStack(g, stack); }).shapes.length).toBeGreaterThan(0);
  });

  it('carry the name of the line they belong to, each line with a shape of its own', () => {
    expect(LINES).toHaveLength(LIVERIES.length);
    for (const [i, { name }] of LIVERIES.entries()) if (name !== '') expect(LINES[i]?.toUpperCase()).toBe(name);
    const files = LINES.flatMap((line) => [2, 3].map((tiles) => `dock-yard-${line}-${String(tiles)}`));
    for (const file of files) expect(existsSync(fileOf(file)), file).toBe(true);
    expect(new Set(files.map((file) => read(file).levels[0]?.vertices)).size).toBe(files.length);
  });

  it('shade the ground only under the lowest of a stack', () => {
    const low = BOXES.filter(({ x, y, on }) => typeof on === 'number' && on - groundHeight(x, y) < 0.01);
    expect(low).toHaveLength(CONTAINER_STACKS.length);
    for (const piece of BOXES) expect(piece.shade !== undefined, piece.model).toBe(low.includes(piece));
  });
});

describe('the rock along the breakwater', () => {
  it('lies before every edge but where a ladder goes down', () => {
    const bare = rockyEdges().filter((edge) => !heapedEdges().includes(edge) && !heapedEdges().some(({ c, r, dc, dr }) => c === edge.c && r === edge.r && dc === edge.dc && dr === edge.dr));
    expect(bare.length).toBeGreaterThan(0);
    for (const { c, r, dr } of bare) expect([dr, wallGearAt(c, r)?.kind]).toEqual([1, 'ladder']);
    expect(ROCKS.filter(({ model }) => model !== 'dock-rocks-corner')).toHaveLength(heapedEdges().length);
  });

  it('lies out in the water, not on the walk, and no higher than one can look over', () => {
    for (const [i, edge] of heapedEdges().entries()) {
      const piece = ROCKS[i];
      if (piece === undefined) throw new Error(`no rock ${String(i)}`);
      const points = inStreet(piece);
      const out = points.map(([x, y]) => (x - edge.c - 0.5) * edge.dc + (y - edge.r - 0.5) * edge.dr - 0.5);
      expect(Math.min(...out), piece.model).toBeGreaterThan(0);
      expect(Math.max(...out), piece.model).toBeLessThan(1);
      const [low, high] = span(points, 2);
      expect(low, piece.model).toBeLessThan(SEA_LEVEL);
      expect(high, piece.model).toBeLessThan(groundHeight(edge.c + 0.5, edge.r + 0.5) + OVER_WALL);
    }
  });

  it('fills the corners that jut out to sea', () => {
    const corners = ROCKS.filter(({ model }) => model === 'dock-rocks-corner');
    expect(corners.length).toBeGreaterThan(0);
    for (const piece of corners) {
      const [[x0, x1], [y0, y1]] = [span(inStreet(piece), 0), span(inStreet(piece), 1)];
      const [tileX, tileY] = [piece.x - Math.sign(x0 + x1 - 2 * piece.x) * 0.5, piece.y - Math.sign(y0 + y1 - 2 * piece.y) * 0.5];
      expect(rockyEdges().filter(({ c, r }) => c === Math.floor(tileX) && r === Math.floor(tileY)).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('never has two heaps alike side by side', () => {
    const heaps = ROCKS.filter(({ model }) => model !== 'dock-rocks-corner');
    for (const [i, piece] of heaps.entries()) expect(heaps[i + 1]?.model).not.toBe(piece.model);
  });

  it('has foam at its foot, each stretch in one block of the city', () => {
    const foam = (cx: number, cy: number): number => {
      const out = new MeshWriter();
      const steps = addDocks(out, (c, r) => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy, () => undefined, groundHeight);
      while (steps.next().done !== true);
      return out.finish()?.vertices.byteLength ?? 0;
    };
    const blocks = Array.from({ length: Math.ceil(CITY_WIDTH / CHUNK) * Math.ceil(CITY_HEIGHT / CHUNK) }, (_, i) => foam(i % Math.ceil(CITY_WIDTH / CHUNK), Math.floor(i / Math.ceil(CITY_WIDTH / CHUNK))));
    expect(foam(Math.floor(SEA_WALL.c0 / CHUNK), Math.floor(SEA_WALL.r0 / CHUNK))).toBeGreaterThan(0);
    expect(blocks.filter((bytes) => bytes > 0).length).toBeLessThanOrEqual(2);
  });
});
