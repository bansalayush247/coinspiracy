// Instruments without round dials: the electric car's glass screen, and the strip speedometer of a car from the seventies.
import { mix } from '../game/palette.js';
import type { CockpitLayout } from './cockpitLayout.js';
import { css, fillShape, linear, metal, TRIM, type Cabin, type Ctx } from './cockpitPaint.js';
import { glows, SMALL, START, SWEEP, TOP_KMH, TOP_REVS, write, type Readings, type Spot } from './cockpitReadings.js';
import type { Rect } from './types.js';

function box(ctx: Ctx, { x, y, w, h }: Rect, grow: number, corner: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, corner);
  ctx.fill();
}

// The screen, inside the rim of the wheel where the two dials would be.
function screenOf(l: CockpitLayout): Rect {
  const [a, b] = l.dials;
  const half = (b.x - a.x) / 2 + a.r * 0.88;
  return { x: (a.x + b.x) / 2 - half, y: a.y - a.r * 0.72, w: half * 2, h: a.r * 1.5 };
}

/** Paints the glass screen, standing free of the dashboard. */
export function paintGlassDisplay(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u } = l;
  const s = screenOf(l);
  const { face } = cab.look;
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.5);
  ctx.shadowBlur = 16 * u;
  ctx.shadowOffsetY = 6 * u;
  box(ctx, s, 4 * u, 17 * u, metal(ctx, cab, 0, s.y - 4 * u, 0, s.y + s.h + 4 * u));
  ctx.restore();
  box(ctx, s, 1.6 * u, 14.6 * u, css(cab.tone(0x05080c)));
  box(ctx, s, 0, 13 * u, linear(ctx, s.x, s.y, s.x + s.w * 0.4, s.y + s.h, [[0, css(face.lit)], [0.5, css(face.mid)], [1, css(face.edge)]]));
}

/** Draws what the glass screen shows, and gives back where its lamps go: the headlamp's, then the indicators'. */
export function drawGlass(ctx: Ctx, l: CockpitLayout, cab: Cabin, font: string, now: Readings): readonly [Spot, Spot, Spot] {
  const { u } = l;
  const { face } = cab.look;
  const [a, b] = l.dials;
  const r = a.r;
  const s = screenOf(l);
  const cx = s.x + s.w / 2;
  const ink = css(face.ink);
  const faint = css(face.glow, 0.28);
  const roomy = r >= SMALL;
  write(ctx, String(now.figure), a.x - r * 0.12, a.y + r * (roomy ? -0.04 : 0.04), `700 ${r * 0.7}px ${font}`, ink);
  if (roomy) write(ctx, 'km/h', a.x - r * 0.12, a.y + r * 0.4, `600 ${r * 0.16}px ${font}`, css(face.glow, 0.8));
  // The lane ahead, its dashes running toward the car.
  const [far, near] = [a.y - r * 0.26, a.y + r * 0.5];
  const lane = (y: number, side: number): number => cx + side * r * (0.08 + ((y - far) / (near - far)) * 0.28);
  ctx.save();
  ctx.lineWidth = Math.max(0.8, 1.5 * u);
  ctx.strokeStyle = css(face.needle, 0.75);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(lane(far, side), far);
    ctx.lineTo(lane(near, side), near);
  }
  ctx.stroke();
  ctx.fillStyle = css(face.ink, 0.75);
  for (let i = 0; i < 3; i++) {
    const t = ((((now.travelled * 0.8 + i) / 3) % 1) + 1) % 1;
    const y = far + (near - far) * t * t;
    const size = (0.6 + 2.2 * t) * u;
    ctx.fillRect(cx - size * 0.5, y, size, Math.min(near - y, size * 2.6));
  }
  // The power drawn, round the gear it is driving in.
  const ring = (to: number, color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * u;
    ctx.beginPath();
    ctx.arc(b.x + r * 0.12, b.y - r * 0.02, r * 0.42, START, START + SWEEP * to);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ring(1, faint, 4.4);
  ring(Math.max(0.02, Math.min(1, now.revs / TOP_REVS)), css(face.needle), 4.4);
  ctx.restore();
  write(ctx, now.gear, b.x + r * 0.12, b.y, `800 ${r * 0.4}px ${font}`, ink);
  // Speed again as a bar along the foot of the screen.
  const bar = { x: s.x + 13 * u, y: s.y + s.h - 9 * u, w: s.w - 26 * u, h: 3 * u };
  box(ctx, bar, 0, 1.5 * u, faint);
  box(ctx, { ...bar, w: Math.max(bar.h, bar.w * Math.min(1, now.kmh / TOP_KMH)) }, 0, 1.5 * u, css(face.needle));
  // Sky on the glass.
  fillShape(ctx, css(0xffffff, 0.07 * cab.shine), [[s.x + s.w * 0.5, s.y], [s.x + s.w * 0.72, s.y], [s.x + s.w * 0.5, s.y + s.h], [s.x + s.w * 0.28, s.y + s.h]]);
  const lamp = Math.max(3.4, r * 0.095);
  const y = s.y + lamp * 1.9;
  return [[cx, y, lamp], [cx - lamp * 3.4, y, lamp], [cx + lamp * 3.4, y, lamp]];
}

