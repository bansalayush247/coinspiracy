import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { DOCK_GROUND, JETTIES, LOOSE_CARGO, MOORINGS } from '@byzantine-council/shared/city';
import { AFLOAT, BOAT_LOOKS, BOAT_SCALE, mooringEnds } from '../src/city/docksLife.js';
import { drawMoleGlow, harbourLamps, jettyEdgeAt, quayFixtures, wallGearAt } from '../src/city/quayArt.js';
import { STILL_AT, type DockPiece } from '../src/drive/dockside.js';
import { groundHeight } from '../src/drive/ground.js';
import { isWet } from '../src/drive/groundLevels.js';
import { BOAT_RAILS, FLASH, HUNG, LINES, quayPieces, toWater } from '../src/drive/quayside.js';
import { BONE_FLOATS, LOOK_BYTES, MOVE_BYTES, bonesAtRest, readSculpt, type Sculpt } from '../src/drive/sculpt.js';
import { SolidPen, type Sticker } from '../src/drive/solidPen.js';
import { SEA_LEVEL } from '../src/drive/types.js';
import { shipModel, swellAt } from '../src/drive/vehicles.js';
import { TALL } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

type Point = readonly [number, number, number];

const PIECES = quayPieces();
const LOOSE = 0.051;
const HALF_TILE = 0.5;
const MOST_CARGO_HIGH = 0.9;

const known = new Map<string, Sculpt>();
const read = (name: string): Sculpt => {
  const model = known.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(join(import.meta.dirname, `../src/art/sculpts/${name}.bin`)))).buffer);
  known.set(name, model);
  return model;
};
const pointsOf = (name: string): readonly { readonly at: Point; readonly slot: string }[] => {
  const { levels: [level], step, slots } = read(name);
  if (level === undefined) throw new Error(`${name} has no points`);
  const places = new Int16Array(level.moves.slice().buffer);
  return Array.from({ length: level.vertices }, (_, i) => {
    const at = (k: number): number => (places[(i * MOVE_BYTES) / 2 + k] ?? 0) * step;
    return { at: [at(0), at(1), at(2)], slot: slots[level.looks[i * LOOK_BYTES] ?? 0] ?? '' };
  });
};
const named = (start: string): readonly DockPiece[] => PIECES.filter(({ model }) => model.startsWith(`dock-${start}`));
const shapes = (start: string): number => new Set(named(start).map(({ model }) => model.replace(/-tied$/, ''))).size;
const standsAt = (x: number, y: number, start = ''): readonly DockPiece[] => named(start).filter((p) => Math.hypot(p.x - x, p.y - y) < 1e-6);
const only = (pieces: readonly DockPiece[], what: string): DockPiece => {
  expect(pieces, what).toHaveLength(1);
  const [piece] = pieces;
  if (piece === undefined) throw new Error(`no ${what}`);
  return piece;
};
const heightOf = ({ on }: DockPiece): number => (typeof on === 'number' ? on : NaN);
const tiles = Array.from({ length: DOCK_GROUND.r1 - DOCK_GROUND.r0 + 1 }, (_, r) =>
  Array.from({ length: DOCK_GROUND.c1 - DOCK_GROUND.c0 + 1 }, (__, c) => [DOCK_GROUND.c0 + c, DOCK_GROUND.r0 + r] as const)).flat();
const through = (bones: Float32Array, bone: number, [x, y, z]: Point): Point => {
  const m = bones.subarray(bone * BONE_FLOATS, (bone + 1) * BONE_FLOATS);
  const row = (n: number): number => (m[n * 4] ?? 0) * x + (m[n * 4 + 1] ?? 0) * y + (m[n * 4 + 2] ?? 0) * z + (m[n * 4 + 3] ?? 0);
  return [row(0), row(1), row(2)];
};

