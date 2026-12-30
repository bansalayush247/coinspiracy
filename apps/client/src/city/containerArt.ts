// Shipping containers at their real proportions, in the liveries of lines that only ever called at Port Concord, and the
// loose cargo that fills the gaps between them: drums, pallets, crates and cable reels.
import { CONTAINER_STACKS, type ContainerStack, type LooseCargo } from '@byzantine-council/shared/city';
import { rng } from '../game/groundPaint.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { outOf, solidOf } from '../game/solid.js';
import { at, drum, fill, groundShadow, rod, slab, toned, type FaceBrush, type G, type V3 } from './scrapShapes.js';
import { letters, lettersAspect } from './strokeFont.js';

/** How wide and how high one container is, in tiles. */
export const BOX = { wide: 0.82, high: 0.86 } as const;

/** How a container is painted: its colour, the line's name if it carries one, and whether it is refrigerated. */
export interface Livery {
  readonly paint: number;
  readonly name: string;
  readonly ink: number;
  readonly reefer?: boolean;
}

/** The liveries seen on the docks. */
export const LIVERIES: readonly Livery[] = [
  { paint: 0x7e3430, name: 'VANCE', ink: 0xf2e6d2 },
  { paint: 0x2b4866, name: 'GANNET', ink: 0xf0c766 },
  { paint: 0x2f7a74, name: 'HALYARD', ink: 0xeef2e8 },
  { paint: 0xe6e5df, name: 'TERN', ink: 0x2c6d84, reefer: true },
  { paint: 0xcf6d33, name: 'SOLAN', ink: 0xfbf1de },
  { paint: 0x8b8f93, name: 'HERON', ink: 0x2b3f55 },
  { paint: 0x3d6b4b, name: 'KELPIE', ink: 0xf1e7c6 },
  { paint: 0x9c5238, name: '', ink: 0xf2e6d2 },
  { paint: 0x5d8bab, name: 'BRINE', ink: 0xf6f4ec },
  { paint: 0xc49a3f, name: '', ink: 0x3b2f2a },
];

const turnOf = (seed: number): number => ((seed % LIVERIES.length) + LIVERIES.length) % LIVERIES.length;

/** The livery a number picks. */
export const liveryOf = (seed: number): Livery => LIVERIES[turnOf(seed)] ?? { paint: 0x7e3430, name: 'VANCE', ink: 0xf2e6d2 };

const RUST = 0x8a4a30;

// The long side: ribs pressed into the steel, posts and rails round them, and the line's name.
function longSide({ quad, put }: FaceBrush, g: G, long: number, { paint, name, ink, reefer }: Livery, rand: () => number): void {
  const ribs = quality.current === 'low' ? Math.round(long * 4) : Math.round(long * 8);
  const [u0, u1] = [0.05 / long, 1 - 0.05 / long];
  const step = (u1 - u0) / ribs;
  // Up close the ribs, the scars and the rust are real.
  const real = solidOf(g) !== null;
  if (reefer !== true) {
    for (let i = 0; i < ribs && !real; i++) {
      const u = u0 + i * step;
      quad(u + step * 0.52, 0.09, u + step * 0.94, 0.91, shade(paint, 0.2));
      quad(u + step * 0.1, 0.09, u + step * 0.2, 0.91, lit(paint, 0.18));
    }
  } else for (let i = 1; i < ribs / 2; i++) quad(u0 + i * step * 2, 0.09, u0 + i * step * 2 + 0.006, 0.91, shade(paint, 0.16));
  quad(0, 0, 1, 0.08, shade(paint, 0.26));
  quad(0, 0.92, 1, 1, lit(paint, 0.12));
  for (const u of [0, 1 - 0.045 / long]) quad(u, 0, u + 0.045 / long, 1, lit(paint, 0.06));
  for (let i = 0; i < 2; i++) {
    const u = rand() * 0.86;
    const [across, high] = [rand(), rand()];
    if (!real) quad(u, 0.08, u + 0.05 + across * 0.08, 0.13 + high * 0.07, RUST, 0.6);
  }
  if (name === '') return;
  const high = 0.33;
  const wide = Math.min(0.8, (high * BOX.high * lettersAspect(name)) / long);
  const from = long > 2.5 ? 0.09 : (1 - wide) / 2;
  if (reefer === true) quad(0.05, 0.3, 0.95, 0.36, ink, 0.9);
  letters(g, name, (u, v) => put(from + u * wide, (reefer === true ? 0.46 : 0.36) + v * high), 2, ink);
  if (long > 2.5) {
    quad(0.8, 0.6, 0.93, 0.66, ink, 0.75);
    quad(0.84, 0.5, 0.93, 0.55, ink, 0.6);
  }
}

