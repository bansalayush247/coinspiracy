// The parts of the cabin that never move: roof lining, visors, pillars, doors and the housings of the mirrors, round
// the dashboard. Painted once per window size, time of day and car.
import { mix } from '../game/palette.js';
import { dashEdges, paintDash, stitch, strokeLine } from './cockpitDash.js';
import { pillarAt, type CockpitLayout, type Side } from './cockpitLayout.js';
import { along, css, fillShape, linear, metal, radial, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { PANEL, paintPanel } from './cockpitPanel.js';
import type { Rect } from './types.js';

/** Paints everything on the front of the cabin that stays put, apart from the pillars. */
export function paintCabin(ctx: Ctx, l: CockpitLayout, carColor: number, cab: Cabin): void {
  paintGlass(ctx, l, cab);
  if (l.shape !== 'tall') for (const side of [-1, 1] as const) paintDoor(ctx, l, side, cab);
  paintRoof(ctx, l, cab);
  const [, left, right] = l.mirrors;
  if (left !== undefined) paintSideMirror(ctx, l, left, -1, carColor, cab);
  if (right !== undefined) paintSideMirror(ctx, l, right, 1, carColor, cab);
  paintDash(ctx, l, cab);
  const [middle] = l.mirrors;
  if (middle !== undefined) paintMirror(ctx, l, middle, cab);
  paintConsole(ctx, l, cab);
}

// The windscreen itself: tinted along the top, with a black printed edge fading into dots.
function paintGlass(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { w, u, roof, cowl } = l;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pillarAt(l, -1, roof).outer, roof - 4);
  ctx.lineTo(pillarAt(l, 1, roof).outer, roof - 4);
  ctx.lineTo(pillarAt(l, 1, cowl + 12 * u).outer, cowl + 12 * u);
  ctx.lineTo(pillarAt(l, -1, cowl + 12 * u).outer, cowl + 12 * u);
  ctx.clip();
  ctx.fillStyle = linear(ctx, 0, roof, 0, roof + 58 * u, [[0, css(0x24505e, 0.34)], [0.5, css(0x24505e, 0.12)], [1, css(0x24505e, 0)]]);
  ctx.fillRect(0, roof - 2, w, 60 * u);
  ctx.fillStyle = css(TRIM.rubber, 0.82);
  const step = 5.2 * u;
  for (let row = 0; row < 3; row++) {
    const r = (2.1 - row * 0.62) * u;
    ctx.beginPath();
    for (let x = (row % 2) * step * 0.5; x < w; x += step) {
      ctx.moveTo(x + r, roof + (2.5 + row * 4.4) * u);
      ctx.arc(x, roof + (2.5 + row * 4.4) * u, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  // The dashboard's own reflection, low in the glass.
  ctx.fillStyle = linear(ctx, 0, cowl - 40 * u, 0, cowl, [[0, css(cab.tone(cab.trim.coverLit), 0)], [1, css(cab.tone(cab.trim.coverLit), 0.16)]]);
  ctx.fillRect(0, cowl - 40 * u, w, 50 * u);
  ctx.restore();
}

/** Paints a windscreen pillar, with the lining's curve into it. It is drawn apart from the rest, so that it can be seen through. */
export function paintPillar(ctx: Ctx, l: CockpitLayout, side: Side, cab: Cabin): void {
  const { u, roof, sheet } = l;
  const top = pillarAt(l, side, sheet.y0);
  const foot = pillarAt(l, side, l.cowl + 30 * u);
  const low = l.cowl + 30 * u;
  const at = (a: number, b: number, t: number): number => a + (b - a) * t;
  const strip = (from: number, to: number, fill: string | CanvasGradient): void => {
    fillShape(ctx, fill, [
      [at(top.outer, top.inner, from), sheet.y0],
      [at(top.outer, top.inner, to), sheet.y0],
      [at(foot.outer, foot.inner, to), low],
      [at(foot.outer, foot.inner, from), low],
    ]);
  };
  const midY = l.cowl * 0.5;
  const m = pillarAt(l, side, midY);
  const slope = (foot.inner - top.inner) / (low - sheet.y0);
  const len = Math.hypot(1, slope);
  const nx = 1 / len;
  const ny = -slope / len;
  const width = (m.inner - m.outer) * nx;
  strip(0, 1, linear(ctx, m.outer, midY, m.outer + nx * width, midY + ny * width, [
    [0, css(cab.tone(mix(cab.trim.lining, TRIM.ink, 0.5)))],
    [0.4, css(cab.tone(cab.trim.lining))],
    [0.82, css(cab.tone(cab.trim.liningLit))],
    [1, css(cab.tone(mix(cab.trim.lining, TRIM.ink, 0.35)))],
  ]));
  strip(0, 0.07, css(TRIM.rubber, 0.9));
  strip(0.9, 1, css(TRIM.rubber, 0.92));
  strip(0.86, 0.9, css(mix(cab.sky, 0xffffff, 0.2), 0.5 * cab.shine));
  // The lining rounds down into it instead of meeting it at a corner.
  const bend = 34 * u;
  const a = pillarAt(l, side, roof);
  const b = pillarAt(l, side, roof + bend);
  const s = -side;
  ctx.fillStyle = css(cab.tone(mix(cab.trim.lining, TRIM.ink, 0.35)));
  ctx.beginPath();
  ctx.moveTo(a.inner - s * 6 * u, roof - 2);
  ctx.lineTo(a.inner + s * bend * 1.2, roof - 2);
  ctx.quadraticCurveTo(a.inner + s * 3 * u, roof, b.inner - s * 3 * u, roof + bend);
  ctx.closePath();
  ctx.fill();
}

/** Paints the roof lining's lower edge from `x0` to `x1`: the same along the windscreen and over the side windows. */
export function paintLining(ctx: Ctx, l: CockpitLayout, x0: number, x1: number, cab: Cabin): void {
  const { u, roof, sheet } = l;
  ctx.fillStyle = linear(ctx, 0, 0, 0, roof, [[0, css(cab.tone(mix(cab.trim.lining, TRIM.ink, 0.5)))], [0.7, css(cab.tone(cab.trim.lining))], [1, css(cab.tone(cab.trim.liningLit))]]);
  ctx.fillRect(x0, sheet.y0, x1 - x0, roof - sheet.y0);
  ctx.fillStyle = css(TRIM.rubber);
  ctx.fillRect(x0, roof - 2.5 * u, x1 - x0, 3.5 * u);
  ctx.fillStyle = css(mix(cab.sky, 0xffffff, 0.2), 0.4 * cab.shine);
  ctx.fillRect(x0, roof - 3.6 * u, x1 - x0, 1.1 * u);
}

function paintRoof(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { w, u, roof, sheet } = l;
  paintLining(ctx, l, sheet.x0, sheet.x1, cab);
  if (cab.look.lamps) paintLamps(ctx, l, cab);
  if (l.shape === 'tall') return;
  const k = l.shape === 'wide' ? u : u * 1.1;
  const mid = w / 2;
  paintVisor(ctx, mid + 196 * k, 318 * k, l, cab);
  paintVisor(ctx, Math.max(pillarAt(l, -1, roof).inner + 26 * u, mid - 640 * k), 198 * k, l, cab);
}

// A string of little lamps looped along the top of the windscreen, glowing once it is dark outside.
function paintLamps(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u, roof } = l;
  const x0 = pillarAt(l, -1, roof).inner + 8 * u;
  const x1 = pillarAt(l, 1, roof).inner - 8 * u;
  const loops = Math.max(3, Math.round((x1 - x0) / (190 * u)));
  const hang = (x: number): number => roof + (3 + 15 * Math.abs(Math.sin(((x - x0) / (x1 - x0)) * Math.PI * loops))) * u;
  ctx.strokeStyle = css(cab.tone(0x3f5f52));
  ctx.lineWidth = 1.5 * u;
  strokeLine(ctx, along(x0, x1, hang, 160));
  const step = 26 * u;
  for (let i = 0; x0 + (i + 0.5) * step < x1; i++) {
    const x = x0 + (i + 0.5) * step;
    const y = hang(x) + 5 * u;
    const color = [0xffd98a, 0xff9d7a, 0x9fe0c4][i % 3] ?? 0xffd98a;
    const reach = (9 + cab.night * 9) * u;
    ctx.fillStyle = radial(ctx, x, y, reach, [[0, css(color, 0.22 + cab.night * 0.4)], [1, css(color, 0)]]);
    ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
    ctx.fillStyle = css(cab.tone(0x3f5f52));
    ctx.fillRect(x - 1.8 * u, y - 5.4 * u, 3.6 * u, 3.4 * u);
    ctx.fillStyle = css(mix(color, 0xffffff, 0.3));
    ctx.beginPath();
    ctx.ellipse(x, y, 2.9 * u, 3.9 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A sun visor folded up against the lining.
function paintVisor(ctx: Ctx, x: number, width: number, l: CockpitLayout, cab: Cabin): void {
  const { u, roof, sheet } = l;
  const bottom = roof + 9 * u;
  const r = 9 * u;
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.5);
  ctx.shadowBlur = 8 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = linear(ctx, 0, 0, 0, bottom, [[0, css(cab.tone(cab.trim.lining))], [0.75, css(cab.tone(mix(cab.trim.liningLit, TRIM.cream, 0.12)))], [1, css(cab.tone(cab.trim.lining))]]);
  ctx.beginPath();
  ctx.roundRect(x, sheet.y0 - r, width, bottom + r - sheet.y0, r);
  ctx.fill();
  ctx.restore();
  ctx.setLineDash([4 * u, 3 * u]);
  ctx.strokeStyle = css(cab.tone(TRIM.cream), 0.34);
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.roundRect(x + 4 * u, sheet.y0 - r, width - 8 * u, bottom + r - sheet.y0 - 4.5 * u, r * 0.6);
  ctx.stroke();
  ctx.setLineDash([]);
}

// The small console in the roof that holds the compass.
function paintConsole(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u, compass: c, sheet } = l;
  const bottom = c.y + c.h + 7 * u;
  const path = new Path2D();
  path.moveTo(c.x - 26 * u, sheet.y0 - 2);
  path.lineTo(c.x + c.w + 26 * u, sheet.y0 - 2);
  path.lineTo(c.x + c.w + 26 * u, -2);
  path.quadraticCurveTo(c.x + c.w + 12 * u, 2 * u, c.x + c.w + 10 * u, bottom - 9 * u);
  path.quadraticCurveTo(c.x + c.w + 8 * u, bottom, c.x + c.w - 4 * u, bottom);
  path.lineTo(c.x + 4 * u, bottom);
  path.quadraticCurveTo(c.x - 8 * u, bottom, c.x - 10 * u, bottom - 9 * u);
  path.quadraticCurveTo(c.x - 12 * u, 2 * u, c.x - 26 * u, -2);
  path.closePath();
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.5);
  ctx.shadowBlur = 10 * u;
  ctx.shadowOffsetY = 3 * u;
  ctx.fillStyle = linear(ctx, 0, 0, 0, bottom, [[0, css(cab.tone(cab.trim.cover))], [1, css(cab.tone(cab.trim.coverDark))]]);
  ctx.fill(path);
  ctx.restore();
  ctx.strokeStyle = css(cab.tone(cab.trim.coverLit), 0.8);
  ctx.lineWidth = 1 * u;
  ctx.stroke(path);
  ctx.fillStyle = metal(ctx, cab, 0, c.y - 2 * u, 0, c.y + c.h + 2 * u);
  ctx.beginPath();
  ctx.roundRect(c.x - 1.8 * u, c.y - 1.8 * u, c.w + 3.6 * u, c.h + 3.6 * u, 7 * u);
  ctx.fill();
  ctx.fillStyle = css(cab.tone(0x120c1a));
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.w, c.h, 5.5 * u);
  ctx.fill();
}

// Outer shape minus the glass, so whatever the glass shows comes from behind the canvas.
function frameAround(m: Rect, reach: number, corner: number, shape?: Path2D): Path2D {
  const path = new Path2D();
  if (shape === undefined) path.roundRect(m.x - reach, m.y - reach, m.w + reach * 2, m.h + reach * 2, corner + reach * 0.7);
  else path.addPath(shape);
  path.roundRect(m.x, m.y, m.w, m.h, corner);
  return path;
}

// A soft light over a mirror's glass: a darker top edge, two slanting glints and a hairline of metal.
function paintMirrorGlass(ctx: Ctx, m: Rect, corner: number, cab: Cabin, u: number): void {
  const glass = new Path2D();
  glass.roundRect(m.x, m.y, m.w, m.h, corner);
  ctx.save();
  ctx.clip(glass);
  ctx.fillStyle = css(0x2a3b52, 0.1);
  ctx.fillRect(m.x, m.y, m.w, m.h);
  ctx.fillStyle = linear(ctx, 0, m.y, 0, m.y + 12 * u, [[0, css(TRIM.ink, 0.4)], [1, css(TRIM.ink, 0)]]);
  ctx.fillRect(m.x, m.y, m.w, 12 * u);
  for (const [from, width, alpha] of [[0.16, 0.13, 0.1], [0.34, 0.045, 0.08]] as const) {
    const x = m.x + m.w * from;
    fillShape(ctx, css(0xffffff, alpha * cab.shine), [[x + m.h * 0.5, m.y], [x + m.h * 0.5 + m.w * width, m.y], [x + m.w * width, m.y + m.h], [x, m.y + m.h]]);
  }
  ctx.restore();
  ctx.strokeStyle = css(cab.tone(cab.trim.metalLit), 0.55);
  ctx.lineWidth = 1.1 * u;
  ctx.stroke(glass);
}

function paintMirror(ctx: Ctx, l: CockpitLayout, m: Rect, cab: Cabin): void {
  const { u, roof } = l;
  const reach = 6.5 * u;
  const corner = Math.min(16 * u, m.h * 0.3);
  const x = m.x + m.w * 0.5;
  fillShape(ctx, linear(ctx, x - 14 * u, 0, x + 14 * u, 0, [[0, css(cab.tone(cab.trim.coverDark))], [0.4, css(cab.tone(cab.trim.coverLit))], [1, css(cab.tone(cab.trim.coverDark))]]), [
    [x - 17 * u, roof - 4 * u], [x + 17 * u, roof - 4 * u], [x + 9 * u, m.y - reach + 3 * u], [x - 9 * u, m.y - reach + 3 * u],
  ]);
  const frame = frameAround(m, reach, corner);
  ctx.clearRect(m.x, m.y, m.w, m.h);
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.45);
  ctx.shadowBlur = 9 * u;
  ctx.shadowOffsetY = 3 * u;
  ctx.fillStyle = linear(ctx, 0, m.y - reach, 0, m.y + m.h + reach, [
    [0, css(cab.tone(cab.trim.coverLit))], [0.12, css(cab.tone(cab.trim.cover))], [0.85, css(cab.tone(cab.trim.coverDark))], [1, css(cab.tone(mix(cab.trim.cover, TRIM.ink, 0.4)))],
  ]);
  ctx.fill(frame, 'evenodd');
  ctx.restore();
  // The night lever under the glass.
  ctx.fillStyle = css(cab.tone(cab.trim.coverDark));
  ctx.beginPath();
  ctx.roundRect(x - 13 * u, m.y + m.h + reach - 3 * u, 26 * u, 7 * u, 3 * u);
  ctx.fill();
  paintMirrorGlass(ctx, m, corner, cab, u);
}

