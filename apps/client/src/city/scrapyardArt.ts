// Gullmoor's big scrap: the breaker's yard with its magnet crane, baler, crushed cars, old bus and beached boat, the
// salvage shop, and the aerial and wind turbines on the shore. Moving parts are drawn for a pose, so the same code serves
// a still yard and a working one.
import type { CityBuilding } from '@byzantine-council/shared/city';
import { P } from '../beach/beachArt.js';
import { rng } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { solidOf } from '../game/solid.js';
import { addModernCar } from './carArt.js';
import { ROUND, TALL, at, drum, fill, groundShadow, mound, rod, slab, toned, tyre, type FaceBrush, type G, type Pt, type V3 } from './scrapShapes.js';

const S = ART_SCALE;
const WRECKS = [0x9c4f42, 0x5c7f96, 0xc2a05a, 0x7f9a7d, 0xb9b3a6, 0x74637f, 0xc47a4a, 0x4f6f80] as const;
const RUST = 0x9a5233;
const STEEL = 0x8b949c;

const wreckPaint = (i: number): number => WRECKS[((i % WRECKS.length) + WRECKS.length) % WRECKS.length] ?? 0x9c4f42;

function hazard({ put }: FaceBrush, g: G, v0: number, v1: number, stripes: number): void {
  for (let i = 0; i < stripes; i++) {
    const [u0, u1, lean] = [i / stripes, (i + 0.5) / stripes, 0.5 / stripes];
    fill(g, 0x2c2a2e, [put(u0, v0), put(u1, v0), put(Math.min(1, u1 + lean), v1), put(Math.min(1, u0 + lean), v1)]);
  }
}

/** A car flattened for the stack, its middle at `p`: squashed windows, dead lamps and creases over the roof. */
function drawFlatCar(g: G, p: V3, yaw: number, color: number, high = 0.27, seed = 1): void {
  const rand = rng(seed * 733 + 11);
  slab(g, { at: p, size: [1.58, 0.74, high], yaw }, color, ({ side, quad, disc, put }) => {
    if (side === 'south' || side === 'north') {
      quad(0, 0, 1, 0.2, 0x2c2a30);
      quad(0.2, 0.54, 0.78, 0.9, 0x27303a);
      quad(0.46, 0.54, 0.49, 0.9, color);
      fill(g, 0xcfe0e4, [put(0.24, 0.86), put(0.34, 0.86), put(0.29, 0.58), put(0.23, 0.58)], 0.35);
      for (const u of [0.17, 0.82]) {
        disc(u, 0.24, 0.095, 0.4, 0x1e1d22);
        disc(u, 0.24, 0.05, 0.22, 0x8d929a);
      }
      const r = 0.3 + rand() * 0.3;
      quad(r, 0.2, r + 0.16, 0.44, RUST, 0.8);
      quad(0, 0.44, 0.03, 0.66, 0xb23a34);
      quad(0.97, 0.44, 1, 0.66, 0xeadbb4);
    } else if (side === 'east' || side === 'west') {
      for (const u of [0.07, 0.75]) quad(u, 0.34, u + 0.18, 0.62, side === 'east' ? 0xeadbb4 : 0xb23a34);
      quad(0.31, 0.3, 0.69, 0.56, 0x2c2a30);
      quad(0.37, 0.06, 0.63, 0.22, 0xe4e0d4);
    } else if (side === 'top') {
      quad(0.6, 0.08, 0.75, 0.92, 0x35424d);
      quad(0.15, 0.12, 0.25, 0.88, 0x35424d);
      fill(g, 0xd6e6ea, [put(0.62, 0.2), put(0.66, 0.2), put(0.73, 0.78), put(0.69, 0.78)], 0.4);
      fill(g, shade(color, 0.04), [put(0.27, 0.1), put(0.45, 0.4), put(0.3, 0.9)]);
      fill(g, lit(color, 0.46), [put(0.45, 0.4), put(0.58, 0.12), put(0.57, 0.86)], 0.8);
      fill(g, shade(color, 0.12), [put(0.78, 0.2), put(0.96, 0.5), put(0.8, 0.84)], 0.7);
      quad(0.82, 0.1, 0.94, 0.24, RUST, 0.7);
      quad(0.3 + rand() * 0.1, 0.64, 0.46, 0.8, RUST, 0.65);
    }
  });
}

// The cars in a stack from the bottom up: where each lies, how it is turned and how flat it is.
function wreckStack(c0: number, r0: number): { readonly p: V3; readonly yaw: number; readonly high: number }[] {
  const rand = rng(c0 * 313 + r0 * 71);
  let z = 0;
  return Array.from({ length: 3 + ((c0 + r0) % 2) }, (_, i) => {
    const high = 0.25 + rand() * 0.07;
    const car = { p: [c0 + 1 + (rand() - 0.5) * 0.1, r0 + 0.5 + (rand() - 0.5) * 0.08, z] as const, yaw: (rand() - 0.5) * 0.16 + (i % 2) * Math.PI, high };
    z += high + 0.01;
    return car;
  });
}

/** How high a stack of flattened cars stands, in tiles. */
export const wrecksTop = (c0: number, r0: number): number => wreckStack(c0, r0).reduce((z, { high }) => z + high + 0.01, 0);

/** A stack of flattened cars lying along two tiles. */
export function drawWrecks(g: G, c0: number, r0: number): void {
  groundShadow(g, c0 + 1.06, r0 + 0.5, 0.94, 0.62, 0.26);
  for (const [i, { p, yaw, high }] of wreckStack(c0, r0).entries()) drawFlatCar(g, p, yaw, wreckPaint(c0 * 3 + i * 5), high, c0 * 7 + i);
}

/** A tile of tyres: three tidy stacks and a few that rolled off. */
export function drawTyres(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  groundShadow(g, x + 0.05, y, 0.54, 0.5, 0.24);
  const stack = (dx: number, dy: number, n: number): void => {
    for (let i = 0; i < n; i++) tyre(g, [x + dx + (i % 2) * 0.02, y + dy - (i % 2) * 0.015, 0.06 + i * 0.125], 0.2);
  };
  stack(-0.26, -0.22, 5);
  stack(0.2, -0.24, 4);
  stack(-0.06, 0.12, 3);
  tyre(g, [x - 0.36, y + 0.24, 0.17], 0.19, 1.2, 0.9);
  tyre(g, [x + 0.32, y + 0.2, 0.05], 0.2);
  tyre(g, [x + 0.1, y + 0.4, 0.16], 0.18, 1.1, 0.6);
}