// The end with the doors: two leaves, four locking bars on their keepers, hinges and the numbers.
function doorEnd({ quad }: FaceBrush, { paint, ink, reefer }: Livery): void {
  quad(0, 0, 1, 0.08, shade(paint, 0.3));
  quad(0, 0.92, 1, 1, lit(paint, 0.1));
  for (const u of [0, 0.95]) quad(u, 0, u + 0.05, 1, lit(paint, 0.06));
  if (reefer === true) {
    quad(0.1, 0.52, 0.9, 0.88, 0x5a636b);
    for (const v of [0.58, 0.66, 0.74, 0.82]) quad(0.14, v, 0.86, v + 0.03, 0x2e353c);
    quad(0.1, 0.14, 0.9, 0.46, 0xc9cdd0);
    quad(0.16, 0.2, 0.42, 0.4, 0x39424b);
    quad(0.6, 0.28, 0.8, 0.38, 0x6fb58a);
    return;
  }
  for (const [a, b] of [[0.06, 0.49], [0.51, 0.94]] as const) {
    quad(a, 0.1, b, 0.9, lit(paint, 0.03));
    for (const v of [0.3, 0.5, 0.7]) quad(a + 0.02, v, b - 0.02, v + 0.03, shade(paint, 0.2));
  }
  quad(0.49, 0.1, 0.51, 0.9, shade(paint, 0.5));
  for (const u of [0.17, 0.36, 0.62, 0.81]) {
    quad(u, 0.06, u + 0.028, 0.94, 0xb9bcc0);
    for (const v of [0.12, 0.86]) quad(u - 0.012, v, u + 0.04, v + 0.04, 0x6a6d74);
  }
  for (const u of [0.2, 0.65]) quad(u, 0.34, u + 0.16, 0.375, 0xd6d8da);
  quad(0.57, 0.76, 0.76, 0.8, ink, 0.8);
  quad(0.57, 0.69, 0.71, 0.72, ink, 0.6);
}

function roof({ quad }: FaceBrush, long: number, paint: number): void {
  const ribs = Math.round(long * 4);
  for (let i = 0; i < ribs; i++) quad((i + 0.3) / ribs, 0.05, (i + 0.62) / ribs, 0.95, shade(paint, 0.1));
  for (const v of [0, 0.955]) quad(0, v, 1, v + 0.045, lit(paint, 0.1));
  for (const u of [0, 1 - 0.05 / long]) quad(u, 0, u + 0.05 / long, 1, lit(paint, 0.1));
}

/** One container, `long` tiles from end to end: the middle of its underside, its livery and, turned by `yaw`, how it lies. */
export function drawContainerBox(g: G, middle: V3, long: number, livery: Livery, seed: number, yaw = 0): void {
  const rand = rng(seed * 733 + 11);
  const fittings = (face: FaceBrush): void => {
    if (face.side === 'south' || face.side === 'north') longSide(face, g, long, livery, rand);
    else if (face.side === 'east' || face.side === 'west') doorEnd(face, livery);
    else if (face.side === 'top') roof(face, long, livery.paint);
    if (face.side === 'top' || face.side === 'under') return;
    const across = face.side === 'south' || face.side === 'north' ? long : BOX.wide;
    for (const u of [0, 1 - 0.1 / across]) for (const v of [0, 0.92]) face.quad(u, v, u + 0.1 / across, v + 0.08, 0x55585e);
  };
  outOf(livery.reefer === true ? 'steel' : 'ribbed', () => {
    slab(g, { at: middle, size: [long, BOX.wide, BOX.high], yaw }, livery.paint, (face) => { outOf('steel', () => { fittings(face); }); });
  });
}

