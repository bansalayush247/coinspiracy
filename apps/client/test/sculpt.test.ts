import { describe, expect, it } from 'vitest';
import { LOOK_BYTES, LOOK_FLOATS, MOST, MOVE_BYTES, STUFFS, looksOf, readSculpt } from '../src/drive/sculpt.js';
import { reachOf, setBone } from '../src/drive/sculptPass.js';
import { contentTypeFits } from '../src/pwa/cachePolicy.js';

const POINTS = 4;
const FRAMES = 2;
const HEADER = { slots: ['robe', 'eyes'], bones: ['root', 'head'], step: 0.001, frames: FRAMES, box: [-1, -2, 0.5, 1, 2], levels: [{ vertices: POINTS, indices: 6, solid: 3 }] };
const LOOKS = [[0, 0, 1, 1], [255, 128, 0, 9], [0, 0, 1, 1], [0, 1, 1, 1], [0, 0, 77, 0]];
// Each of a point's five numbers, by frame.
const MOVES = [
  [[-32767, 32767, 0, 5], [32767, -32767, 1, -5]],
  [[1, 2, 3, 4], [4, 3, 2, 1]],
  [[-1, 0, 1, 300], [0, 0, 0, 0]],
  [[-127, 127, 0, 3], [127, -127, 0, 3]],
  [[0, 0, 0, 0], [-1, 1, -1, 1]],
];
const TRIANGLES = [0, 1, 2, 3, 1, 0];

const column = (values: readonly number[]): number[] => {
  const gaps = values.map((v, i) => (v - (values[i - 1] ?? 0)) & 0xffff);
  return [...gaps.map((g) => g & 255), ...gaps.map((g) => g >> 8)];
};

function file(header: object = HEADER, triangles: readonly number[] = TRIANGLES): ArrayBuffer {
  const told = new TextEncoder().encode(JSON.stringify(header));
  const columns = MOVES.flatMap(([first = [], second = []]) => [...column(first), ...column(second.map((v, i) => v - (first[i] ?? 0)))]);
  const bytes = [...LOOKS.flat(), ...columns, ...column(triangles)];
  const out = new Uint8Array(4 + told.length + bytes.length);
  new DataView(out.buffer).setUint32(0, told.length, true);
  out.set(told, 4);
  out.set(bytes, 4 + told.length);
  return out.buffer;
}

describe('models from Blender', () => {
  it('come out as they went in, frame by frame', () => {
    const { slots, frames, box, levels: [level] } = readSculpt(file());
    expect({ slots, frames, box }).toEqual({ slots: HEADER.slots, frames: FRAMES, box: { x0: -1, y0: -2, x1: 0.5, y1: 1, top: 2 } });
    expect(level).toMatchObject({ vertices: POINTS, solid: 3 });
    expect([...(level?.indices ?? [])]).toEqual(TRIANGLES);
    const places = new Int16Array(level?.moves.slice().buffer ?? new ArrayBuffer(0));
    const facing = new Int8Array(level?.moves.slice().buffer ?? new ArrayBuffer(0));
    MOVES.forEach((frameByFrame, k) => {
      frameByFrame.forEach((values, f) => {
        const read = values.map((_, i) => (k < 3 ? places[(f * POINTS + i) * (MOVE_BYTES / 2) + k] : facing[(f * POINTS + i) * MOVE_BYTES + 3 + k]));
        expect(read).toEqual(values);
      });
    });
    LOOKS.forEach((values, k) => { expect(values.map((_, i) => level?.looks[i * LOOK_BYTES + k])).toEqual(values); });
  });

  it('are turned down when cut short, too large or loose', () => {
    expect(() => readSculpt(file().slice(0, -1))).toThrow('cut short');
    expect(() => readSculpt(file({ ...HEADER, bones: Array.from({ length: MOST.bones + 1 }, String) }))).toThrow('not a model');
    expect(() => readSculpt(file({ ...HEADER, levels: [] }))).toThrow('not a model');
    expect(() => readSculpt(file(HEADER, [0, 1, 2, 3, 1, POINTS]))).toThrow('loose ends');
  });

  it('wear the colours of their slots, grey where none is named', () => {
    const looks = looksOf(['robe', 'odd'], { robe: { color: 0xff0033, stuff: 'cloth', shine: 0.5 } });
    expect([...looks.slice(0, LOOK_FLOATS)]).toEqual([1, 0, expect.closeTo(0.2), STUFFS.cloth, 0.5, 0, 0, 1]);
    expect(looks[LOOK_FLOATS]).toBeCloseTo(0.5);
    expect(looks).toHaveLength(MOST.slots * LOOK_FLOATS);
  });

  it('hold a bone by rows, and reach as far as their furthest corner', () => {
    const bones = new Float32Array(MOST.bones * 12);
    setBone(bones, 1, [1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]);
    expect([...bones.slice(12, 24)]).toEqual([1, 4, 7, 10, 2, 5, 8, 11, 3, 6, 9, 12]);
    expect(reachOf({ x0: -3, y0: -1, x1: 1, y1: 4, top: 9 })).toBe(5);
  });

  it('are kept for playing without a network', () => {
    expect(contentTypeFits('/assets/body-1a2b.bin', 'application/octet-stream', false)).toBe(true);
  });
});
