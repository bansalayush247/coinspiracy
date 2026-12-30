// What the fishermen's co-op and the boatyard leave standing about: nets drying on racks, lobster pots, boxes of fish on
// ice, upturned dinghies, yachts laid up under covers, buoys waiting for paint, an old anchor and the forklift.
import type { DockGear, DockGearKind } from '@byzantine-council/shared/city';
import { rng } from '../game/groundPaint.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { outOf, solidOf, type Material } from '../game/solid.js';
import { at, drum, fill, groundShadow, mound, rod, slab, toned, tyre, type G, type Pt, type V3 } from './scrapShapes.js';
import { letters } from './strokeFont.js';

const IRON = 0x3f434b;
const ROPE = 0xc9ab76;

interface GearLook {
  /** How high it stands, in tiles. */
  readonly high: number;
  /** How faint it turns in front of someone; null for what hides nobody. */
  readonly faded: number | null;
  /** How far a mast or an arm reaches past the rest of it, in tiles. */
  readonly thin?: number;
}

/** The room each kind of gear takes on screen. */
export const GEAR_LOOKS: Readonly<Record<DockGearKind, GearLook>> = {
  nets: { high: 1.8, faded: 0.5 },
  pots: { high: 1, faded: 0.35 },
  fish: { high: 0.7, faded: null },
  dinghy: { high: 0.8, faded: 0.4 },
  davit: { high: 2.3, faded: null, thin: 1 },
  tubs: { high: 0.8, faded: 0.4 },
  floats: { high: 0.7, faded: null },
  buoys: { high: 2.3, faded: 0.35 },
  anchor: { high: 1.7, faded: null },
  forklift: { high: 1.5, faded: 0.35 },
  yacht: { high: 1.7, faded: 0.35, thin: 2.9 },
};

/** A round float, as three narrowing drums so it stays round from every side. */
export function ball(g: G, x: number, y: number, z: number, radius: number, color: number): void {
  drum(g, x, y, z, radius * 0.55, radius * 0.6, shade(color, 0.16), color, radius);
  drum(g, x, y, z + radius * 0.6, radius, radius * 0.5, color);
  drum(g, x, y, z + radius * 1.1, radius, radius * 0.6, color, lit(color, 0.3), radius * 0.5);
}

function coil(g: G, x: number, y: number, z: number, radius: number, color: number, turns = 3): void {
  for (let i = 0; i < turns; i++) drum(g, x + (i % 2) * 0.01, y, z + i * 0.035, radius, 0.034, i % 2 === 0 ? shade(color, 0.14) : color, color);
  drum(g, x, y, z + turns * 0.035, radius * 0.42, 0.004, 0x4f3b2a, 0x3d2d20);
}

// Nets hung to dry: posts and a rail down the yard, with three colours of mesh thrown over.
function nets(g: G, c: number, r: number): void {
  const x = c + 0.5;
  const [y0, y1] = [r + 0.14, r + 2.86];
  const top = 1.56;
  groundShadow(g, x + 0.2, r + 1.5, 0.5, 1.5, 0.18);
  const bays = 3;
  const post = (i: number): number => y0 + ((y1 - y0) * i) / bays;
  for (let i = 0; i <= bays; i++) {
    rod(g, [x - 0.3, post(i), 0], [x, post(i), top], 2, 0x6b4a33);
    rod(g, [x + 0.3, post(i), 0], [x, post(i), top], 2.6, 0x8a6142);
  }
  rod(g, [x, y0 - 0.1, top], [x, y1 + 0.1, top], 3, 0x8a6142);
  rod(g, [x, y0 - 0.1, top + 0.02], [x, y1 + 0.1, top + 0.02], 0.9, 0xb98a60);
  const mesh = [0x6f8456, 0xb8653c, 0x4d7f93] as const;
  for (let i = 0; i < bays; i++) {
    const color = mesh[i] ?? 0x6f8456;
    const [a, b] = [post(i) + 0.07, post(i + 1) - 0.07];
    const steps = 6;
    const spot = (k: number, v: number): V3 => {
      const sag = 0.16 * Math.sin((k / steps) * Math.PI);
      const low = 0.34 + 0.12 * Math.sin(k * 1.7 + i * 2);
      return [x + 0.06 + v * 0.2 + sag * v, a + ((b - a) * k) / steps, top - (top - low) * v];
    };
    for (let k = 0; k < steps; k++) {
      fill(g, k % 2 === 0 ? color : shade(color, 0.12), [spot(k, 0), spot(k + 1, 0), spot(k + 1, 1), spot(k, 1)].map((p) => at(...p)), 0.74);
    }
    if (quality.current !== 'low') {
      const rows = 4;
      for (let k = 0; k < steps; k++) {
        for (let v = 0; v < rows; v++) {
          rod(g, spot(k, v / rows), spot(k + 1, (v + 1) / rows), 0.6, lit(color, 0.42), 0.75);
          rod(g, spot(k + 1, v / rows), spot(k, (v + 1) / rows), 0.6, shade(color, 0.34), 0.75);
        }
      }
    }
    for (let k = 0; k <= steps; k += 1) drum(g, ...spot(k, 1), 0.055, 0.09, k % 2 === 0 ? 0xe8823c : 0xf0c65a);
  }
  coil(g, c + 0.8, r + 2.7, 0, 0.16, ROPE);
}

