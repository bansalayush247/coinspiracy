// The parts the docks' warehouses are put together from: walls of brick, tin, board and panel, doors, windows, canopies
// and painted signs, all laid on a wall by how far along it they are and how high.
import { P, prism } from '../game/isoShapes.js';
import { rng } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { outOf, solidOf, type Material } from '../game/solid.js';
import { fill, type G, type Pt } from './scrapShapes.js';
import { letters, lettersAspect } from './strokeFont.js';

const S = ART_SCALE;
// How much darker a wall facing east stands than the sunlit south.
const EAST_SHADE = 0.32;
// Art pixels one tile along a wall is worth, for things that must look round on it.
const ALONG = 39;

/** One visible wall: `from` and `to` are its ends in tiles, heights are in art pixels, and colours take its light. */
export interface Face {
  /** True in 3D, where whatever a wall is made of shows its own courses, ribs and seams. */
  readonly real: boolean;
  readonly from: number;
  readonly to: number;
  readonly at: (u: number, z: number, out?: number) => Pt;
  readonly poly: (pts: readonly (readonly [number, number])[], color: number, alpha?: number, out?: number) => void;
  readonly quad: (a: number, e: number, z0: number, z1: number, color: number, alpha?: number, out?: number) => void;
  readonly line: (a: number, z0: number, e: number, z1: number, width: number, color: number, alpha?: number, out?: number) => void;
  /** A box standing `depth` tiles out from the wall. */
  readonly jut: (a: number, e: number, z0: number, z1: number, depth: number, color: number, top?: number) => void;
  readonly words: (text: string, mid: number, z: number, high: number, color: number, width?: number, alpha?: number) => void;
}