function paintSideMirror(ctx: Ctx, l: CockpitLayout, m: Rect, side: Side, carColor: number, cab: Cabin): void {
  const { u } = l;
  const body = cab.tone(carColor);
  const inward = -side;
  const innerX = side < 0 ? m.x + m.w : m.x;
  const outerX = side < 0 ? m.x : m.x + m.w;
  paintMirrorArm(ctx, l, side, innerX, m.y + m.h + 6 * u, cab);
  const reach = 7 * u;
  const shell = new Path2D();
  const top = m.y - reach - 2 * u;
  const bottom = m.y + m.h + reach + 3 * u;
  const inner = innerX + inward * reach;
  const outer = outerX - inward * (reach + 8 * u);
  shell.moveTo(inner - inward * 16 * u, top + 1 * u);
  shell.quadraticCurveTo(inner, top, inner, top + 16 * u);
  shell.lineTo(inner - inward * 1 * u, bottom - 16 * u);
  shell.quadraticCurveTo(inner - inward * 3 * u, bottom, inner - inward * 18 * u, bottom);
  shell.lineTo(outer + inward * 16 * u, bottom - 1 * u);
  shell.quadraticCurveTo(outer, bottom - 2 * u, outer, bottom - 20 * u);
  shell.lineTo(outer, top + 18 * u);
  shell.quadraticCurveTo(outer, top, outer + inward * 18 * u, top);
  shell.closePath();
  const corner = Math.min(13 * u, m.h * 0.24);
  ctx.clearRect(m.x, m.y, m.w, m.h);
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.35);
  ctx.shadowBlur = 6 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = linear(ctx, 0, top, 0, bottom, [
    [0, css(mix(body, cab.tone(0xffffff), 0.55))], [0.1, css(mix(body, cab.tone(0xffffff), 0.15))], [0.7, css(body)], [1, css(mix(body, TRIM.ink, 0.55))],
  ]);
  ctx.fill(frameAround(m, 0, corner, shell), 'evenodd');
  ctx.restore();
  // A black seat for the glass inside the painted shell.
  ctx.strokeStyle = css(TRIM.rubber);
  ctx.lineWidth = 3 * u;
  ctx.beginPath();
  ctx.roundRect(m.x - 1.4 * u, m.y - 1.4 * u, m.w + 2.8 * u, m.h + 2.8 * u, corner + u);
  ctx.stroke();
  paintMirrorGlass(ctx, m, corner, cab, u);
}

