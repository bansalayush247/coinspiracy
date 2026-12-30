// Gullmoor's gatehouse lot: Mags' cabin with its hatch on the street, the weighbridge with a lorry on it, the recycling
// skips, Duncan's kennel and the fence round it all. The whole lot is solid, so the fence stands where walking stops.
import type { Box } from '@byzantine-council/shared';
import { rng } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import type { Finish } from '../game/solid.js';
import { FINISH, inRound, mass, sheet } from './facadeKit.js';
import { TALL, at, drum, fill, groundShadow, mound, rod, slab, tyre, type G, type Pt, type V3 } from './scrapShapes.js';
import { letters } from './strokeFont.js';

const S = ART_SCALE;
const GREEN = 0x4d8a68;
const CREAM = 0xf2e8d2;
const FENCE = 0x8f9a9c;
const BRICK: Finish = { made: 'brick' };
const BOARDS: Finish = { made: 'boards' };
const TIN: Finish = { made: 'seams' };

/** One part of the lot, back to front: its drawing, its footprint in tiles, its height and how faint it turns. */
export interface LotPart {
  readonly draw: (g: G) => void;
  readonly area: readonly [x0: number, y0: number, x1: number, y1: number];
  readonly high: number;
  readonly faded: number | null;
}

/** The top of the chimney on Mags' cabin, where its smoke starts. */
export const cabinChimney = ({ c0, r0 }: Box): V3 => [c0 + 2.8, r0 + 7.07, 2.6];

/** Good footing for a gull round the lot, in tiles, and which part of it each is on. */
export const gatehouseLookouts = ({ c0, r0, r1 }: Box): readonly (readonly [spot: V3, part: number])[] => [
  [[c0 + 3.6, r0 + 7.57, 2.05], 4], [[c0 + 5.5, r0 + 7.57, 2.05], 4], [[c0 + 7.2, r1 + 0.9, 2.38], 6], [[c0 + 8.3, r1 + 0.9, 2.38], 6], [[c0 + 0.1, r1 + 0.9, 0.88], 6],
  [[c0 + 0.75, r0 + 0.73, 1.56], 1], [[c0 + 3.85, r0 + 0.73, 1.56], 1], [[c0 + 0.88, r0 + 3.5, 0.9], 2],
];

// A run of chain-link fence between two points: posts, rails and a see-through mesh.
function fence(g: G, a: readonly [number, number], b: readonly [number, number]): void {
  const [ax, ay] = a;
  const [bx, by] = b;
  const length = Math.hypot(bx - ax, by - ay);
  const panels = Math.max(1, Math.round(length / 1.1));
  const high = 0.78;
  const point = (k: number, z: number): V3 => [ax + (bx - ax) * k, ay + (by - ay) * k, z];
  fill(g, 0xdfe6e4, [point(0, 0.04), point(1, 0.04), point(1, high), point(0, high)].map((p) => at(...p)), 0.16);
  if (inRound(g)) {
    // Wires leaning both ways make the diamonds, cut off where the run ends.
    for (let u = -high; u < length; u += 0.13) {
      const [from, to] = [Math.max(0, -u), Math.min(high, length - u)];
      if (to - from < 0.05) continue;
      rod(g, point((u + from) / length, from), point((u + to) / length, to), 0.55, 0xaab4b4);
      rod(g, point((u + from) / length, high - from), point((u + to) / length, high - to), 0.55, 0x9aa5a6);
    }
  } else {
    for (let i = 0; i < panels; i++) {
      const [k0, k1] = [i / panels, (i + 1) / panels];
      const mesh = 5;
      for (let m = 0; m < mesh; m++) {
        const [u0, u1] = [k0 + ((k1 - k0) * m) / mesh, k0 + ((k1 - k0) * (m + 1)) / mesh];
        rod(g, point(u0, 0.04), point(u1, high), 0.5, 0xe6ecea, 0.42);
        rod(g, point(u1, 0.04), point(u0, high), 0.5, 0x6f7a7c, 0.36);
      }
    }
  }
  for (const z of [0.05, high]) rod(g, point(0, z), point(1, z), 1.3, z > 0.1 ? lit(FENCE, 0.2) : shade(FENCE, 0.2));
  for (let i = 0; i <= panels; i++) {
    rod(g, point(i / panels, 0), point(i / panels, high + 0.08), 2.2, shade(FENCE, 0.3));
    rod(g, point(i / panels, 0.02), point(i / panels, high + 0.08), 0.9, lit(FENCE, 0.3));
  }
}

type Load = 'glass' | 'card' | 'cans' | 'green';

// Bottles or cans kept in 3D: a deep, loose heap of them, lying every way.
function tipped(g: G, kind: 'glass' | 'cans', tone: () => number, rand: () => number, x: number, y: number, z: number, w: number, d: number): void {
  const glass = kind === 'glass';
  for (let i = 0; i < 150; i++) {
    const [dx, dy] = [(rand() - 0.5) * w * 0.8, (rand() - 0.5) * d * 0.76];
    const crown = 1 - Math.max(Math.abs(dx / w), Math.abs(dy / d)) * 1.7;
    const middle: V3 = [x + dx, y + dy, z - 0.12 + rand() * 0.04 + crown * 0.12 * (0.5 + rand() * 0.5)];
    const [turn, tilt] = [rand() * Math.PI * 2, (rand() - 0.5) * 1.1];
    const along = (k: number): V3 => [middle[0] + Math.cos(turn) * Math.cos(tilt) * k, middle[1] + Math.sin(turn) * Math.cos(tilt) * k, middle[2] + Math.sin(tilt) * k];
    const color = tone();
    if (glass) {
      rod(g, along(-0.085), along(0.04), 3, color);
      rod(g, along(0.04), along(0.06), 2.1, color);
      rod(g, along(0.06), along(0.105), 1.2, color);
    } else {
      rod(g, along(-0.045), along(0.045), 3, color);
      for (const k of [-0.05, 0.045]) rod(g, along(k), along(k + 0.005), 2.7, 0xd3d8dd);
    }
  }
}

