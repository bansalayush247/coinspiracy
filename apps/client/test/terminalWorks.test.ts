import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { BERTH, CHUNK, DOCK_GEAR, TERMINAL } from '@byzantine-council/shared/city';
import { PARKED, drawForklift } from '../src/city/coopArt.js';
import { FORKLIFT, FORKLIFT_ROUND, GANTRY_ROUND, LIFT, forkliftAt, gantryAt } from '../src/city/gantryCycle.js';
import { QUAY_BOLLARDS } from '../src/city/quayArt.js';
import type { G } from '../src/city/scrapShapes.js';
import { CRANE_LEGS, SHIP, drawBoxShip, drawCraneLeg, drawCraneTop, terminalParts } from '../src/city/terminalArt.js';
import { addDocks } from '../src/drive/docksMesh.js';
import { STILL_AT, type DockPiece, type Stand } from '../src/drive/dockside.js';
import { finishLooks } from '../src/drive/finishes.js';
import { groundHeight } from '../src/drive/ground.js';
import { MeshWriter } from '../src/drive/mesh.js';
import { BONE_FLOATS, LOOK_BYTES, MOVE_BYTES, bonesAtRest, readSculpt, type Sculpt } from '../src/drive/sculpt.js';
import { SolidPen } from '../src/drive/solidPen.js';
import { CRANE_Y, dropAt, shipLies, terminalPieces } from '../src/drive/terminalWorks.js';
import { SEA_LEVEL, type V3 } from '../src/drive/types.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const fileOf = (name: string): string => join(import.meta.dirname, `../src/art/sculpts/${name}.bin`);
const known = new Map<string, Sculpt>();
const read = (name: string): Sculpt => {
  const model = known.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(fileOf(name)))).buffer);
  known.set(name, model);
  return model;
};

const PIECES = terminalPieces();
const MODELS = [...new Set(PIECES.map(({ model }) => model))];
const MOST_BYTES = 1350 * 1024;
// What is higher than this hangs over people's heads.
const HEADS = 1.05;
const SLACK = 0.06;
// The crane's motors and boxes stand out this far from its drawn legs, inside the fence, where nobody walks.
const MOTORS = 0.16;
const SHIP_PARTS = ['dock-ship', 'dock-ship-house', 'dock-ship-cargo'] as const;
const BOXES = ['dock-box-solan', 'dock-box-vance'] as const;

const pieceOf = (model: string): DockPiece => {
  const found = PIECES.find((piece) => piece.model === model);
  if (found === undefined) throw new Error(`no ${model}`);
  return found;
};