// One lobster pot: a half-round cage of hoops and netting on a slatted base, its throat showing at the end.
function pot(g: G, x: number, y: number, z: number, twine: number): void {
  const [long, half, high] = [0.25, 0.19, 0.27];
  slab(g, { at: [x, y, z], size: [long * 2, half * 2, 0.035] }, 0x8a6a48);
  const hoop = (u: number, a: number): V3 => [x + u, y + Math.cos(a) * half, z + 0.035 + Math.sin(a) * high];
  const steps = 5;
  const round = solidOf(g) !== null;
  for (let i = steps - 1; i >= 0; i--) {
    const [a, b] = [(i / steps) * Math.PI, ((i + 1) / steps) * Math.PI];
    const mid = (a + b) / 2;
    if (Math.cos(mid) < -0.7 && !round) continue;
    fill(g, toned(twine, [0, Math.cos(mid), Math.sin(mid)]), [hoop(-long, a), hoop(long, a), hoop(long, b), hoop(-long, b)].map((p) => at(...p)), 0.9);
  }
  for (const u of [-long, -long / 3, long / 3, long]) for (let i = 0; i < steps; i++) rod(g, hoop(u, (i / steps) * Math.PI), hoop(u, ((i + 1) / steps) * Math.PI), 1.3, 0xb48a5e);
  for (const a of [0.5, 1.1, 1.8]) rod(g, hoop(-long, a), hoop(long, a), 0.9, 0x9a744c);
  for (const end of round ? [-long - 0.004, long + 0.004] : [long + 0.004]) fill(g, shade(twine, 0.34), Array.from({ length: steps + 1 }, (_, i) => at(...hoop(end, (i / steps) * Math.PI))), 0.95);
  const eye = (k: number): Pt[] => Array.from({ length: 10 }, (_, i) => at(x + long + 0.008, y + Math.cos((i / 10) * Math.PI * 2) * half * k, z + 0.15 + Math.sin((i / 10) * Math.PI * 2) * half * k));
  fill(g, 0xb9a27c, eye(0.46));
  fill(g, 0x2c2622, eye(0.32));
}

function pots(g: G, c: number, r: number): void {
  const [x, y] = [c + 1, r + 0.5];
  groundShadow(g, x + 0.08, y, 1, 0.5, 0.24);
  const twine = [0x6a7c5a, 0x55707a, 0x7d6a52, 0x6a7c5a, 0x7a5f66] as const;
  const row = (count: number, dy: number, z: number, shift: number): void => {
    for (let i = 0; i < count; i++) pot(g, x + (i - (count - 1) / 2) * 0.56 + shift, y + dy, z, twine[(i * 2 + Math.round(z * 10) + count) % twine.length] ?? 0x6a7c5a);
  };
  for (const [dy, stack] of [[-0.22, 3], [0.22, 2]] as const) for (let k = 0; k < stack; k++) row(3 - k, dy, k * 0.31, dy > 0 ? 0 : 0.04);
  ball(g, x + 0.78, y + 0.3, 0.62 - 0.31, 0.09, 0xe8573f);
  ball(g, x + 0.6, y + 0.36, 0.31, 0.08, 0xf4efe4);
  coil(g, x - 0.7, y + 0.4, 0, 0.15, 0x5b8fa8);
}

const CRATES = [0x2f78a8, 0xe0ad3a, 0xcf4f43, 0x2f78a8, 0xe9e7de] as const;

