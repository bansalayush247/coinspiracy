// The dashboard: a covered top over a strip of each car's own material, with its vents, radio and glovebox. Painted once
// per window size, time of day and car.
import { mix } from '../game/palette.js';
import { cowlAt, edgeAt, pillarAt, type CockpitLayout } from './cockpitLayout.js';
import { along, band, councilMark, css, fillShape, linear, metal, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { paintRadio, paintVent } from './cockpitFittings.js';
import { PANEL, paintPanel } from './cockpitPanel.js';

/** Strokes an open line through straight corners. */
export function strokeLine(ctx: Ctx, pts: readonly Pt[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/** A seam: a groove with stitches lying in it where the covers are sewn, or a plain moulded line where they are not. */
export function stitch(ctx: Ctx, pts: readonly Pt[], cab: Cabin, u: number): void {
  if (!cab.look.sewn) {
    ctx.strokeStyle = css(cab.tone(cab.trim.coverDark), 0.55);
    ctx.lineWidth = 1.5 * u;
    strokeLine(ctx, pts);
    ctx.strokeStyle = css(cab.tone(cab.trim.coverLit), 0.6);
    ctx.lineWidth = 1 * u;
    strokeLine(ctx, pts.map(([x, y]) => [x, y + 1.5 * u] as const));
    return;
  }
  ctx.strokeStyle = css(TRIM.ink, 0.5);
  ctx.lineWidth = 2.6 * u;
  strokeLine(ctx, pts);
  ctx.strokeStyle = css(cab.tone(cab.trim.thread), 0.95);
  ctx.lineWidth = 1.7 * u;
  ctx.setLineDash([6.5 * u, 3.8 * u]);
  strokeLine(ctx, pts);
  ctx.setLineDash([]);
}

/** Where the dashboard starts and ends, with the heights of its far and near edges. Its ends turn down into the doors. */
export function dashEdges(l: CockpitLayout): { x0: number; x1: number; top: (x: number) => number; lip: (x: number) => number } {
  const { u, cowl, sheet } = l;
  const tall = l.shape === 'tall';
  const x0 = tall ? sheet.x0 : pillarAt(l, -1, cowl + 20 * u).inner - 20 * u;
  const x1 = tall ? sheet.x1 : pillarAt(l, 1, cowl + 20 * u).inner + 20 * u;
  const end = (x: number): number => Math.max(0, 1 - (x - x0) / (70 * u), 1 - (x1 - x) / (70 * u)) ** 2;
  return { x0, x1, top: (x) => cowlAt(l, x) + end(x) * 10 * u, lip: (x) => edgeAt(l, x) + end(x) * 12 * u };
}

/** Paints the dashboard with its vents, radio and glovebox. */
export function paintDash(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u, w, h, cowl, edge, sheet } = l;
  const tall = l.shape === 'tall';
  const { x0, x1, top, lip } = dashEdges(l);
  const down = (by: number) => (x: number): number => lip(x) + by * u;

  band(ctx, linear(ctx, 0, edge, 0, h, [[0, css(cab.tone(cab.trim.cover))], [0.35, css(cab.tone(cab.trim.coverDark))], [1, css(cab.tone(TRIM.ink))]]), x0, x1, top, () => sheet.y1);
  // A dark seal where the covers meet the glass, then the top itself, lightest nearest the windscreen.
  band(ctx, css(TRIM.rubber), x0, x1, (x) => top(x) - 3 * u, (x) => top(x) + 2 * u);
  band(ctx, linear(ctx, 0, cowl, 0, edge + 8 * u, [
    [0, css(cab.tone(mix(cab.trim.coverLit, cab.sky, 0.3 * cab.shine)))], [0.3, css(cab.tone(cab.trim.coverLit))], [0.8, css(cab.tone(cab.trim.cover))], [1, css(cab.tone(mix(cab.trim.cover, TRIM.ink, 0.25)))],
  ]), x0, x1, (x) => top(x) + 1.5 * u, lip);
  paintSunlight(ctx, l, cab, x0, x1, top, lip);
  // The slot that blows warm air onto the glass.
  if (!tall) {
    band(ctx, css(TRIM.ink, 0.75), w * 0.2, w * 0.82, (x) => top(x) + 9 * u, (x) => top(x) + 12.5 * u);
    band(ctx, css(cab.sky, 0.16 * cab.shine), w * 0.2, w * 0.82, (x) => top(x) + 12.5 * u, (x) => top(x) + 13.6 * u);
  }
  // The rolled front edge catches the light, with its seam just behind.
  band(ctx, css(mix(cab.sky, cab.tone(cab.trim.coverLit), 0.45), 0.5 * cab.shine + 0.12), x0, x1, down(-3.2), down(-0.6));
  stitch(ctx, along(x0 + 8 * u, x1 - 8 * u, down(-9), 40), cab, u);
  band(ctx, linear(ctx, 0, edge, 0, edge + 14 * u, [[0, css(cab.tone(cab.trim.cover))], [1, css(cab.tone(TRIM.ink))]]), x0, x1, down(-0.6), down(10));

  if (tall) return;
  const depth = PANEL[l.shape];
  paintPanel(ctx, l, cab, x0 + 10 * u, x1 - 10 * u, down(10), down(10 + depth));
  // The knee panel below, with the glovebox let into it.
  band(ctx, linear(ctx, 0, edge + 68 * u, 0, h, [[0, css(cab.tone(mix(cab.trim.cover, cab.trim.coverLit, 0.35)))], [0.16, css(cab.tone(cab.trim.cover))], [1, css(cab.tone(cab.trim.coverDark))]]), x0, x1, down(depth + 14), () => sheet.y1);
  stitch(ctx, along(x0 + 14 * u, x1 - 14 * u, down(depth + 21), 40), cab, u);
  if (l.shape === 'wide') paintGlovebox(ctx, l, cab, x0 + 34 * u, down(depth + 32)(x0 + 120 * u));
  for (const v of l.vents) paintVent(ctx, v, cab, u);
  if (l.radio !== null) paintRadio(ctx, l.radio, cab, u);
}

// Sun through the windscreen: slanting patches on the covers, cut by the pillars' shadows.
function paintSunlight(ctx: Ctx, l: CockpitLayout, cab: Cabin, x0: number, x1: number, top: (x: number) => number, lip: (x: number) => number): void {
  const { u } = l;
  const strength = 0.2 * cab.shine * (1 - cab.night);
  if (strength < 0.02) return;
  for (const [from, to] of [[0.06, 0.19], [0.22, 0.34], [0.86, 0.95]] as const) {
    const a = x0 + (x1 - x0) * from;
    const b = x0 + (x1 - x0) * to;
    const slant = 34 * u;
    fillShape(ctx, linear(ctx, 0, l.cowl, 0, l.edge, [[0, css(cab.sky, strength)], [1, css(cab.sky, strength * 0.25)]]), [
      ...along(a, b, (x) => top(x) + 2 * u, 8),
      ...along(b - slant, a - slant, (x) => lip(x) - 12 * u, 8),
    ]);
  }
}

function paintGlovebox(ctx: Ctx, l: CockpitLayout, cab: Cabin, x: number, y: number): void {
  const { u } = l;
  const w = 290 * u;
  ctx.strokeStyle = css(TRIM.ink, 0.7);
  ctx.lineWidth = 2.4 * u;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 120 * u, 10 * u);
  ctx.stroke();
  ctx.strokeStyle = css(cab.sky, 0.16 * cab.shine);
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.roundRect(x + 1.8 * u, y + 1.9 * u, w - 3.6 * u, 120 * u, 9 * u);
  ctx.stroke();
  if (cab.look.panel === 'walnut') {
    const lock = { x: x + w * 0.5, y: y + 17 * u };
    ctx.fillStyle = metal(ctx, cab, lock.x - 8 * u, lock.y - 8 * u, lock.x + 8 * u, lock.y + 8 * u);
    ctx.beginPath();
    ctx.arc(lock.x, lock.y, 8.5 * u, 0, Math.PI * 2);
    ctx.fill();
    councilMark(ctx, lock.x, lock.y, 5 * u, css(cab.tone(cab.trim.metalDark)), css(cab.tone(cab.trim.panelDark)), css(cab.tone(cab.trim.metalLit)));
    return;
  }
  ctx.fillStyle = metal(ctx, cab, 0, y + 11 * u, 0, y + 21 * u);
  ctx.beginPath();
  ctx.roundRect(x + w * 0.5 - 26 * u, y + 11 * u, 52 * u, 10 * u, 4 * u);
  ctx.fill();
}
