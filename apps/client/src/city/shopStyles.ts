// The shops of Saltmarket and the docks: a street floor of glass with the trade's goods behind it, and above the name
// board a building of its own kind.
import type { ShopTrade } from '@byzantine-council/shared/city';
import type { Glimpse } from '../game/solid.js';
import { lit, mix, shade } from '../game/palette.js';
import {
  FINISH, ROUND, Wall, aerial, airUnit, awning, band, brackets, chimney, cornice, dice, dormer, downpipe, gableRoof, grown, hipRoof, inRound, isFront, mansard, mass, parapet, parasol, pergola, planter, quoins, railing, round, sheet, skylight, stairHut,
  tuft, vent, wallsOf, waterTank, windowAt, windowRow, type Coat, type G, type Rect, type WindowLook,
} from './facadeKit.js';
import { turretWindows } from './homeStyles.js';

/** Everything a shop's style needs to know about the building it draws. */
export interface ShopJob {
  readonly g: G;
  readonly r: Rect;
  readonly seed: number;
  readonly nth: number;
  readonly high: number;
  readonly trade: ShopTrade;
  /** The room seen through its windows. */
  readonly glimpse: Glimpse;
  readonly door: () => void;
  readonly doorAt: number;
  readonly doorHalf: number;
}

type Style = (job: ShopJob) => void;

const of = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;
const coat = (color: number, made: Coat['made']): Coat => ({ color, made });
const CREAM = 0xfaf1df;

// What a shop shows in its window and paints on its side walls: its trade's goods, or the electronics store's gadgets.
type Wares = ShopTrade | 'electronics';

/** A trade's own colour, for its woodwork and its awning. */
export const SHOP_TRIM: Readonly<Record<ShopTrade, number>> = { tailor: 0x814459, barber: 0x3f5f92, hats: 0x4e7659, surf: 0x2f8a94, cafe: 0xaa5f46 };

// Heights in art pixels: the sill and head of the shop windows, the awning, and the name board, which hangs from 57 to 81.
const GLASS = { sill: 10, head: 44 } as const;
const AWNING = { top: 57, low: 46, out: 0.46 } as const;
const BOARD = { low: 57, top: 82 } as const;
// The floor of the rooms over the shop.
const UPSTAIRS = 84;

// The street floor: pilasters, a stall riser under wide glass, goods on show, and glass down the sides.
function shopFloor(job: ShopJob, c: Coat): void {
  const { g, r, seed, trade, glimpse, doorAt, doorHalf } = job;
  const wood = SHOP_TRIM[trade];
  const dark = shade(wood, 0.28);
  const wares: Wares = glimpse === 'electronics' ? 'electronics' : trade;
  for (const w of wallsOf(g, r, c)) {
    if (isFront(w)) {
      w.quad(w.a + 0.1, w.b - 0.1, 0, BOARD.low, dark, 0.004);
      for (const [a, b] of [[w.a + 0.16, doorAt - doorHalf - 0.12], [doorAt + doorHalf + 0.12, w.b - 0.16]] as const) {
        if (b - a < 0.24) continue;
        w.box(a - 0.03, b + 0.03, 1, GLASS.sill - 1.5, 0.05, wood);
        for (let i = 0, n = Math.max(1, Math.round((b - a) / 0.5)); i < n; i++) w.quad(a + ((i + 0.12) * (b - a)) / n, a + ((i + 0.88) * (b - a)) / n, 3, GLASS.sill - 3.5, shade(wood, 0.2), w.round ? 0.055 : 0.02);
        shopWindow(w, a, b, seed, trade, glimpse);
        display(w, a, b, wares, seed);
      }
      for (const u of [w.a + 0.05, w.b - 0.05, doorAt - doorHalf - 0.07, doorAt + doorHalf + 0.07]) w.box(u - 0.045, u + 0.045, 0, AWNING.low + 3, 0.06, lit(wood, 0.12));
      continue;
    }
    const n = Math.max(1, Math.round((w.long - 0.4) / 1.3));
    for (let i = 0; i < n; i++) {
      const [a, b] = [w.a + 0.2 + (i * (w.long - 0.4)) / n + 0.08, w.a + 0.2 + ((i + 1) * (w.long - 0.4)) / n - 0.08];
      if ((i + seed) % 3 === 2 && n > 1) {
        mural(w, a, b, wares, SHOP_TRIM[trade]);
        continue;
      }
      shopWindow(w, a, b, seed + i, trade, glimpse);
      display(w, a, b, wares, seed + i + 3);
      awning(w, a - 0.04, b + 0.04, 53, 46, 0.26, SHOP_TRIM[trade], CREAM, true, 0.17);
    }
    w.box(w.a, w.b, BOARD.low - 1.6, BOARD.low + 0.6, 0.035, mix(c.color, CREAM, 0.5));
  }
}

// A wide pane in a frame of its own with slim bars, the shop's own room behind it.
function shopWindow(w: Wall, a: number, b: number, seed: number, trade: ShopTrade, glimpse: Glimpse): void {
  const wood = SHOP_TRIM[trade];
  const { sill, head } = GLASS;
  if (w.round) w.quad(a, b, sill, head, 0xf0d8a8, 0.006, { made: 'shop', left: a - 2.6, floor: 0, cell: Math.floor(dice(seed, a, 5) * 24) * 8, lit: true, glimpse });
  else {
    w.quad(a, b, sill, head, mix(wood, 0xeec895, 0.74), 0.01);
    w.poly([[a, head - 14], [b, head - 8], [b, head - 3], [a, head - 9]], 0xfff8e4, 0.012, undefined, 0.35);
  }
  const n = Math.max(1, Math.round((b - a) / 0.62));
  for (let i = 1; i < n; i++) w.quad(a + (i * (b - a)) / n - 0.011, a + (i * (b - a)) / n + 0.011, sill, head, wood, 0.034);
  w.quad(a, b, head - 8, head - 7, wood, 0.034);
  for (const u of [a - 0.03, b]) w.box(u, u + 0.03, sill, head, 0.045, wood, { hidden: ['top', 'under'] });
  w.box(a - 0.03, b + 0.03, head, head + 2, 0.045, wood);
  w.box(a - 0.05, b + 0.05, sill - 1.5, sill, 0.09, lit(wood, 0.2));
}

