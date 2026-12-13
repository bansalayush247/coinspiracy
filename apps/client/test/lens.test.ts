import { describe, expect, it } from 'vitest';
import { shoreCells } from '../src/drive/gl.js';
import { NEAR, Sharpness, lensFor, mirrorSight, sighting, toPage, type Lens } from '../src/drive/lens.js';
import { GROUND_KINDS, type Eye, type V3 } from '../src/drive/types.js';

const PAGE = { w: 1440, h: 900, fov: 1.29, horizon: 0.42 } as const;
const eyeAt = (x: number, y: number, heading: number, roll = 0): Eye => ({ x, y, z: 0.54, heading, roll });
const onPage = (eye: Eye, point: V3) => toPage(eye, PAGE.fov, PAGE.horizon, PAGE.w, PAGE.h, point);

/** A point `ahead` tiles in front of an eye, `right` to its right and `up` over it. */
function placed(eye: Eye, ahead: number, right: number, up: number): V3 {
  const [cos, sin] = [Math.cos(eye.heading), Math.sin(eye.heading)];
  return [eye.x + cos * ahead - sin * right, eye.y + sin * ahead + cos * right, eye.z + up];
}

/** What the vertex shader makes of a point, worked out from the same lens it is given. */
function drawnAt(lens: Lens, [x, y, z]: V3): { x: number; y: number } {
  const [dx, dy, dz] = [x - lens.x, y - lens.y, z - lens.z];
  const ahead = dx * lens.aheadX + dy * lens.aheadY;
  const right = dy * lens.aheadX - dx * lens.aheadY;
  const across = (right * lens.cosRoll + dz * lens.sinRoll) * lens.across;
  const up = (dz * lens.cosRoll - right * lens.sinRoll) * lens.up + ahead * lens.shift;
  return { x: (across / ahead + 1) / 2, y: (1 - up / ahead) / 2 };
}

describe('toPage', () => {
  it('puts what is straight ahead at eye height in the middle of the horizon', () => {
    for (const heading of [0, 1.1, Math.PI, -2.4]) {
      const eye = eyeAt(40, 25, heading);
      const at = onPage(eye, placed(eye, 12, 0, 0));
      expect(at?.x).toBeCloseTo(PAGE.w / 2, 6);
      expect(at?.y).toBeCloseTo(PAGE.h * PAGE.horizon, 6);
      expect(at?.depth).toBeCloseTo(12, 6);
    }
  });

  it('puts the right hand side on the right and what is higher further up', () => {
    const eye = eyeAt(10, 10, 0.7);
    const middle = onPage(eye, placed(eye, 6, 0, 0));
    const right = onPage(eye, placed(eye, 6, 2, 0));
    const over = onPage(eye, placed(eye, 6, 0, 1));
    expect(right?.x).toBeGreaterThan(middle?.x ?? Infinity);
    expect(over?.y).toBeLessThan(middle?.y ?? -Infinity);
  });

  it('puts the edge of the view on the edge of the page', () => {
    const eye = eyeAt(3, 4, 2);
    const reach = 8 * Math.tan(PAGE.fov / 2);
    expect(onPage(eye, placed(eye, 8, reach, 0))?.x).toBeCloseTo(PAGE.w, 6);
    expect(onPage(eye, placed(eye, 8, -reach, 0))?.x).toBeCloseTo(0, 6);
  });

  it('gives nothing for what is behind or right at the eye', () => {
    const eye = eyeAt(3, 4, 2);
    expect(onPage(eye, placed(eye, -5, 0, 0))).toBeNull();
    expect(onPage(eye, placed(eye, NEAR / 2, 0, 0))).toBeNull();
  });

  it('tips the right end of the horizon down when the car leans that way', () => {
    const eye = eyeAt(3, 4, 2, 0.05);
    const level = PAGE.h * PAGE.horizon;
    expect(onPage(eye, placed(eye, 10, 5, 0))?.y).toBeGreaterThan(level);
    expect(onPage(eye, placed(eye, 10, -5, 0))?.y).toBeLessThan(level);
  });

  it('agrees with what the shaders make of the same lens', () => {
    for (const roll of [0, 0.04, -0.03]) {
      const eye = eyeAt(71.3, 18.8, 0.4, roll);
      const lens = lensFor(eye, PAGE.fov, PAGE.horizon, PAGE.w, PAGE.h);
      for (const [ahead, right, up] of [[0.5, 0.2, -0.3], [4, -3, 1.2], [30, 11, 4], [90, -40, 0]] as const) {
        const point = placed(eye, ahead, right, up);
        const at = onPage(eye, point);
        const drawn = drawnAt(lens, point);
        expect(at?.x).toBeCloseTo(drawn.x * PAGE.w, 6);
        expect(at?.y).toBeCloseTo(drawn.y * PAGE.h, 6);
      }
    }
  });
});