/** How high a stack stands, in tiles. */
export const stackTop = (tiers: number): number => tiers * BOX.high;

/** One container of a stack: the middle of its underside, how long it is, and the number of its livery in `LIVERIES`. */
export interface StackedBox {
  readonly at: V3;
  readonly long: number;
  readonly livery: number;
}

/** The containers of a stack from the ground up, none of them quite square on the one below. */
export function boxesOf(stack: ContainerStack): readonly StackedBox[] {
  const { box: { c0, r0, c1 }, tiers } = stack;
  const place = CONTAINER_STACKS.indexOf(stack);
  return Array.from({ length: tiers }, (_, k) => {
    const slip = k === 0 ? 0 : (rng(c0 * 31 + r0 * 7 + k)() - 0.5) * 0.05;
    // Seven steps round the liveries a stack and three a tier, so no two side by side match.
    return { at: [(c0 + c1 + 1) / 2 + slip, r0 + 0.54, k * BOX.high], long: c1 - c0 + 1 - 0.08, livery: turnOf(place * 7 + k * 3) };
  });
}

/** A stack of containers on its own tiles, with the shadow it throws east. */
export function drawContainerStack(g: G, stack: ContainerStack): void {
  const { box: { c0, r0, c1 }, tiers } = stack;
  const throwEast = 0.34 * tiers;
  fill(g, 0x24183c, [at(c0 + 0.04, r0 + 0.95), at(c1 + 0.96, r0 + 0.95), at(c1 + 0.96 + throwEast, r0 + 0.99), at(c1 + 0.96 + throwEast, r0 + 0.2), at(c1 + 0.96, r0 + 0.13)], 0.2);
  for (const [k, { at: middle, long, livery }] of boxesOf(stack).entries()) drawContainerBox(g, middle, long, liveryOf(livery), c0 * 97 + r0 * 13 + k);
}

const DRUMS = [0x2f6fa0, 0xb5452f, 0x3f7a55, 0xd09a34, 0x2f6fa0] as const;

function drums(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.48, 0.44, 0.24);
  outOf('wood', () => { slab(g, { at: [x, y, 0], size: [0.86, 0.86, 0.1] }, 0xa98254, planks); });
  const spots: readonly (readonly [number, number])[] = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]];
  for (const [i, [dx, dy]] of spots.entries()) {
    const color = DRUMS[(i + Math.floor(x)) % DRUMS.length] ?? 0x2f6fa0;
    outOf('steel', () => {
      drum(g, x + dx, y + dy, 0.1, 0.185, 0.2, color);
      drum(g, x + dx, y + dy, 0.3, 0.195, 0.025, lit(color, 0.2));
      drum(g, x + dx, y + dy, 0.325, 0.185, 0.2, color, shade(color, 0.06));
    });
  }
}

// The deck boards of a pallet, or the slats of a crate.
function planks({ side, quad }: FaceBrush): void {
  if (side === 'top') for (const u of [0.18, 0.38, 0.58, 0.78]) quad(u, 0, u + 0.04, 1, 0x5f4429);
  else for (const u of [0.1, 0.6]) quad(u, 0.1, u + 0.3, 0.6, 0x3d2b1c);
}

function crate(g: G, middle: V3, size: V3, yaw: number, wood: number): void {
  outOf('wood', () => { woodenBox(g, middle, size, yaw, wood); });
}