// What the trade puts in its window, standing just behind the glass.
function display(w: Wall, a: number, b: number, trade: Wares, seed: number): void {
  const floor = GLASS.sill;
  const every = trade === 'surf' ? 0.2 : trade === 'barber' ? 0.34 : trade === 'tailor' ? 0.36 : trade === 'hats' ? 0.31 : trade === 'electronics' ? 0.26 : 0.22;
  const n = Math.max(1, Math.floor((b - a - 0.08) / (w.round ? every : every * 1.5)));
  const ring = (u: number, z: number, rx: number, rz: number): (readonly [number, number])[] => Array.from({ length: 9 }, (_, i) => [u + Math.cos((i / 9) * Math.PI * 2) * rx, z + Math.sin((i / 9) * Math.PI * 2) * rz] as const);
  for (let i = 0; i < n; i++) {
    const u = a + 0.04 + ((i + 0.5) * (b - a - 0.08)) / n;
    const color = of([0xd9685a, 0x4f8fa8, 0xe8c06a, 0x7a9a5c, 0x9a6a9a, 0xf2ead8], i + seed);
    const at = 0.018;
    if (trade === 'electronics') {
      // A tablet, a phone or a hardware wallet on a little stand, its screen lit.
      const kind = (i + seed) % 3;
      const [high, wide] = kind === 0 ? [13, 0.07] : kind === 1 ? [10, 0.042] : [6, 0.04];
      const [z0, z1] = [floor + 4.6, floor + 1.4 + high];
      w.quad(u - 0.01, u + 0.01, floor, floor + 3, 0x6a6e74, at);
      w.quad(u - wide, u + wide, floor + 3, floor + 3 + high, 0x1e2228, at + 0.002);
      w.quad(u - wide + 0.016, u + wide - 0.016, z0, z1, kind === 2 ? 0xf7931a : of([0x5fd3ff, 0x8fe07a], i), at + 0.004, FINISH.glow);
      if (kind !== 2) w.quad(u - wide + 0.016, u + wide - 0.016, z1 - 2, z1, 0xf4f8fa, at + 0.006, FINISH.glow);
    } else if (trade === 'tailor') {
      // A robe on a stand.
      w.quad(u - 0.008, u + 0.008, floor, floor + 8, 0x4a3428, at);
      w.poly([[u - 0.1, floor + 5], [u + 0.1, floor + 5], [u + 0.055, floor + 23], [u, floor + 26], [u - 0.055, floor + 23]], color, at);
      w.poly([[u, floor + 5], [u + 0.1, floor + 5], [u + 0.055, floor + 23], [u, floor + 26]], shade(color, 0.22), at + 0.002);
      w.quad(u - 0.045, u + 0.045, floor + 13, floor + 14.4, 0xe8b84a, at + 0.004);
    } else if (trade === 'hats') {
      const high = 4 + ((i * 2 + seed) % 3) * 6;
      w.quad(u - 0.007, u + 0.007, floor, floor + high, 0x6a4a34, at);
      w.quad(u - 0.125, u + 0.125, floor + high, floor + high + 1.3, color, at + 0.002);
      w.poly([[u - 0.075, floor + high + 1.3], [u + 0.075, floor + high + 1.3], [u + 0.062, floor + high + 6.4], [u - 0.062, floor + high + 6.4]], lit(color, 0.08), at + 0.004);
      w.quad(u - 0.074, u + 0.074, floor + high + 1.6, floor + high + 2.9, shade(color, 0.45), at + 0.006);
    } else if (trade === 'surf') {
      const long = 25 + (i % 3) * 3;
      const shape = [[0, 0], [0.04, 0.1], [0.058, 0.45], [0.04, 0.84], [0, 1], [-0.04, 0.84], [-0.058, 0.45], [-0.04, 0.1]] as const;
      w.poly(shape.map(([x, z]) => [u + x, floor + z * long] as const), color, at);
      w.poly(shape.map(([x, z]) => [u + x * 0.45, floor + 2 + z * (long - 4)] as const), CREAM, at + 0.002);
    } else if (trade === 'cafe') {
      // Cakes on stands.
      w.quad(u - 0.008, u + 0.008, floor, floor + 4, 0xd8d0c4, at);
      w.quad(u - 0.085, u + 0.085, floor + 4, floor + 5, 0xf4eee2, at + 0.002);
      w.poly([[u - 0.065, floor + 5], [u + 0.065, floor + 5], [u + 0.06, floor + 10], [u - 0.06, floor + 10]], of([0xc98a56, 0xf0d0a0, 0x8a5238], i + seed), at + 0.002);
      w.poly([[u - 0.066, floor + 8.6], [u + 0.066, floor + 8.6], [u + 0.06, floor + 10.8], [u - 0.06, floor + 10.8]], of([0xf8e8d0, 0xf2a0b0, 0xfff4e0], i), at + 0.004);
      w.poly(ring(u, floor + 11.6, 0.018, 0.9), 0xc8343a, at + 0.006);
    } else {
      // Bottles on a shelf, and the pole by the door.
      for (let k = 0; k < 3; k++) {
        const x = u - 0.08 + k * 0.08;
        w.quad(x - 0.02, x + 0.02, floor, floor + 6 + (k % 2) * 2, of([0x4f8fa8, 0xd9a440, 0xb84a4a, 0x6a9a70], k + i + seed), at);
        w.quad(x - 0.008, x + 0.008, floor + 6 + (k % 2) * 2, floor + 8.4 + (k % 2) * 2, 0x3a3440, at);
      }
    }
  }
  if (trade === 'barber' && isFront(w)) {
    const u = a - 0.055;
    if (Math.abs(u - w.a) < 0.3) return;
    for (let i = 0; i < 6; i++) w.box(u - 0.03, u + 0.03, 20 + i * 3, 23 + i * 3, 0.14, of([0xf6f2ea, 0xc8343a, 0xf6f2ea, 0x2f5aa8], i), { from: 0.07 });
    w.box(u - 0.04, u + 0.04, 18, 20, 0.15, 0xd9b45a, { from: 0.06 });
    w.box(u - 0.04, u + 0.04, 38, 40, 0.15, 0xd9b45a, { from: 0.06 });
  }
}