/** A plastic fish box, `size` times as large as the co-op's own: a full one holds ice and the morning's catch. */
export function fishBox(g: G, x: number, y: number, z: number, color: number, yaw: number, full: boolean, rand: () => number, size = 1): void {
  slab(g, { at: [x, y, z], size: [0.46 * size, 0.31 * size, 0.15 * size], yaw }, color, ({ side, quad, put }) => {
    if (side !== 'top') {
      quad(0, 0.8, 1, 1, lit(color, 0.2));
      quad(0.36, 0.5, 0.64, 0.7, shade(color, 0.45));
      return;
    }
    quad(0.06, 0.09, 0.94, 0.91, full ? 0xdfeaec : shade(color, 0.4));
    if (!full) return;
    for (let i = 0; i < 5; i++) {
      const [u, v] = [0.16 + i * 0.15, 0.2 + rand() * 0.1];
      const tint = [0x8fa4b0, 0x7c93a4, 0xa8b6bd][Math.floor(rand() * 3)] ?? 0x8fa4b0;
      fill(g, tint, [put(u, v), put(u + 0.07, v + 0.14), put(u + 0.05, v + 0.46), put(u, v + 0.58), put(u - 0.05, v + 0.46), put(u - 0.05, v + 0.14)]);
      fill(g, lit(tint, 0.5), [put(u - 0.03, v + 0.12), put(u, v + 0.1), put(u, v + 0.48), put(u - 0.03, v + 0.42)], 0.8);
      fill(g, shade(tint, 0.2), [put(u, v + 0.52), put(u + 0.06, v + 0.7), put(u - 0.06, v + 0.7)]);
    }
  });
}

function fish(g: G, c: number, r: number): void {
  const rand = rng(c * 71 + r * 13);
  const [x, y] = [c + 1, r + 0.5];
  groundShadow(g, x + 0.06, y, 0.98, 0.46, 0.2);
  for (const [i, [dx, dy, high]] of ([[-0.68, -0.2, 3], [-0.14, -0.22, 2], [0.4, -0.2, 3], [-0.62, 0.2, 1], [-0.1, 0.2, 2], [0.44, 0.22, 1]] as const).entries()) {
    for (let k = 0; k < high; k++) fishBox(g, x + dx + (rand() - 0.5) * 0.03, y + dy, k * 0.15, CRATES[(i * 2 + k) % CRATES.length] ?? 0x2f78a8, (rand() - 0.5) * 0.1, k === high - 1, rand);
  }
  // The scale everything is weighed on before it goes up to the fish hall.
  slab(g, { at: [x + 0.82, y + 0.02, 0], size: [0.28, 0.4, 0.07] }, 0x8f989f);
  rod(g, [x + 0.82, y - 0.14, 0.07], [x + 0.82, y - 0.14, 0.62], 2.2, 0x6b737a);
  slab(g, { at: [x + 0.82, y - 0.12, 0.6], size: [0.24, 0.06, 0.18] }, 0x39434b, ({ side, quad }) => {
    if (side === 'south') quad(0.14, 0.3, 0.86, 0.74, 0xbfe6c8);
  });
}

// A dinghy turned over on two trestles, keel up, paint and all.
function dinghy(g: G, c: number, r: number): void {
  const [x, y] = [c + 1, r + 0.5];
  const paint = (c + r) % 2 === 0 ? 0xf0ebdf : 0x3f7f8d;
  const trim = (c + r) % 2 === 0 ? 0x2f6f9a : 0xf0c65a;
  groundShadow(g, x + 0.06, y, 0.98, 0.5, 0.24);
  for (const u of [-0.52, 0.46]) {
    for (const v of [-0.26, 0.26]) for (const lean of [-0.12, 0.12]) rod(g, [x + u + lean, y + v, 0], [x + u, y + v, 0.3], 2, 0x8a6546);
    rod(g, [x + u, y - 0.3, 0.3], [x + u, y + 0.3, 0.3], 2.8, 0xa57a52);
  }
  const [long, beam] = [0.9, 0.38];
  const half = (u: number): number => beam * (u < -0.3 ? 1 - 0.22 * ((-0.3 - u) / 0.7) ** 2 : Math.sqrt(Math.max(0, 1 - ((u + 0.3) / 1.3) ** 2.2)));
  const skin = (u: number, s: number, side: number): V3 => {
    const a = (s * Math.PI) / 2;
    return [x + u * long, y + side * half(u) * Math.cos(a) ** 0.8, 0.31 + (0.34 + 0.05 * u) * Math.sin(a) ** 0.9 * (u > 0.6 ? 1 - ((u - 0.6) / 0.4) ** 2 * 0.45 : 1)];
  };
  const [stations, strakes] = [14, 5];
  for (const side of [-1, 1]) {
    for (let k = 0; k < strakes; k++) {
      for (let i = 0; i < stations; i++) {
        const [u0, u1] = [-1 + (i / stations) * 2, -1 + ((i + 1) / stations) * 2];
        const [s0, s1] = [k / strakes, (k + 1) / strakes];
        const a = ((s0 + s1) / 2) * (Math.PI / 2);
        const swing = u0 > -0.2 ? (u0 + 0.2) * 0.5 : 0;
        fill(g, toned(k === 0 ? trim : paint, [swing, side * Math.cos(a), Math.sin(a)]), [skin(u0, s0, side), skin(u1, s0, side), skin(u1, s1, side), skin(u0, s1, side)].map((p) => at(...p)));
      }
      if (k === 0 || side < 0) continue;
      for (let i = 0; i < stations; i++) rod(g, skin(-1 + (i / stations) * 2, k / strakes, side), skin(-1 + ((i + 1) / stations) * 2, k / strakes, side), 0.7, shade(paint, 0.4), 0.6);
    }
  }
  fill(g, toned(shade(paint, 0.1), [-1, 0, 0]), [skin(-1, 0, -1), skin(-1, 0, 1), skin(-1, 0.6, 1), skin(-1, 1, 1), skin(-1, 0.6, -1)].map((p) => at(...p)));
  for (let i = 0; i < stations; i++) rod(g, skin(-1 + (i / stations) * 2, 1, 1), skin(-1 + ((i + 1) / stations) * 2, 1, 1), 2.6, 0x9a6f49);
  rod(g, [x + 0.1, y + 0.46, 0.02], [x + 0.94, y + 0.3, 0.06], 1.8, 0xc49a66);
}