function woodenBox(g: G, middle: V3, size: V3, yaw: number, wood: number): void {
  slab(g, { at: middle, size, yaw }, wood, ({ side, quad, put }) => {
    if (side === 'top') {
      for (const v of [0.24, 0.49, 0.74]) quad(0, v, 1, v + 0.025, shade(wood, 0.3));
      return;
    }
    for (const v of [0.26, 0.5, 0.74]) quad(0, v, 1, v + 0.03, shade(wood, 0.36));
    for (const u of [0, 0.89]) quad(u, 0, u + 0.11, 1, lit(wood, 0.14));
    for (const v of [0, 0.88]) quad(0, v, 1, v + 0.12, lit(wood, 0.14));
    fill(g, toned(lit(wood, 0.1), [0, 1, 0]), [put(0.11, 0.12), put(0.22, 0.12), put(0.89, 0.88), put(0.78, 0.88)], 0.85);
  });
}

function crates(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.5, 0.46, 0.24);
  crate(g, [x - 0.14, y - 0.14, 0], [0.6, 0.58, 0.46], 0.05, 0xb5875a);
  crate(g, [x - 0.16, y - 0.16, 0.46], [0.44, 0.42, 0.34], -0.18, 0xc59a6a);
  crate(g, [x + 0.26, y + 0.24, 0], [0.4, 0.4, 0.32], 0.4, 0xa87a50);
}

function pallets(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.48, 0.44, 0.22);
  outOf('wood', () => {
    for (let i = 0; i < 4; i++) slab(g, { at: [x - 0.04 + (i % 2) * 0.03, y - 0.06, i * 0.11], size: [0.8, 0.78, 0.1], yaw: (i - 1.5) * 0.03 }, i % 2 === 0 ? 0xb58e60 : 0xa37d52, planks);
  });
  // Sacks of something, under a net, on the top pallet.
  const rand = rng(Math.round(x * 31 + y * 17));
  for (const [dx, dy, z] of [[-0.2, -0.2, 0], [0.16, -0.22, 0], [-0.18, 0.12, 0], [0.18, 0.1, 0], [-0.02, -0.06, 0.14]] as const) {
    slab(g, { at: [x - 0.04 + dx, y - 0.06 + dy, 0.44 + z], size: [0.35, 0.3, 0.15], yaw: (rand() - 0.5) * 0.5 }, mix(0xd8c8a0, 0xc2a878, rand()), ({ side, quad }) => {
      if (side === 'top') quad(0.2, 0.36, 0.8, 0.46, 0x9c4a3a, 0.7);
    });
  }
}

function reel(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.48, 0.44, 0.24);
  outOf('wood', () => { drum(g, x, y, 0, 0.42, 0.09, 0xb08a5c); });
  drum(g, x, y, 0.09, 0.27, 0.36, 0x2f3038);
  for (const z of [0.16, 0.24, 0.32]) drum(g, x, y, z, 0.285, 0.03, 0x43454f);
  outOf('wood', () => { drum(g, x, y, 0.45, 0.42, 0.09, 0xb08a5c, 0xc6a173); });
  for (const a of [0.3, 1.35, 2.4]) rod(g, [x - Math.cos(a) * 0.38, y - Math.sin(a) * 0.38, 0.545], [x + Math.cos(a) * 0.38, y + Math.sin(a) * 0.38, 0.545], 1, 0x7c5c3a, 0.8);
  drum(g, x, y, 0.54, 0.07, 0.02, 0x4a3a2c, 0x3b2d22);
}

/** How high each kind of loose cargo reaches, in tiles. */
export const LOOSE_HIGH: Readonly<Record<LooseCargo['kind'], number>> = { drums: 0.56, pallets: 0.76, crates: 0.84, reel: 0.58 };

/** One tile of loose cargo. */
export function drawLooseCargo(g: G, { kind, c, r }: LooseCargo): void {
  const [x, y] = [c + 0.5, r + 0.5];
  if (kind === 'drums') drums(g, x, y);
  else if (kind === 'pallets') pallets(g, x, y);
  else if (kind === 'crates') crates(g, x, y);
  else reel(g, x, y);
}