// The trade's sign painted large on a side wall.
function mural(w: Wall, a: number, b: number, trade: Wares, wood: number): void {
  const mid = (a + b) / 2;
  const half = Math.min(0.46, (b - a) / 2);
  const ring = (k: number, n = 18): (readonly [number, number])[] => Array.from({ length: n }, (_, i) => [mid + Math.cos((i / n) * Math.PI * 2) * k, 27 + Math.sin((i / n) * Math.PI * 2) * k * ROUND] as const);
  w.poly(ring(half), wood, 0.01);
  w.poly(ring(half * 0.9), CREAM, 0.012);
  const dark = shade(wood, 0.2);
  const q = (u0: number, u1: number, z0: number, z1: number, c = dark): void => { w.quad(mid + u0 * half, mid + u1 * half, 27 + z0 * half * ROUND, 27 + z1 * half * ROUND, c, 0.014); };
  if (trade === 'electronics') {
    // A phone with a chart on its screen.
    q(-0.26, 0.26, -0.6, 0.6);
    q(-0.2, 0.2, -0.44, 0.48, 0x5fd3ff);
    q(-0.05, 0.05, -0.55, -0.5, CREAM);
    for (const [u, top] of [[-0.12, -0.1], [-0.02, 0.06], [0.08, 0.26]] as const) q(u - 0.035, u + 0.035, -0.3, top);
  } else if (trade === 'cafe') {
    q(-0.4, 0.26, -0.36, 0.2);
    w.poly([[0.26, 0.1], [0.5, 0.08], [0.5, -0.2], [0.26, -0.26]].map(([u = 0, z = 0]) => [mid + u * half, 27 + z * half * ROUND] as const), dark, 0.014);
    w.poly([[0.28, 0], [0.4, 0], [0.4, -0.12], [0.28, -0.16]].map(([u = 0, z = 0]) => [mid + u * half, 27 + z * half * ROUND] as const), CREAM, 0.016);
    for (const u of [-0.24, -0.04, 0.16]) q(u - 0.03, u + 0.03, 0.3, 0.56);
    q(-0.52, 0.4, -0.46, -0.39);
  } else if (trade === 'surf') for (let i = 0; i < 3; i++) w.poly([[-0.7, -0.4 + i * 0.3], [-0.35, -0.18 + i * 0.3], [0, -0.4 + i * 0.3], [0.35, -0.18 + i * 0.3], [0.7, -0.4 + i * 0.3], [0.7, -0.28 + i * 0.3], [0.35, -0.06 + i * 0.3], [0, -0.28 + i * 0.3], [-0.35, -0.06 + i * 0.3], [-0.7, -0.28 + i * 0.3]].map(([u = 0, z = 0]) => [mid + u * half, 27 + z * half * ROUND] as const), i === 1 ? lit(wood, 0.3) : dark, 0.014);
  else if (trade === 'hats') {
    q(-0.6, 0.6, -0.3, -0.18);
    q(-0.34, 0.34, -0.18, 0.36);
    q(-0.34, 0.34, -0.14, 0, 0xd9a440);
  } else if (trade === 'barber') for (const s of [-1, 1]) {
    w.poly([[s * 0.1, -0.1], [s * 0.02, -0.02], [-s * 0.36, 0.62], [-s * 0.26, 0.62]].map(([u = 0, z = 0]) => [mid + u * half, 27 + z * half * ROUND] as const), dark, 0.014);
    const eye = (k: number): (readonly [number, number])[] => Array.from({ length: 10 }, (_, i) => [mid + (s * 0.22 + Math.cos((i / 10) * Math.PI * 2) * k) * half, 27 + (-0.28 + Math.sin((i / 10) * Math.PI * 2) * k) * half * ROUND] as const);
    w.poly(eye(0.17), dark, 0.014);
    w.poly(eye(0.09), CREAM, 0.016);
  } else {
    q(-0.06, 0.06, -0.6, 0.6);
    q(-0.2, 0.2, 0.36, 0.5);
    q(-0.2, 0.2, -0.5, -0.36);
    for (let i = 0; i < 4; i++) q(-0.16, 0.16, -0.28 + i * 0.15, -0.2 + i * 0.15, 0xc8484a);
  }
}

// The canvas over the shop window, hung after the door so that it is in front of it.
function shopAwning({ g, r, trade, doorAt, doorHalf, seed }: ShopJob, c: Coat): void {
  const wood = SHOP_TRIM[trade];
  for (const w of wallsOf(g, r, c)) {
    if (!isFront(w)) continue;
    awning(w, w.a + 0.1, w.b - 0.1, AWNING.top, AWNING.low, AWNING.out, wood, CREAM);
    if (!w.round) continue;
    // Something to look at on the pavement, close to the wall.
    const side = doorAt - w.a > w.b - doorAt ? w.a + 0.42 : w.b - 0.42;
    if (Math.abs(side - doorAt) < doorHalf + 0.4) continue;
    if (trade === 'cafe') {
      w.box(side - 0.13, side + 0.13, 14, 15.5, 0.4, 0xe8dcc4, { from: 0.14 });
      w.box(side - 0.015, side + 0.015, 0, 14, 0.285, 0x4a4048, { from: 0.255 });
      for (const s of [-1, 1]) {
        w.box(side + s * 0.26 - 0.06, side + s * 0.26 + 0.06, 8, 9.4, 0.34, wood, { from: 0.2 });
        for (const d of [0.21, 0.31]) w.quad(side + s * 0.26 - 0.05, side + s * 0.26 + 0.05, 0, 8, shade(wood, 0.3), d);
      }
    } else {
      w.box(side - 0.1, side + 0.1, 0, 8, 0.3, 0xa8603e, { from: 0.1, top: 0x4a3628 });
      for (let i = 0; i < 5; i++) w.tuft(side - 0.07 + (i % 3) * 0.07, 11 + (i % 2) * 5 + dice(seed, i) * 3, 0.2, 0.075, mix(0x4f7d4f, 0x86ab5e, dice(seed, i, 2)));
    }
  }
}

