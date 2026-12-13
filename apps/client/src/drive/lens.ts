// The maths of looking through the windscreen: where a point of the city lands on the page, what can be in view at all,
// and how sharp a picture the device keeps up with. The shaders take the same numbers, so a name lands on what it names.
import type { Eye, Rect, V3 } from './types.js';

/** The nearest anything is drawn, in tiles ahead of the eye. */
export const NEAR = 0.15;

/** A way of looking, in the numbers the shaders take. */
export interface Lens {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way ahead over the ground, one tile long. */
  readonly aheadX: number;
  readonly aheadY: number;
  readonly cosRoll: number;
  readonly sinRoll: number;
  /** The tangent of half the view's width. */
  readonly side: number;
  /** How far a tangent of 1 reaches across and up, in half pages; across is negative in a mirror. */
  readonly across: number;
  readonly up: number;
  /** How far the horizon lies over the middle, in half pages. */
  readonly shift: number;
}

/** Where a point lands on the page in CSS pixels, and how many tiles ahead of the eye it is. */
export interface PagePoint {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

/** The lens for an eye and a view `fov` radians wide whose horizon lies `horizon` of the way down a page `w` by `h`. */
export function lensFor(eye: Eye, fov: number, horizon: number, w: number, h: number, mirrored = false): Lens {
  const side = Math.tan(fov / 2);
  return {
    x: eye.x,
    y: eye.y,
    z: eye.z,
    aheadX: Math.cos(eye.heading),
    aheadY: Math.sin(eye.heading),
    cosRoll: Math.cos(eye.roll),
    sinRoll: Math.sin(eye.roll),
    side,
    across: (mirrored ? -1 : 1) / side,
    up: w / h / side,
    shift: 1 - 2 * horizon,
  };
}

/** Where a point of the world lands on a page `w` by `h`, exactly as it is drawn, or null when it is not ahead of the eye. */
export function toPage(eye: Eye, fov: number, horizon: number, w: number, h: number, point: V3): PagePoint | null {
  const dx = point[0] - eye.x;
  const dy = point[1] - eye.y;
  const dz = point[2] - eye.z;
  const cos = Math.cos(eye.heading);
  const sin = Math.sin(eye.heading);
  const depth = dx * cos + dy * sin;
  if (depth <= NEAR) return null;
  const right = dy * cos - dx * sin;
  const cosRoll = Math.cos(eye.roll);
  const sinRoll = Math.sin(eye.roll);
  const perTangent = w / 2 / Math.tan(fov / 2);
  return {
    x: w / 2 + ((right * cosRoll + dz * sinRoll) / depth) * perTangent,
    y: h * horizon - ((dz * cosRoll - right * sinRoll) / depth) * perTangent,
    depth,
  };
}

/**
 * How far off the nearest part of some ground is, in tiles, or Infinity when nothing on it can be in view. `top` is how
 * high it reaches.
 */
export function sighting(lens: Lens, x0: number, y0: number, x1: number, y1: number, top: number): number {
  const { aheadX, aheadY, side, cosRoll, sinRoll } = lens;
  // The most a straight measure over the ground can be anywhere on it.
  const most = (nx: number, ny: number): number => nx * ((nx > 0 ? x1 : x0) - lens.x) + ny * ((ny > 0 ? y1 : y0) - lens.y);
  if (most(aheadX, aheadY) < NEAR) return Infinity;
  // Leaning brings the tops of tall things in from the side.
  const lean = Math.abs(sinRoll) * Math.max(1, top - lens.z);
  const reach = side / cosRoll;
  if (most(aheadX * reach - aheadY, aheadY * reach + aheadX) + lean < 0) return Infinity;
  if (most(aheadX * reach + aheadY, aheadY * reach - aheadX) + lean < 0) return Infinity;
  return Math.hypot(Math.max(x0 - lens.x, 0, lens.x - x1), Math.max(y0 - lens.y, 0, lens.y - y1));
}

// A mirror takes in more than flat glass would, as a car's does, and a side mirror is turned a little outward.
const MIRROR_GATHERS = 2.6;
const MIRROR_FOV = { least: 0.5, most: 1.05 } as const;
const MIRROR_TURN = 0.34;

/** What the mirror at `glass` on a page `w` wide looks at: the eye turned round, and how wide it sees. Draw it mirrored. */
export function mirrorSight(eye: Eye, fov: number, glass: Rect, w: number): { readonly eye: Eye; readonly fov: number } {
  const off = Math.max(-1, Math.min(1, ((glass.x + glass.w / 2) / w - 0.5) * 2));
  const wide = 2 * Math.atan(Math.tan(fov / 2) * (glass.w / w) * MIRROR_GATHERS);
  return {
    eye: { x: eye.x, y: eye.y, z: eye.z, heading: eye.heading + Math.PI - off * MIRROR_TURN, roll: -eye.roll },
    fov: Math.max(MIRROR_FOV.least, Math.min(MIRROR_FOV.most, wide)),
  };
}

const SHARES = [1, 0.85, 0.72, 0.6, 0.5] as const;
const FRAMES_JUDGED = 30;
const SLOW_MS = 20;
const SMOOTH_MS = 18.2;
const PAUSE_MS = 250;
const GAIN = 0.9;
const MOST_PATIENCE_MS = 600_000;

/**
 * Finds how sharp a picture the device keeps up with. It eases off only when frames stay slow, goes back when that did
 * not help because something else holds the frames up, and tries sharper again once they have long been smooth, waiting
 * longer each time that fails, so the picture never swings between two sharpnesses.
 */
export class Sharpness {
  #level = 0;
  #frames = 0;
  #sum = 0;
  #worst = 0;
  #slow = 0;
  #smoothMs = 0;
  #patienceMs = 10_000;
  #trial: { readonly level: number; readonly ms: number } | null = null;
  #restMs = 0;
  #nextRestMs = 90_000;
  #raisedMs = Infinity;