/** A building's footprint in tiles. */
export interface Plan {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

// The same wall on the far side of a building, which only a view in 3D ever sees: `at` takes the same places along it.
interface FarWall {
  readonly light: (c: number) => number;
  readonly at: Face['at'];
  readonly jut: Face['jut'];
}

function face(g: G, from: number, to: number, light: (c: number) => number, at: Face['at'], jut: Face['jut'], far: FarWall | null = null): Face {
  if (far === null) return oneFace(g, from, to, light, at, jut, 1, 0);
  const [near, back] = [oneFace(g, from, to, light, at, jut, 1, CORNER), oneFace(g, from, to, far.light, far.at, far.jut, -1, CORNER)];
  const both = <A extends readonly unknown[]>(a: (...args: A) => void, b: (...args: A) => void) => (...args: A): void => {
    a(...args);
    b(...args);
  };
  return { real: true, from, to, at, poly: both(near.poly, back.poly), quad: both(near.quad, back.quad), line: both(near.line, back.line), jut: both(near.jut, back.jut), words: both(near.words, back.words) };
}

// In 3D the paint of a wall runs this far past its corners, in tiles, to meet the next wall's.
const CORNER = 0.012;

// `reads` is 1 where the letters of a word run along the wall the way its places are counted, and -1 where they run back;
// `over` is how far paint that spans the wall runs past its ends.
function oneFace(g: G, from: number, to: number, light: (c: number) => number, at: Face['at'], jut: Face['jut'], reads: 1 | -1, over: number): Face {
  const poly: Face['poly'] = (pts, color, alpha = 1, out = 0.01) => {
    fill(g, light(color), pts.map(([u, z]) => at(u, z, out)), alpha);
  };
  return {
    real: solidOf(g) !== null,
    from,
    to,
    at,
    poly,
    jut,
    quad: (a, e, z0, z1, color, alpha = 1, out = 0.01) => {
      const [u0, u1] = [a <= from ? a - over : a, e >= to ? e + over : e];
      poly([[u0, z0], [u1, z0], [u1, z1], [u0, z1]], color, alpha, out);
    },
    line: (a, z0, e, z1, width, color, alpha = 1, out = 0.02) => {
      const [p, q] = [at(a, z0, out), at(e, z1, out)];
      g.lineStyle(width * S, light(color), alpha);
      g.lineBetween(p.x, p.y, q.x, q.y);
    },
    words: (text, mid, z, high, color, width = 2, alpha = 1) => {
      const wide = (high * lettersAspect(text)) / ALONG;
      letters(g, text, (u, v) => at(mid + reads * (u - 0.5) * wide, z + v * high, 0.035), width, light(color), alpha);
    },
  };
}

/**
 * The two walls of a building the viewer sees. The east one reads from south to north, as someone facing it would. Drawn in
 * 3D, whatever is put on a wall goes on the one opposite as well.
 */
export function wallsOf(g: G, { x0, y0, x1, y1 }: Plan): { readonly south: Face; readonly east: Face } {
  const round = solidOf(g) !== null;
  return {
    south: face(g, x0, x1, (c) => c, (u, z, out = 0.01) => P(u, y1 + out, z), (a, e, z0, z1, depth, color, top) => { prism(g, a, y1, e, y1 + depth, z0, z1 - z0, color, top); }, round ? {
      light: (c) => shade(c, 0.15),
      at: (u, z, out = 0.01) => P(u, y0 - out, z),
      jut: (a, e, z0, z1, depth, color, top) => { prism(g, a, y0 - depth, e, y0, z0, z1 - z0, color, top); },
    } : null),
    // Along the east wall `u` counts up from its south corner.
    east: face(g, 0, y1 - y0, (c) => shade(c, EAST_SHADE), (u, z, out = 0.01) => P(x1 + out, y1 - u, z), (a, e, z0, z1, depth, color, top) => { prism(g, x1, y1 - e, x1 + depth, y1 - a, z0, z1 - z0, color, top); }, round ? {
      light: (c) => shade(c, 0.1),
      at: (u, z, out = 0.01) => P(x0 - out, y1 - u, z),
      jut: (a, e, z0, z1, depth, color, top) => { prism(g, x0 - depth, y1 - e, x0, y1 - a, z0, z1 - z0, color, top); },
    } : null),
  };
}

/** A footing of concrete round the two walls. */
export function footing(f: Face, high = 6, color = 0x8b867e): void {
  outOf('concrete', () => {
    f.quad(f.from - 0.02, f.to + 0.02, 0, high, color, 1, 0.03);
    f.quad(f.from - 0.02, f.to + 0.02, high - 1.2, high, lit(color, 0.24), 1, 0.032);
  });
}

// One flat stretch of wall that shows what it is made of; true where that is all there is to draw.
function plainly(f: Face, made: Material, z0: number, z1: number, color: number): boolean {
  outOf(made, () => { f.quad(f.from, f.to, z0, z1, color); });
  return f.real;
}

/** A wall of bricks: courses, a scatter of darker and paler ones, and damp rising from the ground. */
export function brickwork(f: Face, z0: number, z1: number, color: number, seed: number): void {
  if (plainly(f, 'brick', z0, z1, color)) return;
  const rand = rng(seed * 97 + 3);
  const step = quality.current === 'low' ? 8 : 4;
  for (let z = z0 + step; z < z1; z += step) f.quad(f.from, f.to, z - 0.35, z + 0.35, shade(color, 0.26), 0.55, 0.012);
  const bricks = Math.round((f.to - f.from) * (quality.current === 'low' ? 4 : 10));
  for (let i = 0; i < bricks; i++) {
    const [u, row] = [f.from + rand() * (f.to - f.from - 0.2), Math.floor((rand() * (z1 - z0)) / 4)];
    const z = z0 + row * 4;
    if (z + 3.6 > z1) continue;
    f.quad(u, u + 0.17, z + 0.4, z + 3.6, rand() > 0.5 ? lit(color, 0.1 + rand() * 0.14) : shade(color, 0.1 + rand() * 0.18), 0.8, 0.014);
  }
  f.quad(f.from, f.to, z0, z0 + 5, shade(color, 0.34), 0.4, 0.015);
}

/** A wall of corrugated sheet, rust creeping up from the bottom edge. */
export function corrugated(f: Face, z0: number, z1: number, color: number, seed: number, pitch = 0.15): void {
  if (plainly(f, 'ribbed', z0, z1, color)) return;
  const rand = rng(seed * 61 + 5);
  const step = quality.current === 'low' ? pitch * 2 : pitch;
  for (let u = f.from + step * 0.4; u < f.to - 0.04; u += step) {
    f.quad(u, u + step * 0.32, z0, z1, shade(color, 0.17), 1, 0.012);
    f.quad(u + step * 0.46, u + step * 0.58, z0, z1, lit(color, 0.2), 0.9, 0.012);
  }
  for (let i = 0; i < Math.round((f.to - f.from) * 1.6); i++) {
    const u = f.from + rand() * (f.to - f.from - 0.3);
    f.quad(u, u + 0.08 + rand() * 0.2, z0, z0 + 2 + rand() * 5, 0x8f5538, 0.5, 0.014);
  }
  // Sheets lap half way up.
  f.quad(f.from, f.to, (z0 + z1) / 2, (z0 + z1) / 2 + 0.9, shade(color, 0.3), 0.6, 0.014);
}

/** A wall of overlapping boards. */
export function weatherboard(f: Face, z0: number, z1: number, color: number): void {
  if (plainly(f, 'boards', z0, z1, color)) return;
  for (let z = z0 + 4.2; z < z1; z += 4.2) {
    f.quad(f.from, f.to, z - 0.9, z, shade(color, 0.42), 0.9, 0.012);
    f.quad(f.from, f.to, z, z + 0.6, lit(color, 0.22), 0.7, 0.012);
  }
}

/** A wall of smooth insulated panels with a seam between each. */
export function panels(f: Face, z0: number, z1: number, color: number): void {
  plainly(f, 'steel', z0, z1, color);
  const count = Math.max(1, Math.round((f.to - f.from) / 0.75));
  for (let i = 1; i < count; i++) {
    const u = f.from + ((f.to - f.from) * i) / count;
    f.quad(u - 0.008, u + 0.008, z0, z1, shade(color, 0.26), 0.8, 0.012);
  }
  f.quad(f.from, f.to, z0, z0 + 4, shade(color, 0.2), 0.5, 0.013);
}

/** A steel window of small panes with a sill, lit from inside or catching the sky. */
export function casement(f: Face, a: number, e: number, sill: number, head: number, seed: number, frame = 0x3a4650): void {
  const rand = rng(seed * 43 + Math.round(a * 10));
  f.quad(a - 0.05, e + 0.05, sill - 2.4, sill, 0xd9d0bf, 1, 0.03);
  f.quad(a - 0.03, e + 0.03, sill, head + 1.4, frame, 1, 0.02);
  const [across, up] = [Math.max(2, Math.round((e - a) / 0.2)), Math.max(1, Math.round((head - sill) / 8))];
  const [w, h] = [(e - a) / across, (head - sill) / up];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < up; j++) {
      const warm = rand() < 0.22;
      f.quad(a + i * w + 0.012, a + (i + 1) * w - 0.012, sill + j * h + 0.5, sill + (j + 1) * h - 0.5, warm ? 0xffcf82 : mix(0x6f9cad, 0xa9c8ce, rand() * 0.7), 1, 0.025);
    }
  }
}

