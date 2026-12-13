// The instruments: two brass-rimmed dials under a stitched hood, the lamps between them and the radio's lit window.
// Faces are painted once; needles, figures and lamps are drawn over them each frame.
import { mix } from '../game/palette.js';
import { radioScreen, stitch } from './cockpitDash.js';
import type { CockpitLayout, Round } from './cockpitLayout.js';
import { brass, css, fillShape, linear, radial, TRIM, type CabinLight, type Ctx, type Pt } from './cockpitPaint.js';

const START = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;
const TOP_KMH = 40;
const TOP_REVS = 7;
const RED_FROM = 6;
// Below this radius a dial has no room for its unit, and its figure moves down clear of the numbers.
const SMALL = 36;
const AMBER = 0xffc76b;
const GREEN = 0x62e08d;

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
}

const glows = (light: CabinLight): boolean => light.night > 0.6;

/** Paints the hood, the dials' rims and faces, and the steering column under them. */
export function paintDials(ctx: Ctx, l: CockpitLayout, light: CabinLight, font: string): void {
  paintHood(ctx, l, light);
  const [speed, revs] = l.dials;
  paintFace(ctx, speed, light, l.u, font, TOP_KMH, 10, 5, 1, null);
  paintFace(ctx, revs, light, l.u, font, TOP_REVS, 1, 1, 0.25, RED_FROM);
  if (speed.r < SMALL) return;
  const size = speed.r * 0.145;
  const ink = css(glows(light) ? AMBER : light.tone(TRIM.ink), glows(light) ? 0.8 : 0.62);
  write(ctx, 'km/h', speed.x, speed.y + speed.r * 0.7, `600 ${size}px ${font}`, ink);
  write(ctx, '×1000', revs.x, revs.y + revs.r * 0.7, `600 ${size}px ${font}`, ink);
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

function paintHood(ctx: Ctx, l: CockpitLayout, light: CabinLight): void {
  const { u } = l;
  const [a, b] = l.dials;
  const cx = (a.x + b.x) / 2;
  const r = a.r;
  const half = (b.x - a.x) / 2 + r;
  const top = a.y - r - 16 * u;
  const base = a.y + r + 14 * u;
  const outer = hoodPath(cx, half + 19 * u, top, a.y - r * 0.3, base, u);
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.6);
  ctx.shadowBlur = 16 * u;
  ctx.shadowOffsetY = 5 * u;
  ctx.fillStyle = linear(ctx, 0, top - 4 * u, 0, base, [
    [0, css(light.tone(mix(TRIM.leatherLit, light.sky, 0.36 * light.shine)))],
    [0.1, css(light.tone(TRIM.leatherLit))],
    [0.3, css(light.tone(TRIM.leather))],
    [1, css(light.tone(TRIM.leatherDark))],
  ]);
  ctx.fill(outer);
  ctx.restore();
  ctx.save();
  ctx.clip(outer);
  const seam: Pt[] = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * 2 - 1;
    return [cx + t * (half + 12 * u), top + (4.5 + 6 * Math.abs(t) ** 3 + 26 * Math.max(0, Math.abs(t) - 0.82) * 5) * u];
  });
  stitch(ctx, seam, light, u * 0.86);
  ctx.restore();
  const inner = hoodPath(cx, half + 9 * u, top + 11 * u, a.y - r * 0.3, base - 4 * u, u * 0.8);
  ctx.fillStyle = linear(ctx, 0, top + 8 * u, 0, base, [[0, css(light.tone(0x07050b))], [0.4, css(light.tone(0x150e1d))], [1, css(light.tone(0x231830))]]);
  ctx.fill(inner);
  if (glows(light)) {
    // The lit faces warm the inside of the hood and the leather round it.
    for (const d of l.dials) {
      ctx.fillStyle = radial(ctx, d.x, d.y, r * 2, [[0, css(AMBER, 0.3)], [0.5, css(0xff9a3c, 0.14)], [1, css(0xff9a3c, 0)]]);
      ctx.fillRect(d.x - r * 2, d.y - r * 2, r * 4, r * 4);
    }
  }
  ctx.strokeStyle = css(light.tone(TRIM.leatherLit), 0.5);
  ctx.lineWidth = 1.1 * u;
  ctx.stroke(inner);
  // The column runs down from the dials to the wheel.
  const { wheel } = l;
  fillShape(ctx, linear(ctx, wheel.x - 44 * u, 0, wheel.x + 44 * u, 0, [[0, css(light.tone(TRIM.ink))], [0.4, css(light.tone(TRIM.leather))], [1, css(light.tone(TRIM.ink))]]), [
    [cx - 46 * u, base - 5 * u], [cx + 46 * u, base - 5 * u], [wheel.x + 34 * u, wheel.y], [wheel.x - 34 * u, wheel.y],
  ]);
}