function bale(g: G, x: number, y: number, z: number, size: number, seed: number): void {
  const rand = rng(seed * 97 + 5);
  slab(g, { at: [x, y, z], size: [size, size * 0.92, size * BALE_HIGH], yaw: (rand() - 0.5) * 0.1 }, 0x6f6a6c, ({ quad, put }) => {
    for (let i = 0; i < 22; i++) {
      const [u, v] = [rand() * 0.86, rand() * 0.82];
      const [w, h] = [0.1 + rand() * 0.24, 0.06 + rand() * 0.2];
      const color = mix(wreckPaint(Math.floor(rand() * 8)), 0x77717a, 0.3 + rand() * 0.4);
      const [u1, v1] = [Math.min(1, u + w), Math.min(1, v + h)];
      fill(g, rand() > 0.5 ? lit(color, 0.12) : shade(color, 0.1), [put(u, v + h * 0.3 * rand()), put(u1, v), put(u1 - w * 0.3 * rand(), v1), put(u + w * 0.3 * rand(), v1 - h * 0.3 * rand())], 0.95);
    }
    for (const u of [0.24, 0.74]) quad(u, 0, u + 0.025, 1, 0x3a373c);
  });
}

// The height a cube of crushed cars stands for its width.
const BALE_HIGH = 0.72;

/** How high a pair of stacked bales stands, in tiles. */
export const BALES_TOP = (0.86 + 0.72) * BALE_HIGH;

/** Cubes of crushed cars waiting for the boat, one on another. */
export function drawBales(g: G, c: number, r: number): void {
  groundShadow(g, c + 0.56, r + 0.5, 0.6, 0.56, 0.24);
  bale(g, c + 0.5, r + 0.5, 0, 0.86, c * 3);
  bale(g, c + 0.47, r + 0.52, 0.86 * BALE_HIGH, 0.72, c * 5 + 1);
}

/** The baler: a hopper of scrap over a green press, with a finished bale sliding out. */
export function drawBaler(g: G, c0: number, r0: number): void {
  const [x, y] = [c0 + 1, r0 + 1];
  const paint = 0x547a5c;
  groundShadow(g, x + 0.08, y, 1.1, 0.96, 0.26);
  slab(g, { at: [x, y, 0], size: [1.86, 1.76, 0.1] }, 0x9d968c);
  slab(g, { at: [x - 0.68, y - 0.1, 0.1], size: [0.36, 1.2, 0.56] }, 0x4d5a66, ({ side, quad, disc }) => {
    if (side === 'south') {
      quad(0.2, 0.3, 0.8, 0.8, 0x33404b);
      disc(0.35, 0.62, 0.09, 0.07, 0xd0443c);
      disc(0.65, 0.62, 0.09, 0.07, 0x6ec28a);
    }
  });
  for (const v of [-0.4, 0, 0.35]) rod(g, [x - 0.5, y + v, 0.58], [x - 0.2, y + v, 0.7], 2.4, 0x2b2a2f);
  slab(g, { at: [x + 0.16, y - 0.08, 0.1], size: [1.3, 1.3, 0.66] }, paint, (face) => {
    if (face.side === 'south') {
      hazard(face, g, 0.02, 0.2, 7);
      face.quad(0.3, 0.2, 0.74, 0.76, 0x1d1c20);
    }
    if (face.side === 'east') {
      face.quad(0.12, 0.3, 0.42, 0.72, shade(paint, 0.2));
      face.quad(0.56, 0.3, 0.86, 0.72, shade(paint, 0.2));
      face.quad(0.12, 0.08, 0.4, 0.2, RUST, 0.7);
    }
  });
  bale(g, x + 0.18, y + 0.68, 0.12, 0.54, 21);
  // The hopper widens upwards, its far walls showing inside.
  const rim = (k: number, z: number): V3[] => [[x + 0.16 - k, y - 0.08 - k, z], [x + 0.16 + k, y - 0.08 - k, z], [x + 0.16 + k, y - 0.08 + k, z], [x + 0.16 - k, y - 0.08 + k, z]];
  const [low, high] = [rim(0.46, 0.78), rim(0.74, 1.34)];
  const wall = (i: number, color: number): void => {
    const j = (i + 1) % 4;
    const pts = [low[i], low[j], high[j], high[i]];
    fill(g, color, pts.flatMap((p) => (p === undefined ? [] : [at(...p)])));
  };
  wall(0, shade(paint, 0.2));
  wall(3, shade(paint, 0.3));
  mound(g, x + 0.16, y - 0.08, 0.62, 0.3, 0x67606a, rng(77), 9, 1.04);
  const rand = rng(31);
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * 0.46;
    slab(g, { at: [x + 0.16 + Math.cos(a) * d, y - 0.08 + Math.sin(a) * d, 1.16 + (0.5 - d) * 0.3], size: [0.2 + rand() * 0.16, 0.1, 0.03], yaw: rand() * 3, pitch: (rand() - 0.5) * 1.2 }, wreckPaint(i));
  }
  wall(1, shade(paint, 0.36));
  wall(2, lit(paint, 0.06));
  for (let i = 0; i < 4; i++) {
    const [a, b] = [high[i], high[(i + 1) % 4]];
    if (a !== undefined && b !== undefined) rod(g, a, b, 2.6, lit(paint, 0.22));
  }
}

/** The crane's crawler tracks and turntable, which stay put while the rest swings. */
export function drawCraneBase(g: G, c0: number, r0: number): void {
  const [x, y] = [c0 + 1, r0 + 1];
  groundShadow(g, x + 0.08, y, 1.06, 0.98, 0.28);
  for (const v of [-0.62, 0.62]) {
    slab(g, { at: [x, y + v, 0], size: [1.78, 0.42, 0.34] }, 0x4a464c, ({ side, quad, disc }) => {
      if (side === 'south') {
        quad(0.03, 0.12, 0.97, 0.88, 0x3a373d);
        for (const u of [0.1, 0.27, 0.44, 0.61, 0.78, 0.92]) {
          disc(u, 0.46, 0.06, 0.28, 0x6b676f);
          disc(u, 0.46, 0.025, 0.12, 0x2b292e);
        }
      }
      if (side === 'top') for (let i = 1; i < 15; i++) quad(i / 15 - 0.014, 0, i / 15 + 0.014, 1, 0x2d2a30);
    });
    if (v < 0) slab(g, { at: [x, y, 0.12], size: [0.9, 1, 0.2] }, 0x5b5660);
  }
  drum(g, x, y, 0.32, 0.36, 0.12, 0x6c6870);
}