/** A window or doorway under a round brick arch, as its outline from the ground up. */
export function archway(mid: number, half: number, sill: number, spring: number, rise: number): readonly (readonly [number, number])[] {
  return [[mid - half, sill], [mid + half, sill], ...Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI;
    return [mid + Math.cos(a) * half, spring + Math.sin(a) * rise] as const;
  })];
}

/** An arched window of small panes with a ring of pale bricks over it. */
export function archedWindow(f: Face, mid: number, half: number, sill: number, spring: number, seed: number): void {
  const rise = half * ALONG * 0.72;
  f.poly(archway(mid, half + 0.07, sill - 1, spring, rise + 3), 0xcdb79a, 1, 0.02);
  f.poly(archway(mid, half, sill, spring, rise), 0x2d3841, 1, 0.025);
  const rand = rng(seed * 19 + Math.round(mid * 7));
  const rows = Math.max(1, Math.round((spring - sill) / 8));
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < 3; i++) {
      const a = mid - half + (i * 2 * half) / 3;
      const z = sill + ((spring - sill) * j) / rows;
      f.quad(a + 0.014, a + (2 * half) / 3 - 0.014, z + 0.6, z + (spring - sill) / rows - 0.6, rand() < 0.2 ? 0xffcf82 : mix(0x5f8c9d, 0x9fc0c8, rand() * 0.8), 1, 0.03);
    }
  }
  f.poly(archway(mid, half - 0.02, spring + 0.6, spring + 0.8, rise - 2), 0x7fa6b2, 1, 0.03);
  for (const u of [-half / 3, half / 3]) f.quad(mid + u - 0.01, mid + u + 0.01, spring, spring + rise * 0.86, 0x2d3841, 1, 0.032);
  f.quad(mid - half - 0.09, mid + half + 0.09, sill - 3, sill - 0.6, 0xd6ccba, 1, 0.034);
}

