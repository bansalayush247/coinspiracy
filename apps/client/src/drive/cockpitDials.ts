// The instruments under their hood, in the kind each car has: round or square dials, one big dial between two small ones,
// a glass screen or a strip speedometer. What stands still is painted once; needles, figures and lamps are drawn over it
// each frame.
import { mix } from '../game/palette.js';
import { stitch } from './cockpitDash.js';
import { drawGlass, drawStrip, paintGlassDisplay, paintStrip } from './cockpitDisplays.js';
import { radioScreen } from './cockpitFittings.js';
import type { CockpitLayout, Round } from './cockpitLayout.js';
import { glows, SMALL, START, SWEEP, TOP_KMH, TOP_REVS, write, type Readings, type Spot } from './cockpitReadings.js';
import { css, fillShape, linear, metal, radial, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';

const RED_FROM = 6;
const GREEN = 0x62e08d;

// The scale round a dial, and whether it is numbered.
interface Scale {
  readonly top: number;
  readonly major: number;
  readonly minor: number;
  readonly fine: number;
  readonly red: number | null;
  readonly numbered: boolean;
}
const SPEED: Scale = { top: TOP_KMH, major: 10, minor: 5, fine: 1, red: null, numbered: true };
const REVS: Scale = { top: TOP_REVS, major: 1, minor: 1, fine: 0.25, red: RED_FROM, numbered: true };

// The dials as this car has them: the speedometer, the rev counter, and a small one for the gear where that stands apart.
function dialsOf(l: CockpitLayout, cab: Cabin): { readonly speed: Round; readonly revs: Round; readonly gear: Round | null } {
  const [a, b] = l.dials;
  if (cab.look.dials !== 'single') return { speed: a, revs: b, gear: null };
  const [x, r] = [(a.x + b.x) / 2, a.r * 1.07];
  const side = { y: a.y + r * 0.36, r: a.r * 0.45 };
  const out = r + side.r + a.r * 0.05;
  return { speed: { x, y: a.y, r }, revs: { x: x - out, ...side }, gear: { x: x + out, ...side } };
}

/** Paints the hood, the dials' rims and faces, and the steering column under them. */
export function paintDials(ctx: Ctx, l: CockpitLayout, cab: Cabin, font: string): void {
  const kind = cab.look.dials;
  paintColumn(ctx, l, cab);
  if (kind === 'glass') {
    paintGlassDisplay(ctx, l, cab);
    return;
  }
  paintHood(ctx, l, cab);
  if (kind === 'strip') {
    paintStrip(ctx, l, cab, font);
    return;
  }
  const { speed, revs, gear } = dialsOf(l, cab);
  paintFace(ctx, speed, cab, l.u, font, SPEED);
  paintFace(ctx, revs, cab, l.u, font, gear === null ? REVS : { ...REVS, numbered: false });
  if (gear !== null) paintRim(ctx, gear, cab, l.u);
  if (l.dials[0].r < SMALL) return;
  const size = l.dials[0].r * 0.145;
  const { face } = cab.look;
  const ink = css(glows(cab) ? face.glow : cab.tone(face.ink), glows(cab) ? 0.8 : 0.62);
  write(ctx, 'km/h', speed.x, speed.y + speed.r * 0.7, `600 ${size}px ${font}`, ink);
  if (gear === null) write(ctx, '×1000', revs.x, revs.y + revs.r * 0.7, `600 ${size}px ${font}`, ink);
}

function hoodPath(cx: number, half: number, top: number, shoulder: number, base: number, u: number): Path2D {
  const path = new Path2D();
  path.moveTo(cx - half - 9 * u, base);
  path.bezierCurveTo(cx - half - 4 * u, shoulder, cx - half + 2 * u, top + 7 * u, cx - half * 0.74, top + 3 * u);
  path.quadraticCurveTo(cx, top - 6 * u, cx + half * 0.74, top + 3 * u);
  path.bezierCurveTo(cx + half - 2 * u, top + 7 * u, cx + half + 4 * u, shoulder, cx + half + 9 * u, base);
  path.closePath();
  return path;
}

// The middle of the instruments, half their width, and the heights of the hood's top and foot.
function hoodBox(l: CockpitLayout): { cx: number; half: number; top: number; base: number } {
  const { u } = l;
  const [a, b] = l.dials;
  return { cx: (a.x + b.x) / 2, half: (b.x - a.x) / 2 + a.r, top: a.y - a.r - 16 * u, base: a.y + a.r + 14 * u };
}

function paintHood(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u } = l;
  const { trim, tone, look } = cab;
  const [a] = l.dials;
  const r = a.r;
  const { cx, half, top, base } = hoodBox(l);
  const outer = hoodPath(cx, half + 19 * u, top, a.y - r * 0.3, base, u);
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.6);
  ctx.shadowBlur = 16 * u;
  ctx.shadowOffsetY = 5 * u;
  ctx.fillStyle = linear(ctx, 0, top - 4 * u, 0, base, [
    [0, css(tone(mix(trim.coverLit, cab.sky, 0.36 * cab.shine)))],
    [0.1, css(tone(trim.coverLit))],
    [0.3, css(tone(trim.cover))],
    [1, css(tone(trim.coverDark))],
  ]);
  ctx.fill(outer);
  ctx.restore();
  if (look.dials !== 'race') {
    ctx.save();
    ctx.clip(outer);
    const seam: Pt[] = Array.from({ length: 25 }, (_, i) => {
      const t = (i / 24) * 2 - 1;
      return [cx + t * (half + 12 * u), top + (4.5 + 6 * Math.abs(t) ** 3 + 26 * Math.max(0, Math.abs(t) - 0.82) * 5) * u];
    });
    stitch(ctx, seam, cab, u * 0.86);
    ctx.restore();
  }
  const inner = hoodPath(cx, half + 9 * u, top + 11 * u, a.y - r * 0.3, base - 4 * u, u * 0.8);
  ctx.fillStyle = linear(ctx, 0, top + 8 * u, 0, base, [[0, css(tone(0x07050b))], [0.4, css(tone(mix(trim.coverDark, 0x07050b, 0.55)))], [1, css(tone(mix(trim.coverDark, 0x07050b, 0.1)))]]);
  ctx.fill(inner);
  if (glows(cab)) {
    // The lit faces warm the inside of the hood and the covers round it.
    const { glow, haze } = look.face;
    for (const d of l.dials) {
      ctx.fillStyle = radial(ctx, d.x, d.y, r * 2, [[0, css(glow, 0.3)], [0.5, css(haze, 0.14)], [1, css(haze, 0)]]);
      ctx.fillRect(d.x - r * 2, d.y - r * 2, r * 4, r * 4);
    }
  }
  ctx.strokeStyle = css(tone(trim.coverLit), 0.5);
  ctx.lineWidth = 1.1 * u;
  ctx.stroke(inner);
}