// The stalk that carries a side mirror, standing on the top of the door.
function paintMirrorArm(ctx: Ctx, l: CockpitLayout, side: Side, innerX: number, bottom: number, cab: Cabin): void {
  const { u } = l;
  const x = innerX + side * 36 * u;
  const foot = x - side * 6 * u;
  const low = doorTop(l, side)(foot) + 3 * u;
  ctx.fillStyle = linear(ctx, x - 24 * u, 0, x + 24 * u, 0, [[0, css(cab.tone(0x1c1722))], [0.4, css(cab.tone(0x4a4053))], [0.62, css(cab.tone(0x2b2431))], [1, css(cab.tone(TRIM.rubber))]]);
  ctx.beginPath();
  ctx.moveTo(x - 13 * u, bottom - 5 * u);
  ctx.bezierCurveTo(x - 11 * u, bottom + 20 * u, foot - 13 * u, low - 14 * u, foot - 27 * u, low);
  ctx.lineTo(foot + 27 * u, low);
  ctx.bezierCurveTo(foot + 13 * u, low - 14 * u, x + 11 * u, bottom + 20 * u, x + 13 * u, bottom - 5 * u);
  ctx.closePath();
  ctx.fill();
}

// The height of a door's top edge at each place across the page: it falls away as it comes nearer.
function doorTop(l: CockpitLayout, side: Side): (x: number) => number {
  const inner = pillarAt(l, side, l.cowl + 10 * l.u).inner;
  const reach = Math.abs((side < 0 ? l.sheet.x0 : l.sheet.x1) - inner);
  return (x) => l.cowl + (14 + 34 * Math.max(0, Math.abs(x - inner) / Math.max(1, reach)) ** 1.5) * l.u;
}