/** A steel roller shutter in its frame, with a hazard-striped foot and posts to keep lorries off the jambs. */
export function rollerDoor(f: Face, mid: number, half: number, high: number, color: number, label?: string): void {
  outOf('steel', () => { shutter(f, mid, half, high, color, label); });
}

function shutter(f: Face, mid: number, half: number, high: number, color: number, label?: string): void {
  f.quad(mid - half - 0.09, mid + half + 0.09, 0, high + 5, 0x3a3f47, 1, 0.02);
  f.quad(mid - half, mid + half, 0, high, color, 1, 0.028);
  for (let z = 4; z < high; z += 4) {
    f.quad(mid - half, mid + half, z, z + 0.9, shade(color, 0.3), 1, 0.03);
    f.quad(mid - half, mid + half, z + 0.9, z + 1.6, lit(color, 0.2), 0.8, 0.03);
  }
  const bits = Math.max(4, Math.round(half * 10));
  for (let i = 0; i < bits; i++) f.quad(mid - half + (i * 2 * half) / bits, mid - half + ((i + 1) * 2 * half) / bits, 0, 3, i % 2 === 0 ? 0xe2b43c : 0x2c2a2e, 1, 0.033);
  for (const u of [mid - half - 0.14, mid + half + 0.14]) f.jut(u - 0.045, u + 0.045, 0, 15, 0.1, 0xe2b43c);
  if (label !== undefined) f.words(label, mid, high * 0.42, high * 0.28, 0xf4efe2, 2.2, 0.9);
}

/** A pair of timber doors hung on strap hinges, in a frame. */
export function bayDoors(f: Face, mid: number, half: number, base: number, high: number, color: number): void {
  outOf('planks', () => { hungDoors(f, mid, half, base, high, color); });
}

function hungDoors(f: Face, mid: number, half: number, base: number, high: number, color: number): void {
  f.quad(mid - half - 0.07, mid + half + 0.07, base, base + high + 3, shade(color, 0.5), 1, 0.02);
  for (const [a, e] of [[mid - half, mid - 0.015], [mid + 0.015, mid + half]] as const) {
    f.quad(a, e, base, base + high, color, 1, 0.028);
    const planks = Math.max(2, Math.round((e - a) / 0.13));
    for (let i = 1; i < planks && !f.real; i++) f.quad(a + ((e - a) * i) / planks - 0.006, a + ((e - a) * i) / planks + 0.006, base, base + high, shade(color, 0.32), 1, 0.03);
    for (const k of [0.16, 0.78]) f.quad(a, e, base + high * k, base + high * k + 1.8, 0x2e2a2c, 1, 0.032);
  }
  f.quad(mid + 0.04, mid + 0.07, base + high * 0.44, base + high * 0.56, 0xd9a440, 1, 0.034);
}