// The column running down from the dials to the wheel.
function paintColumn(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u, wheel } = l;
  const { cx, base } = hoodBox(l);
  const edge = css(cab.tone(mix(cab.trim.coverDark, TRIM.ink, 0.6)));
  fillShape(ctx, linear(ctx, wheel.x - 44 * u, 0, wheel.x + 44 * u, 0, [[0, edge], [0.4, css(cab.tone(cab.trim.cover))], [1, edge]]), [
    [cx - 46 * u, base - 5 * u], [cx + 46 * u, base - 5 * u], [wheel.x + 34 * u, wheel.y], [wheel.x - 34 * u, wheel.y],
  ]);
}

// A dial's plate: round, or square with its corners eased.
function plate(ctx: Ctx, d: Round, size: number, square: boolean): void {
  ctx.beginPath();
  if (square) ctx.roundRect(d.x - size * 0.97, d.y - size * 0.97, size * 1.94, size * 1.94, size * 0.28);
  else ctx.arc(d.x, d.y, size, 0, Math.PI * 2);
}

// The metal rim and the plain face inside it; gives back how far the face reaches.
function paintRim(ctx: Ctx, d: Round, cab: Cabin, u: number): number {
  const { x, y, r } = d;
  const { tone, trim, look } = cab;
  const { face, dials } = look;
  const square = dials === 'square';
  const fill = (size: number, paint: string | CanvasGradient): void => {
    plate(ctx, d, size, square);
    ctx.fillStyle = paint;
    ctx.fill();
  };
  fill(r, metal(ctx, cab, x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8));
  fill(r - 3.6 * u, css(tone(dials === 'race' ? trim.thread : trim.panelDark)));
  const reach = r - 4.8 * u;
  const low = (share: number): string => css(mix(face.haze, 0x140c1b, share));
  fill(reach, glows(cab)
    ? radial(ctx, x, y, reach * (square ? 1.3 : 1), [[0, low(0.82)], [0.7, low(0.91)], [1, low(0.98)]])
    : radial(ctx, x - r * 0.2, y - r * 0.3, reach * 1.4, [[0, css(tone(face.lit))], [0.6, css(tone(face.mid))], [1, css(tone(face.edge))]]));
  return reach;
}

