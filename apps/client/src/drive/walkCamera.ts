// The view over the shoulder of someone on foot. Left and right turn them, and the whole city goes round with it. The eye
// follows behind them and comes closer where a wall is in its way, so no building ever has to be taken away to see them.
import { NEAR } from './lens.js';
import type { Eye } from './types.js';

const WALK = {
  /** How quickly left and right turn the view, in radians a second, and how quickly that gets going. */
  turn: 2.35,
  eager: 9,
  /** How far the eye stands behind them and how high over the ground, in tiles. */
  back: 2.5,
  up: 1.16,
  /** The height of their shoulders, which the eye always keeps in sight. */
  shoulder: 0.62,
  /** How quickly the eye comes closer when something is in the way, and how quickly it draws back after. */
  closes: 16,
  opens: 3.2,
  /** How near the eye may come before they are faded out, and where nothing is left of them, in tiles. */
  fade: { from: 0.95, gone: 0.5 },
  /** Others this near the eye are drawn fainter, down to so much of them. */
  gives: { from: 0.8, to: 1.7, least: 0.12 },
  /** How far a drag over the whole page turns the view, in radians. */
  drag: 3.6,
  /** How wide the view is over a wide page and an upright one, how much room its feet need on a very wide page, and how far down the horizon lies. */
  fov: { wide: (68 * Math.PI) / 180, tall: (50 * Math.PI) / 180, low: 0.405 },
  horizon: { wide: 0.35, tall: 0.42 },
} as const;

/** How solid somebody else is drawn who stands this many tiles from the eye: between it and the one it follows they give way. */
export const seenThrough = (far: number): number => Math.max(WALK.gives.least, Math.min(1, (far - WALK.gives.from) / (WALK.gives.to - WALK.gives.from)));

/** The nearest anything is drawn on foot: leaves and awnings that brush past the eye are left out. */
export const WALK_NEAR = NEAR * 2.4;

/** How wide the view is, in radians, and how far down the horizon lies on a page `w` by `h`. */
export const walkLens = (w: number, h: number): { readonly fov: number; readonly horizon: number } =>
  w > h
    ? { fov: Math.max(WALK.fov.wide, 2 * Math.atan(WALK.fov.low * (w / h))), horizon: WALK.horizon.wide }
    : { fov: WALK.fov.tall, horizon: WALK.horizon.tall };

/** How tall what stands at a place is, in tiles over the ground; 0 where the eye is free to go. */
export type TopAt = (x: number, y: number) => number;

// The room the eye keeps from a wall, so that it never looks through the corner of one.
const KEEPS = 0.16;
const STEP = 0.07;

/** How much of the way from someone's shoulder to the eye behind them is clear, 0 to 1. */
export function clearBack(x: number, y: number, heading: number, top: TopAt): number {
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const { back, up, shoulder } = WALK;
  for (let d = STEP; d <= back + KEEPS; d += STEP) {
    const z = shoulder + (up - shoulder) * Math.min(1, d / back);
    const [px, py] = [x - c * d, y - s * d];
    for (const side of [0, -KEEPS, KEEPS]) if (top(px - s * side, py + c * side) > z) return Math.max(0, d - KEEPS * 1.5) / back;
  }
  return 1;
}

/** Where someone on foot looks, and the eye that follows them. */
export class WalkCamera {
  /** The way they look and walk, in radians: 0 east and turning south. */
  heading = -Math.PI / 2;
  #rate = 0;
  #clear = 1;
  #fresh = true;

  /** Looks this way at once, as on stepping out of a door or a car. */
  face(heading: number): void {
    this.heading = heading;
    this.#rate = 0;
    this.#fresh = true;
  }

  /** Turns on for `dt` seconds: `ask` is -1 hard left to 1 hard right. */
  turn(ask: number, dt: number): void {
    this.#rate += (ask * WALK.turn - this.#rate) * (1 - Math.exp(-WALK.eager * dt));
    if (ask === 0 && Math.abs(this.#rate) < 0.01) this.#rate = 0;
    this.heading = Math.atan2(Math.sin(this.heading + this.#rate * dt), Math.cos(this.heading + this.#rate * dt));
  }

  /** Follows a drag by this share of the page's width: dragged to the left, they look to the left, as in a car. */
  drag(share: number): void {
    this.heading = Math.atan2(Math.sin(this.heading + share * WALK.drag), Math.cos(this.heading + share * WALK.drag));
  }

  /** The eye behind someone at a place whose ground is `floor` high, and how solid they are to be drawn from there. */
  follow(x: number, y: number, floor: number, top: TopAt, dt: number): { readonly eye: Eye; readonly solid: number } {
    const free = clearBack(x, y, this.heading, top);
    if (this.#fresh) this.#clear = free;
    else this.#clear += (free - this.#clear) * (1 - Math.exp(-(free < this.#clear ? WALK.closes : WALK.opens) * dt));
    this.#fresh = false;
    const far = WALK.back * this.#clear;
    const { from, gone } = WALK.fade;
    return {
      eye: {
        x: x - Math.cos(this.heading) * far,
        y: y - Math.sin(this.heading) * far,
        z: floor + WALK.shoulder + (WALK.up - WALK.shoulder) * this.#clear,
        heading: this.heading,
        roll: 0,
      },
      solid: Math.max(0, Math.min(1, (far - gone) / (from - gone))),
    };
  }
}