/** A quayside davit, its basket hanging out over the water. */
function davit(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.34, r + 0.5];
  groundShadow(g, x + 0.08, y, 0.36, 0.3, 0.24);
  outOf('concrete', () => { drum(g, x, y, 0, 0.26, 0.1, 0x8f887d, 0xa9a195); });
  drum(g, x, y, 0.1, 0.12, 0.5, 0x2f6f7a, 0x3f8b98);
  drum(g, x, y, 0.6, 0.085, 1.1, 0x2f6f7a, 0x3f8b98);
  const jib: V3[] = [[x, y, 1.66], [x - 0.16, y, 1.96], [x - 0.5, y, 2.14], [x - 0.98, y, 2.16]];
  for (let i = 1; i < jib.length; i++) {
    const [a, b] = [jib[i - 1], jib[i]];
    if (a === undefined || b === undefined) continue;
    rod(g, a, b, 4.6, 0x245a64);
    rod(g, a, b, 1.6, 0x58a3ae);
  }
  rod(g, [x + 0.02, y, 1.1], [x - 0.5, y, 2.1], 2, 0x245a64);
  const tip: V3 = [x - 0.98, y, 2.1];
  drum(g, tip[0], tip[1], tip[2] - 0.08, 0.07, 0.07, IRON);
  rod(g, tip, [tip[0], tip[1], 1.16], 1.2, 0x5b5148);
  for (const a of [0.4, 2.5, 4.6]) rod(g, [tip[0], tip[1], 1.16], [tip[0] + Math.cos(a) * 0.2, tip[1] + Math.sin(a) * 0.2, 0.92], 0.9, 0x5b5148);
  drum(g, tip[0], tip[1], 0.66, 0.17, 0.26, 0xb28a5c, 0xb28a5c, 0.22);
  drum(g, tip[0], tip[1], 0.91, 0.2, 0.02, 0xc9d6da, 0xdfe9ec);
  for (const z of [0.72, 0.81]) drum(g, tip[0], tip[1], z, 0.185 + (z - 0.66) * 0.16, 0.02, 0x8a6642, 0x8a6642);
  // The winch, with its handle.
  slab(g, { at: [x + 0.16, y + 0.02, 0.42], size: [0.2, 0.26, 0.2] }, 0x4a5058);
  rod(g, [x + 0.28, y + 0.04, 0.52], [x + 0.36, y + 0.04, 0.74], 1.8, 0xb9bfc4);
}

// Insulated tubs of ice, one with the shovel still in it.
function tubs(g: G, c: number, r: number): void {
  const y = r + 0.5;
  groundShadow(g, c + 1.06, y, 0.98, 0.48, 0.22);
  for (const [i, color] of [0x3d87b5, 0xd9d8d0].entries()) {
    const x = c + 0.48 + i * 1.02;
    for (const v of [-0.22, 0.22]) slab(g, { at: [x, y + v, 0], size: [0.82, 0.14, 0.1] }, shade(color, 0.3));
    slab(g, { at: [x, y, 0.1], size: [0.88, 0.72, 0.42] }, color, ({ side, quad, put }) => {
      if (side !== 'top') {
        quad(0, 0.86, 1, 1, lit(color, 0.24));
        for (const u of [0.24, 0.5, 0.76]) quad(u - 0.025, 0.06, u + 0.025, 0.84, shade(color, 0.14));
        return;
      }
      quad(0.06, 0.08, 0.94, 0.92, 0xeef6f8);
      for (const [u, v, k] of [[0.24, 0.3, 0.13], [0.56, 0.24, 0.1], [0.4, 0.62, 0.14], [0.74, 0.6, 0.12]] as const) fill(g, 0xcfe2e9, [put(u - k, v), put(u, v - k), put(u + k, v), put(u, v + k)], 0.9);
    });
  }
  rod(g, [c + 1.36, y - 0.06, 0.5], [c + 1.24, y - 0.3, 1.02], 2, 0xb28a5c);
  rod(g, [c + 1.2, y - 0.34, 1.02], [c + 1.28, y - 0.26, 1.02], 2.4, 0x3f434b);
}

