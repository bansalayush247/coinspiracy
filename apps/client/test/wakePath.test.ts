import { describe, expect, it } from 'vitest';
import { WAKE, extendPath, wakeLength, wakePoints } from '../src/city/wakePath.js';

describe('wakePoints', () => {
  it('starts at the stern and runs back to the end of the wake', () => {
    const path = [{ x: 10, y: 5 }, { x: 0, y: 5 }];
    const pts = wakePoints(path, 2);
    expect(pts[0]?.x).toBeCloseTo(9, 6);
    expect(pts[0]?.behind).toBeCloseTo(0, 6);
    const last = pts.at(-1);
    expect(last?.behind).toBeLessThanOrEqual(wakeLength(2) + 1e-9);
    expect(last?.x).toBeCloseTo(9 - (last?.behind ?? 0), 6);
    for (const p of pts) expect([p.dx, p.dy]).toEqual([-1, 0]);
  });

  it('follows a turn in the path', () => {
    const path = [{ x: 0, y: 0 }, { x: 0, y: -1.2 }, { x: -3, y: -1.2 }];
    const pts = wakePoints(path, 1);
    expect(pts.some((p) => p.dx === 0 && p.dy === -1)).toBe(true);
    expect(pts.some((p) => p.dx === -1 && p.dy === 0)).toBe(true);
  });

  it('is empty until the ship has sailed past its own stern', () => {
    expect(wakePoints([{ x: 0, y: 0 }, { x: 0.3, y: 0 }], 2)).toEqual([]);
  });
});

describe('extendPath', () => {
  it('adds a point only after a full step and keeps no more path than the wake needs', () => {
    const path = [{ x: 0, y: 0 }];
    extendPath(path, { x: WAKE.step / 2, y: 0 }, 1);
    expect(path).toHaveLength(1);
    for (let i = 1; i <= 200; i++) extendPath(path, { x: i * WAKE.step, y: 0 }, 1);
    expect(path[0]?.x).toBeGreaterThan(199 * WAKE.step - 1e-9);
    expect(path.length).toBe(Math.ceil((0.5 + wakeLength(1)) / WAKE.step) + 3);
  });
});