/** How the crane stands: the way its boom points and how far the magnet hangs below the tip. */
export interface CranePose {
  readonly yaw: number;
  readonly drop: number;
}

/** The crane's reach from its turntable to the magnet, and the height of the boom's tip, in tiles. */
export const CRANE = { reach: 2.75, tip: 3.2, pivot: 0.44 } as const;

const CRANE_PAINT = 0xd98f2c;

/** The crane's house, cab and counterweight, turned to its pose. */
export function drawCraneHouse(g: G, x: number, y: number, { yaw }: CranePose): void {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const spot = (u: number, v: number, z: number): V3 => [x + u * c - v * s, y + u * s + v * c, z];
  const parts = [
    { u: -0.62, v: 0, z: 0.46, size: [0.24, 0.86, 0.46] as V3, color: 0x4d4a52, cab: false },
    { u: -0.08, v: -0.14, z: 0.44, size: [0.9, 0.56, 0.52] as V3, color: CRANE_PAINT, cab: false },
    { u: 0.2, v: 0.3, z: 0.44, size: [0.5, 0.36, 0.66] as V3, color: lit(CRANE_PAINT, 0.08), cab: true },
  ].map((part) => ({ ...part, at: spot(part.u, part.v, part.z) })).sort((a, b) => a.at[0] + a.at[1] - b.at[0] - b.at[1]);
  for (const { at: p, size, color, cab } of parts) {
    slab(g, { at: p, size, yaw }, color, ({ side, quad, put }) => {
      if (side === 'top' || side === 'under') {
        if (cab) quad(0.1, 0.1, 0.9, 0.9, shade(color, 0.16));
        return;
      }
      if (cab) {
        quad(0.1, 0.3, 0.9, 0.92, 0x33424e);
        quad(0.15, 0.35, 0.85, 0.87, 0x86aebb);
        fill(g, 0xe6f2f2, [put(0.2, 0.82), put(0.42, 0.82), put(0.3, 0.4), put(0.2, 0.4)], 0.5);
      } else if (size[0] > 0.5) {
        for (const v of [0.24, 0.4, 0.56, 0.72]) quad(0.12, v, 0.5, v + 0.07, shade(color, 0.36));
        quad(0.62, 0.1, 0.9, 0.3, RUST, 0.55);
      } else quad(0.1, 0.1, 0.9, 0.2, 0xe2bd4e);
    });
  }
}

/** The crane's lattice boom and hoist cable, from the house out to the tip. */
export function drawCraneBoom(g: G, x: number, y: number, { yaw, drop }: CranePose): void {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const along = (k: number, v: number, lift: number): V3 => {
    const u = CRANE.pivot + (CRANE.reach - CRANE.pivot) * k;
    return [x + u * c - v * s, y + u * s + v * c, 0.8 + (CRANE.tip - 0.8) * k + lift];
  };
  const mast: V3 = [x - 0.36 * c, y - 0.36 * s, 1.72];
  rod(g, [x - 0.1 * c, y - 0.1 * s, 0.94], mast, 3, shade(CRANE_PAINT, 0.2));
  rod(g, [x - 0.62 * c, y - 0.62 * s, 0.92], mast, 2.4, shade(CRANE_PAINT, 0.3));
  for (const v of [-0.1, 0.1]) rod(g, mast, along(0.96, v, 0.04), 1.1, 0x3a373d);
  const width = (k: number): number => 0.13 * (1 - k * 0.6);
  for (const [v, color] of [[-1, shade(CRANE_PAINT, 0.3)], [1, CRANE_PAINT]] as const) {
    for (let i = 0; i < 9; i++) {
      const [k0, k1] = [i / 9, (i + 1) / 9];
      rod(g, along(k0, v * width(k0), i % 2 === 0 ? -0.1 * (1 - k0) : 0.08 * (1 - k0)), along(k1, v * width(k1), i % 2 === 0 ? 0.08 * (1 - k1) : -0.1 * (1 - k1)), 1.2, shade(color, 0.12));
    }
    rod(g, along(0, v * width(0), 0.1), along(1, v * width(1), 0.02), 2.6, color);
    rod(g, along(0, v * width(0), -0.12), along(1, v * width(1), -0.02), 2.6, shade(color, 0.18));
  }
  const tip = along(1, 0, 0);
  drumAt(g, tip, 0.07, 0x4d4a52);
  rod(g, tip, [tip[0], tip[1], tip[2] - drop], 1.5, 0x2b2a2f);
}

const drumAt = (g: G, p: V3, r: number, color: number): void => {
  const q = at(...p);
  g.fillStyle(color, 1);
  g.fillCircle(q.x, q.y, r * ROUND);
  g.fillStyle(lit(color, 0.3), 1);
  g.fillCircle(q.x - 0.6 * S, q.y - 0.6 * S, r * ROUND * 0.5);
};

/** Where the magnet hangs for a pose, in tiles. */
export const craneHook = (x: number, y: number, { yaw, drop }: CranePose): V3 => [x + Math.cos(yaw) * CRANE.reach, y + Math.sin(yaw) * CRANE.reach, CRANE.tip - drop];

/** The car the crane spends its day moving, hanging from a magnet at `hook` or set down where it let go, turned by `yaw`. */
export function drawCraneCar(g: G, hook: V3, yaw: number): void {
  drawFlatCar(g, [hook[0], hook[1], hook[2] - 0.52], yaw, wreckPaint(2), 0.28, 9);
}

/** The crane's magnet at the end of its cable. */
export function drawCraneMagnet(g: G, p: V3): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    rod(g, p, [p[0] + Math.cos(a) * 0.2, p[1] + Math.sin(a) * 0.2, p[2] - 0.16], 1.1, 0x2b2a2f);
  }
  drum(g, p[0], p[1], p[2] - 0.24, 0.28, 0.1, 0x5f6670, 0x7a838d);
  drum(g, p[0], p[1], p[2] - 0.14, 0.12, 0.07, 0xd0443c);
}

