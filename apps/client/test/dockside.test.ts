import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import { Dockside, STILL_AT, addDockShade, dockPiecesInStreet, fetchedFrom, type DockPiece } from '../src/drive/dockside.js';
import { FINISH_NAMES, finishLooks } from '../src/drive/finishes.js';
import { groundHeight } from '../src/drive/ground.js';
import { MeshWriter } from '../src/drive/mesh.js';
import { BONE_FLOATS, MOST, STUFFS, bonesAtRest, looksOf, readSculpt, type Sculpt, type SlotLook } from '../src/drive/sculpt.js';
import type { GpuSculpt, Sculpted } from '../src/drive/sculptPass.js';
import type { SculptShelf } from '../src/drive/shelf.js';
import { SEA_LEVEL } from '../src/drive/types.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const SCULPTS = join(import.meta.dirname, '../src/art/sculpts');
const MADE = readdirSync(SCULPTS).filter((file) => file.startsWith('dock-')).map((file) => file.replace(/\.bin$/, ''));
const MOST_BYTES = 4 * 1024 * 1024;
const LATER = 1000;
const PIECES = dockPiecesInStreet();
const MODELS = [...new Set(PIECES.map(({ model }) => model))];

const known = new Map<string, Sculpt>();
const read = (name: string): Sculpt => {
  const model = known.get(name) ?? readSculpt(new Uint8Array(gunzipSync(readFileSync(join(SCULPTS, `${name}.bin`)))).buffer);
  known.set(name, model);
  return model;
};
const shelf: Pick<SculptShelf, 'get' | 'looks'> = {
  get: (name) => {
    const { slots, bones, frames, box } = read(name);
    return { sculpt: { name, box } as unknown as GpuSculpt, slots, bones, frames, since: 0 };
  },
  looks: ({ slots }, _key, make) => looksOf(slots, make()),
};
const seen = (pieces: readonly DockPiece[], eye: { x: number; y: number }, more: { calm?: boolean; far?: number; seconds?: number } = {}): Sculpted[] => {
  const out: Sculpted[] = [];
  new Dockside(shelf, pieces).add(out, eye, more.seconds ?? LATER, { calm: more.calm ?? false, dark: false, far: more.far ?? 100 });
  return out;
};
const some = (more: Partial<DockPiece> = {}): DockPiece => ({ model: 'dock-bollard-tee', x: 20, y: 44, heading: 0.5, on: 'ground', ...more });

describe('the finishes of ships and dock gear', () => {
  it('are of stuffs the light knows', () => {
    const looks = finishLooks(FINISH_NAMES.map((name) => `${name}-336699`), false);
    for (const [slot, look] of Object.entries(looks)) {
      expect(look.color, slot).toBe(0x336699);
      expect(Object.keys(STUFFS), slot).toContain(look.stuff ?? 'plain');
    }
  });

  it('light cabins and night lamps only after dark, and lamps always', () => {
    const glow = (slot: string, dark: boolean): number => finishLooks([slot], dark)[slot]?.glow ?? 0;
    for (const slot of ['cabin-224466', 'night-ffeecc']) expect([glow(slot, false), glow(slot, true)], slot).toEqual([0, 1]);
    expect([glow('lamp-ff0000', false), glow('lamp-ff0000', true)]).toEqual([1, 1]);
  });

  it('leave a slot nobody knows a plain grey', () => {
    for (const slot of ['odd-112233', 'plate-zz', 'plate']) expect(finishLooks([slot], false)[slot]).toEqual<SlotLook>({ color: 0x808080 });
  });
});