describe('what stands along the quays', () => {
  const KINDS = { bollard: 'bollard-', pile: 'pile-', buoy: 'lifebuoy-', beacon: 'light-', coil: 'coil-' } as const;
  const fixtures = quayFixtures(false).flatMap((f) => (f.kind === 'lamp' ? [] : [{ ...f, start: KINDS[f.kind] }]));

  it('is one model for every thing drawn, where it is drawn, on the ground', () => {
    for (const { x, y, kind, start } of fixtures) expect(only(standsAt(x, y, start), `${kind} at ${String(x)}, ${String(y)}`).on).toBe('ground');
    for (const start of Object.values(KINDS)) expect(named(start), start).toHaveLength(fixtures.filter((f) => f.start === start).length);
  });

  it('is no wider and no higher than its drawing, but for a rope that is let fall', () => {
    for (const { x, y, wide, high, start, roped = false } of fixtures) {
      const { model } = only(standsAt(x, y, start), start);
      const { x0, y0, x1, y1, top } = read(model).box;
      expect(top, model).toBeLessThan(high + LOOSE);
      if (!roped && start !== 'coil-') expect(Math.max(-x0, -y0, x1, y1), model).toBeLessThan(wide / 2 + LOOSE);
    }
  });

  it('has rope where the drawing has rope, and nowhere else', () => {
    for (const { x, y, kind, start, roped = false } of fixtures) {
      const { model } = only(standsAt(x, y, start), start);
      if (kind === 'bollard') expect(model.endsWith('-tied'), model).toBe(roped);
      if (kind === 'pile') expect(/-(turns|hitch)$/.test(model), model).toBe(roped);
    }
  });

  it('differs in shape from its neighbours', () => {
    expect([shapes('bollard-'), shapes('pile-'), shapes('lifebuoy-'), shapes('light-'), shapes('coil-')]).toEqual([5, 5, 2, 2, 3]);
    for (const start of ['bollard-', 'lifebuoy-', 'light-', 'coil-']) {
      const all = named(start);
      for (const [i, { model }] of all.entries()) expect(model, `${start}${String(i)}`).not.toBe(all[i + 1]?.model);
    }
  });

  it('turns its bollards to the water', () => {
    for (const { x, y, heading, model } of named('bollard-')) {
      expect(heading, model).toBe(toWater(x, y));
      expect(isWet(Math.floor(x + Math.cos(heading)), Math.floor(y + Math.sin(heading))), `${model} at ${String(x)}, ${String(y)}`).toBe(true);
    }
  });

  it('has its two lights where the harbour lamps shine', () => {
    const moles = harbourLamps().filter(({ kind }) => kind === 'mole');
    expect(moles).toHaveLength(2);
    for (const { base: [x, y], head } of moles) {
      const { model } = only(standsAt(x, y, 'light-'), 'light');
      const lens = pointsOf(model).filter(({ slot }) => slot.startsWith('night-')).map(({ at }) => at[2]);
      expect(Math.min(...lens), model).toBeLessThan(head[2] / TALL);
      expect(Math.max(...lens), model).toBeGreaterThan(head[2] / TALL);
    }
  });

  it('has a glow of the lights hang round their lanterns after dark', () => {
    for (const { base: [x, y], head, color } of harbourLamps().filter(({ kind }) => kind === 'mole')) {
      const halos = new SolidPen().draw((g) => { drawMoleGlow(g, x, y, color); }).shapes.filter((shape): shape is Sticker => shape.kind === 'sticker' && shape.halo);
      expect(halos.length).toBeGreaterThan(0);
      for (const { at } of halos) for (const [i, n] of [x, y, head[2] / TALL].entries()) expect(at[i]).toBeCloseTo(n, 2);
    }
  });
});

describe('what hangs on the walls', () => {
  it('is a ladder or a tyre wherever one is drawn, level with the quay', () => {
    const drawn = tiles.flatMap(([c, r]) => {
      const gear = wallGearAt(c, r);
      return gear === null ? [] : [{ ...gear, floor: groundHeight(c + HALF_TILE, r + HALF_TILE) }];
    });
    for (const { kind, jetty, x, y, floor } of drawn) {
      const { model, on, heading } = only(standsAt(x, y, kind === 'ladder' ? 'ladder-' : 'fender-'), `${kind} at ${String(x)}, ${String(y)}`);
      expect(model.endsWith('-jetty'), model).toBe(jetty);
      expect([on, heading], model).toEqual([floor - HUNG, 0]);
    }
    expect(named('ladder-').length + named('fender-').length).toBe(drawn.length);
    expect([shapes('ladder-'), shapes('fender-')]).toEqual([2, 3]);
  });

  it('has its ladders reach down into the water', () => {
    for (const piece of named('ladder-')) expect(heightOf(piece) + Math.min(...pointsOf(piece.model).map(({ at }) => at[2])), piece.model).toBeLessThan(SEA_LEVEL);
  });

  it('has a rail along every edge of the jetties over water, and none twice', () => {
    const covers = ({ x, y, heading, model }: DockPiece): readonly string[] => {
      const { x0, x1 } = read(model).box;
      const [ux, uy] = [Math.cos(heading), Math.sin(heading)];
      return [x0 / 2, x1 / 2].map((at) => [Math.floor(x + ux * at + uy * 0.1), Math.floor(y + uy * at - ux * 0.1), Math.round(-uy) + 0, Math.round(ux) + 0].join(' '));
    };
    const drawn = tiles.flatMap(([c, r]) => ([[0, 1], [0, -1], [-1, 0], [1, 0]] as const).filter(([dc, dr]) => jettyEdgeAt(c, r, dc, dr)).map(([dc, dr]) => [c, r, dc, dr].join(' ')));
    expect([...named('edge-').flatMap(covers)].sort()).toEqual([...drawn].sort());
    expect(shapes('edge-')).toBe(3);
  });
});