/** A small door for people, with its lamp over it. */
export function sideDoor(f: Face, mid: number, color: number, high = 34): void {
  f.quad(mid - 0.2, mid + 0.2, 0, high + 3, 0x33383f, 1, 0.02);
  f.quad(mid - 0.16, mid + 0.16, 0, high, color, 1, 0.028);
  f.quad(mid - 0.1, mid + 0.1, high * 0.56, high * 0.86, 0xffd58a, 1, 0.03);
  f.quad(mid + 0.1, mid + 0.13, high * 0.4, high * 0.47, 0xd6d8da, 1, 0.032);
  f.jut(mid - 0.08, mid + 0.08, high + 6, high + 9, 0.12, 0x3a3f47);
  f.quad(mid - 0.07, mid + 0.07, high + 4.6, high + 6, 0xffe7ae, 1, 0.13);
}

/** A tin canopy on brackets over a run of doors, with its shadow on the wall. */
export function canopy(f: Face, a: number, e: number, z: number, out: number, color: number): void {
  f.quad(a, e, z - 9, z, 0x1f1a28, 0.24, 0.036);
  const posts = Math.max(1, Math.round((e - a) / 1.3));
  for (let i = 0; i <= posts; i++) f.line(a + 0.06 + ((e - a - 0.12) * i) / posts, z - 12, a + 0.06 + ((e - a - 0.12) * i) / posts, z, 1.5, 0x3a3f47, 1, 0.04);
  outOf('steel', () => { f.jut(a, e, z, z + 3.4, out, color, lit(color, 0.26)); });
}

/** A number or letter in a painted roundel. */
export function roundel(f: Face, text: string, mid: number, z: number, radius: number, field: number, ink: number): void {
  const ring = (k: number): (readonly [number, number])[] => Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2;
    return [mid + (Math.cos(a) * k) / ALONG, z + Math.sin(a) * k] as const;
  });
  f.poly(ring(radius + 1.6), ink, 1, 0.03);
  f.poly(ring(radius), field, 1, 0.032);
  f.words(text, mid, z - radius * 0.52, radius * 1.04, ink, Math.max(1.6, radius * 0.19));
}

/** A painted band across a wall with a name on it. */
export function nameBand(f: Face, text: string, a: number, e: number, z: number, high: number, field: number, ink: number): void {
  f.quad(a, e, z, z + high, field, 1, 0.026);
  f.quad(a, e, z, z + 0.9, shade(field, 0.35), 1, 0.028);
  f.quad(a, e, z + high - 0.9, z + high, lit(field, 0.3), 1, 0.028);
  const size = Math.min(high * 0.58, ((e - a - 0.24) * ALONG) / lettersAspect(text));
  f.words(text, (a + e) / 2, z + (high - size) / 2, size, ink, Math.max(1.3, size * 0.15));
}

/** A rainwater pipe down a wall, with its hopper. */
export function downpipe(f: Face, u: number, high: number, color = 0x4a4f57): void {
  f.quad(u - 0.028, u + 0.028, 0, high, color, 1, 0.036);
  f.quad(u - 0.028, u - 0.01, 0, high, lit(color, 0.3), 1, 0.038);
  f.quad(u - 0.06, u + 0.06, high - 5, high, shade(color, 0.14), 1, 0.038);
  for (const k of [0.3, 0.66]) f.quad(u - 0.05, u + 0.05, high * k, high * k + 1.4, shade(color, 0.3), 1, 0.039);
}

/** A hoist beam out over a loading door under a board roof of its own, its rope and hook hanging down. */
export function hoist(f: Face, mid: number, z: number, drop: number, color: number): void {
  f.jut(mid - 0.035, mid + 0.035, z, z + 3.4, 0.44, 0x3a3f47, 0x59606a);
  for (const side of [-1, 1]) f.line(mid + side * 0.17, z - 5, mid, z + 2, 1.5, shade(color, 0.2), 1, 0.06);
  f.jut(mid - 0.2, mid + 0.2, z + 5.6, z + 7.4, 0.46, color, lit(color, 0.24));
  f.line(mid, z, mid, z - drop, 1.1, 0x2e2a2c, 1, 0.4);
  f.quad(mid - 0.05, mid + 0.05, z - 3.6, z, 0x2b2d33, 1, 0.4);
  f.quad(mid - 0.04, mid + 0.04, z - drop - 4, z - drop, 0xd9a440, 1, 0.4);
}