function paintFace(ctx: Ctx, d: Round, light: CabinLight, u: number, font: string, top: number, major: number, minor: number, fine: number, red: number | null): void {
  const { x, y, r } = d;
  const dark = glows(light);
  const disc = (radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(r, brass(ctx, light, x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8));
  disc(r - 3.6 * u, css(light.tone(TRIM.walnutDark)));
  const face = r - 4.8 * u;
  disc(face, dark
    ? radial(ctx, x, y, face, [[0, css(0x3b2338)], [0.7, css(0x24162b)], [1, css(0x140c1b)]])
    : radial(ctx, x - r * 0.2, y - r * 0.3, face * 1.4, [[0, css(light.tone(0xfffaf0))], [0.6, css(light.tone(TRIM.ivory))], [1, css(light.tone(0xdcc9a0))]]));
  const ink = dark ? css(AMBER) : css(light.tone(0x2a1a33));
  const at = (v: number): number => START + (v / top) * SWEEP;
  const ticks = (every: number, from: number, width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let v = 0; v <= top + 1e-6; v += every) {
      const c = Math.cos(at(v));
      const s = Math.sin(at(v));
      ctx.moveTo(x + c * face * from, y + s * face * from);
      ctx.lineTo(x + c * face * 0.95, y + s * face * 0.95);
    }
    ctx.stroke();
  };
  if (red !== null) {
    ctx.strokeStyle = css(dark ? TRIM.coral : light.tone(TRIM.wax), 0.9);
    ctx.lineWidth = face * 0.09;
    ctx.beginPath();
    ctx.arc(x, y, face * 0.9, at(red), at(top));
    ctx.stroke();
  }
  ctx.save();
  if (dark) {
    ctx.shadowColor = css(0xff9a3c, 0.9);
    ctx.shadowBlur = 5 * u;
  }
  ticks(fine, 0.89, Math.max(0.5, 0.7 * u), dark ? css(AMBER, 0.6) : css(light.tone(0x2a1a33), 0.5));
  ticks(minor, 0.85, Math.max(0.7, 1.2 * u), ink);
  ticks(major, 0.79, Math.max(1, 2 * u), ink);
  const size = Math.max(7.5, r * 0.2);
  for (let v = 0; v <= top; v += major) {
    write(ctx, String(v), x + Math.cos(at(v)) * face * 0.61, y + Math.sin(at(v)) * face * 0.61, `700 ${size}px ${font}`, ink);
  }
  ctx.restore();
}