interface Point { readonly at: V3; readonly bone: number }
const shapes = new Map<string, readonly Point[]>();
const pointsOf = (name: string): readonly Point[] => {
  const before = shapes.get(name);
  if (before !== undefined) return before;
  const { levels: [level], step } = read(name);
  if (level === undefined) throw new Error(`${name} has no shape`);
  const places = new Int16Array(level.moves.buffer, level.moves.byteOffset, level.moves.byteLength / 2);
  const points = Array.from({ length: level.vertices }, (_, i): Point => {
    const first = i * (MOVE_BYTES / 2);
    return { at: [0, 1, 2].map((k) => (places[first + k] ?? 0) * step) as unknown as V3, bone: level.looks[i * LOOK_BYTES + 2] ?? 0 };
  });
  shapes.set(name, points);
  return points;
};
const boneOf = (model: string, name: string): readonly Point[] => {
  const bone = read(model).bones.indexOf(name);
  const own = pointsOf(model).filter((point) => point.bone === bone);
  if (own.length === 0) throw new Error(`${model} has nothing on ${name}`);
  return own;
};
const poseAt = ({ model, moves }: DockPiece, seconds: number): { readonly stand: Stand; readonly bones: Float32Array } => {
  const bones = bonesAtRest();
  return { stand: moves?.(seconds, bones, read(model).bones) ?? {}, bones };
};
const bent = (bones: Float32Array, { at: [x, y, z], bone }: Point): V3 => {
  const m = bones.subarray(bone * BONE_FLOATS, (bone + 1) * BONE_FLOATS);
  return [0, 4, 8].map((k) => (m[k] ?? 0) * x + (m[k + 1] ?? 0) * y + (m[k + 2] ?? 0) * z + (m[k + 3] ?? 0)) as unknown as V3;
};
const floorOf = ({ on, x, y }: DockPiece): number => (on === 'ground' ? groundHeight(x, y) : on === 'sea' ? SEA_LEVEL : on);
const inStreet = (piece: DockPiece, points: readonly Point[], seconds = STILL_AT): readonly V3[] => {
  const { stand, bones } = poseAt(piece, seconds);
  const heading = stand.heading ?? piece.heading;
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  return points.map((point) => {
    const [ahead, side, up] = bent(bones, point);
    return [(stand.x ?? piece.x) + ahead * c - side * s, (stand.y ?? piece.y) + ahead * s + side * c, floorOf(piece) + (stand.up ?? 0) + up];
  });
};
const span = (points: readonly V3[], k: 0 | 1 | 2): readonly [number, number] => points.reduce<readonly [number, number]>(([low, high], point) => [Math.min(low, point[k]), Math.max(high, point[k])], [Infinity, -Infinity]);
const middleOf = (points: readonly V3[], k: 0 | 1 | 2): number => span(points, k).reduce((a, b) => (a + b) / 2);
const farApart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const drawn = (draw: (g: G) => void): readonly V3[] => {
  const { shapes: flat, blocks } = new SolidPen().draw(draw);
  const corners = flat.flatMap((shape): readonly V3[] => (shape.kind === 'patch' ? shape.pts : shape.kind === 'rod' ? [shape.a, shape.b] : [shape.at]));
  // What lies on the ground is only a shadow.
  return [...corners, ...blocks.flatMap(({ x0, y0, z0, x1, y1, z1 }): V3[] => [[x0, y0, z0], [x1, y1, z1]])].filter(([, , z]) => z > 0.02);
};
const within = (points: readonly V3[], box: readonly V3[], what: string, slack = SLACK): void => {
  for (const k of [0, 1] as const) {
    const [[low, high], [from, to]] = [span(points, k), span(box, k)];
    expect(low, `${what}, ${k === 0 ? 'west' : 'north'}`).toBeGreaterThan(from - slack);
    expect(high, `${what}, ${k === 0 ? 'east' : 'south'}`).toBeLessThan(to + slack);
  }
};

const STANDING = PIECES.filter(({ moves, on }) => moves === undefined && on === 'ground');
const HANDS = [
  ['the fence and the gates along the road', ['dock-fence-north', 'dock-gates', 'dock-fence-stub']], ['the gate hut', ['dock-gate-hut']], ['the floodlight', ['dock-floodlight']],
  ['the waiting box', ['dock-box-kelpie']], ['the fence across the quay', ['dock-fence-east']],
] as const;

describe('what stands in the terminal', () => {
  it('has models for everything that is drawn there', () => {
    expect(HANDS).toHaveLength(terminalParts().length);
    expect(STANDING.map(({ model }) => model).sort()).toEqual([...HANDS.flatMap(([, models]) => models), 'dock-forklift-gas'].sort());
  });

  it.each(HANDS.map(([name, models], i) => ({ name, models, i })))('keeps $name where it is drawn', ({ name, models, i }) => {
    const part = terminalParts()[i];
    if (part === undefined) throw new Error('nothing drawn');
    const box = drawn(part.draw);
    const made = models.flatMap((model) => inStreet(pieceOf(model), pointsOf(model)));
    const ground = groundHeight((part.area[0] + part.area[2]) / 2, part.area[3]);
    within(made.filter(([, , z]) => z - ground < HEADS), box, name);
    expect(span(made, 2)[1] - ground).toBeGreaterThan(span(box, 2)[1] * 0.95);
    for (const k of [0, 1] as const) expect(Math.abs(middleOf(made, k) - middleOf(box, k)), name).toBeLessThan(0.09);
  });

  it('is coloured all over, and shaded where it stands still', () => {
    for (const { model } of PIECES) {
      const { slots } = read(model);
      const looks = finishLooks(slots, false);
      for (const slot of slots) expect(looks[slot]?.color, `${model} ${slot}`).toBe(parseInt(slot.slice(-6), 16));
    }
    for (const { model, shade } of STANDING) expect(shade, model).toBeDefined();
    for (const { model, shade, moves } of PIECES) if (moves !== undefined) expect(shade, model).toBeUndefined();
  });

  it('is small enough to fetch', () => {
    expect(MODELS.reduce((sum, model) => sum + statSync(fileOf(model)).size, 0)).toBeLessThan(MOST_BYTES);
  });

  it('is no longer drawn as well', () => {
    const corners = [[TERMINAL.c1, TERMINAL.r1], [BERTH.c1, BERTH.r1], [BERTH.c0, BERTH.r1], [21, 40]] as const;
    const chunks = new Set(corners.map(([c, r]) => `${String(Math.floor(c / CHUNK))} ${String(Math.floor(r / CHUNK))}`));
    const seen: V3[] = [];
    for (const key of chunks) {
      const [cx = 0, cy = 0] = key.split(' ').map(Number);
      const here = (c: number, r: number): boolean => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy;
      const steps = addDocks(new MeshWriter(), here, (draw) => { seen.push(...drawn(draw)); }, groundHeight);
      while (steps.next().done !== true);
    }
    expect(seen.filter(([x, y]) => x > TERMINAL.c0 && x < 22.2 && y > TERMINAL.r0 && y < BERTH.r1 + 1)).toEqual([]);
  });
});