function paintFace(ctx: Ctx, d: Round, cab: Cabin, u: number, font: string, { top, major, minor, fine, red, numbered }: Scale): void {
  const { x, y, r } = d;
  const { face } = cab.look;
  const dark = glows(cab);
  const reach = paintRim(ctx, d, cab, u);
  const ink = dark ? css(face.glow) : css(cab.tone(face.ink));
  const at = (v: number): number => START + (v / top) * SWEEP;
  const ticks = (every: number, from: number, width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let v = 0; v <= top + 1e-6; v += every) {
      const c = Math.cos(at(v));
      const s = Math.sin(at(v));
      ctx.moveTo(x + c * reach * from, y + s * reach * from);
      ctx.lineTo(x + c * reach * 0.95, y + s * reach * 0.95);
    }
    ctx.stroke();
  };
  if (red !== null) {
    ctx.strokeStyle = css(dark ? TRIM.coral : cab.tone(TRIM.wax), 0.9);
    ctx.lineWidth = reach * 0.09;
    ctx.beginPath();
    ctx.arc(x, y, reach * 0.9, at(red), at(top));
    ctx.stroke();
  }
  ctx.save();
  if (dark) {
    ctx.shadowColor = css(face.haze, 0.9);
    ctx.shadowBlur = 5 * u;
  }
  if (numbered) ticks(fine, 0.89, Math.max(0.5, 0.7 * u), dark ? css(face.glow, 0.6) : css(cab.tone(face.ink), 0.5));
  ticks(minor, 0.85, Math.max(0.7, 1.2 * u), ink);
  if (numbered) {
    ticks(major, 0.79, Math.max(1, 2 * u), ink);
    const size = Math.max(7.5, r * 0.2);
    for (let v = 0; v <= top; v += major) write(ctx, String(v), x + Math.cos(at(v)) * reach * 0.61, y + Math.sin(at(v)) * reach * 0.61, `700 ${size}px ${font}`, ink);
  }
  ctx.restore();
}

/** Draws the needles, figures and lamps for this moment. */
export function drawDials(ctx: Ctx, l: CockpitLayout, cab: Cabin, font: string, now: Readings): void {
  const { u } = l;
  const { face, dials } = cab.look;
  if (dials === 'glass' || dials === 'strip') {
    const spots = dials === 'glass' ? drawGlass(ctx, l, cab, font, now) : drawStrip(ctx, l, cab, font, now);
    drawLamps(ctx, now, spots);
    return;
  }
  const { speed, revs, gear } = dialsOf(l, cab);
  const dark = glows(cab);
  const ink = dark ? css(mix(face.glow, 0xffffff, 0.45)) : css(cab.tone(face.ink));
  const figure = `800 ${Math.max(10, l.dials[0].r * 0.27)}px ${font}`;
  const low = speed.r * (speed.r < SMALL ? 0.67 : 0.44);
  write(ctx, String(now.figure), speed.x, speed.y + low, figure, ink);
  const gearInk = dark ? css(TRIM.gold) : css(cab.tone(mix(face.needle, face.ink, 0.3)));
  if (gear === null) write(ctx, now.gear, revs.x, revs.y + low, figure, gearInk);
  else write(ctx, now.gear, gear.x, gear.y + gear.r * 0.04, figure, gearInk);
  needle(ctx, speed, Math.min(1.02, now.kmh / TOP_KMH), cab, u);
  needle(ctx, revs, Math.min(1.02, now.revs / TOP_REVS), cab, u);
  for (const d of [speed, revs]) dialGlass(ctx, d, cab);
  if (dials === 'race') shiftLights(ctx, l, now.revs);
  drawLamps(ctx, now, lampSpots(l, cab, speed, revs, gear));
}

