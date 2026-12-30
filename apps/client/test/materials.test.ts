import { describe, expect, it, vi } from 'vitest';
import { CITY_MAP, CHUNK, CONTAINER_STACKS } from '@byzantine-council/shared/city';
import { drawContainerStack } from '../src/city/containerArt.js';
import { buildBlock } from '../src/drive/cityMesh.js';
import { MATERIALS, MATERIAL_STEP, MeshWriter, alongWay, packWall } from '../src/drive/mesh.js';
import { buildSolid } from '../src/drive/solidBuild.js';
import { SolidPen, type Patch, type Shape } from '../src/drive/solidPen.js';
import { sheetOf } from '../src/drive/surfaces.js';
import { VERTEX_BYTES, type MeshData } from '../src/drive/types.js';
import { TALL } from '../src/game/iso.js';
import { P, fan, prism } from '../src/game/isoShapes.js';
import { madeNow, outOf, solidOf, type Material } from '../src/game/solid.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

type Pen = Parameters<Parameters<SolidPen['draw']>[0]>[0];

const HOUSE = { x0: 2, y0: 3, x1: 6, y1: 8, high: 2 * TALL, color: 0xccbb99 } as const;
const LAMP = 0xffd070;
const WORDS = VERTEX_BYTES / 4;
const [ROOM, TRAITS] = [3, 7];
const BLUE = 0x63749d;
const WORN = Math.max(...Object.values(MATERIALS));
const FAR = 6;
const { tiles: [WIDE = 1], laid: [PIECES = 1] } = sheetOf('ashlar');
const PIECE = WIDE / PIECES;

const patches = (shapes: readonly Shape[]): Patch[] => shapes.filter((s): s is Patch => s.kind === 'patch');
const house = (g: Pen): void => { prism(g, HOUSE.x0, HOUSE.y0, HOUSE.x1, HOUSE.y1, 0, HOUSE.high, HOUSE.color); };
const drawn = (made: Material, draw: (g: Pen) => void): SolidPen => new SolidPen().draw((g) => { outOf(made, () => { draw(g); }); });

interface Corner {
  readonly x: number;
  readonly y: number;
  readonly along: number;
  readonly made: number;
  readonly way: number;
}

function cornersOf(vertices: MeshData['vertices']): Corner[] {
  const buffer = vertices.slice().buffer;
  const [floats, words] = [new Float32Array(buffer), new Uint32Array(buffer)];
  return Array.from({ length: floats.length / WORDS }, (_, i) => {
    const at = i * WORDS;
    const traits = words[at + TRAITS] ?? 0;
    return { x: floats[at] ?? 0, y: floats[at + 1] ?? 0, along: floats[at + ROOM] ?? 0, made: ((traits >>> 8) & 255) / MATERIAL_STEP, way: (traits >>> 16) & 255 };
  });
}

function corners(shapes: readonly Shape[]): Corner[] {
  const out = new MeshWriter();
  buildSolid(out, shapes, { x: 0, y: 0, z: 0 });
  const mesh = out.finish();
  return mesh === null ? [] : cornersOf(mesh.vertices);
}