const bodyOf = (job: ShopJob, c: Coat, top: number): void => {
  mass(job.g, job.r, 0, top, c, undefined, ['top']);
  shopFloor(job, c);
  job.door();
};

/** One storey behind a tall shaped front, with a garden up on the roof. */
const crest: Style = (job) => {
  const { g, r, seed, nth, trade } = job;
  const c = coat(of([0xf0c8a0, 0xa8d4c8, 0xf0dca0], nth), 'stucco');
  const trim = 0xfbf3e2;
  const top = BOARD.top + 6;
  bodyOf(job, c, top);
  for (const w of wallsOf(g, r, c)) {
    if (!isFront(w)) {
      windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 0.8, wide: 0.36, sill: 64, head: 80, look: { kind: 'grid', trim, cloth: 'none', head: 'lintel' }, seed, floor: 48 });
      continue;
    }
    const [mid, half] = [w.mid, w.long / 2];
    const line = ([[1, 0], [1, 9], [0.66, 9], [0.6, 15], [0.42, 15], [0.34, 24], [0.14, 28], [0, 29]] as const);
    const edge = [...line.map(([u, z]) => [mid + u * half, top + z] as const), ...line.slice(0, -1).reverse().map(([u, z]) => [mid - u * half, top + z] as const)];
    if (w.side === 'north' || !w.round) w.poly(edge, c.color, 0, { made: 'stucco' });
    else w.poly(edge, c.color, 0, { made: 'stucco' });
    if (w.round) w.poly(edge, shade(c.color, 0.22), -0.12, { made: 'stucco' });
    for (let i = 0; i < edge.length - 1; i++) {
      const [p, q] = [edge[i], edge[i + 1]];
      if (p === undefined || q === undefined) continue;
      sheet(g, lit(trim, 0.1), [w.spot(p[0], p[1], 0.05), w.spot(q[0], q[1], 0.05), w.spot(q[0], q[1], -0.12), w.spot(p[0], p[1], -0.12)]);
      if (Math.abs(p[0] - q[0]) > 0.02) w.poly([[p[0], p[1] - 2.4], [q[0], q[1] - 2.4], [q[0], q[1]], [p[0], p[1]]], trim, 0.05);
    }
    const ring = (k: number): (readonly [number, number])[] => Array.from({ length: 16 }, (_, i) => [mid + Math.cos((i / 16) * Math.PI * 2) * k, top + 12 + Math.sin((i / 16) * Math.PI * 2) * k * ROUND] as const);
    w.poly(ring(0.22), trim, 0.02);
    w.poly(ring(0.18), SHOP_TRIM[trade], 0.024);
    w.poly(ring(0.12), 0xffd98a, 0.028, { made: 'glow' });
    w.box(w.a, w.b, top - 1, top + 1, 0.05, trim);
  }
  const inside = { ...grown(r, -0.12) };
  sheet(g, 0xc9b79c, [[r.x0, r.y0, top], [r.x1, r.y0, top], [r.x1, r.y1 - 0.12, top], [r.x0, r.y1 - 0.12, top]]);
  if (r.x1 - r.x0 > 2.4 && r.y1 - r.y0 > 2.4) {
    planter(g, { x0: inside.x0 + 0.1, x1: inside.x1 - 0.1, y0: inside.y0 + 0.1, y1: inside.y0 + 0.42 }, top, seed);
    pergola(g, { x0: inside.x0 + 0.3, x1: inside.x0 + 1.5, y0: inside.y0 + 0.8, y1: inside.y0 + 1.8 }, top, 0x8f6448);
    parasol(g, inside.x1 - 0.8, inside.y0 + 1.4, top, SHOP_TRIM[trade]);
    skylight(g, { x0: inside.x1 - 1.3, x1: inside.x1 - 0.4, y0: inside.y1 - 1, y1: inside.y1 - 0.5 }, top);
  } else vent(g, r.x0 + 0.5, r.y0 + 0.5, top);
  const side = new Wall(g, r, 'east', c);
  side.box(side.a, side.b, top - 1.6, top + 2, 0.04, trim);
  if (inRound(g)) new Wall(g, r, 'west', c).box(side.a, side.b, top - 1.6, top + 2, 0.04, trim);
  shopAwning(job, c);
};

/** A boarded floor over the shop and a steep gable to the street. */
const gabled: Style = (job) => {
  const { g, r, seed, nth } = job;
  const c = coat(of([0x7fb0b8, 0xe6d8b0, 0xd99a88], nth), 'boards');
  const trim = 0xfdf7ea;
  const roof = coat(of([0x5f5a66, 0x8a4f44, 0x4f6670], nth), 'slates');
  const top = UPSTAIRS + 37;
  bodyOf(job, c, top);
  const look: WindowLook = { kind: 'sash', trim, head: 'ledge', shutters: of([0x3f5f6a, 0x5f7a50, 0x46506a], nth), flowers: 0.5 };
  for (const w of wallsOf(g, r, c)) {
    windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 0.95, wide: 0.3, sill: UPSTAIRS + 9, head: UPSTAIRS + 26, look, seed, floor: UPSTAIRS });
    if (!isFront(w)) windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 1.2, wide: 0.5, sill: 64, head: 76, look: { kind: 'grid', trim, cloth: 'none' }, seed: seed + 1, floor: 48 });
    for (const u of [w.a, w.b - 0.07]) w.box(u, u + 0.07, BOARD.low, top, 0.022, trim, { hidden: ['top'] });
    w.box(w.a, w.b, UPSTAIRS - 1.4, UPSTAIRS + 0.8, 0.05, trim);
    downpipe(w, isFront(w) ? w.b - 0.12 : w.a + 0.14, top, 0x4a4f57, isFront(w) ? UPSTAIRS : 0);
  }
  const wide = r.x1 - r.x0;
  const deep = r.y1 - r.y0;
  const front = wide <= deep + 0.5;
  const rise = Math.min(52, ((front ? wide : deep) / 2) * ROUND * 0.82);
  gableRoof(g, r, top, rise, front ? 'y' : 'x', roof, c, 0.17, trim);
  for (const w of wallsOf(g, r, c)) {
    if (isFront(w) === front) {
      windowAt(w, w.mid, 0.36, top + 7, top + 25, { kind: 'grid', trim, head: 'arch', cloth: 'none' }, seed, top);
      if (isFront(w)) {
        w.box(w.mid - 0.03, w.mid + 0.03, top + rise * 0.7, top + rise * 0.7 + 3, 0.4, 0x5a4438);
        w.quad(w.mid - 0.005, w.mid + 0.005, top + rise * 0.7 - 14, top + rise * 0.7, 0x2e2a2c, 0.36);
      }
    } else for (const k of w.long > 3 ? [0.28, 0.72] : [0.5]) dormer(w, w.a + w.long * k, top + 7, -0.26, 0.7, { kind: 'grid', trim }, roof, seed, 0.32, 17);
  }
  chimney(g, r.x1 - 0.5, r.y0 + 0.6, top + 10, top + rise + 10, coat(0xa05a48, 'brick'), 2, 0.26);
};