describe('the ship', () => {
  it('lies in the berth as she is drawn', () => {
    const box = drawn(drawBoxShip).filter(([, , z]) => z > 0.2);
    for (const model of SHIP_PARTS) {
      const piece = pieceOf(model);
      expect([piece.x, piece.y, piece.on], model).toEqual([SHIP.x, SHIP.y, 'sea']);
      const made = inStreet(piece, pointsOf(model)).filter(([, , z]) => z > SEA_LEVEL + 0.02);
      const [[west, east], [from, to]] = [span(made, 0), span(box, 0)];
      expect(west, model).toBeGreaterThan(from - SLACK);
      expect(east, model).toBeLessThan(to + SLACK);
      const beam = Math.max(...made.filter(([, , z]) => z < HEADS).map(([, y]) => Math.abs(y - SHIP.y)));
      expect(beam, model).toBeLessThan(SHIP.half + SLACK);
    }
  });

  it('stirs all her parts alike, a little, and not at all in a still view', () => {
    expect(shipLies(STILL_AT)).toEqual({ up: 0, roll: 0, pitch: 0 });
    const hull = pieceOf('dock-ship');
    const rest = inStreet(hull, pointsOf(hull.model));
    for (const seconds of [3, 17.5, 44, 1000]) {
      const [first, ...others] = SHIP_PARTS.map((model) => {
        const { stand, bones } = poseAt(pieceOf(model), seconds);
        return [stand.up, ...bones.slice(0, BONE_FLOATS)];
      });
      for (const other of others) expect(other).toEqual(first);
      const off = inStreet(hull, pointsOf(hull.model), seconds).map((point, i) => farApart(point, rest[i] ?? point));
      expect(Math.max(...off)).toBeLessThan(0.05);
    }
  });

  it('is held by lines to the first and the last bollard of the quay', () => {
    const made = inStreet(pieceOf('dock-ship-lines'), pointsOf('dock-ship-lines'));
    const y = BERTH.r0 - 0.21;
    for (const x of [QUAY_BOLLARDS[0], QUAY_BOLLARDS[4]]) {
      const eye = made.filter((point) => Math.hypot(point[0] - x, point[1] - y) < 0.2);
      expect(eye.length).toBeGreaterThan(100);
      const [low, high] = span(eye, 2);
      expect(low).toBeGreaterThan(groundHeight(x, y));
      expect(high).toBeLessThan(groundHeight(x, y) + 0.286);
    }
  });

  it('turns her radar about its mast', () => {
    const piece = pieceOf('dock-ship-house');
    const own = boneOf(piece.model, 'radar');
    const rest = inStreet(piece, own);
    for (const seconds of [1, 2.3, 7, 31]) {
      const now = inStreet(piece, own, seconds);
      expect(Math.hypot(middleOf(now, 0) - middleOf(rest, 0), middleOf(now, 1) - middleOf(rest, 1))).toBeLessThan(0.05);
    }
  });
});

