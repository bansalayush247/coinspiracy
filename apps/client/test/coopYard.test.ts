import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { DOCK_GEAR, type DockGear } from '@byzantine-council/shared/city';
import { GEAR_LOOKS, drawGear } from '../src/city/coopArt.js';
import { coopPieces } from '../src/drive/coopYard.js';
import { STILL_AT, type DockPiece } from '../src/drive/dockside.js';
import { finishLooks } from '../src/drive/finishes.js';
import { isWet } from '../src/drive/groundLevels.js';
import { BONE_FLOATS, LOOK_BYTES, MOVE_BYTES, bonesAtRest, readSculpt, type Sculpt } from '../src/drive/sculpt.js';
import { SolidPen } from '../src/drive/solidPen.js';
import type { V3 } from '../src/drive/types.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const fileOf = (name: string): string => join(import.meta.dirname, `../src/art/sculpts/${name}.bin`);
const known = new Map<string, Sculpt>();
const read = (name: string): Sculpt => {
  const model = known.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(fileOf(name)))).buffer);
  known.set(name, model);
  return model;
};

const GEAR = DOCK_GEAR.filter(({ kind }) => kind !== 'forklift');
const PIECES = coopPieces();
const PAIRS = GEAR.map((gear, i) => {
  const piece = PIECES[i];
  if (piece === undefined) throw new Error(`nothing for the ${gear.kind}`);
  return { gear, piece, name: `${gear.kind} at ${String(gear.box.c0)},${String(gear.box.r0)}` };
});
const MODELS = [...new Set(PIECES.map(({ model }) => model))];
const MOST_BYTES = 900 * 1024;
// What is higher than this hangs over people's heads.
const HEADS = 1.05;
const SLACK = 0.05;
// How far the ends of what stirs may shift.
const HELD = 0.025;

interface Point { readonly at: V3; readonly bone: number }
const pointsOf = (name: string): readonly Point[] => {
  const { levels: [level], step } = read(name);
  if (level === undefined) throw new Error(`${name} has no shape`);
  const places = new Int16Array(level.moves.buffer, level.moves.byteOffset, level.moves.byteLength / 2);
  return Array.from({ length: level.vertices }, (_, i) => {
    const first = i * (MOVE_BYTES / 2);
    return { at: [0, 1, 2].map((k) => (places[first + k] ?? 0) * step) as unknown as V3, bone: level.looks[i * LOOK_BYTES + 2] ?? 0 };
  });
};
const inStreet = ({ x, y, heading }: DockPiece, [ahead, side, up]: V3): V3 => {
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  return [x + ahead * c - side * s, y + ahead * s + side * c, up];
};
const drawnTop = (gear: DockGear): number => {
  const { shapes, blocks } = new SolidPen().draw((g) => { drawGear(g, gear); });
  const heights = shapes.flatMap((shape) => (shape.kind === 'patch' ? shape.pts.map(([, , z]) => z) : shape.kind === 'rod' ? [shape.a[2], shape.b[2]] : [shape.at[2]]));
  return Math.max(...heights, ...blocks.map(({ z1 }) => z1));
};
const moved = (bones: Float32Array, { at: [x, y, z], bone }: Point): V3 => {
  const m = bones.subarray(bone * BONE_FLOATS, (bone + 1) * BONE_FLOATS);
  return [0, 4, 8].map((k) => (m[k] ?? 0) * x + (m[k + 1] ?? 0) * y + (m[k + 2] ?? 0) * z + (m[k + 3] ?? 0)) as unknown as V3;
};
const MOMENTS = Array.from({ length: 200 }, (_, i) => i * 0.37);

