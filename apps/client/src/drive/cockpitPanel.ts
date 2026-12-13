// The strip that runs across the dashboard and on into the doors, in whatever each car has there: walnut, carbon, cloth,
// pleated vinyl, rubber tread, birch, bare painted steel or painted stripes.
import { mix } from '../game/palette.js';
import type { CabinShape, CockpitLayout } from './cockpitLayout.js';
import { along, band, css, fillShape, linear, TRIM, type Cabin, type Ctx } from './cockpitPaint.js';

/** How deep the strip is in each kind of cabin, in drawing units; an upright phone has no room for one. */
export const PANEL: Readonly<Record<CabinShape, number>> = { wide: 58, short: 46, tall: 0 };

type Curve = (x: number) => number;

// The stretch of strip being painted: its ends, its edges, how deep it is in the middle, and how to lay a band along it.
interface Strip {
  readonly ctx: Ctx;
  readonly cab: Cabin;
  readonly u: number;
  readonly x0: number;
  readonly x1: number;
  readonly top: Curve;
  readonly bottom: Curve;
  readonly y0: number;
  readonly depth: number;
  /** Fills from `a` to `b` of the way down the strip, following its curve. */
  readonly lay: (a: number, b: number, fill: string | CanvasGradient) => void;
}

/** Paints the strip between two curves, from `x0` to `x1`. */
export function paintPanel(ctx: Ctx, l: CockpitLayout, cab: Cabin, x0: number, x1: number, top: Curve, bottom: Curve): void {
  const { u } = l;
  const mid = (x0 + x1) / 2;
  const depth = bottom(mid) - top(mid);
  const s: Strip = {
    ctx, cab, u, x0, x1, top, bottom, depth,
    y0: Math.min(top(x0), top(mid), top(x1)),
    lay: (a, b, fill) => {
      band(ctx, fill, x0, x1, (x) => top(x) + (bottom(x) - top(x)) * a, (x) => top(x) + (bottom(x) - top(x)) * b);
    },
  };
  const { panel } = cab.look;
  ctx.save();
  ctx.beginPath();
  for (const [i, [x, y]] of [...along(x0, x1, top), ...along(x1, x0, bottom)].entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();
  FILLS[panel](s);
  ctx.restore();
  shadeFoot(s);
  if (panel === 'cloth') glowLine(s);
  else if (panel !== 'tread') rails(s, panel === 'carbon' ? 0.6 : 1);
  if (panel === 'carbon') s.lay(0.1, 0.1 + (1.6 * u) / depth, css(cab.tone(cab.trim.thread)));
}

const FILLS: Readonly<Record<Cabin['look']['panel'], (s: Strip) => void>> = {
  walnut: (s) => {
    wood(s, 22, [0.13, 0.62, 0.91], 1);
    gloss(s, 0.2);
  },
  birch: (s) => {
    wood(s, 15, [], 0.55);
    // The layers of the board show along its upper edge.
    const { cab, u, depth } = s;
    for (const [i, tint] of [0.15, 0.5, 0.2].entries()) s.lay((i * 2.6 * u) / depth, ((i + 1) * 2.6 * u) / depth, css(cab.tone(mix(cab.trim.panelLit, cab.trim.panelDark, tint))));
    gloss(s, 0.1);
  },
  carbon: (s) => {
    const { ctx, cab, u, x0, x1, y0, depth } = s;
    base(s);
    // Two tones of tow over and under each other, stepping along so the weave runs slantwise.
    const cell = 5.4 * u;
    for (const [phase, tint, alpha] of [[0, cab.trim.panelLit, 0.62], [2, cab.trim.panelDark, 0.75]] as const) {
      ctx.fillStyle = css(cab.tone(tint), alpha);
      ctx.beginPath();
      for (let row = 0; row * cell < depth + 46 * u; row++) {
        for (let x = x0 - (x0 % (cell * 4)) + ((row + phase) % 4) * cell; x < x1; x += cell * 4) ctx.rect(x, y0 + row * cell, cell * 1.9, cell * 0.92);
      }
      ctx.fill();
    }
    gloss(s, 0.3);
  },
  cloth: (s) => {
    const { ctx, cab, u, x0, x1, y0, depth } = s;
    base(s);
    ctx.lineWidth = 0.9 * u;
    for (const [tint, alpha, shift] of [[cab.trim.panelLit, 0.6, 0], [cab.trim.panelDark, 0.4, 3]] as const) {
      ctx.strokeStyle = css(cab.tone(tint), alpha);
      ctx.beginPath();
      for (let row = 0; row * 3.2 * u < depth + 46 * u; row++) {
        const y = y0 + (row * 3.2 + shift * 0.5) * u;
        for (let x = x0 + (((row * 7 + shift) % 11) - 11) * u; x < x1; x += (9 + ((row * 5) % 4)) * u) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + (4 + ((row * 3) % 3)) * u, y - 0.8 * u);
        }
      }
      ctx.stroke();
    }
  },
  pleats: (s) => {
    const { ctx, cab, u, x0, x1, top, bottom } = s;
    base(s);
    // Padded ribs, each lit on the side toward the sun, with a stitched valley between them.
    const step = 23 * u;
    for (let x = x0 - (x0 % step) - step; x < x1; x += step) {
      ctx.fillStyle = linear(ctx, x, 0, x + step, 0, [
        [0, css(cab.tone(cab.trim.panelDark), 0.85)], [0.2, css(cab.tone(cab.trim.panelLit), 0.5 + 0.4 * cab.shine)], [0.55, css(cab.tone(cab.trim.panel), 0)], [1, css(cab.tone(cab.trim.panelDark), 0.8)],
      ]);
      ctx.fillRect(x, top(x) - 8 * u, step, bottom(x) - top(x) + 16 * u);
    }
    gloss(s, 0.16);
  },
  tread: (s) => {
    const { ctx, cab, u, x0, x1, top, bottom, depth } = s;
    base(s);
    // Raised studs lying crosswise, every other one turned.
    const step = 12 * u;
    const rows = Math.max(3, Math.round(depth / step));
    for (const [drop, tint, width] of [[1.4, cab.trim.panelDark, 4], [0, cab.trim.panelLit, 3]] as const) {
      ctx.strokeStyle = css(cab.tone(tint), 0.75);
      ctx.lineWidth = width * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; x0 + i * step < x1 + step; i++) {
        for (let row = 0; row < rows; row++) {
          const x = x0 + (i + 0.5) * step;
          const y = top(x) + ((row + 0.5) / rows) * (bottom(x) - top(x)) + drop * u;
          const lean = (i + row) % 2 === 0 ? 2.7 * u : -2.7 * u;
          ctx.moveTo(x - 2.7 * u, y - lean);
          ctx.lineTo(x + 2.7 * u, y + lean);
        }
      }
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    for (const [a, b] of [[0, 0.13], [0.87, 1]] as const) s.lay(a, b, css(cab.tone(cab.trim.panel)));
    s.lay(0.13, 0.15, css(TRIM.ink, 0.5));
    s.lay(0.85, 0.87, css(cab.tone(cab.trim.panelLit), 0.5));
    for (let x = x0 + 26 * u; x < x1; x += 118 * u) for (const way of [0.065, 0.935]) bolt(ctx, cab, x, top(x) + (bottom(x) - top(x)) * way, 3.2 * u);
  },
  steel: (s) => {
    const { ctx, cab, u, x0, x1, top, bottom } = s;
    const paint = cab.tone(cab.paint);
    const lit = cab.tone(0xffffff);
    ctx.fillStyle = css(paint);
    ctx.fillRect(x0, s.y0 - 20 * u, x1 - x0, s.depth + 120 * u);
    // Pressed out of one sheet: a rolled shoulder, a flat face and a swage line along it.
    s.lay(0, 0.16, css(mix(paint, lit, 0.34)));
    s.lay(0.16, 0.24, css(mix(paint, lit, 0.16)));
    s.lay(0.7, 0.75, css(mix(paint, TRIM.ink, 0.5)));
    s.lay(0.75, 0.79, css(mix(paint, lit, 0.36)));
    s.lay(0.79, 1, css(mix(paint, TRIM.ink, 0.24)));
    for (let x = x0 + 18 * u; x < x1; x += 96 * u) bolt(ctx, cab, x, top(x) + (bottom(x) - top(x)) * 0.89, 2.6 * u);
    gloss(s, 0.14);
  },
  stripes: (s) => {
    base(s);
    const { cab } = s;
    for (const [a, b, color] of [[0.26, 0.42, 0xd9481c], [0.42, 0.58, 0xf58a1f], [0.58, 0.74, 0xf7b733]] as const) s.lay(a, b, css(cab.tone(color)));
    s.lay(0.74, 0.8, css(cab.tone(0xfff1cf)));
    gloss(s, 0.18);
  },
};

