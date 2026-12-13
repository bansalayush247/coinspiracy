import { describe, expect, it } from 'vitest';
import { BAYS, FORKLIFT, FORKLIFT_ROUND, GANTRY_ROUND, LIFT, forkliftAt, gantryAt } from '../src/city/gantryCycle.js';

const STEP = 0.05;
const times = (round: number): number[] => Array.from({ length: Math.ceil(round / STEP) }, (_, i) => i * STEP);

describe('the container crane', () => {
  it('starts and ends its day with both boxes aboard', () => {
    for (const t of [0, GANTRY_ROUND, -GANTRY_ROUND, GANTRY_ROUND * 7]) {
      const { boxes, held } = gantryAt(t);
      expect(held).toBeNull();
      expect(boxes).toEqual(BAYS.map((bay) => bay.ship));
    }
  });

  it('sets both boxes down ashore once each round', () => {
    const ashore = times(GANTRY_ROUND).filter((t) => gantryAt(t).boxes.every((box, i) => box === BAYS[i]?.shore));
    expect(ashore.length).toBeGreaterThan(0);
  });

  it('moves smoothly: nothing jumps between one frame and the next', () => {
    let last = gantryAt(0);
    for (const t of times(GANTRY_ROUND + 1)) {
      const now = gantryAt(t);
      expect(Math.abs(now.x - last.x), String(t)).toBeLessThan(0.05);
      expect(Math.abs(now.trolley - last.trolley), String(t)).toBeLessThan(0.12);
      expect(Math.abs(now.spreader - last.spreader), String(t)).toBeLessThan(0.1);
      now.boxes.forEach((box, i) => {
        const before = last.boxes[i] ?? box;
        expect(Math.hypot(box.x - before.x, box.y - before.y, box.z - before.z), String(t)).toBeLessThan(0.15);
      });
      last = now;
    }
  });

  it('carries a box over two stacked ones, and only while the crane itself stands still', () => {
    let last = gantryAt(0);
    for (const t of times(GANTRY_ROUND)) {
      const now = gantryAt(t);
      if (now.held !== null && last.held !== null) {
        expect(now.x).toBe(last.x);
        const box = now.boxes[now.held];
        expect(box.z + LIFT.box).toBeCloseTo(now.spreader);
        if (Math.abs(now.trolley - last.trolley) > 0.001) expect(box.z).toBeGreaterThanOrEqual(0.74 + LIFT.box * 2);
      }
      last = now;
    }
  });
});

describe('the forklift', () => {
  it('keeps to its run and never jumps', () => {
    let last = forkliftAt(0);
    for (const t of times(FORKLIFT_ROUND + 1)) {
      const now = forkliftAt(t);
      expect(now.x).toBeGreaterThanOrEqual(FORKLIFT.west);
      expect(now.x).toBeLessThanOrEqual(FORKLIFT.east);
      expect(Math.abs(now.x - last.x), String(t)).toBeLessThan(0.1);
      expect(Math.abs(now.forks - last.forks), String(t)).toBeLessThan(0.03);
      last = now;
    }
  });

  it('picks the pallet up and sets it down only where it stands at either end', () => {
    const ends = [FORKLIFT.west + FORKLIFT.reach, FORKLIFT.east + FORKLIFT.reach];
    let last = forkliftAt(0);
    const seen = new Set<number>();
    for (const t of times(FORKLIFT_ROUND)) {
      const now = forkliftAt(t);
      if (now.pallet !== null) {
        expect(ends).toContain(now.pallet);
        seen.add(now.pallet);
      }
      if ((now.pallet === null) !== (last.pallet === null)) expect(Math.abs(now.x + FORKLIFT.reach - (now.pallet ?? last.pallet ?? 0))).toBeLessThan(0.05);
      last = now;
    }
    expect(seen.size).toBe(2);
  });
});
