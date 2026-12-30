// The Reef Docks' waterfront: granite quays and concrete moles with their walls going down into the water, the co-op's
// timber jetties on piles, the stone breakwater, and everything fixed along their edges.
import { tileAt, type Box } from '@byzantine-council/shared';
import { BERTH, CHUNK, CITY_MAP, JETTIES, MOLES, SEA_WALL, dockDeckAt, onDocks } from '@byzantine-council/shared/city';
import { P, prism } from '../game/isoShapes.js';
import { rng } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { outOf } from '../game/solid.js';
import { coastWater } from './cityCoast.js';
import { layBoards, pave } from './deckArt.js';
import { ROUND, TALL, at, drum, fill, groundShadow, mound, rod, slab, tyre, type G, type V3 } from './scrapShapes.js';

const S = ART_SCALE;
// How far the quays stand above the water, in art pixels.
const QUAY_DROP = 12;
const GRANITE = 0xc8c0b2;
const CONCRETE = 0xb4afa5;
const WEED = 0x4c5d43;
const PILE = 0x6a4731;
const IRON = 0x3b3a42;

const tile = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const wet = (c: number, r: number): boolean => coastWater(tile(c, r));
const timber = (c: number, r: number): boolean => dockDeckAt(c, r) === 'jetty';
// Every dry edge of the docks is a quay but for the jetties and the long pier south to the Shallows.
const quayLand = (c: number, r: number): boolean => onDocks(c, r) && !wet(c, r) && !timber(c, r) && (tile(c, r) !== '=' || dockDeckAt(c, r) !== null);

/** Whether the docks build a tile's water edge themselves, so the city adds no kerb or rounded corner of its own. */
export const dockEdgeAt = (c: number, r: number): boolean => quayLand(c, r) || timber(c, r);