/** The old number nine bus, long off its wheels: the yard's tea room, with a stove inside and a board at the door. */
export function drawOldBus(g: G, c0: number, r: number): void {
  const [x, y] = [c0 + 2, r + 0.5];
  const scale = 1.18;
  const foot = at(x, y);
  groundShadow(g, x + 0.06, y + 0.02, 1.86, 0.6, 0.2);
  g.save();
  g.translateCanvas(foot.x, foot.y);
  g.scaleCanvas(scale, scale);
  addModernCar(g, 0, 0x8aa694, false, 'bus');
  g.restore();
  const side = y + 0.43 * scale;
  const panel = (x0: number, x1: number, z0: number, z1: number, color: number, alpha = 1): void => {
    fill(g, color, [at(x0, side, z0), at(x1, side, z0), at(x1, side, z1), at(x0, side, z1)], alpha);
  };
  for (const [a, b, z0, z1] of [[-1.5, -1.16, 0.12, 0.3], [-0.5, -0.26, 0.1, 0.24], [0.62, 1.02, 0.14, 0.34], [1.3, 1.5, 0.1, 0.26]] as const) panel(x + a, x + b, z0, z1, RUST, 0.72);
  for (const [i, a] of [-1.36, -0.84, -0.32].entries()) {
    panel(x + a, x + a + 0.42, 0.46, 0.76, 0x2f3a40);
    panel(x + a + 0.03, x + a + 0.39, 0.48, 0.74, 0xffcf86);
    panel(x + a + 0.03, x + a + 0.15, 0.48, 0.74, i === 1 ? 0xb9604f : 0x6c8fb4);
    panel(x + a + 0.27, x + a + 0.39, 0.48, 0.74, i === 1 ? 0xb9604f : 0x6c8fb4);
  }
  for (const z of [0.5, 0.62]) panel(x + 0.28, x + 0.72, z, z + 0.08, 0xa9794c);
  drum(g, x - 0.9, y - 0.06, 0.86, 0.06, 0.34, 0x4d4a52);
  drum(g, x - 0.9, y - 0.06, 1.2, 0.09, 0.04, 0x3a373d);
  for (let i = 0; i < 9; i++) {
    const [a, b] = [at(x - 1.6 + i * 0.36, side + 0.02, 0.9 - (i % 2) * 0.02), at(x - 1.42 + i * 0.36, side + 0.02, 0.9)];
    fill(g, [0xd45a4a, 0xe2bd4e, 0x5b8fca][i % 3] ?? 0xd45a4a, [a, b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 8 * S }]);
  }
  slab(g, { at: [x + 1.18, y + 0.5, 0], size: [0.4, 0.05, 0.46], roll: -0.22 }, 0x6b4a30, ({ side: face, quad, put }) => {
    if (face !== 'south') return;
    quad(0.08, 0.08, 0.92, 0.92, 0x2b3a35);
    letters(g, 'TEA', (u, v) => put(0.18 + u * 0.64, 0.42 + v * 0.36), 1.3, 0xf3efe4);
    quad(0.24, 0.22, 0.76, 0.28, 0xe2bd4e);
  });
}

const STROKES: Readonly<Record<string, readonly (readonly (readonly [number, number])[])[]>> = {
  A: [[[0, 0], [2, 6], [4, 0]], [[0.8, 2], [3.2, 2]]],
  C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [[[0, 0], [0, 6], [2.6, 6], [4, 4.6], [4, 1.4], [2.6, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2.4, 3]]],
  I: [[[2, 0], [2, 6]]],
  L: [[[0, 6], [0, 0], [3.6, 0]]],
  M: [[[0, 0], [0, 6], [2, 2.6], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  P: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 3.6], [3, 2.6], [0, 2.6]]],
  R: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]],
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
};

