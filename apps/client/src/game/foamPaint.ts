// Paints a sheet of foam, wave crests, sun glitter and smoke out of noise. The full sheet is kept as a picture (see
// tools/blender/foam.py); the game paints a small one itself when that picture is late or missing.

const VARIANTS = 4;
/** How many stages a patch of foam goes through, from thick froth to the last thin threads. */
export const FOAM_STAGES = 4;

/** Where a kind of piece starts down the sheet, the size of one, and how many stand in a row and in a column. */
export interface FoamFrames {
  readonly top: number;
  readonly w: number;
  readonly h: number;
  readonly across: number;
  readonly down: number;
}

/** The kinds of piece, one above the other on the sheet. */
export const FOAM_KINDS = {
  wash: { top: 0, w: 256, h: 128, across: VARIANTS, down: FOAM_STAGES },
  crest: { top: 512, w: 256, h: 64, across: VARIANTS, down: 1 },
  ripple: { top: 576, w: 256, h: 64, across: VARIANTS, down: 1 },
  glitter: { top: 640, w: 256, h: 64, across: VARIANTS, down: 1 },
  smoke: { top: 704, w: 128, h: 128, across: VARIANTS * 2, down: 1 },
} as const satisfies Readonly<Record<string, FoamFrames>>;

/** A kind of piece on the sheet. */
export type FoamKind = keyof typeof FOAM_KINDS;

/** The full sheet's size in pixels. */
export const FOAM_SHEET = { w: 1024, h: 832 } as const;

/** The name of a piece on the sheet: any whole number picks a variant, and foam has a stage too. */
export function foamPiece(kind: FoamKind, pick: number, stage = 0): string {
  const { across, down } = FOAM_KINDS[kind];
  return `${kind}-${String(Math.abs(Math.floor(pick)) % across)}-${String(Math.max(0, Math.min(down - 1, Math.floor(stage))))}`;
}

const GRID = 64;
const lattice = ((): Float32Array => {
  const out = new Float32Array(GRID * GRID);
  let seed = 90_210;
  for (let i = 0; i < out.length; i++) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    out[i] = seed / 4_294_967_296;
  }
  return out;
})();
const at = (i: number, j: number): number => lattice[(j & (GRID - 1)) * GRID + (i & (GRID - 1))] ?? 0;
const ease = (v: number): number => v * v * (3 - 2 * v);
const step = (from: number, to: number, v: number): number => ease(Math.max(0, Math.min(1, (v - from) / (to - from))));
const bell = (v: number, wide: number): number => Math.exp(-((v / wide) ** 2));

function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = ease(x - i);
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
  const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
  return top + (low - top) * ease(y - j);
}

// Noise on four scales at once, about 0 to 1 with its middle at 0.5; each is turned, so the grid under it never shows.
const cloud = (x: number, y: number): number =>
  noise(x * 0.8 - y * 0.6, x * 0.6 + y * 0.8) * 0.5 +
  noise(x * 1.1 + y * 1.8 + 7, y * 1.1 - x * 1.8 + 3) * 0.26 +
  noise(x * 3.9 - y * 1.7 + 1, x * 1.7 + y * 3.9 + 9) * 0.15 +
  noise(x * 5.2 + y * 7.1 + 5, y * 5.2 - x * 7.1 + 2) * 0.09;

// The thin walls between bubbles of all sizes: 1 on a wall, 0 inside a bubble.
function web(x: number, y: number, thick: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let first = 9;
  let second = 9;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const d = Math.hypot(i + di + at(i + di, j + dj) - x, j + dj + at(i + di + 31, j + dj + 17) - y);
      if (d < first) {
        second = first;
        first = d;
      } else if (d < second) second = d;
    }
  }
  return 1 - step(0, thick, second - first);
}

// How thick the froth is at a spot, 0 to about 1.
function froth(x: number, y: number): number {
  const sx = x + (cloud(x * 0.7, y * 0.7) - 0.5) * 2.4;
  const sy = y + (cloud(x * 0.7 + 40, y * 0.7 + 12) - 0.5) * 2.4;
  return web(sx, sy, 0.42) * 0.42 + web(sx * 2.3 + 5, sy * 2.3 + 8, 0.5) * 0.24 + cloud(x * 0.8 + 3, y * 0.8 + 21) * 0.42;
}

/** A see-through colour: red, green and blue from 0 to 255 and an opacity from 0 to 1. */
type Pixel = readonly [number, number, number, number];

const over = (a: Pixel, b: Pixel): Pixel => {
  const alpha = a[3] + b[3] * (1 - a[3]);
  if (alpha <= 0) return b;
  const blend = (i: 0 | 1 | 2): number => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / alpha;
  return [blend(0), blend(1), blend(2), alpha];
};

// A patch of churned water, wide and low as the camera sees it. Fills in the opacity of every stage, each keeping only
// thicker threads than the one before, and returns how thick the froth is.
function wash(u: number, v: number, variant: number, stages: Float32Array): number {
  const x = u * 5.2 + variant * 13.7;
  const y = v * 5.2 + variant * 5.1;
  const inside = 1 - step(0.3, 0.92, Math.hypot(u, v) + (cloud(x * 0.34 + 9, y * 0.34) - 0.5) * 1.1);
  const rim = 1 - step(0.82, 0.98, Math.hypot(u, v));
  const thick = froth(x, y);
  for (let s = 0; s < stages.length; s++) {
    const from = 0.16 + s * 0.125;
    stages[s] = step(from, from + 0.3, thick * (0.45 + 0.55 * inside)) * inside ** 0.7 * rim;
  }
  return thick;
}