/** Pale stone with tall windows, and rooms up in a steep slate roof. */
const atelier: Style = (job) => {
  const { g, r, seed, nth } = job;
  const c = coat(of([0xe6d6b8, 0xd9c4bc, 0xd0d0c0], nth), 'ashlar');
  const trim = 0xfaf3e2;
  const roof = coat(of([0x5b6878, 0x6b7f78], nth), 'slates');
  const top = UPSTAIRS + 33;
  bodyOf(job, c, top);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(2, Math.round((w.long - 0.2) / 0.85));
    for (let i = 0; i < n; i++) {
      const u = w.a + 0.1 + ((i + 0.5) * (w.long - 0.2)) / n;
      windowAt(w, u, 0.32, UPSTAIRS + 4, UPSTAIRS + 27, { kind: 'cross', trim, head: 'keystone', cloths: [0xf7eeda, 0xb85a5a, 0x7f9a7a] }, seed, UPSTAIRS);
      w.box(u - 0.23, u + 0.23, UPSTAIRS + 1.4, UPSTAIRS + 3, 0.13, trim);
      for (let k = 0, bars = w.round ? 7 : 4; k <= bars; k++) w.quad(u - 0.2 + (k * 0.4) / bars - 0.006, u - 0.2 + (k * 0.4) / bars + 0.006, UPSTAIRS + 3, UPSTAIRS + 11, 0x2f333d, 0.12);
      w.box(u - 0.22, u + 0.22, UPSTAIRS + 11, UPSTAIRS + 12, 0.13, 0x2f333d, { from: 0.11 });
      if (!isFront(w)) windowAt(w, u, 0.26, 64, 76, { kind: 'plain', trim, cloth: 'none' }, seed + 2, 48);
    }
    quoins(w, UPSTAIRS, top - 5, trim, 5.4);
  }
  cornice(g, r, top, trim);
  const small = Math.min(r.x1 - r.x0, r.y1 - r.y0) < 2.4;
  const cap = mansard(g, r, top, 30, roof, small ? 0.26 : 0.38);
  for (const w of wallsOf(g, r, c)) windowRowOfDormers(w, top, roof, trim, seed);
  chimney(g, cap.top.x1 - 0.3, cap.top.y0 + 0.3, cap.z, cap.z + 18, coat(shade(c.color, 0.1), 'brick'), 3, 0.34);
  if (!small) {
    skylight(g, { x0: cap.top.x0 + 0.4, x1: cap.top.x0 + 1.4, y0: cap.top.y0 + 0.5, y1: cap.top.y0 + 1.1 }, cap.z);
    aerial(g, cap.top.x0 + 0.3, cap.top.y0 + 0.3, cap.z, 26);
  }
  shopAwning(job, c);
};

function windowRowOfDormers(w: Wall, z: number, roof: Coat, trim: number, seed: number): void {
  const n = Math.max(1, Math.round((w.long - 0.5) / 1));
  for (let i = 0; i < n; i++) dormer(w, w.a + 0.25 + ((i + 0.5) * (w.long - 0.5)) / n, z + 4, -0.05, 0.36, { kind: 'cross', trim }, roof, seed + i, 0.27, 16);
}

/** Cream render in bold steps round a tall fin, striped with light after dark. */
const palace: Style = (job) => {
  if (job.nth === 1) {
    vaulted(job);
    return;
  }
  const { g, r, seed, nth, trade } = job;
  const c = coat(of([0xf6e2c4, 0xf2b8a8, 0xbfd8e0], nth), 'stucco');
  const wood = SHOP_TRIM[trade];
  const top = UPSTAIRS + 30;
  const trim = 0xfffaf0;
  bodyOf(job, c, top);
  const look: WindowLook = { kind: 'grid', trim, cloth: 'blind', cloths: [0xf7efdc, wood] };
  for (const w of wallsOf(g, r, c)) {
    if (isFront(w)) {
      for (const [a, b] of [[w.a + 0.3, w.mid - 0.42], [w.mid + 0.42, w.b - 0.15]] as const) if (b - a > 0.4) windowRow(w, { a, b, every: 0.66, wide: 0.54, sill: UPSTAIRS + 7, head: UPSTAIRS + 24, look, seed, floor: UPSTAIRS });
    } else {
      windowRow(w, { a: w.a + 0.15, b: w.b - 0.15, every: 0.75, wide: 0.6, sill: UPSTAIRS + 7, head: UPSTAIRS + 24, look, seed, floor: UPSTAIRS });
      windowRow(w, { a: w.a + 0.15, b: w.b - 0.15, every: 1.5, wide: 0.6, sill: 64, head: 76, look, seed: seed + 4, floor: 48 });
    }
    for (const z of [UPSTAIRS + 1, UPSTAIRS + 26]) {
      w.box(w.a - 0.02, w.b + 0.02, z, z + 1.6, 0.05, wood);
      w.box(w.a - 0.02, w.b + 0.02, z + 2.2, z + 3, 0.03, trim);
    }
  }
  parapet(g, r, top, 5, c, trim, 0xc9bca6);
  // The fin, from the name board up past the roof in steps.
  const mid = (r.x0 + r.x1) / 2;
  const fin = (half: number, z1: number, out: number, color: number): void => {
    for (const w of wallsOf(g, r, c)) {
      if (!isFront(w)) continue;
      const [p, q] = [w.spot(mid - half, 0, -0.3)[1], w.spot(mid - half, 0, out)[1]];
      mass(g, { x0: mid - half, x1: mid + half, y0: Math.min(p, q), y1: Math.max(p, q) }, BOARD.top + 1, z1, { color, made: 'paint' }, undefined, ['under']);
    }
  };
  fin(0.34, top + 16, 0.05, c.color);
  fin(0.23, top + 28, 0.1, trim);
  fin(0.1, top + 38, 0.16, wood);
  for (const w of wallsOf(g, r, c)) if (isFront(w)) for (const s of [-1, 1]) w.box(mid + s * 0.165 - 0.016, mid + s * 0.165 + 0.016, BOARD.top + 5, top + 25, 0.125, { color: 0xffd98a, made: 'glow' }, { from: 0.1 });
  const back: Rect = { x0: r.x0 + 0.3, x1: r.x1 - 0.3, y0: r.y0 + 0.5, y1: r.y0 + 1.3 };
  if (r.x1 - r.x0 > 2.4 && r.y1 - r.y0 > 2.4) {
    stairHut(g, { ...back, x1: back.x0 + 0.8 }, top, c, trim);
    airUnit(g, back.x1 - 0.6, back.y0 + 0.1, top);
    for (const x of [r.x0 + 0.5, r.x1 - 0.5]) tuft(g, [x, r.y1 - 0.5, top + 9], 0.14, 0x5f8f5a);
  }
  shopAwning(job, c);
};