// What is heaped in a recycling skip.
function load(g: G, kind: Load, x: number, y: number, z: number, w: number, d: number): void {
  const rand = rng(kind.length * 91 + Math.round(x * 10));
  const tones: Readonly<Record<Load, readonly number[]>> = {
    glass: [0x3f8a5c, 0x8fc7a2, 0x9a6a3a, 0xcfe6df, 0x4f9f86],
    card: [0xc99a66, 0xb5834f, 0xd9b484, 0xa87444],
    cans: [0xc9cfd6, 0xd0564a, 0x5b8fca, 0xe2bd4e, 0x9aa4ae],
    green: [0x5f8a44, 0x7fa552, 0x476c38, 0x93a84f],
  };
  const tone = (): number => tones[kind][Math.floor(rand() * tones[kind].length)] ?? 0xc9cfd6;
  if (inRound(g) && (kind === 'glass' || kind === 'cans')) {
    tipped(g, kind, tone, rand, x, y, z, w, d);
    return;
  }
  mound(g, x, y, Math.min(w, d) * (inRound(g) ? 0.42 : 0.62), 0.14, shade(tones[kind][0] ?? 0x888888, 0.24), rand, 9, z - 0.08);
  const bits = Array.from({ length: 26 }, () => ({ dx: (rand() - 0.5) * w * 0.82, dy: (rand() - 0.5) * d * 0.8 })).sort((a, b) => a.dx + a.dy - b.dx - b.dy);
  for (const { dx, dy } of bits) {
    const lift = z + 0.1 * (1 - Math.hypot(dx / w, dy / d) * 1.4);
    const p = at(x + dx, y + dy, lift);
    const color = tone();
    if (kind === 'card') slab(g, { at: [x + dx, y + dy, lift], size: [0.22 + rand() * 0.12, 0.16, 0.05], yaw: rand() * 3, pitch: (rand() - 0.5) * 0.8 }, color);
    else if (kind === 'green') {
      g.fillStyle(shade(color, 0.2), 1);
      g.fillEllipse(p.x + 1 * S, p.y - 1 * S, 9 * S, 6 * S);
      g.fillStyle(color, 1);
      g.fillEllipse(p.x, p.y - 2 * S, 7.5 * S, 5 * S);
    } else {
      const long = kind === 'glass' ? 8 : 5;
      const lean = (rand() - 0.5) * 8 * S;
      g.lineStyle((kind === 'glass' ? 2.8 : 3.4) * S, color, 1);
      g.lineBetween(p.x, p.y, p.x + lean, p.y - long * S);
      g.lineStyle(0.9 * S, lit(color, 0.6), 0.9);
      g.lineBetween(p.x - 0.7 * S, p.y - 1 * S, p.x + lean - 0.7 * S, p.y - (long - 1) * S);
    }
  }
}