// A heap of brown net with floats of every colour tangled in it.
function floats(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  const rand = rng(c * 331 + r * 17);
  groundShadow(g, x + 0.06, y, 0.5, 0.46, 0.22);
  const surface = mound(g, x, y, 0.46, 0.36, 0x7a7350, rand, 12);
  for (let i = 0; i < 18; i++) {
    const [a, d] = [rand() * Math.PI * 2, rand() * 0.36];
    const [p, q] = [[Math.cos(a) * d, Math.sin(a) * d], [Math.cos(a + 0.7) * d * 1.1, Math.sin(a + 0.7) * d * 1.1]] as const;
    rod(g, [x + p[0], y + p[1], surface(...p) + 0.01], [x + q[0], y + q[1], surface(...q) + 0.01], 1, rand() > 0.5 ? 0xa59b6c : 0x565234, 0.9);
  }
  const spots = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + rand() * 0.5, d: 0.08 + rand() * 0.34, k: i })).sort((p, q) => Math.cos(p.a) * p.d + Math.sin(p.a) * p.d - Math.cos(q.a) * q.d - Math.sin(q.a) * q.d);
  for (const { a, d, k } of spots) ball(g, x + Math.cos(a) * d, y + Math.sin(a) * d, surface(Math.cos(a) * d, Math.sin(a) * d) - 0.03, 0.07 + rand() * 0.04, [0xe8573f, 0xf0c65a, 0xe88ba0, 0xf4efe4, 0xe8823c][k % 5] ?? 0xe8573f);
}

// Two channel buoys ashore for scraping and paint: a red can and a green cone, numbers on their sides.
function buoys(g: G, c: number, r: number): void {
  for (const [i, [dx, color, name]] of ([[0.52, 0xcf4a44, '2'], [1.5, 0x3f9266, '5']] as const).entries()) {
    const [x, y] = [c + dx, r + 0.5];
    groundShadow(g, x + 0.1, y, 0.5, 0.42, 0.26);
    for (const a of [0.4, 2.2, 4.1]) slab(g, { at: [x + Math.cos(a) * 0.34, y + Math.sin(a) * 0.34, 0], size: [0.2, 0.16, 0.14], yaw: a }, 0x8f6d4b);
    drum(g, x, y, 0.12, 0.3, 0.18, 0x5d6b52, 0x5d6b52, 0.42);
    drum(g, x, y, 0.3, 0.42, 0.26, color, lit(color, 0.1));
    drum(g, x, y, 0.56, 0.42, 0.07, shade(color, 0.14), color, 0.36);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.78;
      rod(g, [x + Math.cos(a) * 0.28, y + Math.sin(a) * 0.28, 0.62], [x + Math.cos(a) * 0.12, y + Math.sin(a) * 0.12, 1.5], 2, shade(color, k === 1 ? 0.3 : 0.1));
      const b = a + Math.PI / 2;
      for (const z of [0.9, 1.2]) {
        const k1 = 0.28 - (0.16 * (z - 0.62)) / 0.88;
        rod(g, [x + Math.cos(a) * k1, y + Math.sin(a) * k1, z], [x + Math.cos(b) * k1, y + Math.sin(b) * k1, z], 1.3, shade(color, 0.16));
      }
    }
    // The topmark that tells the two apart in the dark: square for red, pointed for green.
    drum(g, x, y, 1.5, 0.16, 0.06, shade(color, 0.2), color);
    drum(g, x, y, 1.56, 0.2, 0.34, color, color, i === 0 ? 0.2 : 0.03);
    if (i === 0) {
      drum(g, x, y, 1.9, 0.06, 0.1, IRON);
      drum(g, x, y, 2, 0.07, 0.1, 0xff8a72, 0xffb39c);
    }
    letters(g, name, (u, v) => at(x - 0.02 + (u - 0.5) * 0.13, y + 0.43 - Math.abs(u - 0.5) * 0.02, 0.34 + v * 0.17), 1.9, 0xf4efe4);
  }
}