describe('what a drawing is made of', () => {
  it('goes for everything drawn meanwhile and no longer', () => {
    expect(madeNow()).toBeNull();
    expect(outOf('stone', () => [madeNow(), outOf('wood', madeNow), madeNow()])).toEqual(['stone', 'wood', 'stone']);
    expect(() => outOf('stone', () => { throw new Error('torn'); })).toThrow('torn');
    expect(madeNow()).toBeNull();
  });

  it('shows on its sides, with a coping on top of masonry', () => {
    const made = (from: Material, side: string): Material | undefined => patches(drawn(from, house).shapes).find((p) => p.side === side)?.stuff;
    expect(made('brick', 'south')).toBe('brick');
    expect(made('brick', 'top')).toBe('stone');
    expect(made('ribbed', 'top')).toBe('steel');
    expect(made('slates', 'top')).toBeUndefined();
    expect(patches(new SolidPen().draw(house).shapes).every((p) => p.stuff === undefined)).toBe(true);
  });

  it('leaves a lit lamp on its wall a lamp', () => {
    const { shapes } = drawn('brick', (g) => {
      house(g);
      fan(g, LAMP, [P(3, 8, 20), P(3.2, 8, 20), P(3.2, 8, 30), P(3, 8, 30)]);
    });
    const kinds = new Set(corners(shapes.filter((s) => s.color === LAMP)).map((c) => c.made));
    expect(kinds).toEqual(new Set([0]));
  });

  it('takes blue paint for a window, but not on something blue', () => {
    const kinds = (wall: number): ReadonlySet<number> => {
      const { shapes } = drawn('ribbed', (g) => {
        prism(g, HOUSE.x0, HOUSE.y0, HOUSE.x1, HOUSE.y1, 0, HOUSE.high, wall);
        fan(g, BLUE, [P(3, 8, 10), P(4, 8, 10), P(4, 8, 30), P(3, 8, 30)]);
      });
      const wallAndPane = patches(shapes).filter((p) => p.side === 'south' || p.color === BLUE);
      return new Set(corners(wallAndPane).slice(-4).map((c) => c.made));
    };
    expect(kinds(HOUSE.color)).toEqual(new Set([0]));
    expect(kinds(BLUE)).toEqual(new Set([MATERIALS.ribbed]));
  });

  it('throws no part of a container or of the city away', () => {
    const lost = (all: readonly Corner[]): Corner[] => all.filter((c) => (c.made === 0 || c.made > WORN) && Math.abs(c.along) > FAR);
    for (const stack of CONTAINER_STACKS) expect(lost(corners(new SolidPen().draw((g) => { drawContainerStack(g, stack); }).shapes))).toEqual([]);
    const { width, height } = CITY_MAP;
    for (let cy = 0; cy * CHUNK < height; cy++) {
      for (let cx = 0; cx * CHUNK < width; cx++) {
        const steps = buildBlock(cx, cy, () => 0);
        let step = steps.next();
        while (step.done !== true) step = steps.next();
        if (step.value !== null) expect(lost(cornersOf(step.value.vertices)), `block ${String(cx)}, ${String(cy)}`).toEqual([]);
      }
    }
  }, 30_000);

  it('never reaches a drawing that only knows the screen', () => {
    const calls: string[] = [];
    const flat = new Proxy({}, { get: (_: object, name) => (name === 'solid' ? undefined : (...args: unknown[]) => { calls.push(`${String(name)} ${JSON.stringify(args)}`); return flat; }) }) as unknown as Pen;
    expect(solidOf(flat)).toBeNull();
    house(flat);
    const plain = calls.splice(0);
    outOf('brick', () => { house(flat); });
    expect(calls).toEqual(plain);
  });
});

describe('courses', () => {
  it('run along the way each wall says it faces', () => {
    const walls = corners(drawn('brick', house).shapes).filter((c) => c.made === MATERIALS.brick);
    expect(new Set(walls.map((c) => c.way))).toEqual(new Set([packWall(0, 1), packWall(1, 0)]));
  });

  it('go on round a tower from one side to the next', () => {
    const middle = { x: 4, y: 5 };
    const shapes = drawn('ashlar', (g) => { solidOf(g)?.drum(middle.x, middle.y, 0, TALL, 1.2, 1.2, HOUSE.color, null); }).shapes;
    const laid = corners(shapes).filter((c) => c.made === MATERIALS.ashlar);
    const at = (c: Corner): number => {
      const [ax, ay] = alongWay(c.way);
      return (((c.x * ax + c.y * ay + c.along) % PIECE) + PIECE) % PIECE;
    };
    const meeting = new Map<string, number[]>();
    for (const c of laid) {
      const key = `${c.x.toFixed(3)} ${c.y.toFixed(3)}`;
      meeting.set(key, [...(meeting.get(key) ?? []), at(c)]);
    }
    expect(meeting.size).toBeGreaterThan(12);
    for (const [key, spots] of meeting) {
      const apart = Math.max(...spots) - Math.min(...spots);
      expect(Math.min(apart, PIECE - apart), key).toBeLessThan(PIECE / 12);
    }
  });
});