/** How high the door's top and the strip on it are where the front of the cabin meets its side wall, and how deep that strip is. */
export function doorMeets(l: CockpitLayout, side: Side): { readonly sill: number; readonly strip: number; readonly depth: number } {
  const { u, sheet } = l;
  const x = side < 0 ? sheet.x0 : sheet.x1;
  if (l.shape === 'tall') {
    const sill = dashEdges(l).top(x);
    return { sill, strip: sill + 58 * u, depth: 54 * u };
  }
  const { x0, x1, lip } = dashEdges(l);
  return { sill: doorTop(l, side)(x), strip: lip(side < 0 ? x0 : x1) + 40 * u, depth: (PANEL[l.shape] + 16) * u };
}

/** The covers of a door, lit from the window over them down to the dark by the driver's feet. */
export function doorPaint(ctx: Ctx, l: CockpitLayout, cab: Cabin): CanvasGradient {
  const { cowl, u } = l;
  return linear(ctx, 0, cowl + 12 * u, 0, cowl + 130 * u, [
    [0, css(cab.tone(mix(cab.trim.cover, cab.sky, 0.28 * cab.shine)))], [0.14, css(cab.tone(cab.trim.cover))], [0.6, css(cab.tone(mix(cab.trim.cover, TRIM.ink, 0.45)))], [1, css(cab.tone(cab.trim.coverDark))],
  ]);
}