/** Paints stencilled capitals on a board: `put` maps 0 to 1 across the words and 0 to 1 up the letters onto it. */
export function letters(g: G, text: string, put: (u: number, v: number) => Pt, width: number, color: number): void {
  const step = 5.5;
  const total = text.length * step - (step - 4);
  g.lineStyle(width * S, color, 1);
  Array.from(text, (ch, i) => {
    for (const stroke of STROKES[ch] ?? []) {
      g.beginPath();
      stroke.forEach(([u, v], k) => {
        const p = put((i * step + u) / total, v / 6);
        if (k === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      });
      g.strokePath();
    }
  });
}

/** An old wooden fishing boat propped up on the shore, half her planks gone. */
export function drawOldBoat(g: G, c0: number, r0: number): void {
  const [x, y] = [c0 + 2, r0 + 1];
  const rand = rng(404);
  const [long, beam, keel] = [1.84, 0.66, 0.34];
  const half = (u: number): number => beam * (u < -0.15 ? 1 - 0.24 * ((-0.15 - u) / 0.85) ** 2 : Math.sqrt(Math.max(0, 1 - ((u + 0.15) / 1.15) ** 2.3)));
  const sheer = (u: number): number => keel + 0.78 + 0.22 * u * u + (u > 0 ? 0.2 * u ** 3 : 0);
  const floor = (u: number): number => keel + (u > 0.66 ? 0.6 * ((u - 0.66) / 0.34) ** 2 : 0);
  // A point on the hull: `u` runs stern to bow, `s` from the keel up to the rail, `side` is 1 for the near side.
  const skin = (u: number, s: number, side = 1): V3 => {
    const a = (s * Math.PI) / 2;
    return [x + u * long, y + side * half(u) * Math.sin(a) ** 0.72, floor(u) + (sheer(u) - floor(u)) * (1 - Math.cos(a)) ** 0.9];
  };
  groundShadow(g, x + 0.1, y, 1.7, 0.94, 0.26);
  for (const u of [-0.7, 0, 0.6]) slab(g, { at: [x + u * long, y, 0], size: [0.2, 0.34, keel + 0.04] }, 0x8f6a45);
  for (const u of [-0.62, 0.28]) rod(g, [x + u * long + 0.1, y - 0.92, 0], skin(u, 0.8, -1), 3.4, 0x7a5a3c);
  const stations = Array.from({ length: 19 }, (_, i) => -1 + (i / 18) * 2);
  const rail = (side: number): Pt[] => stations.map((u) => at(...skin(u, 1, side)));
  const deck = (side: number, k: number, dip: number): Pt[] => stations.map((u) => at(x + u * long, y + side * half(u) * k, sheer(u) - dip));
  // Inside: the far wall with its ribs, then the bottom boards.
  const farRail = rail(-1);
  const farFoot = deck(-1, 0.72, 0.5);
  const nearFoot = deck(1, 0.72, 0.5);
  for (let i = 0; i < stations.length - 1; i++) {
    const quad = (a: readonly Pt[], b: readonly Pt[], color: number): void => {
      const pts = [a[i], a[i + 1], b[i + 1], b[i]];
      fill(g, color, pts.flatMap((p) => (p === undefined ? [] : [p])));
    };
    quad(farRail, farFoot, i % 2 === 0 ? 0x9c744c : 0x8d6742);
    quad(farFoot, nearFoot, i % 2 === 0 ? 0x5f452f : 0x553d2a);
    quad(nearFoot, rail(1), 0x3d2c20);
  }
  for (let i = 1; i < stations.length - 1; i += 2) {
    const [a, b] = [farRail[i], farFoot[i]];
    if (a === undefined || b === undefined) continue;
    g.lineStyle(2.4 * S, 0xc09a68, 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  // The far rail goes on before the wheelhouse, the near one after the planks below it.
  const gunwale = (side: number): void => {
    g.lineStyle(3 * S, side < 0 ? 0x8a6846 : 0xc9a26c, 1);
    g.beginPath();
    rail(side).forEach((p, i) => {
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.strokePath();
  };
  gunwale(-1);
  for (const u of [-0.02, 0.34]) slab(g, { at: [x + u * long, y, sheer(u) - 0.24], size: [0.16, half(u) * 1.7, 0.05] }, 0xb08a5a);
  // The wheelhouse aft, its windows boarded over.
  const [hx, hz] = [x - 0.56 * long, sheer(-0.5) - 0.3];
  slab(g, { at: [hx, y, hz], size: [0.8, 0.7, 0.84] }, 0xd9d5c6, ({ side, quad }) => {
    if (side !== 'south' && side !== 'east') return;
    for (const u of [0.1, 0.55]) {
      quad(u, 0.46, u + 0.35, 0.84, 0x2d3a42);
      quad(u - 0.02, 0.54, u + 0.37, 0.62, 0xa9794c);
      quad(u - 0.02, 0.7, u + 0.37, 0.77, 0xa9794c);
    }
    quad(0.62, 0.02, 0.9, 0.2, RUST, 0.5);
    for (const v of [0.14, 0.28, 0.42]) quad(0, v, 1, v + 0.012, 0xb5b0a2);
  });
  slab(g, { at: [hx, y, hz + 0.84], size: [0.98, 0.86, 0.06] }, 0x4f8a94);
  rod(g, [x + 0.22, y, keel + 0.5], [x + 0.28, y, 3], 3.4, 0x8a6a46);
  rod(g, [x + 0.28, y, 2.96], skin(0.96, 1), 1, 0x4a4036);
  rod(g, [x + 0.28, y, 2.96], [hx, y, hz + 0.9], 1, 0x4a4036);
  // Outside: strakes from the keel up, red below the old waterline, blue above, bare wood where the paint has gone.
  const strakes = 8;
  for (let k = 0; k < strakes; k++) {
    for (let i = 0; i < stations.length - 1; i++) {
      const [u0, u1] = [stations[i] ?? 0, stations[i + 1] ?? 0];
      const [s0, s1] = [0.1 + (k / strakes) * 0.9, 0.1 + ((k + 1) / strakes) * 0.9];
      const pts = [skin(u0, s0), skin(u1, s0), skin(u1, s1), skin(u0, s1)].map((p) => at(...p));
      const gone = (k === 4 && i > 8 && i < 14) || (k === 5 && i > 3 && i < 7) || (k === 2 && i > 5 && i < 9);
      if (gone) {
        fill(g, 0x2a1f19, pts);
        continue;
      }
      const bare = rand() < 0.24;
      const base = bare ? 0xa67c50 : k < 3 ? 0xa14a3c : k === strakes - 1 ? 0xe9e2d0 : 0x4b8794;
      const low = 0.34 * (1 - k / strakes);
      const turn = Math.max(0, u0 - 0.25) * 0.42;
      fill(g, low + turn > 0.08 ? shade(base, low + turn) : lit(base, 0.08), pts);
    }
    const s = 0.1 + (k / strakes) * 0.9;
    g.lineStyle(0.8 * S, 0x2c211c, 0.45);
    g.beginPath();
    stations.forEach((u, i) => {
      const p = at(...skin(u, s));
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.strokePath();
  }
  for (const i of [5, 7, 9, 11, 13]) rod(g, skin(stations[i] ?? 0, 0.3), skin(stations[i] ?? 0, 0.72), 2, 0x8a6544, 0.75);
  gunwale(1);
  for (const u of [-0.5, 0.22, 0.62]) rod(g, [x + u * long - 0.06, y + 0.94, 0], skin(u, 0.74), 3.8, u === 0.22 ? 0xa9794c : 0x8f6a45);
  for (const v of [-0.07, 0.07]) rod(g, [x - 0.2 + v, y + 0.92, 0], [x - 0.2 + v, y + 0.6, 1.16], 2, 0xc9a26c);
  for (let i = 1; i < 7; i++) rod(g, [x - 0.28, y + 0.92 - i * 0.046, i * 0.165], [x - 0.12, y + 0.92 - i * 0.046, i * 0.165], 1.6, 0xc9a26c);
}

/** A brazier between two crates and an upturned bucket, where the yard warms its hands. The fire itself is drawn live. */
export function drawBrazier(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  groundShadow(g, x + 0.04, y, 0.5, 0.46, 0.22);
  slab(g, { at: [x - 0.24, y - 0.24, 0], size: [0.3, 0.26, 0.2], yaw: 0.3 }, 0xb08455, ({ side, quad }) => {
    if (side !== 'top') for (const v of [0.3, 0.64]) quad(0, v, 1, v + 0.06, 0x6f4f32);
  });
  drum(g, x, y, 0, 0.17, 0.46, 0x77513e, 0x2a1d18);
  const front = at(x, y, 0);
  for (const [dx, z, k] of [[-7, 0.14, 2.4], [-1, 0.1, 2.8], [5, 0.14, 2.2], [-4, 0.28, 2.2], [3, 0.28, 2.4]] as const) {
    g.fillStyle(0xffab4a, 1);
    g.fillEllipse(front.x + dx * S, front.y + (6 - Math.abs(dx) * 0.4) * S - z * TALL * S, k * S, k * 1.2 * S);
  }
  slab(g, { at: [x + 0.28, y + 0.2, 0], size: [0.28, 0.24, 0.18], yaw: -0.4 }, 0x9c7248, ({ side, quad }) => {
    if (side !== 'top') quad(0, 0.46, 1, 0.54, 0x64472d);
  });
  drum(g, x - 0.26, y + 0.28, 0, 0.1, 0.17, 0x5b8fca, 0x86aed6);
  const mug = at(x + 0.28, y + 0.2, 0.18);
  g.fillStyle(0xf3efe4, 1);
  g.fillRect(mug.x - 2 * S, mug.y - 4.6 * S, 4 * S, 4.6 * S);
  g.lineStyle(1 * S, 0xf3efe4, 1);
  g.strokeCircle(mug.x + 2.6 * S, mug.y - 2.4 * S, 1.3 * S);
}

/** Where the aerial's warning lamp sits, in tiles. */
export const AERIAL_LAMP = 6.16;

/** The Mint's first aerial: a rusting red and white lattice mast with its dishes, stayed to the rocks. */
export function drawAerial(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  const [sections, top] = [10, 5.5];
  const wide = (z: number): number => 0.25 - 0.18 * (z / top);
  groundShadow(g, x + 0.06, y, 0.5, 0.42, 0.24);
  for (const stay of [[x + 1.9, y - 0.72, 0.14], [x - 0.78, y + 1.9, 0.14]] as const) rod(g, [x, y, top * 0.8], stay, 0.8, 0x4a4650, 0.8);
  slab(g, { at: [x, y, 0], size: [0.74, 0.74, 0.12] }, 0xa8a196, ({ side, quad }) => {
    if (side === 'top') quad(0.1, 0.1, 0.32, 0.2, 0x7b8a58, 0.7);
  });
  const leg = (sx: number, sy: number, z: number): V3 => [x + sx * wide(z), y + sy * wide(z), z + 0.12];
  const band = (i: number): number => (i % 2 === 0 ? 0xb8473b : 0xe8e1d3);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    for (let i = 0; i < sections; i++) {
      const [z0, z1] = [(i / sections) * top, ((i + 1) / sections) * top];
      const back = sx + sy < 0;
      const color = back ? shade(band(i), 0.4) : sx > 0 && sy < 0 ? shade(band(i), 0.24) : band(i);
      const [tx, ty] = sx * sy < 0 ? [-sx, sy] : [sx, -sy];
      rod(g, leg(sx, sy, z0), leg(tx, ty, z1), 1.1, shade(color, 0.12));
      rod(g, leg(sx, sy, z1), leg(tx, ty, z1), 1, shade(color, 0.16));
      rod(g, leg(sx, sy, z0), leg(sx, sy, z1), 2.2, color);
    }
  }
  rod(g, [x, y, top + 0.1], [x, y, 6.06], 1.8, 0x6b6770);
  // Two dishes, a comb aerial and a horn that has not spoken for years.
  for (const [z, k, dx, dy] of [[3.7, 0.3, -0.16, 0.2], [2.5, 0.2, 0.2, 0.18]] as const) {
    const p = at(x + dx, y + dy, z);
    g.fillStyle(0x77737c, 1);
    g.fillEllipse(p.x + 2 * S, p.y - 1 * S, k * ROUND * 1.5, k * ROUND * 1.9);
    g.fillStyle(0xded9cd, 1);
    g.fillEllipse(p.x, p.y, k * ROUND * 1.42, k * ROUND * 1.84);
    g.fillStyle(0xb9b3a8, 1);
    g.fillEllipse(p.x + 1.4 * S, p.y + 1 * S, k * ROUND * 1.05, k * ROUND * 1.4);
    g.lineStyle(1.2 * S, 0x4a4650, 1);
    g.lineBetween(p.x, p.y, p.x - 6 * S, p.y + 4 * S);
    g.fillStyle(0xb8473b, 1);
    g.fillCircle(p.x - 6 * S, p.y + 4 * S, 1.7 * S);
  }
  const boom = (k: number): V3 => [x - 0.5 + k * 0.94, y + 0.3 - k * 0.5, 4.6];
  rod(g, boom(0), boom(1), 1.6, 0x8b878f);
  for (let i = 0; i < 7; i++) {
    const [px, py, pz] = boom(i / 6);
    const h = 0.28 - i * 0.02;
    rod(g, [px, py, pz - h], [px, py, pz + h], 1.1, 0xb9b5bd);
  }
  slab(g, { at: [x + 0.2, y + 0.26, 0.12], size: [0.26, 0.18, 0.5] }, 0x7d8a82, ({ side, quad }) => {
    if (side === 'south') {
      quad(0.12, 0.1, 0.88, 0.9, 0x6b7870);
      quad(0.3, 0.6, 0.7, 0.8, 0xe2bd4e);
      quad(0.74, 0.4, 0.82, 0.52, 0x2c2a30);
    }
  });
}

/** Turbines: how tall, how long the blades, which way they face and how fast they turn (turns a second). */
export const TURBINE = { height: 7, blade: 2.5, yaw: 1.15, speed: 0.11 } as const;

// The hub's place, out in front of the tower's head.
const turbineHub = (c: number, r: number): V3 => [c + 0.5 + Math.cos(TURBINE.yaw) * 0.46, r + 0.5 + Math.sin(TURBINE.yaw) * 0.46, TURBINE.height + 0.14];

/** A wind turbine's tower and nacelle; the rotor turns on its own. */
export function drawTurbineTower(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  groundShadow(g, x + 0.1, y, 0.46, 0.4, 0.22);
  drum(g, x, y, 0, 0.34, 0.07, 0xa8a196);
  const steps = 8;
  const ring = (k: number, i: number): Pt => {
    const p = at(x, y, 0.07 + (TURBINE.height - 0.07) * k);
    const rad = (0.16 - 0.08 * k) * ROUND;
    const a = Math.PI - (i / steps) * Math.PI;
    return { x: p.x + Math.cos(a) * rad, y: p.y + (Math.sin(a) * rad) / 2 };
  };
  const solid = solidOf(g);
  if (solid !== null) solid.drum(x, y, 0.07 * TALL, (TURBINE.height - 0.07) * TALL, 0.16, 0.08, 0xe9ebe9, null);
  else for (let i = 0; i < steps; i++) {
    const a = Math.PI - ((i + 0.5) / steps) * Math.PI;
    const [cs, sn] = [Math.cos(a) * Math.SQRT1_2, Math.sin(a) * Math.SQRT1_2];
    fill(g, toned(0xe9ebe9, [cs + sn, sn - cs, 0]), [ring(0, i), ring(0, i + 1), ring(1, i + 1), ring(1, i)]);
  }
  for (const k of [0.34, 0.67]) {
    g.lineStyle(1 * S, 0xa9adb3, 0.8);
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = ring(k, i);
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.strokePath();
  }
  // The door bends round the tower's south side.
  for (const way of [-0.28, 0, 0.28]) {
    const edge = (turn: number, z: number): Pt => at(x + Math.sin(way + turn) * 0.164, y + Math.cos(way + turn) * 0.164, z);
    fill(g, 0x59636d, [edge(-0.14, 0.09), edge(0.14, 0.09), edge(0.14, way > 0 ? 0.41 : 0.46), edge(-0.14, way < 0 ? 0.41 : 0.46)]);
  }
  slab(g, { at: [x - Math.cos(TURBINE.yaw) * 0.1, y - Math.sin(TURBINE.yaw) * 0.1, TURBINE.height], size: [0.82, 0.28, 0.28], yaw: TURBINE.yaw }, 0xeef0ee, ({ side, quad }) => {
    if (side !== 'top') quad(0.1, 0.12, 0.9, 0.22, 0x5b8fca);
  });
}

/** A wind turbine's hub and three blades, turned to `turn` radians. */
export function drawTurbineRotor(g: G, c: number, r: number, turn: number): void {
  const hub = turbineHub(c, r);
  const across: V3 = [-Math.sin(TURBINE.yaw), Math.cos(TURBINE.yaw), 0];
  const point = (a: number, reach: number, off: number): Pt => {
    const u = Math.cos(a) * reach - Math.sin(a) * off;
    const v = Math.sin(a) * reach + Math.cos(a) * off;
    return at(hub[0] + across[0] * u, hub[1] + across[1] * u, hub[2] + v);
  };
  for (let i = 0; i < 3; i++) {
    const a = turn + (i / 3) * Math.PI * 2;
    const L = TURBINE.blade;
    const lead = [point(a, 0.08, 0.04), point(a, L * 0.2, 0.15), point(a, L * 0.62, 0.08), point(a, L, 0.02)];
    const trail = [point(a, 0.08, -0.04), point(a, L * 0.2, -0.05), point(a, L * 0.62, -0.03), point(a, L, -0.01)];
    const spine = [point(a, 0.08, 0), point(a, L * 0.2, 0.03), point(a, L * 0.62, 0.015), point(a, L, 0.005)];
    for (let k = 0; k < 3; k++) {
      const strip = (p: readonly Pt[], q: readonly Pt[], color: number): void => {
        fill(g, color, [p[k], p[k + 1], q[k + 1], q[k]].flatMap((v) => (v === undefined ? [] : [v])));
      };
      strip(lead, spine, 0xf7f6f1);
      strip(spine, trail, 0xc9cbd3);
    }
    fill(g, 0xd0564a, [point(a, L * 0.86, 0.04), point(a, L * 0.94, 0.03), point(a, L * 0.94, -0.015), point(a, L * 0.86, -0.02)]);
  }
  const p = at(...hub);
  g.fillStyle(0xb9bdc4, 1);
  g.fillCircle(p.x + 0.8 * S, p.y + 0.8 * S, 6 * S);
  g.fillStyle(0xf3f3ef, 1);
  g.fillCircle(p.x, p.y, 5.4 * S);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(p.x - 1.4 * S, p.y - 1.6 * S, 2 * S);
}

const SHEETS = [0xa4664a, 0x7897a0, 0xb99462, 0x83917c, 0xc6b89e, 0x9a5b45, 0x6f8894, 0xb5a284] as const;

/** The salvage shop: a shed of mismatched tin sheets, hubcaps nailed over the windows and robes hung up for sale. */
export function drawSalvageShed(g: G, b: CityBuilding, x0: number, y0: number, x1: number, y1: number): void {
  const high = b.height;
  const south = (a: number, e: number, z0: number, z1: number, color: number, alpha = 1, out = 0.01): void => {
    fill(g, color, [P(a, y1 + out, z0), P(e, y1 + out, z0), P(e, y1 + out, z1), P(a, y1 + out, z1)], alpha);
  };
  const east = (a: number, e: number, z0: number, z1: number, color: number, alpha = 1, out = 0.01): void => {
    fill(g, color, [P(x1 + out, e, z0), P(x1 + out, a, z0), P(x1 + out, a, z1), P(x1 + out, e, z1)], alpha);
  };
  const bar = (a: Pt, e: Pt, width: number, color: number, alpha = 1): void => {
    g.lineStyle(width * S, color, alpha);
    g.lineBetween(a.x, a.y, e.x, e.y);
  };
  const sheets = (from: number, to: number, count: number, seed: number, face: typeof south, dark: number): void => {
    const step = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const tin = SHEETS[(i * 5 + seed) % SHEETS.length] ?? 0xa4664a;
      const [a, e] = [from + i * step, from + (i + 1) * step];
      face(a, e, 4, high, dark > 0 ? shade(tin, dark) : lit(tin, 0.05));
      for (let k = 1; k < 5; k++) face(a + (step * k) / 5 - 0.008, a + (step * k) / 5 + 0.008, 4, high, shade(tin, dark + 0.18), 0.7, 0.012);
      face(a, e, 4, 9 + ((i * 7 + seed) % 5) * 2, shade(RUST, dark), 0.75, 0.014);
    }
  };
  fill(g, shade(0x9d968c, 0.4), [P(x1 + 0.06, y1 + 0.06, 0), P(x1 + 0.06, y0, 0), P(x1 + 0.06, y0, 6), P(x1 + 0.06, y1 + 0.06, 6)]);
  fill(g, 0x9d968c, [P(x0, y1 + 0.06, 0), P(x1 + 0.06, y1 + 0.06, 0), P(x1 + 0.06, y1 + 0.06, 6), P(x0, y1 + 0.06, 6)]);
  sheets(x0, x1, 9, 1, south, 0);
  sheets(y0, y1, 6, 4, east, 0.36);
  // Two wide windows lit from inside: odds and ends on shelves to the left, second-hand robes on a rail to the right.
  const mid = (b.box.c0 + b.box.c1 + 1) / 2;
  for (const [a, e] of [[x0 + 0.22, mid - 0.52], [mid + 0.52, x1 - 0.22]] as const) {
    south(a - 0.06, e + 0.06, 10, 45, 0x5b3f2b, 1, 0.02);
    south(a, e, 13, 42, 0xffcf86, 1, 0.03);
    south(a, e, 13, 24, 0xe8a862, 0.6, 0.032);
  }
  for (const z of [22, 32]) south(x0 + 0.22, mid - 0.52, z, z + 1.4, 0x6b4a30, 1, 0.04);
  for (const [i, u] of [0.34, 0.52, 0.72, 0.9, 1.06].entries()) {
    const z = i % 2 === 0 ? 23.4 : 33.4;
    south(x0 + u, x0 + u + 0.1, z, z + 4 + (i % 3) * 2, [0x4b8794, 0xb9604f, 0x4d4a52, 0x7f9a7d, 0xc2a05a][i] ?? 0x4b8794, 1, 0.045);
  }
  bar(P(mid + 0.56, y1 + 0.045, 39), P(x1 - 0.26, y1 + 0.045, 39), 1.2, 0x4a4036);
  for (const [i, color] of [0x7a5fd0, 0x3f9f86, 0xd0644c, 0x4f86c6].entries()) {
    const u = mid + 0.72 + i * 0.25;
    fill(g, color, [P(u - 0.1, y1 + 0.05, 17), P(u + 0.1, y1 + 0.05, 17), P(u + 0.07, y1 + 0.05, 32), P(u, y1 + 0.05, 38), P(u - 0.07, y1 + 0.05, 32)]);
    fill(g, shade(color, 0.3), [P(u, y1 + 0.052, 17), P(u + 0.1, y1 + 0.052, 17), P(u + 0.07, y1 + 0.052, 32), P(u, y1 + 0.052, 38)]);
  }
  for (let i = 0; i < 10; i++) {
    const p = P(x0 + 0.24 + i * 0.38, y1 + 0.03, 51);
    for (const [k, color] of [[4.8, 0x5f666f], [4.2, 0xc9cfd6], [2.6, 0x98a1ab], [1.1, 0xe9edf0]] as const) {
      g.fillStyle(color, 1);
      g.fillEllipse(p.x, p.y, k * 1.75 * S, k * 2 * S);
    }
  }
  south(x0 + 0.08, x1 - 0.08, 59, 78, 0x4c2a3d, 1, 0.02);
  south(x0 + 0.08, x1 - 0.08, 59, 60.4, 0x9a6a4a, 1, 0.025);
  // Round the side: wheels on pegs, a small high window and a ladder.
  east(y0 + 0.4, y0 + 1.1, 40, 58, 0x4a3a30, 1, 0.02);
  east(y0 + 0.46, y0 + 1.04, 43, 55, 0xe8b06a, 1, 0.03);
  for (const [v, z] of [[1.62, 44], [2.12, 44], [2.6, 44], [1.86, 24]] as const) {
    const p = P(x1 + 0.03, y0 + v, z);
    for (const [k, color] of [[8, 0x24222a], [5, 0x6b6770], [2.4, 0x2c2a30]] as const) {
      g.fillStyle(color, 1);
      g.fillEllipse(p.x, p.y, k * 1.75 * S, k * 2 * S);
    }
  }
  // A shallow tin roof along the shed, patched, with two skylights and a string of bulbs under the eaves.
  const [cy, rise, over] = [(y0 + y1) / 2, 24, 0.16];
  const tin = 0x7c6a62;
  fill(g, shade(tin, 0.24), [P(x0 - over, y0 - over, high), P(x1 + over, y0 - over, high), P(x1 + over, cy, high + rise), P(x0 - over, cy, high + rise)]);
  fill(g, shade(SHEETS[2], 0.34), [P(x1, y0, high), P(x1, y1, high), P(x1, cy, high + rise)]);
  const slope = (u: number, v: number): Pt => P(x0 - over + (x1 - x0 + 2 * over) * u, cy + (y1 + over - cy) * v, high + rise * (1 - v));
  fill(g, lit(tin, 0.16), [slope(0, 1), slope(1, 1), slope(1, 0), slope(0, 0)]);
  for (const [u0, u1, v0, v1, color] of [[0, 0.22, 0.1, 0.96, 0xa4664a], [0.46, 0.6, 0, 0.6, 0x7897a0], [0.8, 1, 0.3, 1, 0xb58a66]] as const) fill(g, lit(color, 0.12), [slope(u0, v1), slope(u1, v1), slope(u1, v0), slope(u0, v0)], 0.9);
  for (let i = 1; i < 34; i++) bar(slope(i / 34, 0), slope(i / 34, 1), 0.8, 0x3a2f30, 0.28);
  for (const u of [0.28, 0.66]) {
    fill(g, 0x47565f, [slope(u - 0.01, 0.8), slope(u + 0.11, 0.8), slope(u + 0.11, 0.24), slope(u - 0.01, 0.24)]);
    fill(g, 0xb8d4d8, [slope(u, 0.76), slope(u + 0.1, 0.76), slope(u + 0.1, 0.28), slope(u, 0.28)]);
    fill(g, 0xf2fbfa, [slope(u + 0.01, 0.7), slope(u + 0.04, 0.7), slope(u + 0.07, 0.32), slope(u + 0.04, 0.32)], 0.6);
  }
  bar(slope(0, 0), slope(1, 0), 2.6, lit(tin, 0.4));
  bar(slope(0, 1), slope(1, 1), 2.2, shade(tin, 0.3));
  for (let i = 0; i <= 12; i++) {
    const p = slope(i / 12, 1);
    g.fillStyle(0xffd98c, 0.24);
    g.fillCircle(p.x, p.y + 5 * S, 4.2 * S);
    g.fillStyle(0xfff0c4, 1);
    g.fillCircle(p.x, p.y + 5 * S, 1.6 * S);
  }
  // A tin gull for a weathervane, nose to the sea wind.
  const peak = P(x0 + 0.5, cy, high + rise);
  bar(peak, { x: peak.x, y: peak.y - 22 * S }, 1.6, 0x3a373d);
  g.fillStyle(0xf3efe4, 1);
  g.fillTriangle(peak.x - 11 * S, peak.y - 23 * S, peak.x + 8 * S, peak.y - 26 * S, peak.x + 6 * S, peak.y - 20 * S);
  g.fillTriangle(peak.x - 2 * S, peak.y - 23 * S, peak.x + 5 * S, peak.y - 24 * S, peak.x + 8 * S, peak.y - 35 * S);
  g.fillStyle(0xe2a33a, 1);
  g.fillTriangle(peak.x - 11 * S, peak.y - 23.6 * S, peak.x - 10 * S, peak.y - 21.6 * S, peak.x - 16 * S, peak.y - 22 * S);
  drum(g, x1 - 0.7, cy + 0.3, (high + rise * 0.8) / TALL, 0.08, 0.42, STEEL);
}