describe('sighting', () => {
  const eye = eyeAt(50, 50, 0);
  const lens = lensFor(eye, PAGE.fov, PAGE.horizon, PAGE.w, PAGE.h);

  it('tells how far off the nearest part of some ground is', () => {
    expect(sighting(lens, 60, 48, 76, 64, 3)).toBeCloseTo(10, 9);
    expect(sighting(lens, 48, 48, 52, 52, 3)).toBe(0);
  });

  it('leaves out what lies behind or to the side of the view', () => {
    expect(sighting(lens, 30, 45, 49, 55, 3)).toBe(Infinity);
    expect(sighting(lens, 52, 60, 56, 64, 3)).toBe(Infinity);
    expect(sighting(lens, 52, 36, 56, 40, 3)).toBe(Infinity);
  });

  it('never leaves out anything that lands on the page', () => {
    const w = PAGE.w;
    for (const heading of [0, 0.8, 2.5, -1.9]) {
      for (const roll of [0, 0.05, -0.05]) {
        const from = eyeAt(50, 50, heading, roll);
        const seen = lensFor(from, PAGE.fov, PAGE.horizon, PAGE.w, PAGE.h);
        for (let ahead = 1; ahead < 60; ahead *= 2.3) {
          for (let right = -1.1; right <= 1.1; right += 0.1) {
            for (const up of [-0.5, 0, 4]) {
              const point = placed(from, ahead, right * ahead, up);
              const at = onPage(from, point);
              if (at === null || at.x < 0 || at.x > w) continue;
              expect(sighting(seen, point[0] - 0.01, point[1] - 0.01, point[0] + 0.01, point[1] + 0.01, point[2])).toBeLessThan(Infinity);
            }
          }
        }
      }
    }
  });
});

describe('mirrorSight', () => {
  const eye = eyeAt(20, 20, 0.6);
  const glass = (x: number) => ({ x, y: 40, w: 200, h: 80 });
  const across = (x: number, right: number): number => {
    const sight = mirrorSight(eye, PAGE.fov, glass(x), PAGE.w);
    return drawnAt(lensFor(sight.eye, sight.fov, 0.5, 200, 80, true), placed(eye, -10, right, 0)).x;
  };

  it('shows what is behind the car, the left side on the left as in a real mirror', () => {
    const middle = (PAGE.w - 200) / 2;
    expect(across(middle, 0)).toBeCloseTo(0.5, 6);
    expect(across(middle, -2)).toBeLessThan(0.5);
    expect(across(middle, 2)).toBeGreaterThan(0.5);
  });

  it('turns the side mirrors outward', () => {
    expect(across(0, -2.5)).toBeGreaterThan(0);
    expect(across(0, 0)).toBeGreaterThan(0.5);
    expect(across(PAGE.w - 200, 0)).toBeLessThan(0.5);
  });
});

describe('Sharpness', () => {
  /** Runs a device for some seconds; its frames take `cost` milliseconds at a share, never less than the screen's 16.7. */
  function run(sharpness: Sharpness, seconds: number, cost: (share: number) => number): number[] {
    const shares = [sharpness.share];
    for (let ms = 0; ms < seconds * 1000;) {
      const took = Math.max(16.7, cost(shares.at(-1) ?? 1));
      ms += took;
      const share = sharpness.frame(took);
      if (share !== shares.at(-1)) shares.push(share);
    }
    return shares;
  }

  it('leaves a device that keeps up alone', () => {
    expect(run(new Sharpness(), 120, () => 9)).toStrictEqual([1]);
  });

  it('eases off where drawing is too much and then stays put', () => {
    const sharpness = new Sharpness();
    const cost = (share: number): number => 3 + 27 * share * share;
    run(sharpness, 30, cost);
    expect(cost(sharpness.share)).toBeLessThan(20);
    expect(run(sharpness, 600, cost).length).toBeLessThan(12);
  });

  it('goes back to full sharpness when something else holds the frames up', () => {
    const sharpness = new Sharpness();
    run(sharpness, 12, () => 33);
    expect(sharpness.share).toBe(1);
    expect(run(sharpness, 60, () => 33)).toStrictEqual([1]);
  });

  it('sharpens again once a slow spell is over', () => {
    const sharpness = new Sharpness();
    run(sharpness, 20, (share) => 45 * share * share);
    expect(sharpness.share).toBeLessThan(1);
    run(sharpness, 240, () => 8);
    expect(sharpness.share).toBe(1);
  });

  it('takes a long gap for a pause, not for a slow frame', () => {
    const sharpness = new Sharpness();
    for (let i = 0; i < 200; i++) sharpness.frame(i % 3 === 0 ? 900 : 16);
    expect(sharpness.share).toBe(1);
  });
});

describe('shoreCells', () => {
  const { paving, planks, sand, water } = GROUND_KINDS;
  const row = (...kinds: readonly number[]): number[] => {
    const cells = shoreCells(new Uint8Array(kinds), kinds.length, 1);
    return Array.from({ length: kinds.length * 4 }, (_, i) => cells[i * 2] ?? -1);
  };

  it('measures out from the shore and stops at three tiles', () => {
    const far = row(paving, water, water, water, water, water);
    expect(far.slice(0, 4)).toStrictEqual([0, 0, 0, 0]);
    expect(far.slice(4, 16)).toStrictEqual([...far.slice(4, 16)].sort((a, b) => a - b));
    expect(far[4]).toBeGreaterThan(0);
    expect(far.slice(-4)).toStrictEqual([255, 255, 255, 255]);
  });

  it('takes a deck on piles for open water', () => {
    expect(new Set(row(planks, water, water))).toStrictEqual(new Set([255]));
  });

  it('follows a coast that curves through a tile instead of the tile’s edge', () => {
    const corner = new Uint16Array([0xffff, 0x0001, 0]);
    const [whole, curved] = [undefined, corner].map((coast) => shoreCells(new Uint8Array([sand, water, water]), 3, 1, coast));
    expect(curved?.[4 * 2]).toBe(0);
    expect(curved?.[6 * 2] ?? 255).toBeLessThan(whole?.[6 * 2] ?? 0);
    expect(curved?.[6 * 2 + 1]).toBe(255);
  });

  it('marks the water off a sandy shore', () => {
    const sandy = (shore: number): number => shoreCells(new Uint8Array([shore, water]), 2, 1)[4 * 2 + 1] ?? -1;
    expect(sandy(sand)).toBe(255);
    expect(sandy(paving)).toBe(0);
  });
});