// An old ship's anchor set up by the road, its chain still shackled on.
function anchor(g: G, c: number, r: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  groundShadow(g, x + 0.1, y, 0.5, 0.4, 0.24);
  outOf('stone', () => {
    slab(g, { at: [x, y, 0], size: [0.84, 0.66, 0.16] }, 0xb0a697, ({ side, quad }) => {
      if (side === 'south') quad(0.2, 0.2, 0.8, 0.8, 0xd9a440);
      if (side === 'top') quad(0.06, 0.08, 0.94, 0.92, 0xc2b8a8);
    });
    slab(g, { at: [x, y, 0.16], size: [0.5, 0.36, 0.14] }, 0x9a9083);
  });
  const black = 0x35343c;
  const [foot, head]: [V3, V3] = [[x, y + 0.04, 0.34], [x, y + 0.04, 1.46]];
  // Arms first, curving up to their flukes.
  for (const side of [-1, 1]) {
    const arm: V3[] = [foot, [x + side * 0.22, y + 0.04, 0.4], [x + side * 0.38, y + 0.04, 0.56], [x + side * 0.46, y + 0.04, 0.78]];
    for (let i = 1; i < arm.length; i++) {
      const [a, b] = [arm[i - 1], arm[i]];
      if (a === undefined || b === undefined) continue;
      rod(g, a, b, 5.2 - i * 0.4, black);
      rod(g, a, b, 1.2, 0x62616b);
    }
    fill(g, shade(black, 0.06), [at(x + side * 0.5, y + 0.05, 0.92), at(x + side * 0.28, y + 0.05, 0.62), at(x + side * 0.46, y + 0.05, 0.58)]);
    fill(g, 0x55545e, [at(x + side * 0.5, y + 0.052, 0.92), at(x + side * 0.4, y + 0.052, 0.62), at(x + side * 0.46, y + 0.052, 0.6)]);
  }
  rod(g, foot, head, 5.4, black);
  rod(g, [foot[0] - 0.02, foot[1], foot[2]], [head[0] - 0.02, head[1], head[2]], 1.3, 0x6b6a75);
  rod(g, [x, y - 0.42, 1.28], [x, y + 0.5, 1.28], 4.4, 0x7d5638);
  for (const v of [-0.42, 0.5]) drum(g, x, y + v, 1.22, 0.06, 0.12, black);
  const ring: V3[] = Array.from({ length: 11 }, (_, i) => [x + Math.cos((i / 10) * Math.PI * 2) * 0.1, y + 0.04, 1.56 + Math.sin((i / 10) * Math.PI * 2) * 0.1]);
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    if (a !== undefined && b !== undefined) rod(g, a, b, 2.2, 0x4a4953);
  }
  const chain: V3[] = [[x, y + 0.04, 1.47], [x + 0.18, y + 0.16, 0.9], [x + 0.3, y + 0.28, 0.3], [x + 0.44, y + 0.38, 0.04], [x + 0.1, y + 0.46, 0.02], [x - 0.3, y + 0.42, 0.02]];
  for (let i = 1; i < chain.length; i++) {
    const [a, b] = [chain[i - 1], chain[i]];
    if (a === undefined || b === undefined) continue;
    const links = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.085));
    for (let k = 0; k < links; k++) {
      const spot = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      rod(g, spot(k / links), spot((k + 0.78) / links), k % 2 === 0 ? 2.6 : 1.5, k % 2 === 0 ? 0x4a4953 : 0x77767f);
    }
  }
}

const AXLE_SOUTH = Math.PI / 2;

/** How a forklift stands: the middle of its wheelbase, its heading along the quay and how high its forks are, in tiles. */
export interface ForkliftPose {
  readonly x: number;
  readonly y: number;
  /** 1 when it faces east, -1 west. */
  readonly dir: 1 | -1;
  readonly forks: number;
}

/** Where the co-op's own forklift stands within its tiles, and how high its forks were left. */
export const PARKED = { x: 0.46, y: 0.5, forks: 0.05 } as const;