describe('the co-op and the boatyard in the street', () => {
  it('have a model for every piece of gear but the forklift, in the middle of its tiles', () => {
    expect(PIECES).toHaveLength(GEAR.length);
    for (const { gear: { box: { c0, r0, c1, r1 } }, piece, name } of PAIRS) {
      expect([piece.x, piece.y, piece.on], name).toEqual([(c0 + c1 + 1) / 2, (r0 + r1 + 1) / 2, 'ground']);
    }
  });

  it('show no two things of a kind in the same shape', () => {
    expect(MODELS).toHaveLength(PIECES.length);
    const sizes = MODELS.map((model) => JSON.stringify(read(model).box));
    expect(new Set(sizes).size).toBe(MODELS.length);
  });

  it.each(PAIRS)('keep the $name inside its tiles wherever people walk', ({ gear: { box: { c0, r0, c1, r1 } }, piece }) => {
    for (const { at } of pointsOf(piece.model)) {
      const [x, y, z] = inStreet(piece, at);
      expect(z).toBeGreaterThan(-SLACK);
      if (z > HEADS || isWet(Math.floor(x), Math.floor(y))) continue;
      expect(x).toBeGreaterThan(c0 - SLACK);
      expect(x).toBeLessThan(c1 + 1 + SLACK);
      expect(y).toBeGreaterThan(r0 - SLACK);
      expect(y).toBeLessThan(r1 + 1 + SLACK);
    }
  });

  it.each(PAIRS)('make the $name about as high as it is drawn', ({ gear, piece }) => {
    const [{ top }, drawn] = [read(piece.model).box, drawnTop(gear)];
    expect(top).toBeGreaterThan(drawn * 0.85);
    expect(top).toBeLessThan(Math.max(drawn * 1.05, GEAR_LOOKS[gear.kind].high) + SLACK);
  });

  it('are coloured all over and shaded at their feet', () => {
    for (const { model, shade } of PIECES) {
      const { slots } = read(model);
      const looks = finishLooks(slots, false);
      for (const slot of slots) expect(looks[slot]?.color, `${model} ${slot}`).toBe(parseInt(slot.slice(-6), 16));
      expect(shade, model).toBeDefined();
    }
  });

  it('are small enough to fetch', () => {
    expect(MODELS.reduce((sum, model) => sum + statSync(fileOf(model)).size, 0)).toBeLessThan(MOST_BYTES);
  });
});

describe('the wind in the yard', () => {
  const STIRRED = PIECES.filter(({ moves }) => moves !== undefined);

  it('stirs every part that has a bone of its own, and nothing else', () => {
    for (const { model, moves } of PIECES) {
      const { bones: names } = read(model);
      expect(moves !== undefined, model).toBe(names.length > 1);
      const bones = bonesAtRest();
      moves?.(1, bones, names);
      const rest = bonesAtRest();
      for (const [i, name] of names.entries()) {
        const changed = bones.slice(i * BONE_FLOATS, (i + 1) * BONE_FLOATS).some((v, k) => v !== rest[i * BONE_FLOATS + k]);
        expect(changed, `${model} ${name}`).toBe(name !== 'root');
      }
      expect(bones.slice(names.length * BONE_FLOATS)).toEqual(rest.slice(names.length * BONE_FLOATS));
    }
  });

  it.each(STIRRED)('moves $model a little, and never where it is made fast', ({ model, moves }) => {
    const { bones: names } = read(model);
    const points = pointsOf(model);
    for (const [bone, name] of names.entries()) {
      if (name === 'root') continue;
      const own = points.filter((point) => point.bone === bone);
      const top = Math.max(...own.map(({ at }) => at[2]));
      const low = Math.min(...own.map(({ at }) => at[2]));
      const mast = Math.max(...own.map(({ at }) => at[0]));
      const fast = own.filter(({ at }) => (name === 'flag' ? at[0] > mast - 0.01 : at[2] > top - 0.01 || (name === 'slap' && at[2] < low + 0.01)));
      expect(fast.length, name).toBeGreaterThan(0);
      let most = 0;
      for (const seconds of MOMENTS) {
        const bones = bonesAtRest();
        moves?.(seconds, bones, names);
        const off = (point: Point): number => Math.hypot(...moved(bones, point).map((v, k) => v - (point.at[k] ?? 0)));
        for (const point of fast) expect(off(point), `${name} at ${String(seconds)}`).toBeLessThan(HELD);
        most = Math.max(most, ...own.map(off));
      }
      expect(most, name).toBeGreaterThan(0.01);
      expect(most, name).toBeLessThan(0.12);
    }
  });

  it('blows the tarpaulin away from the hull and never into it', () => {
    const cutter = STIRRED.find(({ model }) => model === 'dock-yacht-cutter');
    if (cutter?.moves === undefined) throw new Error('no cutter');
    const { bones: names } = read(cutter.model);
    const hem = pointsOf(cutter.model).filter(({ bone }) => names[bone] === 'flap');
    for (const seconds of [...MOMENTS, STILL_AT]) {
      const bones = bonesAtRest();
      cutter.moves(seconds, bones, names);
      for (const point of hem) expect(moved(bones, point)[1]).toBeGreaterThan(point.at[1] - 0.005);
    }
  });
});