// A wave seen along its length, `foam` of it breaking: a lit crest over a dark trough, thinning out at both ends.
function crest(u: number, v: number, variant: number, foam: number): Pixel {
  const x = u * 7 + variant * 11.3;
  const ends = (1 - u * u) ** 1.3;
  const d = v - (cloud(x * 0.28, variant * 3.3) - 0.5) * 0.9;
  const broken = 0.35 + 0.65 * step(0.3, 0.62, cloud(x * 0.6 + 17, variant * 7.7));
  const trough: Pixel = [14, 58, 92, bell(d - 0.42, 0.26) * 0.34 * ends * broken];
  const light: Pixel = [176, 220, 230, bell(d, 0.13 + 0.05 * foam) * (0.5 - 0.1 * foam) * ends * broken];
  const lace = step(0.42, 0.74, froth(x * 0.9, v * 2.6 + variant * 4) + 0.28 * bell(d + 0.04, 0.12)) * bell(d + 0.05, 0.2);
  const white: Pixel = [250, 254, 254, lace * foam * ends ** 0.8 * step(0.36, 0.6, cloud(x * 0.42 + 5, variant * 2.9 + 8))];
  return over(white, over(light, trough));
}

// A puff of smoke, lit from the upper left.
function smoke(u: number, v: number, variant: number): Pixel {
  const x = u * 1.9 + variant * 9.1;
  const y = v * 1.9 + variant * 4.7;
  const body = cloud(x, y);
  const inside = 1 - step(0.12, 0.9, Math.hypot(u, v) + (body - 0.5) * 1.3);
  const rim = 1 - step(0.72, 0.98, Math.hypot(u, v));
  const lit = Math.max(0, Math.min(1, 0.62 + (cloud(x + 0.22, y + 0.26) - body) * 3.2 - v * 0.16));
  return [150 + 90 * lit, 147 + 90 * lit, 150 + 88 * lit, inside * rim * (0.4 + 0.6 * step(0.25, 0.7, body))];
}

// Specks of sunlight on small facets of the water, thick in the middle of the frame.
function glitter(pixels: Uint8ClampedArray, variant: number, scale: number): void {
  const { w, h, top } = FOAM_KINDS.glitter;
  const row = FOAM_SHEET.w * scale;
  for (let i = 0; i < 90; i++) {
    const roll = (k: number): number => at(i * 3 + k * 11 + variant * 29, i + k * 7 + variant * 5);
    const cx = w * (0.5 + (roll(0) + roll(1) - 1) * 0.45) * scale;
    const cy = h * (0.5 + (roll(2) + roll(3) - 1) * 0.42) * scale;
    const long = Math.max(0.5, (1 + 4.6 * roll(4) ** 3) * scale);
    const high = Math.max(0.5, (0.6 + 0.7 * roll(5)) * scale);
    const shine = 0.25 + 0.75 * roll(6) ** 2;
    for (let y = Math.max(0, Math.floor(cy - high * 4)); y < Math.min(h * scale, cy + high * 4); y++) {
      for (let x = Math.max(0, Math.floor(cx - long * 2.4)); x < Math.min(w * scale, cx + long * 2.4); x++) {
        const lie = y - cy - (x - cx) * (roll(7) - 0.4) * 0.3;
        const off = ((top * scale + y) * row + variant * w * scale + x) * 4;
        pixels.set([255, 254, 244, Math.max(pixels[off + 3] ?? 0, 255 * shine * bell(x - cx, long) * bell(lie, high))], off);
      }
    }
  }
}

/** Paints the whole sheet at a share of its full size (1, 1/2, 1/4), as rows of red, green, blue and opacity. */
export function paintFoamSheet(scale = 1): Uint8ClampedArray<ArrayBuffer> {
  const row = FOAM_SHEET.w * scale;
  const pixels = new Uint8ClampedArray(row * FOAM_SHEET.h * scale * 4);
  const set = (x: number, y: number, [r, g, b, a]: Pixel): void => {
    const off = (y * row + x) * 4;
    pixels[off] = r;
    pixels[off + 1] = g;
    pixels[off + 2] = b;
    pixels[off + 3] = a * 255;
  };
  const stages = new Float32Array(FOAM_STAGES);
  for (const kind of ['wash', 'crest', 'ripple', 'smoke'] as const) {
    const frames: FoamFrames = FOAM_KINDS[kind];
    const [top, w, h] = [frames.top * scale, frames.w * scale, frames.h * scale];
    for (let variant = 0; variant < frames.across; variant++) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = ((x + 0.5) / w) * 2 - 1;
          const v = ((y + 0.5) / h) * 2 - 1;
          if (kind === 'wash') {
            const white = Math.min(255, 214 + 53 * wash(u, v, variant, stages));
            for (const [s, alpha] of stages.entries()) set(variant * w + x, top + s * h + y, [white, white + 8, white + 8, alpha]);
          } else if (kind === 'smoke') set(variant * w + x, top + y, smoke(u, v, variant));
          else set(variant * w + x, top + y, crest(u, v, variant, kind === 'crest' ? 1 : (variant % 2) * 0.7));
        }
      }
    }
  }
  for (let variant = 0; variant < VARIANTS; variant++) glitter(pixels, variant, scale);
  return pixels;
}
