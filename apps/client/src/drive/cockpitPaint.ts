// Drawing helpers and the light inside the cabin, shared by every part of the cockpit.
import { mix } from '../game/palette.js';
import type { CabinLook, Trim } from './cockpitLooks.js';
import type { Daylight } from './types.js';

export type Ctx = CanvasRenderingContext2D;
/** A point on the page in CSS pixels. */
export type Pt = readonly [x: number, y: number];
type Stop = readonly [at: number, color: string];

/** Colours every cabin shares: shadows, rubber seals, lettering, and the gold and reds of the council. */
export const TRIM = {
  ink: 0x170f20,
  walnutDark: 0x4a2416,
  brass: 0xd9a548,
  brassLit: 0xffe6a6,
  brassDark: 0x7b5218,
  cream: 0xfff1de,
  ivory: 0xfaf0da,
  gold: 0xffd27a,
  coral: 0xff6b4a,
  wax: 0xc2402c,
  rubber: 0x16121b,
} as const;

/** A CSS colour from 0xRRGGBB and an opacity. */
export function css(color: number, alpha = 1): string {
  return `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${Math.round(alpha * 1000) / 1000})`;
}

function tinted(color: number, r: number, g: number, b: number): number {
  const ch = (v: number, k: number): number => Math.min(255, Math.round(v * k));
  return (ch((color >> 16) & 255, r) << 16) | (ch((color >> 8) & 255, g) << 8) | ch(color & 255, b);
}

/** The cabin being drawn: which car's it is, what comes in through the glass, and how far the dials glow on their own. */
export interface Cabin {
  readonly look: CabinLook;
  readonly trim: Trim;
  /** The car's own paint, where metal shows bare inside. */
  readonly paint: number;
  /** 0 by day to 1 after dark. */
  readonly night: number;
  /** The colour of the light through the windscreen. */
  readonly sky: number;
  /** How strongly that light catches edges, 0 to 1. */
  readonly shine: number;
  /** A colour of the cabin as it looks in this light. */
  readonly tone: (color: number) => number;
}

const LIGHTS: Readonly<Record<Daylight, { readonly night: number; readonly sky: number; readonly shine: number; readonly by: readonly [number, number, number] }>> = {
  day: { night: 0, sky: 0xfff3dc, shine: 1, by: [1, 1, 1] },
  sunset: { night: 0.35, sky: 0xffb27a, shine: 0.95, by: [0.98, 0.82, 0.78] },
  dusk: { night: 1, sky: 0x8f9ad6, shine: 0.42, by: [0.5, 0.48, 0.64] },
};

/** A car's cabin at this time of day and in this weather. */
export function cabinOf(look: CabinLook, paint: number, daylight: Daylight, raining: boolean): Cabin {
  const { night, sky, shine, by } = LIGHTS[daylight];
  const dim = raining ? 0.86 : 1;
  const [r, g, b] = by;
  return {
    look,
    trim: look.trim,
    paint,
    night,
    sky: raining ? mix(sky, 0xb9c6d8, 0.6) : sky,
    shine: raining ? shine * 0.6 : shine,
    tone: (color) => tinted(color, r * dim, g * dim, b * (raining ? 0.93 : 1)),
  };
}

/** A gradient along a line. */
export function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: readonly Stop[]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

/** A gradient outward from a point. */
export function radial(ctx: Ctx, x: number, y: number, r: number, stops: readonly Stop[]): CanvasGradient {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

/** Starts a closed outline through straight corners. */
export function outline(ctx: Ctx | Path2D, pts: readonly Pt[]): void {
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

/** Fills a closed outline with straight corners. */
export function fillShape(ctx: Ctx, fill: string | CanvasGradient, pts: readonly Pt[]): void {
  ctx.beginPath();
  outline(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Adds a smooth curve through the points to a path; closed curves join up without a corner. */
export function smooth(ctx: Ctx | Path2D, pts: readonly Pt[], closed = false): void {
  const n = pts.length;
  const at = (i: number): Pt => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))] ?? [0, 0];
  const [x0, y0] = at(0);
  ctx.moveTo(x0, y0);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [ax, ay] = at(i - 1);
    const [bx, by] = at(i);
    const [cx, cy] = at(i + 1);
    const [dx, dy] = at(i + 2);
    ctx.bezierCurveTo(bx + (cx - ax) / 6, by + (cy - ay) / 6, cx - (dx - bx) / 6, cy - (dy - by) / 6, cx, cy);
  }
  if (closed) ctx.closePath();
}

/** Points along a curve given by its height at each place across the page. */
export function along(from: number, to: number, height: (x: number) => number, steps = 72): Pt[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = from + ((to - from) * i) / steps;
    return [x, height(x)] as const;
  });
}

/** Fills the strip between two curves across the page. */
export function band(ctx: Ctx, fill: string | CanvasGradient, from: number, to: number, top: (x: number) => number, bottom: (x: number) => number): void {
  fillShape(ctx, fill, [...along(from, to, top), ...along(to, from, bottom)]);
}

/** A polished metal strip's gradient across its height. */
export function metal(ctx: Ctx, cab: Cabin, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  return linear(ctx, x0, y0, x1, y1, [
    [0, css(cab.tone(cab.trim.metalLit))],
    [0.35, css(cab.tone(cab.trim.metal))],
    [0.75, css(cab.tone(cab.trim.metalDark))],
    [1, css(cab.tone(cab.trim.metal))],
  ]);
}

/** The council's mark: a gold diamond, its left half in coral, with the dark keystone in the middle. */
export function councilMark(ctx: Ctx, x: number, y: number, size: number, gold: string, coral: string, ink: string): void {
  fillShape(ctx, gold, [[x, y - size], [x + size * 0.93, y], [x, y + size], [x - size * 0.93, y]]);
  fillShape(ctx, coral, [[x, y - size], [x, y + size], [x - size * 0.93, y]]);
  fillShape(ctx, ink, [[x - size * 0.29, y - size * 0.07], [x + size * 0.29, y - size * 0.07], [x, y + size * 0.36]]);
}
