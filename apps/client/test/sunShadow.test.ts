import { CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { HEIGHT_PLAN, SUN_MAP, SUN_SPANS } from '../src/drive/sunShader.js';
import { alongSun, cityMiddle, onDots, reaches, sunAxes } from '../src/drive/sunShadow.js';
import type { V3 } from '../src/drive/types.js';

const SUNS = [[2.37, 0.62], [2.79, 0.27], [0.62, 0.2], [-1.2, 1.1]] as const;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const box = (x: number, y: number, size: number, top: number) => ({ x0: x, y0: y, x1: x + size, y1: y + size, top });

describe('sunAxes', () => {
  it('gives three ways square to each other, each a tile long', () => {
    for (const [round, height] of SUNS) {
      const { across, rise, toward } = sunAxes(round, height);
      for (const axis of [across, rise, toward]) expect(dot(axis, axis)).toBeCloseTo(1, 9);
      for (const [a, b] of [[across, rise], [rise, toward], [toward, across]] as const) expect(dot(a, b)).toBeCloseTo(0, 9);
    }
  });

  it('points to where the sun stands', () => {
    const { toward } = sunAxes(Math.PI / 2, 0.5);
    expect(toward[0]).toBeCloseTo(0, 9);
    expect(toward[1]).toBeCloseTo(Math.cos(0.5), 9);
    expect(toward[2]).toBeCloseTo(Math.sin(0.5), 9);
  });
});

describe('alongSun', () => {
  it('puts everything on one ray of light on the same dot, the nearer to the sun the further along', () => {
    for (const [round, height] of SUNS) {
      const axes = sunAxes(round, height);
      const [x, y, z] = [31, 47, 2];
      const [across, rise, depth] = alongSun(axes, [x, y, z]);
      const higher = alongSun(axes, [x + axes.toward[0] * 5, y + axes.toward[1] * 5, z + axes.toward[2] * 5]);
      expect(higher[0]).toBeCloseTo(across, 9);
      expect(higher[1]).toBeCloseTo(rise, 9);
      expect(higher[2] - depth).toBeCloseTo(5, 9);
    }
  });
});

describe('onDots', () => {
  it('moves a picture by whole dots only, and by less than one', () => {
    const span = SUN_SPANS.nearby;
    for (const middle of [[3.217, -18.4, 6], [90.0001, 12.98, -4]] as const) {
      const [a, b, depth] = onDots(middle, span);
      expect(depth).toBe(middle[2]);
      for (const [at, from, tiles] of [[a, middle[0], span[0]], [b, middle[1], span[1]]] as const) {
        const dots = (at * SUN_MAP) / tiles;
        expect(dots).toBeCloseTo(Math.round(dots), 6);
        expect(Math.abs(at - from)).toBeLessThan(tiles / SUN_MAP);
      }
    }
  });
});

describe('reaches', () => {
  const axes = sunAxes(2.37, 0.62);

  it('keeps whatever can throw its shadow into the picture', () => {
    const middle = alongSun(axes, [64, 64, 0]);
    expect(reaches(axes, middle, SUN_SPANS.nearby, box(60, 60, 4, 3))).toBe(true);
    // A tower outside of it, on the side the sun is on.
    const { toward } = axes;
    const far = 24;
    expect(reaches(axes, middle, SUN_SPANS.nearby, box(64 + toward[0] * far, 64 + toward[1] * far, 2, 14))).toBe(true);
  });

  it('leaves out what cannot', () => {
    const middle = alongSun(axes, [64, 64, 0]);
    expect(reaches(axes, middle, SUN_SPANS.nearby, box(4, 4, 6, 3))).toBe(false);
    expect(reaches(axes, middle, SUN_SPANS.nearby, box(110, 110, 6, 3))).toBe(false);
  });
});

describe('the picture of the whole city', () => {
  it('takes in every corner of it for each hour, as high as anything stands', () => {
    const { whole } = SUN_SPANS;
    for (const [round, height] of SUNS.slice(0, 2)) {
      const axes = sunAxes(round, height);
      const middle = cityMiddle(axes, CITY_WIDTH, CITY_HEIGHT);
      for (const x of [0, CITY_WIDTH]) for (const y of [0, CITY_HEIGHT]) for (const z of [0, HEIGHT_PLAN.high]) {
        alongSun(axes, [x, y, z]).forEach((at, i) => {
          expect(Math.abs(at - (middle[i] ?? 0))).toBeLessThan((whole[i] ?? 0) / 2);
        });
      }
    }
  });
});