/** A plane of roof between four corners, so things can be laid on it by how far along (0 to 1) and down it they are. */
export interface Slope {
  /** As for a wall. */
  readonly real: boolean;
  readonly quad: (u0: number, v0: number, u1: number, v1: number, color: number, alpha?: number) => void;
  readonly line: (u0: number, v0: number, u1: number, v1: number, width: number, color: number, alpha?: number) => void;
}

/** A corner in tiles with its height in art pixels. */
export type Corner = readonly [x: number, y: number, z: number];

/** Lays a roof plane from its ridge (first two corners) down to its eave (last two). */
export function slope(g: G, ridgeA: Corner, ridgeB: Corner, eaveB: Corner, eaveA: Corner, color: number): Slope {
  const point = (u: number, v: number): Pt => {
    const along = (a: Corner, b: Corner): Corner => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    const [t, e] = [along(ridgeA, ridgeB), along(eaveA, eaveB)];
    return P(t[0] + (e[0] - t[0]) * v, t[1] + (e[1] - t[1]) * v, t[2] + (e[2] - t[2]) * v);
  };
  const quad: Slope['quad'] = (u0, v0, u1, v1, c, alpha = 1) => {
    fill(g, c, [point(u0, v0), point(u1, v0), point(u1, v1), point(u0, v1)], alpha);
  };
  quad(0, 0, 1, 1, color);
  return {
    real: solidOf(g) !== null,
    quad,
    line: (u0, v0, u1, v1, width, c, alpha = 1) => {
      const [a, b] = [point(u0, v0), point(u1, v1)];
      g.lineStyle(width * S, c, alpha);
      g.lineBetween(a.x, a.y, b.x, b.y);
    },
  };
}

/** Covers a roof plane in the real thing, in 3D; true where that is all there is to draw. */
export function covered(s: Slope, made: Material, color: number): boolean {
  if (s.real) outOf(made, () => { s.quad(0, 0, 1, 1, color); });
  return s.real;
}

/** Sheeting on a roof plane: ribs from ridge to eave and a lap half way down. */
export function sheeting(s: Slope, color: number, ribs: number): void {
  if (covered(s, 'seams', color)) return;
  const count = quality.current === 'low' ? Math.round(ribs / 2) : ribs;
  for (let i = 1; i < count; i++) s.quad(i / count - 0.09 / count, 0, i / count + 0.09 / count, 1, shade(color, 0.22), 0.8);
  s.quad(0, 0.5, 1, 0.512, shade(color, 0.3), 0.7);
  s.quad(0, 0.96, 1, 1, shade(color, 0.26), 0.9);
}

/** Slates on a roof plane: courses, with the odd one slipped or replaced. */
export function slates(s: Slope, color: number, seed: number, courses = 11): void {
  if (covered(s, 'slates', color)) return;
  const rand = rng(seed * 53 + 1);
  for (let i = 1; i < courses; i++) s.quad(0, i / courses - 0.006, 1, i / courses + 0.006, shade(color, 0.3), 0.7);
  for (let i = 0; i < 26; i++) {
    const [u, v] = [rand() * 0.96, Math.floor(rand() * courses) / courses];
    s.quad(u, v + 0.01, u + 0.035, v + 1 / courses - 0.01, rand() > 0.5 ? lit(color, 0.16) : shade(color, 0.2), 0.8);
  }
}

/** A glazed rooflight let into a roof plane. */
export function rooflight(s: Slope, u0: number, u1: number, v0: number, v1: number): void {
  s.quad(u0 - 0.008, v0 - 0.02, u1 + 0.008, v1 + 0.03, 0x3f4a52);
  s.quad(u0, v0, u1, v1, 0xa9cbd0);
  s.quad(u0 + (u1 - u0) * 0.1, v0 + 0.04, u0 + (u1 - u0) * 0.34, v1 - 0.04, 0xeff8f6, 0.6);
  for (const k of [0.33, 0.66]) s.quad(u0 + (u1 - u0) * k - 0.0035, v0, u0 + (u1 - u0) * k + 0.0035, v1, 0x3f4a52);
}