/** Finishes the top of a door along a line: the window's seal, the light on the roll below it and its seam. */
export function paintSill(ctx: Ctx, l: CockpitLayout, line: readonly Pt[], cab: Cabin): void {
  const { u } = l;
  fillShape(ctx, css(TRIM.rubber), [...line.map(([x, y]) => [x, y - 2 * u] as const), ...line.map(([x, y]) => [x, y + 2.5 * u] as const).reverse()]);
  ctx.strokeStyle = css(cab.sky, 0.35 * cab.shine);
  ctx.lineWidth = 1.4 * u;
  strokeLine(ctx, line.map(([x, y]) => [x, y + 4.5 * u]));
  stitch(ctx, line.map(([x, y]) => [x, y + 15 * u]), cab, u);
}

function paintDoor(ctx: Ctx, l: CockpitLayout, side: Side, cab: Cabin): void {
  const { u, cowl, sheet } = l;
  const foot = pillarAt(l, side, cowl + 10 * u);
  const edgeX = side < 0 ? sheet.x0 : sheet.x1;
  const sill = doorTop(l, side);
  const line = along(foot.inner, edgeX, sill, 12);
  fillShape(ctx, doorPaint(ctx, l, cab), [...line, [edgeX, sheet.y1], [foot.inner, sheet.y1]]);
  paintSill(ctx, l, line, cab);
  // The strip runs on from the dashboard, coming nearer.
  const { x0, x1, lip } = dashEdges(l);
  const start = side < 0 ? x0 : x1;
  const depth = PANEL[l.shape];
  const near = (x: number): number => Math.max(0, Math.abs(x - start) / Math.max(1, Math.abs(edgeX - start)));
  const high = (x: number): number => lip(start) + (10 + near(x) ** 1.2 * 30) * u;
  paintPanel(ctx, l, cab, Math.min(start, edgeX), Math.max(start, edgeX), high, (x) => high(x) + (depth + near(x) * 16) * u);
  // The gap where the door shuts against the dashboard.
  ctx.fillStyle = linear(ctx, start, 0, start + side * 16 * u, 0, [[0, css(TRIM.ink, 0.85)], [0.35, css(TRIM.ink, 0.35)], [1, css(TRIM.ink, 0)]]);
  ctx.fillRect(Math.min(start, start + side * 16 * u), sill(start) + 2 * u, 16 * u, sheet.y1);
}