/** A brick store with arched windows two floors high, a hoist and a tank. */
const store: Style = (job) => {
  if (job.nth === 1) {
    teaHouse(job);
    return;
  }
  const { g, r, seed, nth } = job;
  const c = coat(of([0xa85a46, 0xc08a5c, 0x8a5450], nth), 'brick');
  const stone = 0xe6d8bd;
  const top = UPSTAIRS + 40;
  bodyOf(job, c, top);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(2, Math.round((w.long - 0.2) / 0.95));
    const step = (w.long - 0.2) / n;
    for (let i = 0; i < n; i++) {
      const u = w.a + 0.1 + (i + 0.5) * step;
      windowAt(w, u, Math.min(0.56, step * 0.64), UPSTAIRS + 6, UPSTAIRS + 33, { kind: 'grid', trim: 0x34424a, head: 'arch', cloth: 'none', lamps: 0.5 }, seed, UPSTAIRS);
      if (!isFront(w)) windowAt(w, u, 0.34, 63, 76, { kind: 'grid', trim: 0x34424a, cloth: 'none' }, seed + 1, 46);
    }
    for (let i = 0; i <= n; i++) {
      const u = Math.max(w.a + 0.06, Math.min(w.b - 0.06, w.a + 0.1 + i * step));
      w.box(u - 0.06, u + 0.06, UPSTAIRS + 2, top - 6, 0.05, c);
    }
    w.box(w.a, w.b, UPSTAIRS - 0.6, UPSTAIRS + 2, 0.06, stone);
    brackets(w, top - 7, top - 2, 0.08, 0.2, c.color);
  }
  band(g, r, top - 2, top + 1, 0.1, stone);
  parapet(g, r, top + 1, 6, c, stone, 0x8c8078);
  const small = Math.min(r.x1 - r.x0, r.y1 - r.y0) < 2.4;
  waterTank(g, r.x0 + (small ? 0.5 : 0.8), r.y0 + (small ? 0.5 : 0.8), top + 1, 0x9a6a48);
  if (!small) {
    // A glasshouse for the herbs.
    const hot: Rect = { x0: r.x1 - 1.9, x1: r.x1 - 0.4, y0: r.y0 + 0.5, y1: r.y0 + 1.5 };
    planter(g, { x0: hot.x0 + 0.1, x1: hot.x1 - 0.1, y0: hot.y0 + 0.2, y1: hot.y0 + 0.5 }, top + 1, seed);
    glasshouse(g, hot, top + 1);
    for (let i = 0; i < 3; i++) planter(g, { x0: r.x0 + 0.4 + i * 1.1, x1: r.x0 + 1.2 + i * 1.1, y0: r.y1 - 0.75, y1: r.y1 - 0.45 }, top + 1, seed + i);
  }
  shopAwning(job, c);
};

function glasshouse(g: G, r: Rect, z: number): void {
  const [cy, up] = [(r.y0 + r.y1) / 2, z + 16];
  const glass = 0xa9d0cc;
  const pane = { made: 'glass' } as const;
  sheet(g, glass, [[r.x0, r.y0, up], [r.x1, r.y0, up], [r.x1, cy, up + 10], [r.x0, cy, up + 10]], pane, 0.5);
  sheet(g, glass, [[r.x1, r.y0, z], [r.x1, r.y1, z], [r.x1, r.y1, up], [r.x1, cy, up + 10], [r.x1, r.y0, up]], pane, 0.4);
  sheet(g, glass, [[r.x0, r.y1, z], [r.x1, r.y1, z], [r.x1, r.y1, up], [r.x0, r.y1, up]], pane, 0.4);
  sheet(g, lit(glass, 0.2), [[r.x0, r.y1, up], [r.x1, r.y1, up], [r.x1, cy, up + 10], [r.x0, cy, up + 10]], pane, 0.5);
  for (let i = 0; i <= 4; i++) {
    const x = r.x0 + (i * (r.x1 - r.x0)) / 4;
    sheet(g, 0xf4f4ee, [[x - 0.012, r.y1 + 0.004, z], [x + 0.012, r.y1 + 0.004, z], [x + 0.012, r.y1 + 0.004, up], [x - 0.012, r.y1 + 0.004, up]]);
    sheet(g, 0xf4f4ee, [[x - 0.012, r.y1, up + 0.3], [x + 0.012, r.y1, up + 0.3], [x + 0.012, cy, up + 10.3], [x - 0.012, cy, up + 10.3]]);
  }
}

// ---------- What stands where a kind of shop would come round again ----------