describe('the crane', () => {
  const crane = pieceOf('dock-crane');
  const trolley = pieceOf('dock-crane-trolley');
  const yard = groundHeight(crane.x, CRANE_Y);
  const moments = Array.from({ length: Math.ceil(GANTRY_ROUND / 0.4) }, (_, i) => i * 0.4);

  it('stands on its rails as it is drawn', () => {
    const { x } = gantryAt(STILL_AT);
    const legs = drawn((g) => { for (const leg of CRANE_LEGS) drawCraneLeg(g, x, leg); });
    const top = drawn((g) => { drawCraneTop(g, x); });
    const made = inStreet(crane, pointsOf('dock-crane'));
    within(made.filter(([, , z]) => z - yard < HEADS), legs, 'legs', MOTORS);
    expect(Math.abs(span(made, 2)[1] - yard - span(top, 2)[1])).toBeLessThan(0.45);
    const [[north, south], [from, to]] = [span(made, 1), span(top, 1)];
    expect(Math.abs(north - from)).toBeLessThan(0.15);
    expect(Math.abs(south - to)).toBeLessThan(0.15);
  });

  it('goes where the city says it goes, with its trolley, all day long', () => {
    for (const seconds of moments) {
      const now = gantryAt(seconds);
      expect(poseAt(crane, seconds).stand.x).toBe(now.x);
      expect(poseAt(trolley, seconds).stand).toMatchObject({ x: now.x, y: now.trolley });
    }
  });

  it('carries its boxes under the spreader, and finds them where it left them', () => {
    const under = boneOf('dock-crane-trolley', 'spreader');
    const hangs = Math.min(...under.map(({ at: [, , z] }) => z)) - LIFT.carry;
    for (const seconds of moments) {
      const now = gantryAt(seconds);
      const [low] = span(inStreet(trolley, under, seconds), 2);
      for (const i of [0, 1] as const) {
        const { stand } = poseAt(pieceOf(BOXES[i]), seconds);
        const rest = now.boxes[i];
        expect([stand.x, stand.y]).toEqual([rest.x, rest.y]);
        const lands = farApart([rest.x, rest.y, rest.z + LIFT.box], [now.x, now.trolley, now.spreader]) < 1e-9;
        if (now.held === i || lands) expect(low - hangs, `${BOXES[i]} at ${String(seconds)}`).toBeCloseTo(yard + (stand.up ?? 0) + LIFT.box, 2);
      }
    }
  });

  it('sets its boxes on the quay ashore and on the deck aboard', () => {
    const solan = pieceOf('dock-box-solan');
    const ashore = moments.find((seconds) => gantryAt(seconds).boxes[0].z === 0);
    if (ashore === undefined) throw new Error('never ashore');
    expect(poseAt(solan, ashore).stand.up).toBe(0);
    const start = gantryAt(0);
    const [box] = start.boxes;
    expect(yard + box.z + dropAt({ ...start, trolley: box.y, spreader: box.z + LIFT.box }, STILL_AT)).toBeCloseTo(SEA_LEVEL + box.z, 6);
  });

  it('draws its cable out to the trolley and its ropes down to the spreader', () => {
    for (const seconds of moments) {
      const [, end] = span(inStreet(crane, boneOf('dock-crane', 'festoon'), seconds), 1);
      expect(Math.abs(end - (gantryAt(seconds).trolley - 0.2)), `cable at ${String(seconds)}`).toBeLessThan(0.06);
      const [rope] = span(inStreet(trolley, boneOf('dock-crane-trolley', 'ropes'), seconds), 2);
      const [low, head] = span(inStreet(trolley, boneOf('dock-crane-trolley', 'spreader'), seconds), 2);
      expect(rope, `ropes at ${String(seconds)}`).toBeLessThan(head);
      expect(rope, `ropes at ${String(seconds)}`).toBeGreaterThan(low);
    }
  });

  it('rolls on its wheels', () => {
    const [early, late] = [17.5, 22];
    expect(gantryAt(early).x).not.toBeCloseTo(gantryAt(late).x, 1);
    for (const name of read('dock-crane').bones.filter((bone) => bone.startsWith('wheel'))) {
      const own = boneOf('dock-crane', name);
      const at = (seconds: number): readonly V3[] => own.map((point) => bent(poseAt(crane, seconds).bones, point));
      const [before, after] = [at(early), at(late)];
      expect(before).not.toEqual(after);
      for (const k of [0, 2] as const) expect(Math.abs(middleOf(before, k) - middleOf(after, k)), name).toBeLessThan(0.012);
    }
  });
});