/** What hangs on a wall for the boats: a ladder or a tyre, where along the edge, and how large a tyre is, in tiles. */
export interface WallGear {
  readonly kind: 'ladder' | 'tyre';
  /** Whether it hangs on a jetty's beam rather than on stone. */
  readonly jetty: boolean;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

const TYRE = { quay: 0.15, jetty: 0.13 } as const;

/** What hangs on the wall under a tile's south edge, if anything. */
export function wallGearAt(c: number, r: number): WallGear | null {
  if (!dockEdgeAt(c, r) || !wet(c, r + 1)) return null;
  const jetty = timber(c, r);
  if ((c * 5 + r) % 7 === 2) return { kind: 'ladder', jetty, x: c + 0.5, y: r + 1, radius: 0 };
  if (!jetty && c % 2 === 0) return { kind: 'tyre', jetty, x: c + 0.5, y: r + 1, radius: TYRE.quay };
  return jetty && c % 3 === 1 ? { kind: 'tyre', jetty, x: c + 0.96, y: r + 1, radius: TYRE.jetty } : null;
}

/** Whether a jetty's tile has the water beside it one step `dc`, `dr` away, and so a rail along that edge. */
export const jettyEdgeAt = (c: number, r: number, dc: number, dr: number): boolean => timber(c, r) && wet(c + dc, r + dr);

// A wall down to the water under one tile's south or east edge: courses of stone, weed at the waterline, foam at its foot.
function wall(g: G, c: number, r: number, east: boolean, stone: number): void {
  const point = (u: number, z: number): ReturnType<typeof P> => east ? P(c + 1, r + 1 - u, z) : P(c + u, r + 1, z);
  const face = (u0: number, u1: number, z0: number, z1: number, color: number, alpha = 1): void => {
    fill(g, east ? shade(color, 0.3) : color, [point(u0, z0), point(u1, z0), point(u1, z1), point(u0, z1)], alpha);
  };
  const rand = rng(c * 313 + r * 977 + (east ? 7 : 0));
  face(0, 1, -QUAY_DROP, 0, stone);
  for (let course = 0; course < 3; course++) {
    const z = -QUAY_DROP + course * 4;
    const slip = course % 2 === 0 ? 0 : 0.25;
    for (let i = 0; i < 2; i++) {
      const tone = rand() > 0.5 ? lit(stone, rand() * 0.16) : shade(stone, rand() * 0.18);
      face(Math.max(0, slip + i * 0.5), Math.min(1, slip + i * 0.5 + 0.48), z + 0.3, z + 3.7, tone);
    }
  }
  face(0, 1, -QUAY_DROP, -QUAY_DROP + 3.4, WEED, 0.72);
  for (let i = 0; i < 3; i++) {
    const u = rand() * 0.9;
    face(u, u + 0.08, -QUAY_DROP + 3, -QUAY_DROP + 4.4 + rand() * 2.4, WEED, 0.6);
  }
  face(0, 1, -1.6, 0, 0x2b2530, 0.28);
  const [a, b] = [point(0, -QUAY_DROP), point(1, -QUAY_DROP)];
  g.lineStyle(1.6 * S, 0xe6f6f6, 0.5);
  g.lineBetween(a.x, a.y, b.x, b.y);
}

// The big dressed stones along a quay's edge, jointed every half tile.
function coping(g: G, c: number, r: number, dc: number, dr: number, stone: number): void {
  const wide = 0.3;
  const [x0, x1] = dc > 0 ? [c + 1 - wide, c + 1] : dc < 0 ? [c, c + wide] : [c, c + 1];
  const [y0, y1] = dr > 0 ? [r + 1 - wide, r + 1] : dr < 0 ? [r, r + wide] : [r, r + 1];
  const rand = rng(c * 71 + r * 37 + dc * 3 + dr);
  pave(g, { x0, y0, x1, y1 }, shade(stone, 0.3));
  for (let i = 0; i < 2; i++) {
    const tone = rand() > 0.5 ? lit(stone, rand() * 0.14) : shade(stone, rand() * 0.12);
    const plot = dr !== 0
      ? { x0: c + i * 0.5 + 0.012, x1: c + i * 0.5 + 0.488, y0: y0 + (dr > 0 ? 0.02 : 0), y1: y1 - (dr > 0 ? 0 : 0.02) }
      : { y0: r + i * 0.5 + 0.012, y1: r + i * 0.5 + 0.488, x0: x0 + (dc > 0 ? 0.02 : 0), x1: x1 - (dc > 0 ? 0 : 0.02) };
    pave(g, plot, tone);
  }
  // The edge facing the water catches the light.
  const lip = 0.035;
  pave(g, dc > 0 ? { x0: c + 1 - lip, x1: c + 1, y0: r, y1: r + 1 } : dc < 0 ? { x0: c, x1: c + lip, y0: r, y1: r + 1 } : dr > 0 ? { x0: c, x1: c + 1, y0: r + 1 - lip, y1: r + 1 } : { x0: c, x1: c + 1, y0: r, y1: r + lip }, lit(stone, 0.4), 0.85);
}

// The seaward side of a timber jetty: a fascia beam over the dark water, piles with weed on them and braces between.
function trestle(g: G, c: number, r: number, east: boolean): void {
  const spot = (u: number, z: number, out = 0): V3 => east ? [c + 1 + out, r + 1 - u, z / TALL] : [c + u, r + 1 + out, z / TALL];
  const face = (u0: number, u1: number, z0: number, z1: number, color: number, alpha = 1): void => {
    fill(g, east ? shade(color, 0.26) : color, [[u0, z0], [u1, z0], [u1, z1], [u0, z1]].map(([u = 0, z = 0]) => at(...spot(u, z))), alpha);
  };
  face(0, 1, -QUAY_DROP, -3, 0x12283a, 0.62);
  rod(g, spot(0, -QUAY_DROP + 1), spot(0.5, -3), 1.7, shade(PILE, 0.3));
  rod(g, spot(1, -QUAY_DROP + 1), spot(0.5, -3), 1.7, shade(PILE, 0.3));
  face(0, 1, -3.6, 0, 0x845a3c);
  face(0, 1, -3.6, -2.9, 0x4f3323, 0.8);
  face(0, 1, -0.7, 0, 0xb5825a, 0.8);
  const [px, py] = spot(0.5, 0, -0.03);
  prism(g, px - 0.07, py - 0.07, px + 0.07, py + 0.07, -QUAY_DROP - 1, QUAY_DROP + 1, PILE, 0x8f6749);
  fill(g, WEED, [P(px - 0.07, py + 0.071, -QUAY_DROP - 1), P(px + 0.07, py + 0.071, -QUAY_DROP - 1), P(px + 0.07, py + 0.071, -QUAY_DROP + 3), P(px - 0.07, py + 0.071, -QUAY_DROP + 3)], 0.8);
  const foot = P(px, py + 0.03, -QUAY_DROP - 1);
  g.lineStyle(1.3 * S, 0xe6f6f6, 0.5);
  g.strokeEllipse(foot.x, foot.y, 17 * S, 7 * S);
}

// An iron ladder down a quay wall to the boats.
function ladder(g: G, x: number, y: number, east = false): void {
  const step = (u: number, z: number): V3 => east ? [x + 0.03, y - u, z / TALL] : [x + u, y + 0.03, z / TALL];
  for (const u of [-0.11, 0.11]) rod(g, step(u, -QUAY_DROP + 1), step(u, 1), 1.5, 0x7a4a36);
  for (let z = -QUAY_DROP + 2; z < 0; z += 2.6) rod(g, step(-0.11, z), step(0.11, z), 1.2, 0x8f5a40);
}

const SOUTH_FACING = Math.PI / 2;

// A tyre hung on chains down a wall, to take the knocks.
function fender(g: G, x: number, y: number, radius: number): void {
  rod(g, [x - radius * 0.6, y + 0.02, 0], [x - radius * 0.6, y + 0.04, -3.2 / TALL], 0.9, IRON);
  rod(g, [x + radius * 0.6, y + 0.02, 0], [x + radius * 0.6, y + 0.04, -3.2 / TALL], 0.9, IRON);
  tyre(g, [x, y + 0.07, -6.2 / TALL], radius, SOUTH_FACING, SOUTH_FACING);
}

function moleSurface(g: G, c: number, r: number): void {
  const rand = rng(c * 499 + r * 211);
  pave(g, { x0: c, y0: r, x1: c + 1, y1: r + 1 }, rand() > 0.5 ? lit(CONCRETE, rand() * 0.1) : shade(CONCRETE, rand() * 0.1));
  if (quality.current === 'low') return;
  for (let i = 0; i < 3; i++) {
    const [x, y, k] = [c + rand() * 0.94, r + rand() * 0.94, 0.014 + rand() * 0.03];
    pave(g, { x0: x, y0: y, x1: x + k * 1.6, y1: y + k }, rand() > 0.45 ? 0x726c66 : 0xd8d3c8, 0.4);
  }
  if (c % 2 === 0) pave(g, { x0: c - 0.012, x1: c + 0.012, y0: r, y1: r + 1 }, 0x6b655f, 0.75);
}

// The breakwater's walk: long granite slabs laid across it.
function wallSurface(g: G, c: number, r: number): void {
  pave(g, { x0: c, y0: r, x1: c + 1, y1: r + 1 }, 0x8b8478);
  for (let i = 0; i < 3; i++) {
    const rand = rng(c * 131 + i * 17 + r * 7);
    const split = 0.3 + rand() * 0.4;
    for (const [a, b] of [[0, split], [split, 1]] as const) {
      const tone = [0xbab2a3, 0xafa899, 0xc5bdae, 0xa69f93][Math.floor(rand() * 4)] ?? 0xbab2a3;
      pave(g, { x0: c + i / 3 + 0.012, x1: c + (i + 1) / 3 - 0.012, y0: r + a + 0.012, y1: r + b - 0.012 }, tone);
    }
  }
}

/** Lays one block of the waterfront, `size` tiles wide: decks, walls, copings, ladders and fenders; false if it has none. */
export function drawQuays(g: G, cx: number, cy: number, size = CHUNK): boolean {
  let any = false;
  const tiles: [number, number][] = [];
  for (let r = cy * size; r < (cy + 1) * size; r++) for (let c = cx * size; c < (cx + 1) * size; c++) if (dockEdgeAt(c, r)) tiles.push([c, r]);
  for (const [c, r] of tiles) {
    const deck = dockDeckAt(c, r);
    if (deck === 'mole') moleSurface(g, c, r);
    else if (deck === 'wall') wallSurface(g, c, r);
    else if (deck === 'jetty') layBoards(g, { x0: c, y0: r, x1: c + 1, y1: r + 1 }, 'x', c * 811 + r * 977);
    any = true;
  }
  for (const [c, r] of tiles) {
    const jetty = timber(c, r);
    const stone = dockDeckAt(c, r) === 'mole' ? CONCRETE : GRANITE;
    for (const [dc, dr] of [[-1, 0], [0, -1], [1, 0], [0, 1]] as const) {
      const beside = timber(c + dc, r + dr);
      if (!wet(c + dc, r + dr)) {
        // Stone meets boards along a kerb sunk flush with both.
        if (!jetty && beside) pave(g, dr > 0 ? { x0: c, x1: c + 1, y0: r + 0.9, y1: r + 1 } : dr < 0 ? { x0: c, x1: c + 1, y0: r, y1: r + 0.1 } : dc < 0 ? { x0: c, x1: c + 0.14, y0: r, y1: r + 1 } : { x0: c + 0.86, x1: c + 1, y0: r, y1: r + 1 }, shade(stone, 0.14));
        continue;
      }
      if (dc + dr > 0) {
        if (jetty) trestle(g, c, r, dc > 0);
        else wall(g, c, r, dc > 0, shade(stone, 0.2));
      }
      if (jetty) bullRail(g, c, r, dc, dr);
      else coping(g, c, r, dc, dr, stone);
    }
  }
  for (const [c, r] of tiles) {
    const gear = wallGearAt(c, r);
    if (gear?.kind === 'ladder') ladder(g, gear.x, gear.y);
    else if (gear !== null) fender(g, gear.x, gear.y, gear.radius);
  }
  return any;
}

// The raised timber along a jetty's edge that keeps a barrow out of the sea.
function bullRail(g: G, c: number, r: number, dc: number, dr: number): void {
  const k = 0.13;
  const [x0, x1] = dc > 0 ? [c + 1 - k, c + 1] : dc < 0 ? [c, c + k] : [c + 0.03, c + 0.97];
  const [y0, y1] = dr > 0 ? [r + 1 - k, r + 1] : dr < 0 ? [r, r + k] : [r + 0.03, r + 0.97];
  outOf('wood', () => { prism(g, x0, y0, x1, y1, 0, 4, 0x8a5f40, 0xb88a60); });
}

/** What a thing along the quays is. */
export type FixtureKind = 'bollard' | 'pile' | 'buoy' | 'beacon' | 'lamp' | 'coil';

/** Something upright along the quays: how to draw it, where it stands and how high it reaches, in tiles. */
export interface Fixture {
  readonly kind: FixtureKind;
  /** Whether there is rope round it. */
  readonly roped?: boolean;
  /** The colour of a beacon's light. */
  readonly color?: number;
  readonly draw: (g: G) => void;
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly high: number;
}

// A cast-iron bollard, with a bight of rope round it when a boat is tied up.
function drawBollard(g: G, x: number, y: number, tied = false): void {
  groundShadow(g, x + 0.03, y, 0.17, 0.15, 0.26);
  outOf('steel', () => {
    drum(g, x, y, 0, 0.14, 0.05, 0x55535c, 0x66646d);
    drum(g, x, y, 0.05, 0.09, 0.17, IRON);
  });
  if (tied) for (const z of [0.1, 0.14, 0.18]) drum(g, x, y, z, 0.115, 0.03, 0xc9ab76, 0xd8bd8a);
  outOf('steel', () => { drum(g, x, y, 0.22, 0.135, 0.06, 0x4a4952, 0x77757f); });
}

// A pile standing up through the edge of a jetty, capped white so it shows at night.
function pileHead(g: G, x: number, y: number, rope: boolean): void {
  outOf('planks', () => { drum(g, x, y, 0, 0.085, 0.4, PILE); });
  drum(g, x, y, 0.4, 0.092, 0.05, 0xe9e4d8, 0xf4f0e6);
  if (rope) for (const z of [0.16, 0.2, 0.24]) drum(g, x, y, z, 0.1, 0.034, 0xc9ab76, 0xd8bd8a);
}

// A harbour lamp: a slim iron post with a hooded head over the water.
function drawQuayLamp(g: G, x: number, y: number, lean: 1 | -1 = 1): void {
  groundShadow(g, x + 0.04, y, 0.2, 0.16, 0.22);
  slab(g, { at: [x, y, 0], size: [0.2, 0.2, 0.16] }, 0x4d5660);
  rod(g, [x, y, 0.16], [x, y, 2], 2.6, 0x3a4550);
  rod(g, [x - 0.012, y + 0.012, 0.16], [x - 0.012, y + 0.012, 2], 0.8, 0x71808d);
  rod(g, [x, y, 1.96], [x + 0.3 * lean, y, 2.14], 2, 0x3a4550);
  const head: V3 = [x + 0.38 * lean, y, 2.04];
  slab(g, { at: [head[0], head[1], head[2] + 0.05], size: [0.3, 0.18, 0.06] }, 0x2d3640);
  slab(g, { at: head, size: [0.24, 0.13, 0.05] }, 0xffe9b0);
  const glow = at(head[0], head[1], 1.98);
  g.fillStyle(0xffe3a0, 0.14);
  g.fillCircle(glow.x, glow.y, 13 * S);
}

// A lifebuoy on its red and white stand.
function drawLifebuoy(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.03, y, 0.16, 0.12, 0.2);
  rod(g, [x, y, 0], [x, y, 0.94], 2.6, 0xf0ebe0);
  slab(g, { at: [x, y + 0.02, 0.36], size: [0.44, 0.05, 0.5] }, 0xd8473a);
  const middle: V3 = [x, y + 0.06, 0.61];
  const ring = (radius: number, from: number, to: number): ReturnType<typeof at>[] => Array.from({ length: 9 }, (_, i) => {
    const a = from + ((to - from) * i) / 8;
    return at(middle[0] + Math.cos(a) * radius, middle[1], middle[2] + Math.sin(a) * radius);
  });
  for (let i = 0; i < 8; i++) {
    const [a, b] = [(i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2];
    fill(g, i % 2 === 0 ? 0xf7f3ea : 0xe8573f, [...ring(0.19, a, b), ...ring(0.105, b, a)]);
  }
}

/** The glow round the lamp of a mole's light, `wide` times as wide as it is seen from above. */
export function drawMoleGlow(g: G, x: number, y: number, color: number, wide = 1): void {
  const lamp = at(x, y, 1.42);
  g.fillStyle(lit(color, 0.3), 0.2);
  g.fillCircle(lamp.x, lamp.y, 15 * S * wide);
}

// The light on the end of a mole: a squat round tower, green to one side of the channel and red to the other.
function drawMoleLight(g: G, x: number, y: number, color: number): void {
  groundShadow(g, x + 0.08, y, 0.4, 0.34, 0.26);
  outOf('concrete', () => { drum(g, x, y, 0, 0.32, 0.12, 0x9a948a, 0xb5afa4); });
  outOf('steel', () => {
    drum(g, x, y, 0.12, 0.23, 0.5, 0xf1ede3);
    drum(g, x, y, 0.62, 0.23, 0.3, color);
    drum(g, x, y, 0.92, 0.23, 0.34, 0xf1ede3);
    drum(g, x, y, 1.26, 0.31, 0.05, 0x4a4f57, 0x5d636c);
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rod(g, [x + Math.cos(a) * 0.29, y + Math.sin(a) * 0.29, 1.31], [x + Math.cos(a) * 0.29, y + Math.sin(a) * 0.29, 1.5], 0.9, 0x3b4149);
  }
  drum(g, x, y, 1.31, 0.14, 0.2, lit(color, 0.45), lit(color, 0.6));
  drum(g, x, y, 1.51, 0.18, 0.05, 0x3b4149, 0x4a4f57);
  drawMoleGlow(g, x, y, color);
  fill(g, 0x59636d, [at(x - 0.07, y + 0.24, 0.12), at(x + 0.07, y + 0.24, 0.12), at(x + 0.07, y + 0.24, 0.5), at(x - 0.07, y + 0.24, 0.5)]);
}

// Coils of rope and a stack of fish boxes left on the boards.
function ropeCoil(g: G, x: number, y: number, color: number): void {
  for (let i = 0; i < 4; i++) {
    const p = at(x, y, i * 0.035);
    g.fillStyle(i % 2 === 0 ? shade(color, 0.2) : color, 1);
    g.fillEllipse(p.x, p.y, 0.19 * ROUND * 2, 0.19 * ROUND);
  }
  const hole = at(x, y, 0.13);
  g.fillStyle(0x4a3527, 1);
  g.fillEllipse(hole.x, hole.y, 0.08 * ROUND * 2, 0.08 * ROUND);
}

/** Where a harbour lamp stands and shines: pole foot under its head, glowing bulb in tiles, and light colours. */
export interface HarbourLamp {
  readonly base: readonly [number, number];
  readonly foot: readonly [number, number];
  readonly head: readonly [number, number, number];
  readonly color: number;
  readonly bulb: number;
  readonly kind: 'jetty' | 'mole';
}

const jettyLampSpots = ({ c0, r0, r1 }: Box): readonly (readonly [number, number])[] => [
  [c0 + 0.3, r0 + 0.22],
  [c0 + 8.6, r1 + 0.78],
];

const moleLampSpot = (mole: Box): readonly [number, number] => [mole.c0 + 0.42, mole.r0 + 0.62];

/** Every harbour lamp on the Reef Docks' jetties and the two mole beacons at the channel mouth. */
export function harbourLamps(): readonly HarbourLamp[] {
  const out: HarbourLamp[] = [];
  const [north, south] = MOLES;
  for (const [mole, color] of [[north, 0x3f9f6a], [south, 0xd0483c]] as const) {
    if (mole === undefined) continue;
    const [x, y] = moleLampSpot(mole);
    out.push({ base: [x, y], foot: [x, y], head: [x, y, 1.42 * TALL], color, bulb: lit(color, 0.45), kind: 'mole' });
  }
  for (const jetty of JETTIES) {
    for (const [x, y] of jettyLampSpots(jetty)) {
      out.push({ base: [x, y], foot: [x + 0.38, y], head: [x + 0.38, y, 1.98 * TALL], color: 0xffb45e, bulb: 0xffe7b8, kind: 'jetty' });
    }
  }
  return out;
}

/** Where the bollards stand along the terminal's apron; the ship lies on the first and the last. */
export const QUAY_BOLLARDS = [11.6, 13.9, 16.2, 18.4, 20.7] as const;

/**
 * The upright things along the quays, moles and jetties: bollards, pile heads, lifebuoys, the two mole lights and, unless
 * `lamps` is false, the jetties' lamps.
 */
export function quayFixtures(lamps = true): readonly Fixture[] {
  const out: Fixture[] = [];
  const bollard = (x: number, y: number, tied = false): void => {
    out.push({ kind: 'bollard', roped: tied, x, y, wide: 0.3, high: 0.4, draw: (g) => { drawBollard(g, x, y, tied); } });
  };
  for (const [y, tied] of [[41.3, true], [45.1, false], [50.4, false], [53.2, false], [60.5, false], [66.4, false], [70.9, false], [74.4, false]] as const) bollard(22.2, y, tied);
  for (const x of QUAY_BOLLARDS) bollard(x, BERTH.r0 - 0.21, x < 13 || x > 20);
  for (const x of [17.5, 20.5]) bollard(x, 75.2);
  const [north, south] = MOLES;
  if (north !== undefined) for (const dx of [2.2, 5.4, 8.6]) bollard(north.c0 + dx, north.r0 + 0.2);
  if (south !== undefined) for (const dx of [2.4, 6, 9.6]) for (const y of [south.r0 + 0.2, south.r1 + 0.8]) bollard(south.c0 + dx, y);
  for (const lamp of harbourLamps()) {
    const [x, y] = lamp.base;
    if (lamp.kind === 'mole') out.push({ kind: 'beacon', color: lamp.color, x, y, wide: 0.7, high: 1.8, draw: (g) => { drawMoleLight(g, x, y, lamp.color); } });
    else if (lamps) out.push({ kind: 'lamp', x, y, wide: 0.9, high: 2.4, draw: (g) => { drawQuayLamp(g, x, y); } });
  }
  for (const [i, { c0, r0, c1, r1 }] of JETTIES.entries()) {
    for (let x = c0 + 0.08; x < c1 + 1; x += 2.98) {
      for (const y of [r0 + 0.06, r1 + 0.94]) {
        // Where a mole runs alongside, the jetty has no north edge of its own.
        if (y < r1 && !wet(Math.floor(x), r0 - 1)) continue;
        const roped = Math.round(x + y) % 3 === 0;
        out.push({ kind: 'pile', roped, x, y, wide: 0.24, high: 0.6, draw: (g) => { pileHead(g, x, y, roped); } });
      }
    }
    const [bx, by] = [c1 + 0.5, r1 + 0.76];
    out.push({ kind: 'buoy', x: bx, y: by, wide: 0.5, high: 1, draw: (g) => { drawLifebuoy(g, bx, by); } });
    const [rx, ry] = [c0 + 4.4 + i, r1 + 0.66];
    out.push({ kind: 'coil', x: rx, y: ry, wide: 0.5, high: 0.3, draw: (g) => { ropeCoil(g, rx, ry, 0xc9ab76); } });
  }
  out.push({ kind: 'buoy', x: 21.3, y: 62.28, wide: 0.5, high: 1, draw: (g) => { drawLifebuoy(g, 21.3, 62.28); } });
  return out;
}

/** One tile of the breakwater's edge, or of the lighthouse's rock, and which way the sea lies from it. */
export interface RockyEdge {
  readonly c: number;
  readonly r: number;
  readonly dc: -1 | 0 | 1;
  readonly dr: -1 | 0 | 1;
}

const SEAWARD = [[0, -1], [-1, 0], [1, 0], [0, 1]] as const;

/** Every edge that boulders are heaped along. */
export function rockyEdges(): readonly RockyEdge[] {
  const out: RockyEdge[] = [];
  for (let r = 71; r <= SEA_WALL.r1; r++) {
    for (let c = 1; c <= SEA_WALL.c1; c++) {
      if (!wet(c, r)) for (const [dc, dr] of SEAWARD) if (wet(c + dc, r + dr)) out.push({ c, r, dc, dr });
    }
  }
  return out;
}

// The boulders heaped along the breakwater and round the lighthouse's rock, back to front: middle, size and a number for shape.
function breakwaterRocks(): readonly { readonly x: number; readonly y: number; readonly wide: number; readonly seed: number }[] {
  const rocks: { x: number; y: number; wide: number; seed: number }[] = [];
  const chances = new Map<number, () => number>();
  for (const { c, r, dc, dr } of rockyEdges()) {
    const tileNumber = c * 2221 + r * 911;
    const rand = chances.get(tileNumber) ?? rng(tileNumber);
    chances.set(tileNumber, rand);
    // Rocks before a wall the viewer sees lie further out, so the wall's foot stays covered.
    const near = dc + dr > 0;
    for (let i = 0; i < 4; i++) {
      const along = (i + rand() * 0.9) / 4;
      const far = i % 2 === 1;
      const out = (near ? 0.2 : 0.06) + (far ? 0.26 + rand() * 0.3 : rand() * 0.16);
      rocks.push({ x: dr !== 0 ? c + along : dc < 0 ? c - out : c + 1 + out, y: dr === 0 ? r + along : dr < 0 ? r - out : r + 1 + out, wide: far ? 0.13 + rand() * 0.14 : 0.18 + rand() * 0.17, seed: Math.floor(rand() * 1e6) });
    }
  }
  return rocks.sort((a, b) => a.x + a.y - b.x - b.y);
}

/** Draws the breakwater's boulders lying in one block `size` tiles wide, out in the water where nobody walks; false if it has none. */
export function drawBreakwaterRocks(g: G, cx: number, cy: number, size = CHUNK): boolean {
  const rocks = breakwaterRocks().filter(({ x, y }) => Math.floor(x / size) === cx && Math.floor(y / size) === cy);
  for (const { x, y, wide } of rocks) {
    const p = at(x, y);
    g.fillStyle(0xe9f6f4, 0.36);
    g.fillEllipse(p.x - 1 * S, p.y + 1 * S, wide * ROUND * 2.7, wide * ROUND * 1.4, 14);
  }
  for (const { x, y, wide, seed } of rocks) {
    const rand = rng(seed);
    const stone = [0x8f8b8e, 0xa39b90, 0x7d808b, 0xaaa195][seed % 4] ?? 0x8f8b8e;
    // The wet foot of the rock, then the dry stone.
    outOf('stone', () => {
      drum(g, x, y, 0, wide * 0.98, wide * 0.12, mix(0x3b4a42, stone, 0.22), mix(0x3b4a42, stone, 0.22));
      mound(g, x, y, wide, wide * (0.6 + rand() * 0.5), stone, rand, 5 + (seed % 2), wide * 0.08, 'boulder');
    });
  }
  return rocks.length > 0;
}