// A tea house: a jade upper floor behind a gallery, under two wide tiled roofs on brackets.
const teaHouse: Style = (job) => {
  const { g, r, seed, trade } = job;
  const c = coat(0xe9dcc0, 'stucco');
  const timber = 0x7a3f34;
  const jade = coat(0x4f8272, 'tiles');
  const z = UPSTAIRS;
  bodyOf(job, c, z);
  const room = grown(r, -0.42);
  mass(g, grown(r, 0.08), z - 2, z + 1, coat(timber, 'planks'), 0xb98f66);
  const top = z + 31;
  mass(g, room, z + 1, top, coat(0xd9b98a, 'planks'), undefined, ['top']);
  for (const w of wallsOf(g, room, c)) {
    windowRow(w, { a: w.a + 0.06, b: w.b - 0.06, every: 0.5, wide: 0.42, sill: z + 3, head: z + 26, look: { kind: 'grid', trim: timber, head: 'none', lamps: 0.7, cloths: [0xf7ecd0, 0xc9584a] }, seed, floor: z });
    w.box(w.a, w.b, z + 27, z + 29.5, 0.03, timber);
  }
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(3, Math.round(w.long / 0.95));
    for (let i = 0; i <= n; i++) {
      const u = Math.min(w.b - 0.05, Math.max(w.a + 0.05, w.a + (i * w.long) / n));
      w.box(u - 0.04, u + 0.04, z + 1, top - 2, -0.02, timber, { from: -0.1 });
      for (const s of [-1, 1]) if (u + s * 0.2 > w.a && u + s * 0.2 < w.b) w.poly([[u, top - 2], [u + s * 0.2, top - 2], [u, top - 9]], timber, -0.05);
      if (i < n) w.tuft(u + w.long / n / 2, top - 9, 0.02, 0.085, i % 2 === 0 ? 0xe85a44 : 0xffc46a, FINISH.glow);
    }
    railing(w, w.a + 0.02, w.b - 0.02, z + 1, -0.03, 'timber', timber, false, 10);
    if (!isFront(w)) windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 1.1, wide: 0.5, sill: 64, head: 76, look: { kind: 'grid', trim: timber, cloth: 'none' }, seed: seed + 1, floor: 48 });
  }
  hipRoof(g, r, top - 1, 15, jade, 0.34, timber);
  // A second, smaller roof rides over a strip of windows.
  const attic = grown(r, -0.78);
  mass(g, attic, top + 4, top + 25, coat(0xd9b98a, 'planks'), undefined, ['top']);
  for (const w of wallsOf(g, attic, c)) windowRow(w, { a: w.a + 0.04, b: w.b - 0.04, every: 0.36, wide: 0.28, sill: top + 15, head: top + 23, look: { kind: 'plain', trim: timber, head: 'none', cloth: 'none', lamps: 0.8 }, seed: seed + 6, floor: top });
  hipRoof(g, attic, top + 25, 20, jade, 0.32, timber);
  const mid = (r.y0 + r.y1) / 2;
  for (const x of [(r.x0 + r.x1) / 2 - 0.12, (r.x0 + r.x1) / 2 + 0.12]) tuft(g, [x, mid, top + 47], 0.07, 0xd9a440);
  for (const [x, y] of [[r.x0 - 0.28, r.y1 + 0.28], [r.x1 + 0.28, r.y1 + 0.28], [r.x1 + 0.28, r.y0 - 0.28]] as const) {
    sheet(g, 0x4a3a34, [[x - 0.006, y, top - 10], [x + 0.006, y, top - 10], [x + 0.006, y, top - 1], [x - 0.006, y, top - 1]]);
    tuft(g, [x, y, top - 13], 0.07, SHOP_TRIM[trade], FINISH.glow);
  }
  shopAwning(job, c);
};

// A corner house in ochre with a round turret, its slate cone the tallest thing in the lane.
const turreted: Style = (job) => {
  const { g, r, seed } = job;
  const c = coat(0xd9a24e, 'stucco');
  const stone = 0xf6ead0;
  const roof = coat(0x545b6e, 'slates');
  const top = UPSTAIRS + 34;
  bodyOf(job, c, top);
  const look: WindowLook = { kind: 'cross', trim: stone, head: 'gable', flowers: 0.7, cloths: [0xf7eeda, 0x9a4a5a] };
  const wide = 0.74;
  const [cx, cy] = [r.x1 - 0.5, r.y1 - 0.5];
  for (const w of wallsOf(g, r, c)) {
    windowRow(w, { a: w.a + 0.15, b: w.b - (w.side === 'south' || w.side === 'east' ? 1.2 : 0.15), every: 0.9, wide: 0.34, sill: UPSTAIRS + 8, head: UPSTAIRS + 26, look, seed, floor: UPSTAIRS });
    if (!isFront(w)) windowRow(w, { a: w.a + 0.2, b: w.b - 0.4, every: 1.1, wide: 0.44, sill: 64, head: 76, look: { kind: 'grid', trim: stone, cloth: 'none' }, seed: seed + 1, floor: 48 });
    w.box(w.a, w.b, UPSTAIRS - 1, UPSTAIRS + 1.4, 0.05, stone);
    quoins(w, UPSTAIRS + 2, top - 5, stone, 5.4);
  }
  cornice(g, r, top, stone, 1.1);
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const rise = Math.min(w, d) * 0.5 * ROUND * 0.62;
  chimney(g, r.x0 + 0.6, r.y0 + 0.7, top + 6, top + rise + 16, coat(0x9a5a48, 'brick'), 3, 0.34);
  hipRoof(g, r, top, rise, roof, 0.14, stone);
  dormer(new Wall(g, r, 'south', c), r.x0 + w * 0.36, top + 5, -0.2, 0.7, { kind: 'cross', trim: stone }, roof, seed, 0.36, 18);
  dormer(new Wall(g, r, 'east', c), r.y0 + d * 0.36, top + 5, -0.2, 0.7, { kind: 'cross', trim: stone }, roof, seed + 1, 0.36, 18);
  if (inRound(g)) for (const side of ['north', 'west'] as const) dormer(new Wall(g, r, side, c), side === 'north' ? r.x0 + w * 0.5 : r.y0 + d * 0.5, top + 5, -0.2, 0.7, { kind: 'cross', trim: stone }, roof, seed + 2, 0.36, 18);
  // The turret grows out of the corner on a stepped corbel over the name board.
  for (const [z, k] of [[UPSTAIRS - 1, 0.6], [UPSTAIRS + 2, 0.68]] as const) round(g, cx, cy, z, 3, wide * k, wide * (k + 0.1), stone);
  const peak = top + 26;
  round(g, cx, cy, UPSTAIRS + 5, peak - UPSTAIRS - 5, wide, wide, lit(c.color, 0.05));
  for (const z of [UPSTAIRS + 5, top - 3, peak - 2]) round(g, cx, cy, z, 2.6, wide + 0.035, wide + 0.035, stone);
  turretWindows(g, cx, cy, wide, UPSTAIRS + 11, 17, stone, seed, 10);
  turretWindows(g, cx, cy, wide, top + 4, 15, stone, seed + 2, 10);
  round(g, cx, cy, peak, 52, wide + 0.12, 0, roof.color);
  round(g, cx, cy, peak + 50, 10, 0.03, 0.01, 0xd9a440);
  shopAwning(job, c);
};