// Where the headlamp's and the two indicators' lamps sit among the dials.
function lampSpots(l: CockpitLayout, cab: Cabin, speed: Round, revs: Round, gear: Round | null): readonly [Spot, Spot, Spot] {
  const cx = (l.dials[0].x + l.dials[1].x) / 2;
  const r = l.dials[0].r;
  const s = Math.max(4, r * 0.115);
  if (gear !== null) {
    const y = gear.y - gear.r - s * 1.9;
    return [[gear.x, gear.y + gear.r * 0.62, s * 0.62], [revs.x - s * 0.4, y, s * 0.85], [gear.x + s * 0.4, y, s * 0.85]];
  }
  if (cab.look.dials === 'square') {
    // Square plates leave only the gap between them, so the lamps stand in it one above another.
    const small = Math.min(s, Math.max(3, (l.dials[1].x - l.dials[0].x - r * 1.94) * 0.42));
    return [[cx, speed.y - r * 0.6, small * 0.8], [cx, speed.y - r * 0.1, small * 0.9], [cx, speed.y + r * 0.36, small * 0.9]];
  }
  const y = speed.y - r * 0.83;
  return [[cx, y - s * 0.5, s], [cx - s * 3.1, y, s], [cx + s * 3.1, y, s]];
}

function drawLamps(ctx: Ctx, now: Readings, [head, left, right]: readonly [Spot, Spot, Spot]): void {
  headlampLamp(ctx, ...head, now.headlights);
  arrowLamp(ctx, ...left, -1, now.signal < 0 && now.signalLit);
  arrowLamp(ctx, ...right, 1, now.signal > 0 && now.signalLit);
}

// A row of lamps along the hood, lighting from both ends toward the middle as the revs climb.
function shiftLights(ctx: Ctx, l: CockpitLayout, revs: number): void {
  const { u } = l;
  const { cx, top } = hoodBox(l);
  const lamps = 9;
  const half = (lamps - 1) / 2;
  const lit = Math.max(0, (revs - 1.2) / 3.6) * (half + 1);
  for (let i = 0; i < lamps; i++) {
    const off = i - half;
    const order = half - Math.abs(off);
    const on = order < lit;
    const color = order < 2 ? GREEN : order < 4 ? 0xffc53d : 0xff4038;
    const x = cx + off * 10 * u;
    const y = top + (12 + 0.14 * off * off) * u;
    if (on) {
      ctx.fillStyle = radial(ctx, x, y, 8 * u, [[0, css(color, 0.6)], [1, css(color, 0)]]);
      ctx.fillRect(x - 8 * u, y - 8 * u, 16 * u, 16 * u);
    }
    ctx.fillStyle = on ? css(mix(color, 0xffffff, 0.25)) : css(mix(color, TRIM.ink, 0.78));
    ctx.beginPath();
    ctx.roundRect(x - 3.6 * u, y - 1.6 * u, 7.2 * u, 3.2 * u, 1.6 * u);
    ctx.fill();
  }
}

// The sky caught in the dial's domed glass.
function dialGlass(ctx: Ctx, d: Round, cab: Cabin): void {
  const r = d.r * 0.86;
  ctx.fillStyle = css(0xffffff, 0.2 * cab.shine);
  ctx.beginPath();
  ctx.arc(d.x, d.y, r, Math.PI * 1.06, Math.PI * 1.72);
  ctx.quadraticCurveTo(d.x - r * 0.1, d.y - r * 0.62, d.x - r * 0.98, d.y - r * 0.18);
  ctx.closePath();
  ctx.fill();
}