/** A yellow forklift with its driver's cage and mast; `load` draws whatever sits on the forks, given its middle. */
export function drawForklift(g: G, { x, y, dir, forks }: ForkliftPose, load?: (middle: V3) => void): void {
  const paint = 0xe3ab35;
  const u = (k: number): number => x + k * dir;
  groundShadow(g, x + 0.06, y, 0.62, 0.42, 0.26);
  const wheels = (side: number): void => {
    for (const [k, radius] of [[-0.3, 0.12], [0.22, 0.15]] as const) tyre(g, [u(k), y + side * 0.24, radius], radius, AXLE_SOUTH, AXLE_SOUTH);
  };
  const mast = (): void => {
    for (const v of [-0.15, 0.15]) rod(g, [u(0.42), y + v, 0.06], [u(0.42), y + v, 1.24], 2.8, 0x4a4e55);
    for (const z of [0.5, 1.22]) rod(g, [u(0.42), y - 0.15, z], [u(0.42), y + 0.15, z], 2, 0x4a4e55);
    for (const v of [-0.12, 0.12]) slab(g, { at: [u(0.66), y + v, forks], size: [0.44, 0.08, 0.03] }, 0x6b7078);
    slab(g, { at: [u(0.45), y, forks], size: [0.03, 0.36, 0.26] }, 0x5b6068);
    load?.([u(0.68), y, forks + 0.03]);
  };
  wheels(-1);
  if (dir < 0) mast();
  slab(g, { at: [u(-0.06), y, 0.12], size: [0.76, 0.42, 0.22] }, paint, ({ side, quad }) => {
    if (side === 'south') {
      quad(0, 0, 1, 0.2, 0x35363d);
      quad(0.3, 0.36, 0.7, 0.8, shade(paint, 0.16));
    }
  });
  slab(g, { at: [u(-0.34), y, 0.34], size: [0.24, 0.42, 0.28] }, 0x3b3d45, ({ side, quad }) => {
    if (side === 'east' || side === 'west') for (const v of [0.24, 0.5, 0.76]) quad(0.16, v, 0.84, v + 0.08, 0x23242a);
  });
  slab(g, { at: [u(-0.1), y, 0.34], size: [0.22, 0.3, 0.1] }, 0x2c2d34);
  slab(g, { at: [u(-0.19), y, 0.42], size: [0.07, 0.3, 0.22] }, 0x2c2d34);
  rod(g, [u(0.2), y, 0.34], [u(0.08), y, 0.6], 1.6, 0x2c2d34);
  for (const v of [-0.19, 0.19]) for (const k of [-0.28, 0.24]) rod(g, [u(k), y + v, 0.34], [u(k * 0.92), y + v, 1.04], 2, 0x3b3d45);
  slab(g, { at: [u(-0.02), y, 1.03], size: [0.58, 0.44, 0.05] }, 0x3b3d45);
  drum(g, u(-0.2), y, 1.08, 0.045, 0.07, 0xffa53a, 0xffc878);
  if (dir > 0) mast();
  wheels(1);
}

