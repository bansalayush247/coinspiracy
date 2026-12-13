// The dashboard: a stitched leather top over a walnut strip set in brass, with round vents, a radio and the glovebox.
// Painted once per window size and time of day.
import { mix } from '../game/palette.js';
import { cowlAt, edgeAt, pillarAt, type CabinShape, type CockpitLayout, type Round } from './cockpitLayout.js';
import { along, band, brass, councilMark, css, fillShape, linear, radial, TRIM, type CabinLight, type Ctx, type Pt } from './cockpitPaint.js';
import type { Rect } from './types.js';

/** How deep the walnut strip is in each kind of cabin, in drawing units; an upright phone has no room for one. */
export const WALNUT: Readonly<Record<CabinShape, number>> = { wide: 58, short: 46, tall: 0 };

/** Strokes an open line through straight corners. */
export function strokeLine(ctx: Ctx, pts: readonly Pt[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/** A seam sewn in gold thread: a groove in the leather with the stitches lying in it. */
export function stitch(ctx: Ctx, pts: readonly Pt[], light: CabinLight, u: number): void {
  ctx.strokeStyle = css(TRIM.ink, 0.5);
  ctx.lineWidth = 2.6 * u;
  strokeLine(ctx, pts);
  ctx.strokeStyle = css(light.tone(TRIM.thread), 0.95);
  ctx.lineWidth = 1.7 * u;
  ctx.setLineDash([6.5 * u, 3.8 * u]);
  strokeLine(ctx, pts);
  ctx.setLineDash([]);
}

/** Where the dashboard starts and ends, with the heights of its far and near edges. Its ends turn down into the doors. */
export function dashEdges(l: CockpitLayout): { x0: number; x1: number; top: (x: number) => number; lip: (x: number) => number } {
  const { u, w, cowl } = l;
  const tall = l.shape === 'tall';
  const x0 = tall ? -2 : pillarAt(l, -1, cowl + 20 * u).inner - 20 * u;
  const x1 = tall ? w + 2 : pillarAt(l, 1, cowl + 20 * u).inner + 20 * u;
  const end = (x: number): number => Math.max(0, 1 - (x - x0) / (70 * u), 1 - (x1 - x) / (70 * u)) ** 2;
  return { x0, x1, top: (x) => cowlAt(l, x) + end(x) * 10 * u, lip: (x) => edgeAt(l, x) + end(x) * 12 * u };
}

/** Paints the dashboard with its vents, radio and glovebox. */
export function paintDash(ctx: Ctx, l: CockpitLayout, light: CabinLight): void {
  const { u, w, h, cowl, edge } = l;
  const tall = l.shape === 'tall';
  const { x0, x1, top, lip } = dashEdges(l);
  const down = (by: number) => (x: number): number => lip(x) + by * u;

  band(ctx, linear(ctx, 0, edge, 0, h, [[0, css(light.tone(TRIM.leather))], [0.35, css(light.tone(TRIM.leatherDark))], [1, css(light.tone(TRIM.ink))]]), x0, x1, top, () => h + 2);
  // A dark seal where the leather meets the glass, then the top itself, lightest nearest the windscreen.
  band(ctx, css(TRIM.rubber), x0, x1, (x) => top(x) - 3 * u, (x) => top(x) + 2 * u);
  band(ctx, linear(ctx, 0, cowl, 0, edge + 8 * u, [
    [0, css(light.tone(mix(TRIM.leatherLit, light.sky, 0.3 * light.shine)))], [0.3, css(light.tone(TRIM.leatherLit))], [0.8, css(light.tone(TRIM.leather))], [1, css(light.tone(mix(TRIM.leather, TRIM.ink, 0.25)))],
  ]), x0, x1, (x) => top(x) + 1.5 * u, lip);
  paintSunlight(ctx, l, light, x0, x1, top, lip);
  // The slot that blows warm air onto the glass.
  if (!tall) {
    band(ctx, css(TRIM.ink, 0.75), w * 0.2, w * 0.82, (x) => top(x) + 9 * u, (x) => top(x) + 12.5 * u);
    band(ctx, css(light.sky, 0.16 * light.shine), w * 0.2, w * 0.82, (x) => top(x) + 12.5 * u, (x) => top(x) + 13.6 * u);
  }
  // The rolled front edge catches the light, with its seam just behind.
  band(ctx, css(mix(light.sky, light.tone(TRIM.leatherLit), 0.45), 0.5 * light.shine + 0.12), x0, x1, down(-3.2), down(-0.6));
  stitch(ctx, along(x0 + 8 * u, x1 - 8 * u, down(-9), 40), light, u);
  band(ctx, linear(ctx, 0, edge, 0, edge + 14 * u, [[0, css(light.tone(TRIM.leather))], [1, css(light.tone(TRIM.ink))]]), x0, x1, down(-0.6), down(10));

  if (tall) return;
  const depth = WALNUT[l.shape];
  paintWalnut(ctx, l, light, x0 + 10 * u, x1 - 10 * u, down(10), down(10 + depth));
  // The knee panel below, with the glovebox let into it.
  band(ctx, linear(ctx, 0, edge + 68 * u, 0, h, [[0, css(light.tone(mix(TRIM.leather, TRIM.leatherLit, 0.35)))], [0.16, css(light.tone(TRIM.leather))], [1, css(light.tone(TRIM.leatherDark))]]), x0, x1, down(depth + 14), () => h + 2);
  stitch(ctx, along(x0 + 14 * u, x1 - 14 * u, down(depth + 21), 40), light, u);
  if (l.shape === 'wide') paintGlovebox(ctx, l, light, x0 + 34 * u, down(depth + 32)(x0 + 120 * u));
  for (const v of l.vents) paintVent(ctx, v, light, u);
  if (l.radio !== null) paintRadio(ctx, l.radio, light, u);
}

// Sun through the windscreen: slanting patches on the leather, cut by the pillars' shadows.
function paintSunlight(ctx: Ctx, l: CockpitLayout, light: CabinLight, x0: number, x1: number, top: (x: number) => number, lip: (x: number) => number): void {
  const { u } = l;
  const strength = 0.2 * light.shine * (1 - light.night);
  if (strength < 0.02) return;
  for (const [from, to] of [[0.06, 0.19], [0.22, 0.34], [0.86, 0.95]] as const) {
    const a = x0 + (x1 - x0) * from;
    const b = x0 + (x1 - x0) * to;
    const slant = 34 * u;
    fillShape(ctx, linear(ctx, 0, l.cowl, 0, l.edge, [[0, css(light.sky, strength)], [1, css(light.sky, strength * 0.25)]]), [
      ...along(a, b, (x) => top(x) + 2 * u, 8),
      ...along(b - slant, a - slant, (x) => lip(x) - 12 * u, 8),
    ]);
  }
}

/** Paints a lacquered walnut strip between two brass lines: grain, a few knots and the gloss over them. */
export function paintWalnut(ctx: Ctx, l: CockpitLayout, light: CabinLight, x0: number, x1: number, top: (x: number) => number, bottom: (x: number) => number): void {
  const { u } = l;
  const depth = bottom((x0 + x1) / 2) - top((x0 + x1) / 2);
  const y0 = l.edge + 10 * u;
  ctx.save();
  ctx.beginPath();
  for (const [i, [x, y]] of [...along(x0, x1, top), ...along(x1, x0, bottom)].entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = linear(ctx, 0, y0, 0, y0 + depth, [[0, css(light.tone(mix(TRIM.walnut, TRIM.walnutLit, 0.35)))], [0.5, css(light.tone(TRIM.walnut))], [1, css(light.tone(TRIM.walnutDark))]]);
  ctx.fillRect(x0, y0 - 20 * u, x1 - x0, depth + 120 * u);
  const knots = [x0 + (x1 - x0) * 0.13, x0 + (x1 - x0) * 0.62, x0 + (x1 - x0) * 0.91];
  const grain = 22;
  for (let i = 0; i < grain; i++) {
    const at = (i + 0.5) / grain;
    ctx.strokeStyle = css(light.tone(i % 4 === 0 ? TRIM.walnutLit : TRIM.walnutDark), i % 4 === 0 ? 0.35 : 0.2 + ((i * 7) % 5) * 0.06);
    ctx.lineWidth = (0.7 + ((i * 5) % 4) * 0.35) * u;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 9 * u) {
      const s = x / u;
      let y = top(x) + at * depth + (Math.sin(s * 0.011 + i * 0.9) * 2.6 + Math.sin(s * 0.037 + i * 1.7) * 0.8) * u;
      for (const knot of knots) y += (at - 0.45) * 26 * u * Math.exp(-(((x - knot) / (44 * u)) ** 2));
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  // Lacquer: the windscreen's light lies along the upper third.
  band(ctx, css(light.sky, 0.2 * light.shine), x0, x1, (x) => top(x) + 2.5 * u, (x) => top(x) + depth * 0.3);
  band(ctx, linear(ctx, 0, y0 + depth * 0.5, 0, y0 + depth + 8 * u, [[0, css(TRIM.ink, 0)], [1, css(TRIM.ink, 0.4)]]), x0, x1, (x) => top(x) + depth * 0.5, bottom);
  for (const [line, thick] of [[top, 2.8], [bottom, 2.4]] as const) {
    const strip = (from: number, to: number, color: string): void => {
      band(ctx, color, x0, x1, (x) => line(x) + from * thick * u, (x) => line(x) + to * thick * u);
    };
    strip(1, 1.8, css(TRIM.ink, 0.5));
    strip(-0.1, 1, css(light.tone(TRIM.brass)));
    strip(-0.1, 0.34, css(light.tone(TRIM.brassLit)));
    strip(0.72, 1, css(light.tone(TRIM.brassDark)));
  }
}

function paintGlovebox(ctx: Ctx, l: CockpitLayout, light: CabinLight, x: number, y: number): void {
  const { u } = l;
  const w = 290 * u;
  ctx.strokeStyle = css(TRIM.ink, 0.7);
  ctx.lineWidth = 2.4 * u;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 120 * u, 10 * u);
  ctx.stroke();
  ctx.strokeStyle = css(light.sky, 0.16 * light.shine);
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.roundRect(x + 1.8 * u, y + 1.9 * u, w - 3.6 * u, 120 * u, 9 * u);
  ctx.stroke();
  const lock = { x: x + w * 0.5, y: y + 17 * u };
  ctx.fillStyle = brass(ctx, light, lock.x - 8 * u, lock.y - 8 * u, lock.x + 8 * u, lock.y + 8 * u);
  ctx.beginPath();
  ctx.arc(lock.x, lock.y, 8.5 * u, 0, Math.PI * 2);
  ctx.fill();
  councilMark(ctx, lock.x, lock.y, 5 * u, css(light.tone(TRIM.brassDark)), css(light.tone(TRIM.walnutDark)), css(light.tone(TRIM.brassLit)));
}

// A round vent: a brass ring, louvres with the dark behind them, and a little knob to turn them by.
function paintVent(ctx: Ctx, v: Round, light: CabinLight, u: number): void {
  const { x, y, r } = v;
  const disc = (radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(r + 3 * u, css(TRIM.ink, 0.45));
  disc(r, brass(ctx, light, x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8));
  disc(r - 4 * u, css(light.tone(0x0d0912)));
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 4.6 * u, 0, Math.PI * 2);
  ctx.clip();
  const slats = 5;
  const gap = ((r - 4 * u) * 2) / slats;
  for (let i = 0; i < slats; i++) {
    const sy = y - r + 4 * u + gap * (i + 0.5);
    ctx.fillStyle = linear(ctx, 0, sy - gap * 0.36, 0, sy + gap * 0.2, [[0, css(light.tone(0x7a6a86))], [0.3, css(light.tone(0x493a55))], [1, css(light.tone(0x221829))]]);
    ctx.fillRect(x - r, sy - gap * 0.34, r * 2, gap * 0.56);
  }
  ctx.fillStyle = css(light.tone(0x1a1220));
  ctx.fillRect(x - 1.6 * u, y - r, 3.2 * u, r * 2);
  disc(r, radial(ctx, x, y + r * 0.25, r, [[0, css(TRIM.ink, 0)], [0.65, css(TRIM.ink, 0.08)], [1, css(TRIM.ink, 0.62)]]));
  ctx.restore();
  disc(4.2 * u, brass(ctx, light, x - 4 * u, y - 4 * u, x + 4 * u, y + 4 * u));
}

// The radio's face; the station needle and the sound bars are drawn each frame.
function paintRadio(ctx: Ctx, m: Rect, light: CabinLight, u: number): void {
  ctx.fillStyle = css(TRIM.ink, 0.5);
  ctx.beginPath();
  ctx.roundRect(m.x - 4 * u, m.y - 3 * u, m.w + 8 * u, m.h + 8 * u, 11 * u);
  ctx.fill();
  ctx.fillStyle = brass(ctx, light, 0, m.y - 2 * u, 0, m.y + m.h + 2 * u);
  ctx.beginPath();
  ctx.roundRect(m.x - 2 * u, m.y - 2 * u, m.w + 4 * u, m.h + 4 * u, 9 * u);
  ctx.fill();
  ctx.fillStyle = linear(ctx, 0, m.y, 0, m.y + m.h, [[0, css(light.tone(TRIM.leather))], [1, css(light.tone(TRIM.ink))]]);
  ctx.beginPath();
  ctx.roundRect(m.x, m.y, m.w, m.h, 7.5 * u);
  ctx.fill();
  for (const x of [m.x + 24 * u, m.x + m.w - 24 * u]) knob(ctx, x, m.y + m.h / 2, 15 * u, light, u);
  const s = radioScreen(m, u);
  ctx.fillStyle = css(light.tone(0x0b0710));
  ctx.beginPath();
  ctx.roundRect(s.x, s.y, s.w, s.h, 4.5 * u);
  ctx.fill();
  ctx.strokeStyle = css(light.tone(TRIM.brassDark));
  ctx.lineWidth = 1.2 * u;
  ctx.stroke();
}

/** The radio's lit window, between its two knobs. */
export function radioScreen(m: Rect, u: number): Rect {
  return { x: m.x + 48 * u, y: m.y + 8 * u, w: m.w - 96 * u, h: m.h - 16 * u };
}

function knob(ctx: Ctx, x: number, y: number, r: number, light: CabinLight, u: number): void {
  const disc = (dy: number, radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y + dy, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(2 * u, r + 1.5 * u, css(TRIM.ink, 0.6));
  disc(0, r, linear(ctx, x - r, y - r, x + r, y + r, [[0, css(light.tone(TRIM.ivory))], [0.6, css(light.tone(0xd9c7a2))], [1, css(light.tone(0x8f7a58))]]));
  ctx.strokeStyle = css(light.tone(0x9b8660), 0.8);
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.stroke();
  disc(0, r * 0.62, brass(ctx, light, x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5));
  ctx.fillStyle = css(light.tone(TRIM.ink), 0.8);
  ctx.fillRect(x - 1 * u, y - r * 0.56, 2 * u, r * 0.42);
}