// A tiled hall under a barrel roof, its round end all coloured glass.
const vaulted: Style = (job) => {
  const { g, r, seed, trade } = job;
  const c = coat(0x4f8b94, 'tiles');
  const cream = 0xfaf0dc;
  const iron = 0x36454a;
  const wood = SHOP_TRIM[trade];
  const top = UPSTAIRS + 12;
  bodyOf(job, c, top);
  const [mid, half, rise] = [(r.x0 + r.x1) / 2, (r.x1 - r.x0) / 2, 46];
  for (const w of wallsOf(g, r, c)) {
    w.box(w.a - 0.02, w.b + 0.02, UPSTAIRS - 1, UPSTAIRS + 1, 0.05, cream);
    if (!isFront(w)) {
      windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 0.95, wide: 0.66, sill: 64, head: 90, look: { kind: 'grid', trim: cream, cloth: 'none', head: 'arch' }, seed, floor: 48 });
      for (let i = 0, n = Math.round(w.long / 0.25); i < n; i++) w.quad(w.a + ((i + 0.2) * w.long) / n, w.a + ((i + 0.8) * w.long) / n, 58.5, 61.5, i % 2 === 0 ? 0xe8b84a : cream, 0.01, { made: 'tiles' });
    }
    w.box(w.a - 0.03, w.b + 0.03, top - 3, top, 0.09, cream);
  }
  const arc = (k: number, n = 16): (readonly [number, number])[] => Array.from({ length: n + 1 }, (_, i) => [mid - Math.cos((i / n) * Math.PI) * half * k, top + Math.sin((i / n) * Math.PI) * rise * k] as const);
  // The roof is laid in ribbed strips from one eave over to the other.
  const outer = arc(1.03);
  for (const [i, p] of outer.entries()) {
    const q = outer[i + 1];
    if (q === undefined) continue;
    const over = Math.sin(((i + 0.5) / 16) * Math.PI);
    const skylit = i === 6 || i === 9;
    const tone = i < 8 ? lit(0x8fa3a6, 0.04 + over * 0.1) : shade(0x8fa3a6, 0.26 * (1 - over));
    sheet(g, skylit ? 0xa9d0d4 : tone, [[p[0], r.y0 - 0.08, p[1]], [p[0], r.y1 + 0.08, p[1]], [q[0], r.y1 + 0.08, q[1]], [q[0], r.y0 - 0.08, q[1]]], skylit ? FINISH.glass : { made: 'seams' });
  }
  for (const w of wallsOf(g, r, c)) {
    if (!isFront(w)) continue;
    w.poly(arc(1), c.color, 0, { made: 'tiles' });
    // A fan of glass, each leaf its own colour, round a rising sun.
    const n = 9;
    for (let i = 0; i < n; i++) {
      const at = (k: number, t: number): readonly [number, number] => [mid - Math.cos(t * Math.PI) * half * k, top + 3 + Math.sin(t * Math.PI) * rise * k];
      const [a, b] = [(i + 0.08) / n, (i + 0.92) / n];
      const color = of([0xf0b04a, 0xd9605a, 0x7fb8a0, 0x5f8fb8, 0xf6d88a], i + seed);
      w.poly([at(0.36, a), at(0.36, b), at(0.84, b), at(0.84, (a + b) / 2), at(0.84, a)], color, 0.014, dice(seed, i) < 0.55 ? FINISH.glow : FINISH.glass);
    }
    w.poly([...arc(0.3, 10)].map(([u, z]) => [u, z + 3] as const), 0xffd98a, 0.016, FINISH.glow);
    for (const k of [0.33, 0.86]) for (const [i, p] of arc(k + 0.03).entries()) {
      const [q, a, b] = [arc(k + 0.03)[i + 1], arc(k)[i], arc(k)[i + 1]];
      if (q !== undefined && a !== undefined && b !== undefined) w.poly([[p[0], p[1] + 3], [q[0], q[1] + 3], [b[0], b[1] + 3], [a[0], a[1] + 3]], iron, 0.03);
    }
    for (const [i, p] of arc(1.06).entries()) {
      const [q, a, b] = [arc(1.06)[i + 1], arc(0.96)[i], arc(0.96)[i + 1]];
      if (q !== undefined && a !== undefined && b !== undefined) w.poly([p, q, b, a], cream, 0.1);
    }
    for (const u of [w.a + 0.1, w.b - 0.1]) {
      w.box(u - 0.12, u + 0.12, UPSTAIRS + 1, top + 14, 0.12, cream);
      w.box(u - 0.09, u + 0.09, top + 14, top + 20, 0.09, wood);
    }
  }
  for (const k of [0.3, 0.7]) round(g, mid, r.y0 + (r.y1 - r.y0) * k, top + rise, 9, 0.13, 0.18, iron);
  shopAwning(job, c);
};

/** The ways shops are built, by name. */
export const SHOP_STYLES = { crest, gabled: (job: ShopJob): void => {
  if (job.nth === 2) {
    turreted(job);
    return;
  }
  gabled(job);
  shopAwning(job, coat(0xffffff, 'paint'));
}, atelier, palace, store } as const;

export type ShopStyle = keyof typeof SHOP_STYLES;
