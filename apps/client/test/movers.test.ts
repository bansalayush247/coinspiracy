import { describe, expect, it } from 'vitest';
import { carHalfLength, carHalfWidth, type CarStyle } from '../src/city/carArt.js';
import { buildCar, buildPerson, buildShip } from '../src/drive/movers.js';
import { VERTEX_BYTES, type MeshData } from '../src/drive/types.js';
import { EVERYDAY_COSTUMES } from '../src/game/costumes.js';
import { NO_WEAR } from '../src/game/guardianArt.js';
import { seatColors } from '../src/game/palette.js';

const STYLES: readonly CarStyle[] = ['sedan', 'hatch', 'suv', 'van', 'pickup', 'taxi', 'bus'];

function made(work: Generator<undefined, MeshData | null>): MeshData {
  for (;;) {
    const step = work.next();
    if (step.done !== true) continue;
    if (step.value === null) throw new Error('nothing was built');
    return step.value;
  }
}

// How much upright surface looks each way: ahead, behind, left and right of something facing east.
function sides({ vertices, indices, solid, fine }: MeshData): Record<'ahead' | 'behind' | 'left' | 'right', number> {
  const f = new Float32Array(vertices.buffer, vertices.byteOffset, vertices.byteLength / 4);
  const step = VERTEX_BYTES / 4;
  const at = (i: number): readonly [number, number, number] => {
    const k = (indices[i] ?? 0) * step;
    return [f[k] ?? 0, f[k + 1] ?? 0, f[k + 2] ?? 0];
  };
  const out = { ahead: 0, behind: 0, left: 0, right: 0 };
  for (let i = 0; i < solid + fine; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    const [u, v] = [b.map((x, k) => x - (a[k] ?? 0)), c.map((x, k) => x - (a[k] ?? 0))] as [number[], number[]];
    const n = [(u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0), (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0)];
    const middle = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    const [along, across] = [Math.abs(n[0] ?? 0) / 2, Math.abs(n[1] ?? 0) / 2];
    if (along > across) out[(middle[0] ?? 0) > 0 ? 'ahead' : 'behind'] += along;
    else out[(middle[1] ?? 0) > 0 ? 'right' : 'left'] += across;
  }
  return out;
}

describe('buildCar', () => {
  it.each(STYLES)('gives a %s all its sides, alike on the left and the right', (style) => {
    const { ahead, behind, left, right } = sides(made(buildCar(style, 0x4f8fd9, false)));
    for (const area of [ahead, behind, left, right]) expect(area).toBeGreaterThan(0.08);
    expect(left / right).toBeGreaterThan(0.8);
    expect(left / right).toBeLessThan(1.25);
  });

  it.each(STYLES)('keeps a %s the size the city draws it', (style) => {
    const { box } = made(buildCar(style, 0x4f8fd9, false));
    const [long, wide] = [carHalfLength(style), carHalfWidth(style)];
    expect(box.x1).toBeGreaterThan(long * 0.95);
    expect(box.x1).toBeLessThan(long * 1.3);
    expect(box.y1).toBeGreaterThan(wide * 0.9);
    expect(box.y1).toBeLessThan(wide * 2);
    expect(box.top).toBeGreaterThan(0.45);
    expect(box.top).toBeLessThan(1.1);
  });

  it('spreads the work over several steps', () => {
    const work = buildCar('sedan', 0x4f8fd9, true);
    let steps = 0;
    while (work.next().done !== true) steps++;
    expect(steps).toBe(4);
  });
});

describe('buildShip', () => {
  it('gives a ferry both its sides, so neither shore sees through her', () => {
    const { left, right } = sides(made(buildShip('ferry', 1)));
    expect(left).toBeGreaterThan(1);
    expect(left / right).toBeGreaterThan(0.8);
    expect(left / right).toBeLessThan(1.25);
  });
});

describe('buildPerson', () => {
  it('stands a figure on its own spot that turns to the viewer', () => {
    const mesh = buildPerson({ robe: seatColors(2), wear: NO_WEAR, costume: EVERYDAY_COSTUMES[0] ?? null }, 1, false);
    expect(mesh).not.toBeNull();
    expect(mesh?.box.top).toBeGreaterThan(1.2);
    expect(mesh?.box.top).toBeLessThan(2);
  });
});
