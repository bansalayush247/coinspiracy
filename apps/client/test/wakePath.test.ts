import { describe, expect, it } from 'vitest';
import { WAKE, extendPath, wakeLength, wakeMarks } from '../src/city/wakePath.js';

const GAP = 0.25;

describe('wakeMarks', () => {
  it('runs from the stern back to the end of the wake, evenly spaced', () => {
    const marks = wakeMarks([{ x: 10, y: 5 }, { x: 0, y: 5 }], 2, GAP);
    expect(marks.length).toBeGreaterThan(4);
    for (const [i, m] of marks.entries()) {
      expect(m.behind).toBeGreaterThanOrEqual(0);
      expect(m.behind).toBeLessThanOrEqual(wakeLength(2));
      expect(m.x).toBeCloseTo(9 - m.behind, 6);
      expect([m.dx, m.dy]).toEqual([-1, 0]);
      const before = marks[i - 1];
      if (before !== undefined) expect(m.behind - before.behind).toBeCloseTo(GAP, 6);
    }
  });

  it('keeps every mark where it is while the ship sails on', () => {
    const early = wakeMarks([{ x: 10, y: 5 }, { x: 0, y: 5 }], 2, GAP);
    const later = wakeMarks([{ x: 10.6, y: 5 }, { x: 10, y: 5 }, { x: 0, y: 5 }], 2, GAP);
    let shared = 0;
    for (const m of early) {
      const same = later.find((o) => o.id === m.id);
      if (same === undefined) continue;
      shared++;
      expect(same.x).toBeCloseTo(m.x, 6);
      expect(same.behind).toBeCloseTo(m.behind + 0.6, 6);
    }
    expect(shared).toBeGreaterThan(3);
  });

  it('reaches under the hull when asked to', () => {
    const marks = wakeMarks([{ x: 10, y: 5 }, { x: 0, y: 5 }], 2, GAP, 0.5);
    expect(marks[0]?.behind).toBeLessThan(0);
    expect(marks[0]?.behind).toBeGreaterThanOrEqual(-0.5);
  });

  it('follows a turn in the path, marks in order all the way', () => {
    const marks = wakeMarks([{ x: 0, y: 0 }, { x: 0, y: -1.2 }, { x: -3, y: -1.2 }], 1, GAP);
    expect(marks.some((m) => m.dx === 0 && m.dy === -1)).toBe(true);
    expect(marks.some((m) => m.dx === -1 && m.dy === 0)).toBe(true);
    expect(marks.map((m) => m.behind)).toEqual(marks.map((m) => m.behind).sort((a, b) => a - b));
  });

  it('is empty until the ship has sailed past its own stern', () => {
    expect(wakeMarks([{ x: 0, y: 0 }, { x: 0.3, y: 0 }], 2, GAP)).toEqual([]);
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