function base({ ctx, cab, u, x0, x1, y0, depth }: Strip): void {
  const { trim, tone } = cab;
  ctx.fillStyle = linear(ctx, 0, y0, 0, y0 + depth + 10 * u, [[0, css(tone(mix(trim.panel, trim.panelLit, 0.4)))], [0.5, css(tone(trim.panel))], [1, css(tone(mix(trim.panel, trim.panelDark, 0.6)))]]);
  ctx.fillRect(x0, y0 - 20 * u, x1 - x0, depth + 120 * u);
}

// Wood: long grain that bends round its knots, which lie at these shares of the way along.
function wood({ ctx, cab, u, x0, x1, top, y0, depth }: Strip, grain: number, at: readonly number[], strength: number): void {
  const { trim, tone } = cab;
  ctx.fillStyle = linear(ctx, 0, y0, 0, y0 + depth, [[0, css(tone(mix(trim.panel, trim.panelLit, 0.35)))], [0.5, css(tone(trim.panel))], [1, css(tone(mix(trim.panel, trim.panelDark, strength)))]]);
  ctx.fillRect(x0, y0 - 20 * u, x1 - x0, depth + 120 * u);
  const knots = at.map((t) => x0 + (x1 - x0) * t);
  for (let i = 0; i < grain; i++) {
    const way = (i + 0.5) / grain;
    ctx.strokeStyle = css(tone(i % 4 === 0 ? trim.panelLit : trim.panelDark), (i % 4 === 0 ? 0.35 : 0.2 + ((i * 7) % 5) * 0.06) * (0.4 + 0.6 * strength));
    ctx.lineWidth = (0.7 + ((i * 5) % 4) * 0.35) * u;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 9 * u) {
      const s = x / u;
      let y = top(x) + way * depth + (Math.sin(s * 0.011 + i * 0.9) * 2.6 + Math.sin(s * 0.037 + i * 1.7) * 0.8) * u * strength;
      for (const knot of knots) y += (way - 0.45) * 26 * u * Math.exp(-(((x - knot) / (44 * u)) ** 2));
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// The windscreen's light lying along the upper third of a shiny strip.
function gloss({ ctx, cab, u, x0, x1, top, depth }: Strip, strength: number): void {
  band(ctx, css(cab.sky, strength * cab.shine), x0, x1, (x) => top(x) + 2.5 * u, (x) => top(x) + depth * 0.3);
}

function shadeFoot({ ctx, u, x0, x1, top, bottom, y0, depth }: Strip): void {
  band(ctx, linear(ctx, 0, y0 + depth * 0.5, 0, y0 + depth + 8 * u, [[0, css(TRIM.ink, 0)], [1, css(TRIM.ink, 0.4)]]), x0, x1, (x) => top(x) + depth * 0.5, bottom);
}

// Metal lines along both edges.
function rails({ ctx, cab, u, x0, x1, top, bottom }: Strip, size: number): void {
  for (const [line, full] of [[top, 2.8], [bottom, 2.4]] as const) {
    const thick = full * size;
    const strip = (from: number, to: number, color: string): void => {
      band(ctx, color, x0, x1, (x) => line(x) + from * thick * u, (x) => line(x) + to * thick * u);
    };
    strip(1, 1.8, css(TRIM.ink, 0.5));
    strip(-0.1, 1, css(cab.tone(cab.trim.metal)));
    strip(-0.1, 0.34, css(cab.tone(cab.trim.metalLit)));
    strip(0.72, 1, css(cab.tone(cab.trim.metalDark)));
  }
}

// A thin line of light under the cloth, spilling on to it once it is dark outside.
function glowLine({ ctx, cab, u, x0, x1, bottom }: Strip): void {
  const spill = (14 + cab.night * 12) * u;
  for (const [reach, alpha] of [[1, 0.1], [0.6, 0.14], [0.3, 0.2]] as const) {
    band(ctx, css(cab.trim.thread, alpha * (0.45 + cab.night * 0.55)), x0, x1, (x) => bottom(x) - spill * reach, (x) => bottom(x) + spill * 0.3 * reach);
  }
  band(ctx, css(mix(cab.trim.thread, 0xffffff, 0.35 + cab.night * 0.25)), x0, x1, (x) => bottom(x) - 2.6 * u, (x) => bottom(x) - 0.4 * u);
}

/** A bolt's head with a cross cut in it. */
export function bolt(ctx: Ctx, cab: Cabin, x: number, y: number, r: number): void {
  const disc = (dy: number, size: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y + dy, size, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(r * 0.3, r * 1.15, css(TRIM.ink, 0.5));
  disc(0, r, linear(ctx, x - r, y - r, x + r, y + r, [[0, css(cab.tone(cab.trim.metalLit))], [0.5, css(cab.tone(cab.trim.metal))], [1, css(cab.tone(cab.trim.metalDark))]]));
  const half = r * 0.16;
  const arm = r * 0.6;
  fillShape(ctx, css(TRIM.ink, 0.6), [[x - arm, y - half], [x + arm, y - half], [x + arm, y + half], [x - arm, y + half]]);
  fillShape(ctx, css(TRIM.ink, 0.6), [[x - half, y - arm], [x + half, y - arm], [x + half, y + arm], [x - half, y + arm]]);
}
