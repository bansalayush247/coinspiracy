import { describe, expect, it } from 'vitest';
import { CRANE_CARRY, CRANE_ROUND, CRANE_SPOTS, craneAt } from '../src/city/craneCycle.js';
import { Flock, GULL_TUNING, type Perch } from '../src/city/gulls.js';
import { rng } from '../src/game/groundPaint.js';

const FRAME = 1 / 30;
const SECONDS = 30;
const PERCHES: readonly Perch[] = Array.from({ length: 36 }, (_, i) => ({ x: (i % 6) * 2.5, y: Math.floor(i / 6) * 2.5, z: i % 3 === 0 ? 40 : 0 }));
const flockOf = (count: number): Flock => new Flock(PERCHES, count, rng(7));
const settled = (flock: Flock): boolean => flock.gulls.every((g) => g.mood !== 'fly');

describe("Gullmoor's gulls", () => {
  it('settle one to a perch, never more gulls than perches', () => {
    expect(flockOf(12).gulls).toHaveLength(12);
    expect(flockOf(500).gulls).toHaveLength(PERCHES.length);
    const flock = flockOf(12);
    for (let t = 0; t < SECONDS; t += FRAME) {
      flock.update(FRAME, []);
      expect(new Set(flock.gulls.map((g) => g.perch)).size).toBe(flock.gulls.length);
      for (const g of flock.gulls) if (g.mood !== 'fly') expect(flock.perchOf(g)).toMatchObject({ x: g.x, y: g.y, z: g.z });
    }
  });

  it('go up when somebody walks close and come down well away from them', () => {
    const flock = flockOf(14);
    const [near] = flock.gulls;
    if (near === undefined) throw new Error('no gulls');
    const walker = { x: near.x + 0.5, y: near.y };
    expect(flock.update(FRAME, [walker])).toBeGreaterThan(0);
    expect(near.mood).toBe('fly');
    for (let t = 0; t < SECONDS && !settled(flock); t += FRAME) flock.update(FRAME, [walker]);
    expect(settled(flock)).toBe(true);
    for (const g of flock.gulls) expect(Math.hypot(g.x - walker.x, g.y - walker.y)).toBeGreaterThanOrEqual(GULL_TUNING.scare);
    expect(Math.hypot(near.x - walker.x, near.y - walker.y)).toBeGreaterThanOrEqual(GULL_TUNING.calm);
  });

  it('take no notice of anyone further off', () => {
    const flock = flockOf(5);
    expect(flock.update(FRAME, [{ x: 80, y: 80 }])).toBe(0);
    expect(settled(flock)).toBe(true);
  });

  it('fly without jumping, a little at a time', () => {
    const flock = flockOf(14);
    const walker = { x: 6, y: 6 };
    for (let t = 0; t < SECONDS; t += FRAME) {
      const before = flock.gulls.map((g) => ({ x: g.x, y: g.y }));
      flock.update(FRAME, [walker]);
      flock.gulls.forEach((g, i) => {
        const from = before[i] ?? g;
        expect(Math.hypot(g.x - from.x, g.y - from.y)).toBeLessThan(0.6);
      });
    }
  });
});

describe("the breaker's yard crane", () => {
  const times = Array.from({ length: Math.round(CRANE_ROUND / FRAME) }, (_, i) => i * FRAME);

  it('moves smoothly all the way round and starts again where it ended', () => {
    for (const t of times) {
      const [a, b] = [craneAt(t), craneAt(t + FRAME)];
      expect(Math.abs(a.yaw - b.yaw)).toBeLessThan(0.05);
      expect(Math.abs(a.drop - b.drop)).toBeLessThan(0.06);
    }
    expect(craneAt(CRANE_ROUND)).toEqual(craneAt(0));
  });

  it('only picks up and sets down with the magnet lowered over one of its two spots', () => {
    for (const t of times) {
      const [a, b] = [craneAt(t), craneAt(t + FRAME)];
      if (a.resting === b.resting) continue;
      const spot = a.resting ?? b.resting;
      if (spot === null) throw new Error('the car went nowhere');
      for (const m of [a, b]) {
        expect(m.yaw).toBeCloseTo(CRANE_SPOTS[spot].yaw, 2);
        expect(m.drop).toBeCloseTo(CRANE_SPOTS[spot].drop, 1);
      }
    }
  });

  it('carries the car high while the boom swings', () => {
    for (const t of times) {
      const { yaw, drop } = craneAt(t);
      const swinging = Object.values(CRANE_SPOTS).every((spot) => Math.abs(yaw - spot.yaw) > 0.02);
      if (swinging) expect(drop).toBeCloseTo(CRANE_CARRY, 5);
    }
  });
});