// The strip speedometer's two windows: the scale above, and the figures and lamps below.
function stripOf(l: CockpitLayout): { readonly scale: Rect; readonly foot: Rect } {
  const [a, b] = l.dials;
  const half = (b.x - a.x) / 2 + a.r * 0.86;
  const x = (a.x + b.x) / 2 - half;
  return { scale: { x, y: a.y - a.r * 0.72, w: half * 2, h: a.r * 0.84 }, foot: { x, y: a.y + a.r * 0.3, w: half * 2, h: a.r * 0.5 } };
}

const stripAt = ({ x, w }: Rect, v: number): number => x + w * (0.07 + 0.86 * Math.min(1.03, Math.max(0, v / TOP_KMH)));

/** Paints the strip speedometer: a long window with its scale, and a narrow one under it. */
export function paintStrip(ctx: Ctx, l: CockpitLayout, cab: Cabin, font: string): void {
  const { u } = l;
  const { face } = cab.look;
  const { scale, foot } = stripOf(l);
  const dark = glows(cab);
  const low = (share: number): string => css(mix(face.haze, 0x140c1b, share));
  for (const at of [scale, foot]) {
    box(ctx, at, 3 * u, 9 * u, metal(ctx, cab, 0, at.y - 3 * u, 0, at.y + at.h + 3 * u));
    box(ctx, at, 0.8 * u, 7 * u, css(cab.tone(cab.trim.coverDark)));
  }
  box(ctx, scale, 0, 6 * u, dark
    ? linear(ctx, 0, scale.y, 0, scale.y + scale.h, [[0, low(0.92)], [0.6, low(0.8)], [1, low(0.92)]])
    : linear(ctx, 0, scale.y, 0, scale.y + scale.h, [[0, css(cab.tone(face.edge))], [0.25, css(cab.tone(face.lit))], [1, css(cab.tone(face.mid))]]));
  box(ctx, foot, 0, 6 * u, css(cab.tone(0x1c100b)));
  const ink = dark ? css(face.glow) : css(cab.tone(face.ink));
  ctx.strokeStyle = ink;
  for (const [every, length, width] of [[1, 0.1, 0.8], [5, 0.17, 1.3], [10, 0.23, 2.1]] as const) {
    ctx.lineWidth = Math.max(0.6, width * u);
    ctx.beginPath();
    for (let v = 0; v <= TOP_KMH; v += every) {
      const x = stripAt(scale, v);
      ctx.moveTo(x, scale.y + scale.h * 0.5);
      ctx.lineTo(x, scale.y + scale.h * (0.5 + length));
    }
    ctx.stroke();
  }
  const size = Math.max(8, l.dials[0].r * 0.24);
  for (let v = 0; v <= TOP_KMH; v += 10) write(ctx, String(v), stripAt(scale, v), scale.y + scale.h * 0.28, `800 ${size}px ${font}`, ink);
}

/** Draws the strip's tape and figures, and gives back where its lamps go: the headlamp's, then the indicators'. */
export function drawStrip(ctx: Ctx, l: CockpitLayout, cab: Cabin, font: string, now: Readings): readonly [Spot, Spot, Spot] {
  const { u } = l;
  const { face } = cab.look;
  const { scale, foot } = stripOf(l);
  const r = l.dials[0].r;
  const needle = css(glows(cab) ? mix(face.needle, 0xffffff, 0.15) : cab.tone(face.needle));
  // The tape runs out along the foot of the scale, with the pointer at its end.
  const x = stripAt(scale, now.kmh);
  const from = stripAt(scale, 0);
  const y = scale.y + scale.h * 0.82;
  box(ctx, { x: from, y, w: scale.w * 0.86, h: scale.h * 0.1 }, 0, 0, css(TRIM.ink, 0.16));
  box(ctx, { x: from, y, w: Math.max(1, x - from), h: scale.h * 0.1 }, 0, 0, needle);
  fillShape(ctx, css(TRIM.ink, 0.25), [[x - 0.2 * u, scale.y + 2 * u], [x + 3.4 * u, scale.y + 2 * u], [x + 3.4 * u, scale.y + scale.h - 2 * u], [x - 0.2 * u, scale.y + scale.h - 2 * u]]);
  fillShape(ctx, needle, [[x - 1.5 * u, scale.y + 2 * u], [x + 1.5 * u, scale.y + 2 * u], [x + 1.5 * u, scale.y + scale.h - 2 * u], [x - 1.5 * u, scale.y + scale.h - 2 * u]]);
  ctx.fillStyle = css(0xffffff, 0.2 * cab.shine);
  ctx.fillRect(scale.x + 5 * u, scale.y + 2.4 * u, scale.w - 10 * u, scale.h * 0.14);
  const mid = foot.y + foot.h * 0.52;
  const cx = foot.x + foot.w / 2;
  const figure = `800 ${Math.max(10, r * 0.3)}px ${font}`;
  write(ctx, String(now.figure), cx - r * 1.2, mid, figure, css(face.glow));
  write(ctx, now.gear, cx + r * 1.22, mid, figure, css(0xffe9c0));
  // Revs as a row of little lamps.
  const lamps = 11;
  for (let i = 0; i < lamps; i++) {
    const on = (i + 0.5) / lamps < now.revs / TOP_REVS;
    const color = i > 8 ? TRIM.coral : face.glow;
    ctx.fillStyle = on ? css(color) : css(color, 0.18);
    ctx.fillRect(cx + r * (-0.78 + i * 0.115), mid - foot.h * 0.2, r * 0.075, foot.h * 0.4);
  }
  const s = Math.max(3.4, r * 0.1);
  return [[cx + r * 0.78, mid, s], [cx - r * 1.74, mid, s], [cx + r * 1.74, mid, s]];
}