// A yacht laid up for the winter: deep keel in a steel cradle, her mast still up and a blue cover over her deck.
function yacht(g: G, c: number, r: number): void {
  const [x, y] = [c + 1.5, r + 1];
  const dark = c % 2 === 0;
  const [paint, cover, boot] = dark ? [0x2d4c6b, 0xcfc9b8, 0xd9574a] : [0xf1ede2, 0x3d7fa8, 0x2c5f86];
  const [long, beam, hang] = [1.42, 0.5, 0.62];
  groundShadow(g, x + 0.16, y, 1.4, 0.8, 0.24);
  for (const u of [-0.5, 0.42]) {
    rod(g, [x + u, y - 0.66, 0.04], [x + u, y + 0.66, 0.04], 3.4, 0x8c4a3a);
    rod(g, [x + u, y - 0.62, 0.04], [x + u, y - 0.34, 0.86], 2.6, 0x8c4a3a);
  }
  rod(g, [x - 0.7, y - 0.5, 0.04], [x + 0.62, y - 0.5, 0.04], 3, 0x8c4a3a);
  slab(g, { at: [x - 0.04, y, 0.08], size: [0.62, 0.09, 0.42] }, 0x57606a);
  slab(g, { at: [x - 0.04, y, 0.06], size: [0.74, 0.16, 0.1] }, 0x4a525b);
  slab(g, { at: [x - 1.16, y, 0.34], size: [0.2, 0.05, 0.36] }, 0x4a525b);
  const half = (u: number): number => beam * (u < -0.1 ? 1 - 0.34 * ((-0.1 - u) / 0.9) ** 2 : Math.sqrt(Math.max(0, 1 - ((u + 0.1) / 1.1) ** 2)));
  const deck = (u: number): number => hang + 0.54 + 0.08 * u + 0.07 * u * u;
  const floor = (u: number): number => hang - 0.22 + 0.5 * Math.max(0, Math.abs(u + 0.06) - 0.1) ** 1.5;
  const skin = (u: number, s: number, side: number): V3 => {
    const a = (s * Math.PI) / 2;
    return [x + u * long, y + side * half(u) * Math.sin(a) ** 0.8, floor(u) + (deck(u) - floor(u)) * (1 - Math.cos(a))];
  };
  const [stations, strakes] = [18, 7];
  // Only a view in 3D ever sees her other side.
  for (const side of solidOf(g) === null ? [1] : [1, -1]) for (let k = 0; k < strakes; k++) {
    for (let i = 0; i < stations; i++) {
      const [u0, u1] = [-1 + (i / stations) * 2, -1 + ((i + 1) / stations) * 2];
      const [s0, s1] = [k / strakes, (k + 1) / strakes];
      const a = ((s0 + s1) / 2) * (Math.PI / 2);
      const swing = u0 > 0 ? u0 * 0.62 : 0;
      const color = k < 4 ? 0x7d3f38 : k === 4 ? boot : k === strakes - 1 ? lit(paint, 0.1) : paint;
      fill(g, toned(color, [swing, side * Math.sin(a) * 0.9, -Math.cos(a) * 0.4]), [skin(u0, s0, side), skin(u1, s0, side), skin(u1, s1, side), skin(u0, s1, side)].map((p) => at(...p)));
    }
  }
  fill(g, toned(shade(paint, 0.1), [-1, 0, 0]), [skin(-1, 0.4, -1), skin(-1, 0.4, 1), skin(-1, 1, 1), skin(-1, 1, -1)].map((p) => at(...p)));
  // The mast goes on before the cover drawn round its foot.
  const top = 4.3;
  rod(g, [x + 0.16, y, 1.2], [x + 0.16, y, top], 2.6, 0xd6dade);
  rod(g, [x + 0.15, y + 0.01, 1.2], [x + 0.15, y + 0.01, top], 0.8, 0xffffff);
  for (const z of [2.3, 3.3]) rod(g, [x + 0.16, y - 0.24, z], [x + 0.16, y + 0.24, z], 1.4, 0xc2c7cb);
  for (const tip of [skin(0.98, 1, 1), skin(-0.98, 1, 1), skin(0.1, 1, 1), skin(0.1, 1, -1)]) rod(g, [x + 0.16, y, top - 0.04], tip, 0.6, 0x59606a, 0.8);
  const ridge = (u: number): V3 => [x + u * long, y, deck(u) + 0.36 - 0.14 * u * u];
  for (let i = 1; i < stations - 1; i++) {
    const [u0, u1] = [-1 + (i / stations) * 2, -1 + ((i + 1) / stations) * 2];
    for (const side of [-1, 1]) {
      fill(g, toned(i % 3 === 0 ? shade(cover, 0.1) : cover, [0, side * 0.55, 0.83]), [ridge(u0), ridge(u1), skin(u1, 0.96, side), skin(u0, 0.96, side)].map((p) => at(...p)));
    }
  }
  for (let i = 2; i < stations - 1; i += 3) {
    const u = -1 + (i / stations) * 2;
    rod(g, ridge(u), skin(u, 0.9, 1), 0.9, mix(cover, 0x2a2430, 0.4), 0.8);
    rod(g, skin(u, 0.9, 1), skin(u, 0.62, 1), 0.8, 0xe9e4d6, 0.9);
  }
  for (const u of [-0.5, 0.42]) {
    rod(g, [x + u, y + 0.64, 0.04], [x + u, y + 0.37, 0.88], 2.8, 0xa85a46);
    slab(g, { at: [x + u, y + 0.39, 0.82], size: [0.16, 0.05, 0.12] }, 0x3b3d45);
  }
  rod(g, [x - 0.74, y + 0.5, 0.04], [x + 0.64, y + 0.5, 0.04], 3, 0xa85a46);
  for (const v of [-0.06, 0.06]) rod(g, [x - 1.3 + v, y + 0.62, 0], [x - 1.16 + v, y + 0.28, 1.14], 1.8, 0xc9a26c);
  for (let i = 1; i < 7; i++) rod(g, [x - 1.36 + i * 0.02, y + 0.62 - i * 0.048, i * 0.16], [x - 1.24 + i * 0.02, y + 0.62 - i * 0.048, i * 0.16], 1.4, 0xc9a26c);
}

// What each kind of gear is mostly made of; nets, ropes and plastic are plain.
const GEAR_MADE: Readonly<Record<DockGearKind, Material>> = {
  nets: 'paint', pots: 'wood', fish: 'paint', dinghy: 'wood', davit: 'steel', tubs: 'paint', floats: 'paint', buoys: 'steel', anchor: 'rust', forklift: 'steel', yacht: 'paint',
};

/** Draws one piece of the docks' gear on its tiles. */
export function drawGear(g: G, gear: DockGear): void {
  outOf(GEAR_MADE[gear.kind], () => { drawKind(g, gear); });
}

function drawKind(g: G, { kind, box: { c0, r0 } }: DockGear): void {
  switch (kind) {
    case 'nets': nets(g, c0, r0); return;
    case 'pots': pots(g, c0, r0); return;
    case 'fish': fish(g, c0, r0); return;
    case 'dinghy': dinghy(g, c0, r0); return;
    case 'davit': davit(g, c0, r0); return;
    case 'tubs': tubs(g, c0, r0); return;
    case 'floats': floats(g, c0, r0); return;
    case 'buoys': buoys(g, c0, r0); return;
    case 'anchor': anchor(g, c0, r0); return;
    case 'forklift': drawForklift(g, { x: c0 + PARKED.x, y: r0 + PARKED.y, dir: 1, forks: PARKED.forks }); return;
    case 'yacht': yacht(g, c0, r0); return;
  }
}