function needle(ctx: Ctx, d: Round, t: number, cab: Cabin, u: number): void {
  const { x, y, r } = d;
  const { face } = cab.look;
  const a = START + Math.max(0, t) * SWEEP;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const half = Math.max(1.1, 2.1 * u) * Math.min(1, r / (40 * u));
  const shape = (dx: number, dy: number): Pt[] => {
    const at = (along: number, side: number): Pt => [x + dx + c * along * r - s * side, y + dy + s * along * r + c * side];
    return [at(-0.2, -half * 1.25), at(0.74, -half * 0.42), at(0.79, 0), at(0.74, half * 0.42), at(-0.2, half * 1.25)];
  };
  fillShape(ctx, css(TRIM.ink, 0.28), shape(1.6 * u, 2.6 * u));
  fillShape(ctx, css(glows(cab) ? mix(face.needle, 0xffffff, 0.12) : cab.tone(face.needle)), shape(0, 0));
  ctx.fillStyle = css(cab.tone(0x2a1a33));
  ctx.beginPath();
  ctx.arc(x, y, r * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(cab.tone(cab.trim.metal));
  ctx.beginPath();
  ctx.arc(x - r * 0.015, y - r * 0.02, r * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

const lampColor = (lit: boolean): string => (lit ? css(GREEN) : css(0x6a6472, 0.75));

function arrowLamp(ctx: Ctx, x: number, y: number, s: number, way: -1 | 1, lit: boolean): void {
  if (lit) halo(ctx, x, y, s * 2.6);
  fillShape(ctx, lampColor(lit), [
    [x + way * s * 1.05, y], [x + way * s * 0.1, y - s], [x + way * s * 0.1, y - s * 0.42], [x - way * s, y - s * 0.42],
    [x - way * s, y + s * 0.42], [x + way * s * 0.1, y + s * 0.42], [x + way * s * 0.1, y + s],
  ]);
}

function headlampLamp(ctx: Ctx, x: number, y: number, s: number, lit: boolean): void {
  if (lit) halo(ctx, x, y, s * 2.8);
  const color = lampColor(lit);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.1, y - s * 0.95);
  ctx.quadraticCurveTo(x + s * 1.5, y, x + s * 0.1, y + s * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.3;
  ctx.beginPath();
  for (const dy of [-0.72, 0, 0.72]) {
    ctx.moveTo(x - s * 0.3, y + dy * s);
    ctx.lineTo(x - s * 1.4, y + (dy + 0.28) * s);
  }
  ctx.stroke();
}

function halo(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.fillStyle = radial(ctx, x, y, r, [[0, css(GREEN, 0.5)], [1, css(GREEN, 0)]]);
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Draws the radio's window: a tuning scale, and bars dancing to the music while it plays. */
export function drawRadio(ctx: Ctx, l: CockpitLayout, cab: Cabin, on: boolean, seconds: number): void {
  if (l.radio === null) return;
  const { u } = l;
  const { face } = cab.look;
  const s = radioScreen(l.radio, u, cab.look.radio);
  if (on) {
    ctx.fillStyle = css(face.haze, 0.13);
    ctx.fillRect(s.x + u, s.y + u, s.w - 2 * u, s.h - 2 * u);
  }
  const ink = on ? css(face.glow, 0.9) : css(cab.tone(mix(face.glow, 0x3a3440, 0.75)), 0.8);
  ctx.strokeStyle = ink;
  ctx.lineWidth = u;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = s.x + 5 * u + ((s.w - 10 * u) * i) / 20;
    ctx.moveTo(x, s.y + 5 * u);
    ctx.lineTo(x, s.y + (i % 5 === 0 ? 12 : 9) * u);
  }
  ctx.stroke();
  ctx.fillStyle = on ? css(face.needle) : css(cab.tone(mix(face.needle, 0x2a2024, 0.6)));
  ctx.fillRect(s.x + s.w * 0.63, s.y + 3.5 * u, 2 * u, 11 * u);
  const bars = 11;
  const step = (s.w - 10 * u) / bars;
  ctx.fillStyle = ink;
  for (let i = 0; i < bars; i++) {
    const beat = Math.abs(Math.sin(seconds * (3.1 + (i % 4) * 0.9) + i * 1.7)) * (0.55 + 0.45 * Math.sin(seconds * 1.3 + i * 0.6) ** 2);
    const height = on ? (3 + beat * 13) * u : 1.6 * u;
    ctx.fillRect(s.x + 5 * u + i * step + step * 0.16, s.y + s.h - 4 * u - height, step * 0.68, height);
  }
}