// An open skip with sloping ends, heaped with one kind of recycling, its picture on a post behind.
function recyclingSkip(g: G, x: number, y: number, paint: number, kind: Load): void {
  const [w, d, h] = [0.62, 0.46, 0.6];
  const [px, py, pz] = [x - 0.3, y - d - 0.16, 1.36];
  rod(g, [px, py, 0], [px, py, pz], 2, 0x5b5f66);
  // The sign is a round plate in front of its post; its picture is measured from its middle.
  const plate = (u: number, v: number, out: number): Pt => at(px + u, py + out, pz + v);
  const disc = (radius: number, out: number, color: number): void => {
    fill(g, color, Array.from({ length: 28 }, (_, i) => plate(Math.cos((i / 28) * Math.PI * 2) * radius, Math.sin((i / 28) * Math.PI * 2) * radius, out)));
  };
  const mark = (pts: readonly (readonly [number, number])[], color = 0xfbf8ee): void => {
    fill(g, color, pts.map(([u, v]) => plate(u, v, 0.06)));
  };
  const bar = (u0: number, v0: number, u1: number, v1: number, color?: number): void => {
    mark([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color);
  };
  disc(0.225, 0.045, shade(paint, 0.3));
  disc(0.205, 0.05, paint);
  if (kind === 'glass') {
    bar(-0.05, -0.13, 0.05, 0.04);
    bar(-0.022, 0.04, 0.022, 0.14);
  } else if (kind === 'card') {
    bar(-0.1, -0.08, 0.1, 0.07);
    bar(-0.012, -0.08, 0.012, 0.07, shade(paint, 0.1));
  } else if (kind === 'cans') {
    bar(-0.066, -0.1, 0.066, 0.1);
    bar(-0.066, -0.02, 0.066, 0.035, shade(paint, 0.1));
  } else mark([[-0.11, -0.09], [0.12, -0.02], [0.03, 0.13], [-0.09, 0.06]]);
  groundShadow(g, x + 0.06, y, 0.72, 0.6, 0.24);
  const south = (u: number, z: number): Pt => at(x + u * w * (0.8 + 0.2 * z), y + d * (0.86 + 0.14 * z), z * h);
  const east = (v: number, z: number): Pt => at(x + w * (0.8 + 0.2 * z), y + v * d * (0.86 + 0.14 * z), z * h);
  // Kept in 3D, one looks down into it; on the screen the dark inside is painted across its top.
  const [depth, inset] = inRound(g) ? [h * 0.7, 0.9] : [h, 1];
  fill(g, 0x2b2730, [at(x - w * inset, y - d * inset, depth), at(x + w * inset, y - d * inset, depth), at(x + w * inset, y + d * inset, depth), at(x - w * inset, y + d * inset, depth)]);
  if (inRound(g)) {
    fill(g, shade(paint, 0.3), [at(x - w * 0.8, y - d * 0.86, 0), at(x - w * 0.8, y + d * 0.86, 0), at(x - w, y + d, h), at(x - w, y - d, h)]);
    fill(g, shade(paint, 0.3), [at(x - w * 0.8, y - d * 0.86, 0), at(x + w * 0.8, y - d * 0.86, 0), at(x + w, y - d, h), at(x - w, y - d, h)]);
  }
  fill(g, shade(paint, 0.42), [at(x - w, y - d, h), at(x + w, y - d, h), at(x + w * 0.94, y - d * 0.9, h * 0.74), at(x - w * 0.94, y - d * 0.9, h * 0.74)]);
  load(g, kind, x, y, h * 0.9, w * 2, d * 2);
  fill(g, shade(paint, 0.4), [east(1, 0), east(-1, 0), east(-1, 1), east(1, 1)]);
  fill(g, lit(paint, 0.05), [south(-1, 0), south(1, 0), south(1, 1), south(-1, 1)]);
  for (const u of [-0.66, -0.22, 0.22, 0.66]) fill(g, shade(paint, 0.16), [south(u - 0.045, 0), south(u + 0.045, 0), south(u + 0.045, 1), south(u - 0.045, 1)]);
  for (const v of [-0.4, 0.4]) fill(g, shade(paint, 0.52), [east(v + 0.06, 0), east(v - 0.06, 0), east(v - 0.06, 1), east(v + 0.06, 1)]);
  for (const [a, b] of [[south(-1, 1), south(1, 1)], [east(1, 1), east(-1, 1)]] as const) {
    g.lineStyle(2.6 * S, lit(paint, 0.3), 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}

// A wheelie bin with its lid shut, or open on a full one.
function wheelieBin(g: G, x: number, y: number, color: number, open = false): void {
  slab(g, { at: [x, y, 0.03], size: [0.24, 0.26, 0.4] }, color, ({ side, quad }) => {
    if (side === 'south') quad(0.28, 0.48, 0.72, 0.74, lit(color, 0.36));
  });
  if (open) {
    mound(g, x, y, 0.13, 0.12, 0x30343d, rng(Math.round(x * 100)), 7, 0.42);
    slab(g, { at: [x, y - 0.18, 0.46], size: [0.26, 0.04, 0.22], roll: 0.2 }, shade(color, 0.16));
  } else slab(g, { at: [x, y + 0.01, 0.43], size: [0.28, 0.31, 0.045] }, shade(color, 0.12));
}

// A yellow forklift lifting a pallet of boxes.
function forklift(g: G, x: number, y: number): void {
  const paint = 0xe0a52e;
  groundShadow(g, x + 0.05, y, 0.6, 0.42, 0.22);
  slab(g, { at: [x - 0.16, y, 0.1], size: [0.7, 0.46, 0.3] }, paint, ({ side, quad }) => {
    if (side === 'south') {
      quad(0.06, 0.1, 0.3, 0.5, 0x2c2a30);
      quad(0.4, 0.4, 0.8, 0.52, 0x2c2a30);
    }
  });
  slab(g, { at: [x - 0.44, y, 0.1], size: [0.18, 0.46, 0.42] }, 0x4d4a52);
  slab(g, { at: [x - 0.16, y, 0.4], size: [0.22, 0.26, 0.1] }, 0x33323a);
  for (const u of [-0.38, 0.14]) tyre(g, [x + u, y + 0.24, 0.11], 0.11, Math.PI / 2, Math.PI / 2);
  for (const [u, v] of [[-0.42, -0.2], [0.12, -0.2], [-0.42, 0.2], [0.12, 0.2]] as const) rod(g, [x + u, y + v, 0.38], [x + u, y + v, 0.92], 1.6, 0x33323a);
  slab(g, { at: [x - 0.15, y, 0.92], size: [0.66, 0.5, 0.04] }, paint);
  for (const v of [-0.13, 0.13]) rod(g, [x + 0.28, y + v, 0.06], [x + 0.28, y + v, 1.04], 2.4, 0x4d4a52);
  slab(g, { at: [x + 0.54, y, 0.3], size: [0.46, 0.46, 0.06] }, 0xa9794c);
  slab(g, { at: [x + 0.48, y - 0.08, 0.36], size: [0.26, 0.26, 0.2] }, 0xc99a66, ({ side, quad }) => {
    if (side !== 'top') quad(0.42, 0, 0.58, 1, 0xe8d3a8);
  });
  slab(g, { at: [x + 0.62, y + 0.1, 0.36], size: [0.2, 0.2, 0.15] }, 0xb5834f);
}

function cardBale(g: G, x: number, y: number, z: number): void {
  slab(g, { at: [x, y, z], size: [0.74, 0.62, 0.44] }, 0xc39460, ({ side, quad }) => {
    for (let i = 1; i < 6; i++) quad(0, i / 6 - 0.02, 1, i / 6, side === 'top' ? 0xb08250 : 0x9c7044, 0.7);
    for (const u of [0.22, 0.5, 0.78]) quad(u, 0, u + 0.02, 1, 0x3f6fa0);
  });
}

// The bin lorry standing on the weighbridge, its cab towards the street.
function lorry(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.12, y, 0.86, 1.9, 0.26);
  slab(g, { at: [x, y, 0.2], size: [0.84, 3.5, 0.16] }, 0x3a373d);
  for (const v of [-1.15, -0.5, 1.2]) tyre(g, [x + 0.42, y + v, 0.25], 0.25, Math.PI / 2, 0);
  slab(g, { at: [x, y - 0.5, 0.36], size: [1.04, 2.5, 1.06] }, GREEN, ({ side, quad, disc, put }) => {
    if (side === 'east') {
      quad(0, 0.1, 1, 0.22, CREAM);
      for (const u of [0.2, 0.4, 0.6, 0.8]) quad(u, 0.24, u + 0.014, 0.98, shade(GREEN, 0.18));
      // A gull in flight for a badge.
      fill(g, CREAM, [put(0.3, 0.62), put(0.42, 0.78), put(0.5, 0.62)]);
      fill(g, CREAM, [put(0.5, 0.62), put(0.6, 0.8), put(0.72, 0.64)]);
      disc(0.5, 0.61, 0.05, 0.05, CREAM);
    }
    if (side === 'top') {
      quad(0.08, 0.04, 0.92, 0.3, shade(GREEN, 0.14));
      for (const v of [0.44, 0.62, 0.8]) quad(0.08, v, 0.92, v + 0.03, shade(GREEN, 0.2));
    }
    if (side === 'south') quad(0.1, 0.5, 0.9, 0.94, shade(GREEN, 0.2));
  });
  slab(g, { at: [x, y + 1.3, 0.3], size: [1, 0.94, 0.94] }, CREAM, ({ side, quad, disc, put }) => {
    if (side === 'south') {
      quad(0.06, 0.46, 0.94, 0.92, 0x2f3d48);
      quad(0.1, 0.5, 0.9, 0.88, 0x7fa9b8);
      fill(g, 0xe9f5f5, [put(0.16, 0.84), put(0.4, 0.84), put(0.28, 0.54), put(0.16, 0.54)], 0.55);
      quad(0, 0.28, 1, 0.38, GREEN);
      quad(0.22, 0.04, 0.78, 0.22, 0x2c2a30);
      for (const u of [0.11, 0.89]) disc(u, 0.14, 0.07, 0.07, 0xfff0c4);
      quad(0.38, 0.06, 0.62, 0.14, 0xf2e8d2);
    }
    if (side === 'east') {
      quad(0.14, 0.46, 0.62, 0.88, 0x2f3d48);
      quad(0.18, 0.5, 0.58, 0.84, 0x7fa9b8);
      quad(0, 0.28, 1, 0.38, GREEN);
      quad(0.66, 0.3, 0.72, 0.86, shade(CREAM, 0.1));
    }
  });
  for (const u of [-0.3, 0.3]) {
    const p = at(x + u, y + 1.3, 1.26);
    g.fillStyle(0xffb24a, 0.3);
    g.fillCircle(p.x, p.y, 6 * S);
    g.fillStyle(0xf29a2e, 1);
    g.fillRoundedRect(p.x - 2.6 * S, p.y - 3 * S, 5.2 * S, 4.4 * S, 1.6 * S);
  }
}

function weighbridge(g: G, x: number, y: number): void {
  slab(g, { at: [x, y, 0], size: [1.7, 5, 0.05] }, 0x77797c, ({ side, quad }) => {
    if (side !== 'top') return;
    quad(0, 0, 0.06, 1, 0xe2bd4e);
    quad(0.94, 0, 1, 1, 0xe2bd4e);
    for (let i = 1; i < 18; i++) quad(0.08, i / 18 - 0.004, 0.92, i / 18 + 0.004, 0x5d5f63);
    quad(0.06, 0.33, 0.94, 0.345, 0x44464a);
    quad(0.06, 0.66, 0.94, 0.675, 0x44464a);
  });
}

// The cabin: brick below, boards above, a green tin roof, and the hatch where Mags leans out.
function cabin(g: G, x0: number, y0: number): void {
  const [w, d] = [3.9, 2.5];
  const [x1, y1] = [x0 + w, y0 + d];
  const [sill, eaves, ridge] = [0.42, 1.34, 2.04];
  const south = (a: number, b: number, z0: number, z1: number, color: number, out = 0.01, alpha = 1, finish = FINISH.paint): void => {
    const y = y1 + out;
    sheet(g, color, [[x0 + a, y, z0 * TALL], [x0 + b, y, z0 * TALL], [x0 + b, y, z1 * TALL], [x0 + a, y, z1 * TALL]], finish, alpha);
  };
  const east = (a: number, b: number, z0: number, z1: number, color: number, out = 0.01, alpha = 1, finish = FINISH.paint): void => {
    const x = x1 + out;
    sheet(g, color, [[x, y0 + b, z0 * TALL], [x, y0 + a, z0 * TALL], [x, y0 + a, z1 * TALL], [x, y0 + b, z1 * TALL]], finish, alpha);
  };
  // Kept in 3D, bricks, boards and tin show their own joints, which are painted on for the screen.
  const flat = !inRound(g);
  const [brick, board] = [0xa8604a, 0xd9cfae];
  south(0, w, 0, sill, lit(brick, 0.05), 0.01, 1, BRICK);
  south(0, w, sill, eaves, lit(board, 0.08), 0.01, 1, BOARDS);
  east(0, d, 0, sill, shade(brick, 0.36), 0.01, 1, BRICK);
  east(0, d, sill, eaves, shade(board, 0.34), 0.01, 1, BOARDS);
  for (let i = 1; i < (flat ? 4 : 0); i++) {
    const z = (i / 4) * sill;
    south(0, w, z - 0.008, z + 0.008, 0xd3a48e, 0.012, 0.7);
    for (let k = 0; k < 13; k++) south((k + (i % 2) * 0.5) * 0.3, (k + (i % 2) * 0.5) * 0.3 + 0.02, z - sill / 4, z, 0xd3a48e, 0.012, 0.6);
    east(0, d, z - 0.008, z + 0.008, shade(0xd3a48e, 0.34), 0.012, 0.7);
  }
  for (let z = sill + 0.15; flat && z < eaves; z += 0.15) {
    south(0, w, z, z + 0.012, 0xa99f80, 0.012, 0.9);
    east(0, d, z, z + 0.012, shade(0xa99f80, 0.36), 0.012, 0.9);
  }
  for (const a of [0, w - 0.1]) south(a, a + 0.1, 0, eaves, CREAM, 0.014);
  // The door, green and half glazed, with a lamp beside it.
  south(0.22, 0.86, 0, 1.12, CREAM, 0.02);
  south(0.28, 0.8, 0.02, 1.07, GREEN, 0.026);
  south(0.35, 0.73, 0.58, 1, 0xffd08a, 0.03, 1, FINISH.glow);
  south(0.53, 0.55, 0.58, 1, GREEN, 0.034);
  south(0.35, 0.73, 0.1, 0.46, shade(GREEN, 0.14), 0.03);
  const knob = at(x0 + 0.74, y1 + 0.03, 0.52);
  g.fillStyle(0xe2bd4e, 1);
  g.fillCircle(knob.x, knob.y, 1.5 * S);
  // The hatch: a warm room behind, a kettle on the shelf and a radio that has been on since 2009.
  south(1.1, 2.74, 0.46, 1.16, 0x6b4a30, 0.02);
  south(1.17, 2.67, 0.52, 1.11, 0xffcf86, 0.026, 1, FINISH.glow);
  south(1.17, 2.67, 0.52, 0.66, 0xd99a5c, 0.03, 0.8);
  south(1.17, 2.67, 0.9, 0.93, 0x9a6a42, 0.032);
  for (const [a, h, color] of [[1.26, 0.12, 0xd0564a], [1.42, 0.09, 0x5b8fca], [1.56, 0.14, 0xf3efe4], [2.3, 0.1, 0x7db187], [2.46, 0.13, 0xe2bd4e]] as const) south(a, a + 0.1, 0.93, 0.93 + h, color, 0.034);
  slab(g, { at: [x0 + 1.92, y1 + 0.1, 0.48], size: [1.74, 0.24, 0.05] }, 0xb5834f);
  slab(g, { at: [x0 + 1.42, y1 + 0.1, 0.53], size: [0.3, 0.13, 0.19] }, 0x5d4636, ({ side, quad, disc }) => {
    if (side !== 'south') return;
    disc(0.27, 0.46, 0.17, 0.32, 0xc9b98a);
    quad(0.52, 0.52, 0.92, 0.8, 0xffcf86);
    disc(0.64, 0.26, 0.06, 0.12, 0xe2bd4e);
    disc(0.82, 0.26, 0.06, 0.12, 0xe2bd4e);
  });
  rod(g, [x0 + 1.54, y1 + 0.08, 0.72], [x0 + 1.72, y1 + 0.02, 1.04], 1, 0xb9bec6);
  const mug = at(x0 + 2.36, y1 + 0.14, 0.53);
  g.fillStyle(0xd0564a, 1);
  g.fillRect(mug.x - 2.4 * S, mug.y - 5.4 * S, 4.8 * S, 5.4 * S);
  g.lineStyle(1.2 * S, 0xd0564a, 1);
  g.strokeCircle(mug.x + 3.1 * S, mug.y - 2.8 * S, 1.6 * S);
  g.fillStyle(0xfff6e6, 1);
  g.fillEllipse(mug.x, mug.y - 5.4 * S, 4.8 * S, 1.9 * S);
  // Its shutter swung up on two struts makes an awning.
  for (const a of [1.2, 2.64]) rod(g, [x0 + a, y1 + 0.02, 0.98], [x0 + a, y1 + 0.46, 1.3], 1.4, 0x4d4a52);
  fill(g, shade(GREEN, 0.3), [at(x0 + 1.08, y1 + 0.01, 1.14), at(x0 + 2.76, y1 + 0.01, 1.14), at(x0 + 2.76, y1 + 0.5, 1.3), at(x0 + 1.08, y1 + 0.5, 1.3)]);
  fill(g, lit(GREEN, 0.2), [at(x0 + 1.08, y1 + 0.01, 1.19), at(x0 + 2.76, y1 + 0.01, 1.19), at(x0 + 2.76, y1 + 0.5, 1.34), at(x0 + 1.08, y1 + 0.5, 1.34)]);
  for (let i = 0; i < 7; i += 2) {
    const a = 1.08 + i * 0.24;
    fill(g, CREAM, [at(x0 + a, y1 + 0.01, 1.195), at(x0 + a + 0.24, y1 + 0.01, 1.195), at(x0 + a + 0.24, y1 + 0.5, 1.345), at(x0 + a, y1 + 0.5, 1.345)]);
  }
  // Notices, and the tip's prices chalked up for anyone who asks.
  south(2.96, 3.66, 0.5, 1.12, 0x6b4a30, 0.02);
  south(3.02, 3.6, 0.55, 1.07, 0x2b3a35, 0.026);
  south(3.14, 3.48, 0.94, 0.98, 0xf3efe4, 0.03);
  for (const [i, z] of [0.84, 0.74, 0.64].entries()) {
    south(3.08, 3.28 + (i % 2) * 0.06, z, z + 0.03, 0xd9ddd2, 0.03, 0.9);
    south(3.42, 3.54, z, z + 0.03, 0xe2bd4e, 0.03, 0.9);
  }
  // Round the side: a window over a box of geraniums, and the meter.
  east(0.5, 1.5, 0.62, 1.16, CREAM, 0.02);
  east(0.57, 1.43, 0.67, 1.11, 0xe9b671, 0.026, 1, FINISH.glow);
  east(0.98, 1.02, 0.67, 1.11, CREAM, 0.03);
  east(0.57, 1.43, 0.88, 0.91, CREAM, 0.03);
  slab(g, { at: [x1 + 0.1, y0 + 1, 0.5], size: [0.16, 1, 0.12] }, 0x8f5f3c);
  for (let i = 0; i < 9; i++) {
    const p = at(x1 + 0.12, y0 + 0.56 + i * 0.11, 0.66);
    g.fillStyle(0x4f7a3f, 1);
    g.fillEllipse(p.x, p.y, 6 * S, 4.4 * S);
    g.fillStyle(i % 3 === 1 ? 0xf2a0b0 : 0xd8443c, 1);
    g.fillCircle(p.x, p.y - 2.4 * S, 2.3 * S);
  }
  east(1.84, 2.2, 0.5, 0.92, 0x9aa4ae, 0.02);
  // The roof: green tin with a gable to the east, a brick chimney and one solar panel Ozzy fitted.
  const over = 0.2;
  const cy = (y0 + y1) / 2;
  const tin = 0x5c7f6c;
  fill(g, shade(board, 0.3), [at(x1, y0, eaves), at(x1, y1, eaves), at(x1, cy, ridge - 0.06)]);
  const vent = at(x1 + 0.01, cy, eaves + 0.26);
  g.fillStyle(0x4b4038, 1);
  g.fillEllipse(vent.x, vent.y, 8 * S, 10 * S);
  const north = (u: number, v: number): Pt => at(x0 - over + (w + over * 2) * u, cy - (cy - y0 + over) * v, ridge - (ridge - eaves + 0.06) * v);
  const slope = (u: number, v: number): Pt => at(x0 - over + (w + over * 2) * u, cy + (y1 + over - cy) * v, ridge - (ridge - eaves + 0.06) * v);
  const pitch = (color: number, y: number): void => {
    const [left, right, low, high] = [x0 - over, x1 + over, (eaves - 0.06) * TALL, ridge * TALL];
    sheet(g, color, [[left, y, low], [right, y, low], [right, cy, high], [left, cy, high]], TIN);
  };
  pitch(shade(tin, 0.2), y0 - over);
  const [px, py, pz] = [x0 + 0.5, cy - 0.5, 1.78];
  mass(g, { x0: px - 0.2, y0: py - 0.18, x1: px + 0.2, y1: py + 0.18 }, pz * TALL, (pz + 0.66) * TALL, { color: brick, made: 'brick' });
  slab(g, { at: [px, py, pz + 0.6], size: [0.48, 0.44, 0.07] }, shade(brick, 0.16));
  drum(g, px, py, pz + 0.67, 0.1, 0.12, 0xb5704f, 0x2a1d18);
  pitch(lit(tin, 0.14), y1 + over);
  for (let i = 1; flat && i < 26; i++) {
    const [a, b] = [slope(i / 26, 0), slope(i / 26, 1)];
    g.lineStyle(0.9 * S, shade(tin, 0.3), 0.42);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  if (flat) for (const [u, v, k] of [[0.08, 0.86, 9], [0.3, 0.94, 12], [0.86, 0.9, 10], [0.52, 0.2, 7]] as const) {
    const p = slope(u, v);
    g.fillStyle(0x8fa653, 0.62);
    g.fillEllipse(p.x, p.y, k * 2 * S, k * 0.8 * S);
  }
  fill(g, 0xc9ced4, [slope(0.6, 0.74), slope(0.86, 0.74), slope(0.86, 0.16), slope(0.6, 0.16)]);
  fill(g, 0x2c4468, [slope(0.612, 0.71), slope(0.848, 0.71), slope(0.848, 0.19), slope(0.612, 0.19)]);
  for (const u of [0.69, 0.77]) {
    const [a, b] = [slope(u, 0.71), slope(u, 0.19)];
    g.lineStyle(0.8 * S, 0x8fb0d0, 0.8);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  fill(g, 0xdcecf4, [slope(0.63, 0.6), slope(0.67, 0.6), slope(0.72, 0.24), slope(0.68, 0.24)], 0.4);
  for (const [a, b, width, color] of [[slope(0, 0), slope(1, 0), 2.8, lit(tin, 0.36)], [slope(0, 1), slope(1, 1), 2.4, shade(tin, 0.32)], [slope(1, 0), slope(1, 1), 2.2, shade(CREAM, 0.14)], [north(1, 0), north(1, 1), 2.2, shade(CREAM, 0.3)]] as const) {
    g.lineStyle(width * S, color, 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}

// Duncan's kennel, with his name over the door, his bowl and a bone he has finished with.
function kennel(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.52, 0.44, 0.22);
  slab(g, { at: [x, y, 0], size: [0.72, 0.62, 0.46] }, 0xb07c4c, ({ side, quad, put }) => {
    if (side === 'east') for (const v of [0.25, 0.5, 0.75]) quad(0, v, 1, v + 0.03, 0x7d5633);
    if (side !== 'south') return;
    for (const v of [0.25, 0.5, 0.75]) quad(0, v, 1, v + 0.03, 0x8a6038);
    fill(g, 0x2a1d18, [put(0.28, 0), put(0.72, 0), put(0.72, 0.52), put(0.62, 0.72), put(0.5, 0.78), put(0.38, 0.72), put(0.28, 0.52)]);
  });
  const roof = (u: number, v: number, z: number): Pt => at(x + u, y + v, z);
  fill(g, shade(0xc24a3e, 0.3), [roof(-0.44, -0.4, 0.42), roof(0.44, -0.4, 0.42), roof(0.44, 0, 0.78), roof(-0.44, 0, 0.78)]);
  fill(g, shade(0xb07c4c, 0.36), [roof(0.36, -0.31, 0.46), roof(0.36, 0.31, 0.46), roof(0.36, 0, 0.76)]);
  fill(g, lit(0xc24a3e, 0.1), [roof(-0.44, 0.4, 0.42), roof(0.44, 0.4, 0.42), roof(0.44, 0, 0.78), roof(-0.44, 0, 0.78)]);
  for (const v of [0.14, 0.27]) {
    const [a, b] = [roof(-0.44, v, 0.78 - v * 0.9), roof(0.44, v, 0.78 - v * 0.9)];
    g.lineStyle(1 * S, 0x8a3029, 0.8);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  slab(g, { at: [x, y + 0.38, 0.42], size: [0.5, 0.02, 0.13] }, CREAM, ({ side, put }) => {
    if (side === 'south') letters(g, 'DUNCAN', (u, v) => put(0.07 + u * 0.86, 0.22 + v * 0.56), 0.9, 0x4a2d22);
  });
  drum(g, x + 0.56, y + 0.26, 0, 0.1, 0.06, 0x5b8fca, 0x9fc0cc);
  const bone = at(x + 0.34, y + 0.5);
  g.lineStyle(1.8 * S, 0xf3ecd8, 1);
  g.lineBetween(bone.x - 4 * S, bone.y + 1 * S, bone.x + 4 * S, bone.y - 1 * S);
  g.fillStyle(0xf3ecd8, 1);
  for (const [dx, dy] of [[-4.6, 0.2], [-4.2, 2], [4.2, -2], [4.6, -0.2]] as const) g.fillCircle(bone.x + dx * S, bone.y + dy * S, 1.5 * S);
}

// The way in for lorries: a striped barrier, its counterweight, and the tip's name on a gantry over the lane.
function gateway(g: G, x0: number, x1: number, y: number): void {
  for (const x of [x0, x1]) slab(g, { at: [x, y, 0], size: [0.13, 0.13, 2.1] }, 0x5d6a66);
  slab(g, { at: [x0 + 0.2, y, 0], size: [0.24, 0.24, 0.5] }, 0xe2bd4e, ({ side, quad }) => {
    if (side === 'south') quad(0.2, 0.5, 0.8, 0.8, 0xd0564a);
  });
  const arms = 8;
  const [a0, a1] = [x0 + 0.1, x1 - 0.12];
  for (let i = 0; i < arms; i++) rod(g, [a0 + ((a1 - a0) * i) / arms, y + 0.03, 0.56], [a0 + ((a1 - a0) * (i + 1)) / arms, y + 0.03, 0.56], 4.4, i % 2 === 0 ? 0xd0443c : 0xf6f0e4);
  slab(g, { at: [(x0 + x1) / 2, y, 1.46], size: [x1 - x0 + 0.5, 0.1, 0.92] }, 0x2f5a48, ({ side, quad, put }) => {
    if (side !== 'south') return;
    quad(0.02, 0.05, 0.98, 0.95, 0xe9d9a8);
    quad(0.03, 0.08, 0.97, 0.92, 0x2f5a48);
    letters(g, 'GULLMOOR', (u, v) => put(0.08 + u * 0.84, 0.52 + v * 0.3), 1.9, 0xf6ecc8);
    letters(g, 'TIP', (u, v) => put(0.08 + u * 0.26, 0.17 + v * 0.24), 1.8, 0xf2c84c);
    // The tip's gull, flying out of the corner of its own sign.
    fill(g, 0xf6f4ee, [put(0.56, 0.3), put(0.66, 0.44), put(0.74, 0.27)]);
    fill(g, 0xf6f4ee, [put(0.74, 0.27), put(0.83, 0.45), put(0.94, 0.33)]);
    fill(g, 0xf6f4ee, [put(0.68, 0.28), put(0.8, 0.28), put(0.78, 0.18), put(0.7, 0.18)]);
    fill(g, 0xf2a23a, [put(0.67, 0.24), put(0.67, 0.2), put(0.62, 0.2)]);
  });
}

function planter(g: G, x: number, y: number): void {
  tyre(g, [x, y, 0.06], 0.22, 0, 0, 0xc24a3e);
  const p = at(x, y, 0.1);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const q = { x: p.x + Math.cos(a) * 7 * S, y: p.y + Math.sin(a) * 3.4 * S };
    g.fillStyle(0x4f7a3f, 1);
    g.fillEllipse(q.x, q.y - 1 * S, 6 * S, 5 * S);
    g.fillStyle([0xffd36e, 0xf2708a, 0xf6f0e4][i % 3] ?? 0xffd36e, 1);
    g.fillCircle(q.x, q.y - 4 * S, 2.2 * S);
  }
}

// Where the lorry has been weighed: a post with the last reading still lit.
function scaleReadout(g: G, x: number, y: number): void {
  rod(g, [x, y, 0], [x, y, 0.92], 2.6, 0x5b5f66);
  slab(g, { at: [x, y, 0.84], size: [0.12, 0.5, 0.26] }, 0x33363d, ({ side, quad }) => {
    if (side !== 'east') return;
    quad(0.08, 0.16, 0.92, 0.84, 0x1c2a22);
    // The last lorry: seven point four tonnes.
    for (const [u, bars] of [[0.2, ['top', 'high', 'low']], [0.6, ['left', 'middle', 'high', 'low']]] as const) {
      for (const bar of bars) {
        if (bar === 'top') quad(u, 0.68, u + 0.2, 0.75, 0x7dff9a);
        else if (bar === 'middle') quad(u, 0.47, u + 0.2, 0.54, 0x7dff9a);
        else if (bar === 'left') quad(u, 0.5, u + 0.05, 0.75, 0x7dff9a);
        else quad(u + 0.15, bar === 'high' ? 0.5 : 0.25, u + 0.2, bar === 'high' ? 0.75 : 0.5, 0x7dff9a);
      }
    }
    quad(0.47, 0.25, 0.52, 0.33, 0x7dff9a);
  });
}

/** The gatehouse lot in parts, drawn in this order from back to front. */
export function gatehouseParts({ c0, r0, c1, r1 }: Box): readonly LotPart[] {
  const [x0, y0, x1, y1] = [c0 + 0.1, r0 + 0.1, c1 + 0.9, r1 + 0.9];
  const lane = c0 + 7.66;
  return [
    {
      area: [x0, y0, x1, y1], high: 0.9, faded: null,
      draw: (g) => {
        weighbridge(g, lane, r0 + 4.9);
        fence(g, [x0, y0], [x1, y0]);
        fence(g, [x0, y0], [x0, y1]);
      },
    },
    {
      area: [c0 + 0.3, r0 + 0.3, c0 + 6.4, r0 + 2], high: 1.6, faded: 0.45,
      draw: (g) => {
        recyclingSkip(g, c0 + 1.05, r0 + 1.35, 0x3f8f66, 'glass');
        recyclingSkip(g, c0 + 2.6, r0 + 1.35, 0x3f78b0, 'card');
        recyclingSkip(g, c0 + 4.15, r0 + 1.35, 0x8d949c, 'cans');
        recyclingSkip(g, c0 + 5.7, r0 + 1.35, 0x94673f, 'green');
      },
    },
    {
      area: [c0 + 0.3, r0 + 2.4, c0 + 6, r0 + 5.6], high: 1.4, faded: 0.45,
      draw: (g) => {
        groundShadow(g, c0 + 0.96, r0 + 3.5, 0.62, 0.9, 0.22);
        cardBale(g, c0 + 0.86, r0 + 3.1, 0);
        cardBale(g, c0 + 0.86, r0 + 3.86, 0);
        cardBale(g, c0 + 0.88, r0 + 3.5, 0.45);
        forklift(g, c0 + 2.9, r0 + 3.5);
        for (let i = 0; i < 4; i++) slab(g, { at: [c0 + 5.1 + (i % 2) * 0.03, r0 + 3.4, i * 0.09], size: [0.72, 0.62, 0.075], yaw: (i % 3) * 0.05 }, mix(0xb88a58, 0x9a744a, i / 4));
        for (const [i, color] of [0x3f8f66, 0x3f78b0, 0x8d949c, 0x94673f, 0x33363d].entries()) wheelieBin(g, c0 + 0.5 + i * 0.36, r0 + 5.2, color, i === 4);
      },
    },
    { area: [lane - 0.8, r0 + 2, lane + 0.8, r0 + 7], high: 1.6, faded: 0.45, draw: (g) => { lorry(g, lane, r0 + 4.6); } },
    {
      area: [c0 + 2.1, r0 + 6.1, c0 + 6.4, r1 + 1.2], high: 2.7, faded: 0.35,
      draw: (g) => {
        groundShadow(g, c0 + 4.6, r0 + 7.5, 2.1, 1.7, 0.2);
        cabin(g, c0 + 2.3, r0 + 6.32);
        scaleReadout(g, c0 + 6.5, r0 + 6.6);
      },
    },
    {
      area: [c0 + 0.2, r0 + 6.8, c0 + 2.2, r1 + 1], high: 0.9, faded: null,
      draw: (g) => {
        kennel(g, c0 + 0.78, r0 + 7.9);
        planter(g, c0 + 1.84, r0 + 8.5);
      },
    },
    {
      area: [x0, y0, x1, y1], high: 2.4, faded: null,
      draw: (g) => {
        fence(g, [x1, y0], [x1, y1]);
        fence(g, [x0, y1], [c0 + 2.2, y1]);
        gateway(g, c0 + 6.5, x1, y1);
      },
    },
  ];
}

/** The whole gatehouse lot in one go, for views that don't sort it against anyone. */
export function drawGatehouse(g: G, box: Box): void {
  for (const part of gatehouseParts(box)) part.draw(g);
}
