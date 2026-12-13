// The compass in the roof console: a tape of bearings sliding past a gold pointer, with the landmarks hanging from it
// where they lie.
import type { CockpitLayout } from './cockpitLayout.js';
import { css, fillShape, linear, TRIM, type CabinLight, type Ctx } from './cockpitPaint.js';
import { drawBadge, LANDMARKS } from './cockpitMarks.js';

const POINTS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'] as const;
// How much of the circle the tape shows to each side of the car's heading.
const REACH = 1.3;

// An angle brought into -π to π.
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Draws the tape for a car at `x`, `y` with this heading. */
export function drawCompass(ctx: Ctx, l: CockpitLayout, light: CabinLight, font: string, x: number, y: number, heading: number): void {
  const { u, compass: c } = l;
  const mid = c.x + c.w / 2;
  const at = (off: number): number => mid + (off / REACH) * (c.w / 2);
  const ink = light.night > 0.6 ? 0xffd9a0 : TRIM.cream;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.w, c.h, 5.5 * u);
  ctx.clip();
  ctx.strokeStyle = css(ink, 0.55);
  ctx.lineWidth = Math.max(0.8, 1.1 * u);
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const off = wrapAngle((i / 48) * Math.PI * 2 - heading);
    if (Math.abs(off) > REACH || i % 6 === 0) continue;
    const px = at(off);
    ctx.moveTo(px, c.y + c.h);
    ctx.lineTo(px, c.y + c.h - c.h * (i % 3 === 0 ? 0.36 : 0.2));
  }
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [i, name] of POINTS.entries()) {
    const off = wrapAngle((i / 8) * Math.PI * 2 - heading);
    if (Math.abs(off) > REACH + 0.1) continue;
    const whole = name.length === 1;
    ctx.font = `${whole ? 800 : 600} ${Math.max(whole ? 11 : 8.5, (whole ? 16 : 11.5) * u)}px ${font}`;
    ctx.fillStyle = name === 'N' ? css(0xff8f70) : css(ink, whole ? 1 : 0.72);
    ctx.fillText(name, at(off), c.y + c.h * 0.53);
  }
  // The tape curves away at both ends.
  ctx.fillStyle = linear(ctx, c.x, 0, c.x + c.w, 0, [[0, css(0x120c1a, 0.95)], [0.2, css(0x120c1a, 0)], [0.8, css(0x120c1a, 0)], [1, css(0x120c1a, 0.95)]]);
  ctx.fillRect(c.x, c.y, c.w, c.h);
  ctx.fillStyle = css(0xffffff, 0.07);
  ctx.fillRect(c.x, c.y, c.w, c.h * 0.42);
  ctx.restore();
  fillShape(ctx, css(TRIM.gold), [[mid - 5 * u, c.y - 1.5 * u], [mid + 5 * u, c.y - 1.5 * u], [mid, c.y + 5.5 * u]]);
  pins(ctx, l, x, y, heading, at);
}

// Landmarks nearest the way ahead are hung first; any that would cover one already hung is left out.
function pins(ctx: Ctx, l: CockpitLayout, x: number, y: number, heading: number, at: (off: number) => number): void {
  const { u, compass: c } = l;
  const r = Math.max(6, 8.5 * u);
  const top = c.y + c.h + 7 * u;
  const hung: number[] = [];
  const ahead = LANDMARKS.map((mark) => ({ mark, off: wrapAngle(Math.atan2(mark.y - y, mark.x - x) - heading) }))
    .filter(({ off }) => Math.abs(off) < REACH * 0.94)
    .sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
  for (const { mark, off } of ahead) {
    const px = at(off);
    if (hung.some((other) => Math.abs(other - px) < r * 2.5)) continue;
    hung.push(px);
    fillShape(ctx, css(TRIM.ink, 0.9), [[px - r * 0.5, top - 1], [px + r * 0.5, top - 1], [px + r * 0.5, top + r * 0.7], [px - r * 0.5, top + r * 0.7]]);
    drawBadge(ctx, mark, px, top + r * 1.15, r);
  }
}