// One line of text centred on a point.
function write(ctx: Ctx, text: string, x: number, y: number, font: string, color: string): void {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Draws the needles, figures and lamps for this moment. */
export function drawDials(ctx: Ctx, l: CockpitLayout, light: CabinLight, font: string, now: Readings): void {
  const { u } = l;
  const [speed, revs] = l.dials;
  const dark = glows(light);
  const ink = dark ? css(0xffe2ae) : css(light.tone(0x2a1a33));
  const figure = `800 ${Math.max(10, speed.r * 0.27)}px ${font}`;
  const low = speed.r * (speed.r < SMALL ? 0.67 : 0.44);
  write(ctx, String(now.figure), speed.x, speed.y + low, figure, ink);
  write(ctx, now.gear, revs.x, revs.y + low, figure, dark ? css(TRIM.gold) : css(light.tone(0xa8452c)));
  needle(ctx, speed, Math.min(1.02, now.kmh / TOP_KMH), light, u);
  needle(ctx, revs, Math.min(1.02, now.revs / TOP_REVS), light, u);
  for (const d of l.dials) dialGlass(ctx, d, light);
  const cx = (speed.x + revs.x) / 2;
  const y = speed.y - speed.r * 0.83;
  const s = Math.max(4, speed.r * 0.115);
  headlampLamp(ctx, cx, y - s * 0.5, s, now.headlights);
  arrowLamp(ctx, cx - s * 3.1, y, s, -1, now.signal < 0 && now.signalLit);
  arrowLamp(ctx, cx + s * 3.1, y, s, 1, now.signal > 0 && now.signalLit);
}

// The sky caught in the dial's domed glass.
function dialGlass(ctx: Ctx, d: Round, light: CabinLight): void {
  const r = d.r * 0.86;
  ctx.fillStyle = css(0xffffff, 0.2 * light.shine);
  ctx.beginPath();
  ctx.arc(d.x, d.y, r, Math.PI * 1.06, Math.PI * 1.72);
  ctx.quadraticCurveTo(d.x - r * 0.1, d.y - r * 0.62, d.x - r * 0.98, d.y - r * 0.18);
  ctx.closePath();
  ctx.fill();
}

function needle(ctx: Ctx, d: Round, t: number, light: CabinLight, u: number): void {
  const { x, y, r } = d;
  const a = START + Math.max(0, t) * SWEEP;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const half = Math.max(1.1, 2.1 * u);
  const shape = (dx: number, dy: number): Pt[] => {
    const at = (along: number, side: number): Pt => [x + dx + c * along * r - s * side, y + dy + s * along * r + c * side];
    return [at(-0.2, -half * 1.25), at(0.74, -half * 0.42), at(0.79, 0), at(0.74, half * 0.42), at(-0.2, half * 1.25)];
  };
  fillShape(ctx, css(TRIM.ink, 0.28), shape(1.6 * u, 2.6 * u));
  fillShape(ctx, css(glows(light) ? 0xff7a52 : light.tone(0xe2492c)), shape(0, 0));
  ctx.fillStyle = css(light.tone(0x2a1a33));
  ctx.beginPath();
  ctx.arc(x, y, r * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(light.tone(TRIM.brass));
  ctx.beginPath();
  ctx.arc(x - r * 0.015, y - r * 0.02, r * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

const lampColor = (lit: boolean): string => (lit ? css(GREEN) : css(0x5a4a66, 0.75));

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
export function drawRadio(ctx: Ctx, l: CockpitLayout, light: CabinLight, on: boolean, seconds: number): void {
  if (l.radio === null) return;
  const { u } = l;
  const s = radioScreen(l.radio, u);
  if (on) {
    ctx.fillStyle = css(0xff9a3c, 0.13);
    ctx.fillRect(s.x + u, s.y + u, s.w - 2 * u, s.h - 2 * u);
  }
  const ink = on ? css(AMBER, 0.9) : css(light.tone(0x6d5a5f), 0.8);
  ctx.strokeStyle = ink;
  ctx.lineWidth = u;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = s.x + 5 * u + ((s.w - 10 * u) * i) / 20;
    ctx.moveTo(x, s.y + 5 * u);
    ctx.lineTo(x, s.y + (i % 5 === 0 ? 12 : 9) * u);
  }
  ctx.stroke();
  ctx.fillStyle = on ? css(TRIM.coral) : css(light.tone(0x6b3a34));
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
