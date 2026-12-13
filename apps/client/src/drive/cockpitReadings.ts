// What every kind of instrument in the cabin shares: what there is to show, the ends of its scales, and how it is written.
import type { Cabin, Ctx } from './cockpitPaint.js';

/** Where a round scale starts, and how far it runs, in radians. */
export const START = Math.PI * 0.75;
export const SWEEP = Math.PI * 1.5;
/** Where the speed and rev scales end. */
export const TOP_KMH = 40;
export const TOP_REVS = 7;
/** Below this radius a dial has no room for its unit, and its figure moves down clear of the numbers. */
export const SMALL = 36;

/** What the instruments show this frame. */
export interface Readings {
  /** What the speedometer's needle points at, and the speed written under it. */
  readonly kmh: number;
  readonly figure: number;
  /** Engine revs in thousands. */
  readonly revs: number;
  readonly gear: 'P' | 'R' | 'D';
  readonly headlights: boolean;
  /** Which way the indicators are flashing, lit or not at this moment. */
  readonly signal: -1 | 0 | 1;
  readonly signalLit: boolean;
  /** Tiles driven. */
  readonly travelled: number;
}

/** A lamp's middle and size. */
export type Spot = readonly [x: number, y: number, size: number];

/** Whether it is dark enough for the instruments to light themselves. */
export const glows = (cab: Cabin): boolean => cab.night > 0.6;

/** One line of text centred on a point. */
export function write(ctx: Ctx, text: string, x: number, y: number, font: string, color: string): void {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