describe('the pieces of the docks', () => {
  it('are all made, coloured by a finish, and within what the renderer holds', () => {
    for (const model of MODELS) {
      const { slots, bones, levels } = read(model);
      expect(levels.length, model).toBe(3);
      expect(slots.length, model).toBeLessThanOrEqual(MOST.slots);
      expect(bones.length, model).toBeLessThanOrEqual(MOST.bones);
      for (const slot of slots) expect(slot, model).toMatch(new RegExp(`^(${FINISH_NAMES.join('|')})-[0-9a-f]{6}$`));
    }
  });

  it('are all used, and small enough to fetch', () => {
    expect(MADE.filter((model) => !MODELS.includes(model))).toEqual([]);
    expect(MADE.reduce((sum, model) => sum + statSync(join(SCULPTS, `${model}.bin`)).size, 0)).toBeLessThan(MOST_BYTES);
  });

  it('stand on the map', () => {
    for (const { model, x, y, heading } of PIECES) {
      expect(x, model).toBeGreaterThan(-8);
      expect(x, model).toBeLessThan(CITY_WIDTH);
      expect(y, model).toBeGreaterThan(0);
      expect(y, model).toBeLessThan(CITY_HEIGHT);
      expect(Number.isFinite(heading), model).toBe(true);
    }
  });

  it('move only by bones they have, smoothly, and never into nothing', () => {
    for (const { model, moves } of PIECES) {
      if (moves === undefined) continue;
      const { bones: names } = read(model);
      const held = [bonesAtRest(), bonesAtRest()] as const;
      for (let t = 0; t < 180; t += 1.7) {
        const [a, b] = [moves(t, held[0], names), moves(t + 0.02, held[1], names)];
        for (const [i, v] of held[0].slice(0, names.length * BONE_FLOATS).entries()) {
          expect(Number.isFinite(v), model).toBe(true);
          expect(Math.abs(v - (held[1][i] ?? 0)), `${model} at ${String(t)}`).toBeLessThan(0.6);
        }
        for (const key of ['x', 'y', 'up'] as const) expect(Math.abs((a[key] ?? 0) - (b[key] ?? 0)), `${model} at ${String(t)}`).toBeLessThan(0.3);
      }
    }
  });
});

describe('putting them in the street', () => {
  it('stands each on the ground, the sea or the height it says', () => {
    const [ground, sea, high] = seen([some(), some({ on: 'sea' }), some({ on: 1.5 })], { x: 20, y: 45 });
    expect(ground).toMatchObject({ x: 20, y: 44, heading: 0.5, z: groundHeight(20, 44) });
    expect(sea?.z).toBe(SEA_LEVEL);
    expect(high?.z).toBe(1.5);
  });

  it('leaves out what is too far off, or too small to be seen from there', () => {
    expect(seen([some()], { x: 20, y: 44 + 12 }, { far: 10 })).toHaveLength(0);
    expect(seen([some()], { x: 20, y: 44 + 25 })).toHaveLength(1);
    expect(seen([some()], { x: 20, y: 44 + 90 })).toHaveLength(0);
  });

  it('fetches small things only for those who come near, and keeps drawing them after', () => {
    const asked: string[] = [];
    const watched: typeof shelf = { ...shelf, get: (name) => { asked.push(name); return shelf.get(name); } };
    const docks = new Dockside(watched, [some(), some({ model: 'dock-crane' })]);
    const from = (away: number): number => {
      const out: Sculpted[] = [];
      docks.add(out, { x: 20, y: 44 + away }, LATER, { calm: false, dark: false, far: 110 });
      return out.length;
    };
    const near = fetchedFrom('dock-bollard-tee');
    expect([from(near + 5), asked]).toEqual([1, ['dock-crane']]);
    expect(from(near - 5)).toBe(2);
    expect(from(near + 5)).toBe(2);
  });

  it('fetches from afar whatever stands over the roofs', () => {
    for (const model of MODELS) {
      const { box: { top } } = read(model);
      if (top > 1.7) expect(fetchedFrom(model), model).toBe(Infinity);
    }
  });

  it('moves what moves, and holds it still for those who ask for less motion', () => {
    const asked: number[] = [];
    const swinging = some({ moves: (seconds, bones) => { asked.push(seconds); bones[3] = seconds; return { up: 0.25, x: 21 }; } });
    const [moving] = seen([swinging], { x: 20, y: 45 });
    expect(moving).toMatchObject({ x: 21, y: 44, z: groundHeight(20, 44) + 0.25 });
    expect(moving?.bones?.[3]).toBe(LATER);
    seen([swinging], { x: 20, y: 45 }, { calm: true });
    expect(asked).toEqual([LATER, STILL_AT]);
  });

  it('waits for models that are still on their way, and fades them in', () => {
    const out: Sculpted[] = [];
    const late = { ...shelf, get: (name: string) => (name === 'dock-bollard-tee' ? null : shelf.get(name)) };
    new Dockside(late, [some()]).add(out, { x: 20, y: 44 }, LATER, { calm: false, dark: false, far: 50 });
    expect(out).toHaveLength(0);
    expect(seen([some()], { x: 20, y: 45 }, { seconds: 0.1 })[0]?.alpha).toBeLessThan(0.5);
  });

  it('shades the ground at their feet, each in one block of the city', () => {
    const shades = (here: (x: number, y: number) => boolean): number => {
      const out = new MeshWriter();
      addDockShade(out, here);
      return out.finish()?.vertices.byteLength ?? 0;
    };
    const all = shades(() => true);
    expect(all).toBeGreaterThan(0);
    expect(shades((x) => x < 20) + shades((x) => x >= 20)).toBe(all);
    expect(shades(() => false)).toBe(0);
  });
});