describe('what floats', () => {
  const buoys = AFLOAT.map(({ x, y, color, big }) => ({ color, big, piece: only(PIECES.filter((p) => p.on === 'sea' && p.x === x && p.y === y), 'buoy') }));

  it('is a buoy where each is drawn, red cans to one side of the channel and green cones to the other', () => {
    expect(PIECES.filter(({ on }) => on === 'sea')).toHaveLength(AFLOAT.length);
    for (const { color, big, piece: { model } } of buoys) {
      expect(model.startsWith(big ? 'dock-channel-' : 'dock-mooring-'), model).toBe(true);
      if (big) expect(model).toBe(color === 0x3f9266 ? 'dock-channel-cone' : 'dock-channel-can');
    }
    expect([shapes('channel-'), shapes('mooring-')]).toEqual([2, 3]);
  });

  it('rides the swell as the ships do, and lies still for those who ask for less motion', () => {
    const moments = Array.from({ length: 80 }, (_, i) => i / 4);
    const most = Math.max(...moments.map((s) => Math.abs(swellAt(s, 0).up)));
    for (const { piece: { model, moves } } of buoys) {
      const { bones: names } = read(model);
      const highest = Math.max(...moments.map((s) => moves?.(s, bonesAtRest(), names).up ?? 0));
      expect(highest, model).toBeGreaterThan(most * 0.9);
      expect(highest, model).toBeLessThan(most * 1.5);
      const bones = bonesAtRest();
      expect(moves?.(STILL_AT, bones, names).up, model).toBe(0);
      for (const [i, rest] of bonesAtRest().entries()) expect(bones[i], model).toBeCloseTo(rest, 6);
    }
  });

  it('flashes the lamps of the channel, each in its own time', () => {
    const steps = 60;
    const lit = buoys.filter(({ big }) => big).map(({ piece: { model, moves } }) => {
      const { bones: names } = read(model);
      const lamp = names.indexOf('flash');
      expect(lamp, model).toBeGreaterThanOrEqual(0);
      return Array.from({ length: steps }, (_, i) => {
        const bones = bonesAtRest();
        moves?.((i / steps + 7) * FLASH.every, bones, names);
        return (bones[lamp * BONE_FLOATS] ?? 0) > 0.5;
      });
    });
    for (const one of lit) expect(one.filter(Boolean).length / steps).toBeCloseTo(FLASH.lit / FLASH.every, 1);
    expect(new Set(lit.map(String)).size).toBe(lit.length);
  });
});