describe('the forklifts', () => {
  const truck = pieceOf('dock-forklift-diesel');
  const load = pieceOf('dock-pallet-load');

  it('are two different machines, and the parked one is the co-op\'s', () => {
    expect(pointsOf('dock-forklift-gas').length).not.toBe(pointsOf('dock-forklift-diesel').length);
    const own = DOCK_GEAR.filter(({ kind }) => kind === 'forklift').map(({ box: { c0, r0 } }) => [c0 + PARKED.x, r0 + PARKED.y]);
    expect(PIECES.filter(({ model }) => model === 'dock-forklift-gas').map(({ x, y }) => [x, y])).toEqual(own);
  });

  it.each([['dock-forklift-gas', PARKED.forks], ['dock-forklift-diesel', forkliftAt(STILL_AT).forks]] as const)('keep the shape they are drawn in: %s', (model, forks) => {
    const box = drawn((g) => { drawForklift(g, { x: 0, y: 0, dir: 1, forks }); });
    const { bones } = poseAt(pieceOf(model), STILL_AT);
    const made = pointsOf(model).map((point) => bent(bones, point));
    within(made, box, model);
    const [low, high] = span(made, 2);
    expect(low).toBeGreaterThan(-0.01);
    expect(Math.abs(high - span(box, 2)[1])).toBeLessThan(SLACK);
  });

  it('works along its lane with the pallet on its forks', () => {
    const blades = boneOf(truck.model, 'carriage').filter(({ at: [ahead, , up] }) => ahead > 0.6 && up < 0.05);
    for (let seconds = 0; seconds < FORKLIFT_ROUND; seconds += 0.25) {
      const { x, forks, pallet } = forkliftAt(seconds);
      expect([poseAt(truck, seconds).stand.x, truck.y]).toEqual([x, FORKLIFT.lane]);
      const carried = poseAt(load, seconds).stand;
      expect(carried.x).toBe(pallet ?? x + FORKLIFT.reach);
      expect(carried.up).toBeGreaterThanOrEqual(0);
      const [, top] = span(inStreet(truck, blades, seconds), 2);
      expect(top - groundHeight(x, truck.y)).toBeCloseTo(forks + 0.03, 2);
    }
  });

  it('rolls on its wheels and turns its beacon', () => {
    for (const name of ['front', 'rear', 'beacon']) {
      const own = boneOf(truck.model, name);
      const at = (seconds: number): readonly V3[] => own.map((point) => bent(poseAt(truck, seconds).bones, point));
      const [before, after] = [at(3), at(4.4)];
      expect(before).not.toEqual(after);
      expect(Math.abs(middleOf(before, 0) - middleOf(after, 0)), name).toBeLessThan(0.012);
      expect(span(after, 2)[0], name).toBeGreaterThan(-0.012);
    }
  });
});

describe('everything that moves', () => {
  const STEP = 0.05;
  // No part of the terminal goes faster than this, in tiles a second.
  const FASTEST = 4;
  const FROM = STILL_AT + 0.3;

  it.each(PIECES.filter(({ moves }) => moves !== undefined))('goes round without a jump: $model', (piece) => {
    const some = pointsOf(piece.model).filter((_, i, { length }) => i % Math.ceil(length / 60) === 0);
    const round = piece.y === FORKLIFT.lane ? FORKLIFT_ROUND : GANTRY_ROUND;
    let before = inStreet(piece, some, FROM);
    let [most, when] = [0, 0];
    for (let seconds = FROM + STEP; seconds < FROM + round * 1.2; seconds += STEP) {
      const now = inStreet(piece, some, seconds);
      const gone = Math.max(...now.map((point, i) => farApart(point, before[i] ?? point)));
      if (gone > most) [most, when] = [gone, seconds];
      before = now;
    }
    expect(most, `at ${when.toFixed(2)}`).toBeLessThan(FASTEST * STEP);
  });

  it('has a bone for every part that moves by itself', () => {
    const rest = bonesAtRest();
    for (const { model, moves } of PIECES) {
      const { bones: names } = read(model);
      const bones = bonesAtRest();
      moves?.(14.7, bones, names);
      for (const [i, name] of names.entries()) {
        if (name !== 'root') expect(bones.slice(i * BONE_FLOATS, (i + 1) * BONE_FLOATS), `${model} ${name}`).not.toEqual(rest.slice(i * BONE_FLOATS, (i + 1) * BONE_FLOATS));
      }
    }
  });
});
