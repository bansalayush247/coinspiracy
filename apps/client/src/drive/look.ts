// Where the driver looks: into a bend by themselves, and out of the side windows when asked. The cabin is a room round the
// driver's eyes, so as the head turns it goes by on the page by the same numbers as the city outside.
import type { Rect } from './types.js';

/** The driver's eyes: how high over the road, how far ahead of the car's middle and to the right of it, in tiles. */
export const SEAT = { up: 0.54, ahead: 0.06, side: 0.07 } as const;

const LOOK = {
  /** How far into a bend, as a share of half the view's width. */
  bend: 0.66,
  /** The furthest thing in view when looking out of a side window, from straight ahead in radians. */
  aside: (103 * Math.PI) / 180,
  /** How much further than that the view can be dragged, as a share. */
  stretch: 1.12,
  /** The speed, in tiles a second, at which a car counts as fully under way. */
  under: 1.6,
  /** How quickly the head turns: into a bend and back, aside, and for players who want less motion. */
  pace: { bend: 6.5, aside: 9, calm: 30 },
} as const;

/** What the driver asked to look at: a side window by key, or the view dragged with a mouse or a finger. */
export interface Glance {
  /** -1 for the left window, 1 for the right. */
  readonly aside: -1 | 0 | 1;
  /** How far the view is dragged, -1 all the way left to 1 all the way right; null while nobody drags it. */
  readonly drag: number | null;
}

/** What the head follows this frame. */
export interface Looking extends Glance {
  readonly steer: number;
  readonly throttle: number;
  /** Tiles a second. */
  readonly speed: number;
}

/** How far the head turns to look out of a side window, for a view `fov` radians wide. */
export const asideBy = (fov: number): number => LOOK.aside - fov / 2;

/** The furthest the head can turn, for a view `fov` radians wide. */
export const mostTurn = (fov: number): number => asideBy(fov) * LOOK.stretch;

/** Where the head wants to turn, in radians, left below nought and right above. */
export function wantedTurn({ steer, throttle, speed, aside, drag }: Looking, fov: number, calm: boolean): number {
  if (drag !== null) return Math.max(-LOOK.stretch, Math.min(LOOK.stretch, drag)) * asideBy(fov);
  if (aside !== 0) return aside * asideBy(fov);
  const moving = Math.min(1, Math.abs(speed) / LOOK.under);
  const bend = calm ? 0 : steer * moving * LOOK.bend * (fov / 2);
  // The wheel of a car standing still does nothing, so there the same keys look out of the windows.
  const parked = Math.abs(throttle) > 0.05 ? 0 : 1 - Math.min(1, Math.abs(speed) / 0.4);
  return bend + (steer * asideBy(fov) - bend) * parked;
}

/** The driver's head: it starts turning gently, so that a tap on the wheel hardly moves the view. */
export class Head {
  /** How far it is turned, in radians: left below nought, right above. */
  turn = 0;
  #speed = 0;

  /** Turns on for `dt` seconds. */
  step(now: Looking, fov: number, dt: number, calm: boolean): number {
    const to = wantedTurn(now, fov, calm);
    const pace = calm ? LOOK.pace.calm : now.drag !== null || now.aside !== 0 || Math.abs(now.speed) < 0.4 ? LOOK.pace.aside : LOOK.pace.bend;
    // A spring that never swings past where it is going, worked out exactly so that no frame rate upsets it.
    const off = this.turn - to;
    const push = (this.#speed + pace * off) * dt;
    const fades = Math.exp(-pace * dt);
    this.turn = to + (off + push) * fades;
    this.#speed = (this.#speed - pace * push) * fades;
    // Less than half a pixel off, it is there, and the cabin lies sharp on the page again.
    if (to === 0 && Math.abs(this.turn) < 4e-4 && Math.abs(this.#speed) < 0.02) this.face();
    return this.turn;
  }

  /** Faces forward at once, as on getting in. */
  face(): void {
    this.turn = 0;
    this.#speed = 0;
  }
}

/** The room the cabin is: its middle on the page, which the eyes look straight at, and how far off its front is, all in CSS pixels. */
export interface Room {
  readonly x: number;
  readonly y: number;
  readonly far: number;
}

/** The room for a page `w` by `h` whose view is `fov` wide, with the horizon `horizon` of the way down. */
export const roomFor = (w: number, h: number, fov: number, horizon: number): Room => ({ x: w / 2, y: h * horizon, far: w / 2 / Math.tan(fov / 2) });

/** Where a point painted on the front of the room lies on the page once the head is turned; null when it is no longer ahead. */
export function afterTurn({ x: cx, y: cy, far }: Room, turn: number, x: number, y: number): { readonly x: number; readonly y: number } | null {
  const across = x - cx;
  const depth = across * Math.sin(turn) + far * Math.cos(turn);
  if (depth < far * 0.05) return null;
  return { x: cx + (far * (across * Math.cos(turn) - far * Math.sin(turn))) / depth, y: cy + (far * (y - cy)) / depth };
}

/** Four corners on the page, clockwise from the top left. */
export type Corners = readonly (readonly [x: number, y: number])[];

/** A rectangle of the room's front as it lies on the page: the upright box round it, and its corners, or null while it fills that box. */
export interface Turned {
  readonly box: Rect;
  readonly corners: Corners | null;
}

/** Where a rectangle of the room's front lies once the head is turned; null when none of it can be seen on a page `w` wide. */
export function rectAfterTurn(room: Room, turn: number, at: Rect, w: number): Turned | null {
  if (turn === 0) return { box: at, corners: null };
  const corners: [number, number][] = [];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of [[at.x, at.y], [at.x + at.w, at.y], [at.x + at.w, at.y + at.h], [at.x, at.y + at.h]] as const) {
    const p = afterTurn(room, turn, x, y);
    if (p === null) return null;
    corners.push([p.x, p.y]);
    [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  }
  return x1 <= 0 || x0 >= w ? null : { box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, corners };
}

/**
 * How much further up and down than the page the room's front has to be painted, so that its edges never show while the
 * head turns: 1 is no further. It reaches `half` to each side of its middle.
 */
export const spareFor = ({ far }: Room, half: number): number => Math.hypot(half, far) / far;