describe('the lines of the boats', () => {
  const lines = named('line-');
  const boatOf = ({ x, y, model }: DockPiece): { readonly boat: (typeof MOORINGS)[number]; readonly seed: (typeof BOAT_LOOKS)[number] } => {
    const which = MOORINGS.findIndex((m) => mooringEnds(m, JETTIES).some(({ jetty }) => jetty[0] === x && Math.abs(jetty[1] - y) < LOOSE));
    const [boat, seed] = [MOORINGS[which], BOAT_LOOKS[which]];
    if (boat === undefined || seed === undefined) throw new Error(`${model} holds no boat`);
    return { boat, seed };
  };

  it('are two for every boat, made fast where they are drawn on the jetty', () => {
    expect(lines).toHaveLength(MOORINGS.length * 2);
    for (const mooring of MOORINGS) {
      const ends = mooringEnds(mooring, JETTIES).map(({ jetty: [x, y] }) => only(lines.filter((p) => p.x === x && Math.abs(p.y - y) < LOOSE), 'line').model);
      expect([...ends].sort()).toEqual([LINES.bow.model, LINES.stern.model]);
    }
  });

  it.each(Object.values(LINES))('$model reaches as far as the street thinks it does', ({ model, long, high }) => {
    const { bones, box } = read(model);
    expect(bones).toEqual(expect.arrayContaining(['line', 'aboard']));
    expect(Math.abs(box.x1 - long)).toBeLessThan(LOOSE);
    expect(Math.abs(box.top - high)).toBeLessThan(LOOSE);
  });

  it.each(BOAT_LOOKS)('end on the rail of boat %i as she is built', (seed) => {
    const name = shipModel('fishing', seed);
    if (name === null) throw new Error(`no boat ${String(seed)}`);
    const points = pointsOf(`ship-${name}`);
    for (const [ahead, side, up] of Object.values(BOAT_RAILS[seed])) {
      for (const way of [-1, 1]) {
        const near = points.filter(({ at: [x, y, z] }) => Math.abs(x - ahead) < 0.12 && Math.abs(y * way - side) < 0.06 && Math.abs(z - up) < 0.07);
        expect(near.length, `${name} at ${String(ahead)}`).toBeGreaterThan(0);
      }
    }
  });

  it('stay fast on the jetty and go with the boat', () => {
    for (const line of lines) {
      const { model, x, y, heading, moves } = line;
      const { bones: names } = read(model);
      const kind = model === LINES.bow.model ? 'bow' : 'stern';
      const { long, high } = LINES[kind];
      const { boat, seed } = boatOf(line);
      const [ahead, side, up] = BOAT_RAILS[seed][kind];
      for (const seconds of [0, 1.3, 4.1, STILL_AT]) {
        const bones = bonesAtRest();
        moves?.(seconds, bones, names);
        expect(through(bones, names.indexOf('line'), [0, 0, 0]), model).toEqual([0, 0, 0]);
        const [u, v, w] = through(bones, names.indexOf('line'), [long, 0, high]);
        const aboard = through(bones, names.indexOf('aboard'), [long, 0, high]);
        for (const [i, n] of [u, v, w].entries()) expect(n, model).toBeCloseTo(aboard[i] ?? NaN, 5);
        const [ex, ey, ez] = [x + u * Math.cos(heading) - v * Math.sin(heading), y + u * Math.sin(heading) + v * Math.cos(heading), heightOf(line) + w];
        const swell = seconds === STILL_AT ? 0 : swellAt(seconds, seed).up;
        expect(Math.abs(Math.abs(ex - boat.x) - Math.abs(ahead) * BOAT_SCALE), model).toBeLessThan(LOOSE);
        expect(Math.abs(Math.abs(ey - boat.y) - side * BOAT_SCALE), model).toBeLessThan(LOOSE);
        expect(Math.abs(ez - (SEA_LEVEL + up * BOAT_SCALE + swell)), model).toBeLessThan(LOOSE);
        expect(Math.sign(ey - boat.y), model).toBe(Math.sign(y - boat.y));
      }
    }
  });
});

describe('loose cargo', () => {
  it('stands in the middle of its tile and within it', () => {
    for (const { kind, c, r } of LOOSE_CARGO) {
      const { model, on } = only(standsAt(c + HALF_TILE, r + HALF_TILE), `${kind} at ${String(c)}, ${String(r)}`);
      expect(model).toContain(`dock-${kind}`);
      expect(on).toBe('ground');
      const { x0, y0, x1, y1, top } = read(model).box;
      expect(Math.max(-x0, -y0, x1, y1), model).toBeLessThan(HALF_TILE);
      expect(top, model).toBeLessThan(MOST_CARGO_HIGH);
    }
  });

  it('is never the same twice running', () => {
    expect([shapes('drums-'), shapes('pallets-'), shapes('crates-'), shapes('reel-')]).toEqual([3, 3, 3, 2]);
    for (const start of ['drums-', 'pallets-', 'crates-', 'reel-']) {
      const all = named(start);
      for (const [i, { model }] of all.entries()) expect(model).not.toBe(all[i + 1]?.model);
    }
  });
});

describe('all of it', () => {
  it('is put in the street once', () => {
    const places = PIECES.map(({ model, x, y }) => `${model} ${x.toFixed(3)} ${y.toFixed(3)}`);
    expect(new Set(places).size).toBe(places.length);
  });

  it('has a soft shade at the feet of whatever stands on the ground, and only there', () => {
    for (const { model, on, shade } of PIECES) expect(shade !== undefined, model).toBe(on === 'ground');
  });
});