  /** The share of the page's own sharpness to draw at, from 0.5 to 1. */
  get share(): number {
    return SHARES[this.#level] ?? 1;
  }

  /** Takes the time since the last frame in milliseconds and returns the share to draw this one at. */
  frame(ms: number): number {
    // A hidden tab or a closed car door is a pause, not a slow frame.
    if (ms > PAUSE_MS) {
      this.#restart();
      return this.share;
    }
    this.#frames++;
    this.#sum += ms;
    this.#worst = Math.max(this.#worst, ms);
    if (this.#frames < FRAMES_JUDGED) return this.share;
    const took = this.#sum;
    const typical = (this.#sum - this.#worst) / (FRAMES_JUDGED - 1);
    this.#restart();
    this.#restMs = Math.max(0, this.#restMs - took);
    this.#raisedMs += took;
    this.#judge(typical, took);
    return this.share;
  }

  #restart(): void {
    this.#frames = 0;
    this.#sum = 0;
    this.#worst = 0;
  }

  #judge(ms: number, took: number): void {
    const trial = this.#trial;
    if (trial !== null) {
      // One step can fail to show on a screen that rounds frames up to its own beat, so two are tried.
      if (ms < trial.ms * GAIN) this.#trial = null;
      else if (this.#level - trial.level < 2 && this.#level < SHARES.length - 1) this.#level++;
      else {
        this.#level = trial.level;
        this.#trial = null;
        this.#restMs = this.#nextRestMs;
        this.#nextRestMs = Math.min(MOST_PATIENCE_MS, this.#nextRestMs * 2);
      }
      return;
    }
    this.#slow = ms > SLOW_MS ? this.#slow + 1 : 0;
    this.#smoothMs = ms < SMOOTH_MS ? this.#smoothMs + took : 0;
    if (this.#slow >= 2 && this.#restMs === 0 && this.#level < SHARES.length - 1) {
      if (this.#raisedMs < 12_000) this.#patienceMs = Math.min(MOST_PATIENCE_MS, this.#patienceMs * 3);
      this.#trial = { level: this.#level, ms };
      this.#level++;
      this.#slow = 0;
    } else if (this.#level > 0 && this.#smoothMs >= this.#patienceMs) {
      this.#level--;
      this.#smoothMs = 0;
      this.#raisedMs = 0;
    }
  }
}
