// What stands and floats along the quays, moles and jetties in the street view: bollards, pile heads, lifebuoys, the mole
// lights, rope, rails, tyres, ladders, buoys, the boats' lines and loose cargo. The models come from
// tools/blender/quayside.py and tools/blender/quaysideCargo.py. Where things stand is what the city's own drawings say;
// which of its shapes a thing has goes by its place among its kind, so that no two neighbours are alike.
import { DOCK_GROUND, JETTIES, LOOSE_CARGO, MOORINGS, type LooseKind, type Mooring } from '@byzantine-council/shared/city';
import { AFLOAT, BOAT_LOOKS, BOAT_SCALE, mooringEnds } from '../city/docksLife.js';
import { jettyEdgeAt, quayFixtures, wallGearAt, type Fixture } from '../city/quayArt.js';
import { STILL_AT, type DockPiece } from './dockside.js';
import { groundHeight } from './ground.js';
import { isWet } from './groundLevels.js';
import { BONE_FLOATS } from './sculpt.js';
import { setBone } from './sculptPass.js';
import { SEA_LEVEL } from './types.js';
import { leanBone, swellAt } from './vehicles.js';

type Way = readonly [dc: number, dr: number];
type Shade = NonNullable<DockPiece['shade']>;

const WAYS: readonly Way[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** How far under the deck the nought of what hangs on a wall lies; quayside.py says the same with `DEEP`. */
export const HUNG = 0.45;
/** How high a jetty's rail stands, as in quayside.py. */
const RAIL_HIGH = 0.102;
// The middle of a rail, inwards from the edge the lines are drawn to.
const RAIL_IN = 0.006;

const BOLLARDS = ['tee', 'hook', 'cannon', 'bitt', 'horn'] as const;
const PILES = { bare: ['cap', 'band', 'raked'], roped: ['turns', 'hitch'] } as const;
const COILS = ['mat', 'stack', 'heap'] as const;
const LIFEBUOYS = ['box', 'line'] as const;
// Each pile head is turned by this much more than the one before.
const PILE_TURN = 2.2;
const SHADES: Readonly<Partial<Record<Fixture['kind'], Shade>>> = {
  bollard: [0.2, 0.2, 0.4], pile: [0.13, 0.13, 0.3], buoy: [0.2, 0.13, 0.32], beacon: [0.42, 0.42, 0.4], coil: [0.23, 0.23, 0.36],
};
const GREEN = 0x3f9f6a;

const pick = <T>(shapes: readonly [T, ...T[]], i: number): T => shapes[i % shapes.length] ?? shapes[0];

/** The heading from a place on a quay to the water nearest to it. */
export function toWater(x: number, y: number): number {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const off = ([dc, dr]: Way): number => (dc > 0 ? c + 1 - x : dc < 0 ? x - c : dr > 0 ? r + 1 - y : y - r);
  const [near] = WAYS.filter(([dc, dr]) => isWet(c + dc, r + dr)).sort((a, b) => off(a) - off(b));
  return near === undefined ? 0 : Math.atan2(near[1], near[0]);
}

function fixturePieces(): readonly DockPiece[] {
  const met = new Map<string, number>();
  const next = (kind: string): number => {
    const i = met.get(kind) ?? 0;
    met.set(kind, i + 1);
    return i;
  };
  return quayFixtures(false).flatMap(({ kind, x, y, roped = false, color }): DockPiece[] => {
    const shade = SHADES[kind];
    const piece = (model: string, heading = 0): DockPiece[] => [{ model: `dock-${model}`, x, y, heading, on: 'ground', ...(shade === undefined ? {} : { shade }) }];
    switch (kind) {
      case 'bollard':
        return piece(`bollard-${pick(BOLLARDS, next(kind))}${roped ? '-tied' : ''}`, toWater(x, y));
      case 'pile': {
        const i = next(roped ? 'roped' : 'bare');
        return piece(`pile-${roped ? pick(PILES.roped, i) : pick(PILES.bare, i)}`, i * PILE_TURN);
      }
      case 'buoy':
        return piece(`lifebuoy-${pick(LIFEBUOYS, next(kind))}`);
      case 'beacon':
        return piece(color === GREEN ? 'light-green' : 'light-red');
      case 'coil':
        return piece(`coil-${pick(COILS, next(kind))}`);
      case 'lamp':
        return [];
    }
  });
}

/** What hangs on the walls of the docks: tyres and ladders. */
function wallPieces(): readonly DockPiece[] {
  const out: DockPiece[] = [];
  let tyres = 0;
  for (const [c, r] of dockTiles()) {
    const gear = wallGearAt(c, r);
    if (gear === null) continue;
    const { kind, jetty, x, y } = gear;
    const model = kind === 'ladder' ? (jetty ? 'dock-ladder-jetty' : 'dock-ladder-quay') : jetty ? 'dock-fender-jetty' : pick(['dock-fender-tyre', 'dock-fender-log'], tyres++);
    out.push({ model, x, y, heading: 0, on: groundHeight(c + 0.5, r + 0.5) - HUNG });
  }
  return out;
}

function* dockTiles(): Generator<readonly [number, number], void> {
  const { c0, r0, c1, r1 } = DOCK_GROUND;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) yield [c, r];
}

/** The rails, piles and braces along the jetties' edges, two tiles at a time. */
function edgePieces(): readonly DockPiece[] {
  const out: DockPiece[] = [];
  const on = -HUNG;
  for (const [i, { c0, r0, c1, r1 }] of JETTIES.entries()) {
    for (const [row, dr, y, heading] of [[r0, -1, r0, Math.PI], [r1, 1, r1 + 1, 0]] as const) {
      for (let c = c0; c < c1; c += 2) {
        if (!jettyEdgeAt(c, row, 0, dr)) continue;
        out.push({ model: pick(['dock-edge-long', 'dock-edge-scarfed'], c / 2 + i + (dr > 0 ? 1 : 0)), x: c + 1, y, heading, on });
      }
    }
    out.push({ model: 'dock-edge-end', x: c0, y: r0 + 1, heading: Math.PI / 2, on });
  }
  return out;
}

// ---------- Afloat ----------

// The buoys by their colours as drawn. A tall one leans further than a ship and a small one bobs further.
const BUOYS = { 0xcf4a44: ['channel-can'], 0x3f9266: ['channel-cone'], 0xe8823c: ['mooring-ball', 'mooring-cask'], 0xf0c65a: ['mooring-pear'] } as const;
const LEAN = { big: 2.6, small: 4 } as const;
const BOB = { big: 1, small: 1.2 } as const;
/** How a channel buoy's lamp flashes, in seconds: how long one round takes, how much of it the lamp is lit and how soon it is dark again. */
export const FLASH = { every: 3, lit: 0.9, fade: 0.15, apart: 0.8 } as const;
// Every buoy has swung round its chain its own way.
const SWUNG = 1.9;
// The boats take the swell by the seeds of their paint; the buoys by numbers after those.
const BUOY_SEEDS = 40;

const flat = { up: 0, roll: 0, pitch: 0 } as const;
// Those who ask for less motion see everything at that one moment, and the ships on an even keel.
const swellOr = (seconds: number, seed: number): ReturnType<typeof swellAt> => (seconds === STILL_AT ? flat : swellAt(seconds, seed));

// How high over the water a channel buoy's lamp has its middle, as in quayside.py.
const LAMP_UP = 1.066;

// Makes what hangs on a bone smaller round a place `up` its axis.
function shrinkBone(bones: Float32Array, bone: number, up: number, by: number): void {
  const [xx = 1, yx = 0, zx = 0, x = 0, xy = 0, yy = 1, zy = 0, y = 0, xz = 0, yz = 0, zz = 1, z = 0] = bones.subarray(bone * BONE_FLOATS, (bone + 1) * BONE_FLOATS);
  const off = up * (1 - by);
  setBone(bones, bone, [xx * by, xy * by, xz * by], [yx * by, yy * by, yz * by], [zx * by, zy * by, zz * by], [x + zx * off, y + zy * off, z + zz * off]);
}

// How much of the lamp shows, from 0 to 1: it comes on and goes out over a moment.
function litAt(seconds: number): number {
  const at = seconds % FLASH.every;
  return Math.max(0, Math.min(1, at / FLASH.fade, (FLASH.lit + FLASH.fade - at) / FLASH.fade));
}

function buoyPieces(): readonly DockPiece[] {
  const met = new Map<number, number>();
  return AFLOAT.map(({ x, y, color, big }, i): DockPiece => {
    const nth = met.get(color) ?? 0;
    met.set(color, nth + 1);
    const [lean, bob] = big ? [LEAN.big, BOB.big] : [LEAN.small, BOB.small];
    return {
      model: `dock-${pick<string>(BUOYS[color], nth)}`, x, y, heading: i * SWUNG, on: 'sea',
      moves: (seconds, bones, names) => {
        const { up, roll, pitch } = swellOr(seconds, BUOY_SEEDS + i);
        const over = { roll: roll * lean, pitch: pitch * lean * 2 };
        for (let bone = 0; bone < names.length; bone++) leanBone(bones, bone, over);
        const lamp = names.indexOf('flash');
        const lit = seconds === STILL_AT ? 1 : litAt(seconds + i * FLASH.apart);
        if (lamp >= 0) shrinkBone(bones, lamp, LAMP_UP, lit);
        return { up: up * bob };
      },
    };
  });
}

/**
 * Where a boat's rail takes a line, by the seed of her paint: how far ahead of her middle, how far out to the side and how high
 * over the water, in the tiles she was built in. They have to agree with the ships' models.
 */
export const BOAT_RAILS: Readonly<Record<(typeof BOAT_LOOKS)[number], { readonly bow: Point; readonly stern: Point }>> = {
  26: { bow: [0.56, 0.19, 0.354], stern: [-0.58, 0.305, 0.298] },
  9: { bow: [0.56, 0.21, 0.349], stern: [-0.58, 0.305, 0.293] },
  14: { bow: [0.56, 0.21, 0.36], stern: [-0.58, 0.305, 0.305] },
  6: { bow: [0.56, 0.215, 0.366], stern: [-0.58, 0.305, 0.311] },
  1: { bow: [0.56, 0.17, 0.342], stern: [-0.58, 0.305, 0.286] },
  12: { bow: [0.56, 0.165, 0.345], stern: [-0.58, 0.305, 0.288] },
};
type Point = readonly [ahead: number, side: number, up: number];

/** The two lines as they were made: how far their far end lies ahead of the near one, and how much higher, as in quayside.py. */
export const LINES = { bow: { model: 'dock-line-bow', long: 0.79, high: 0.12 }, stern: { model: 'dock-line-stern', long: 0.7, high: 0.04 } } as const;

/** Where a line is on board a boat, in tiles east, south and up: `seconds` into the day as she rides the swell. */
function onBoard({ x, y, heading }: Mooring, seed: number, [ahead, side, high]: Point, toJetty: number, seconds: number): Point {
  const { up, roll, pitch } = swellOr(seconds, seed);
  const way = heading === 'e' ? 1 : -1;
  const across = side * toJetty * way;
  const [u, v, w] = [ahead - pitch * high, across - roll * high, high + pitch * ahead + roll * across].map((n) => n * BOAT_SCALE) as [number, number, number];
  return [x + way * u, y + way * v, SEA_LEVEL + w + up];
}

/** The two lines each boat lies on, made fast on the rail of her jetty; their far ends go with her. */
function linePieces(): readonly DockPiece[] {
  return MOORINGS.flatMap((mooring, i) => {
    const seed = BOAT_LOOKS[i];
    if (seed === undefined) return [];
    return mooringEnds(mooring, JETTIES).map(({ jetty: [x, edge] }): DockPiece => {
      const toJetty = Math.sign(edge - mooring.y);
      const end = x > mooring.x === (mooring.heading === 'e') ? 'bow' : 'stern';
      const { model, long, high } = LINES[end];
      const rail = BOAT_RAILS[seed][end];
      const y = edge + toJetty * RAIL_IN;
      const [bx, by] = onBoard(mooring, seed, rail, toJetty, STILL_AT);
      const heading = Math.atan2(by - y, bx - x);
      const [c, s] = [Math.cos(heading), Math.sin(heading)];
      return {
        model, x, y, heading, on: RAIL_HIGH,
        moves: (seconds, bones, names) => {
          const [ex, ey, ez] = onBoard(mooring, seed, rail, toJetty, seconds);
          const off: Point = [(ex - x) * c + (ey - y) * s - long, (ey - y) * c - (ex - x) * s, ez - RAIL_HIGH - high];
          // The rope is stretched and slanted from its near end, which stays, to its far end.
          setBone(bones, names.indexOf('line'), [1 + off[0] / long, off[1] / long, off[2] / long], [0, 1, 0], [0, 0, 1], [0, 0, 0]);
          setBone(bones, names.indexOf('aboard'), [1, 0, 0], [0, 1, 0], [0, 0, 1], off);
          return {};
        },
      };
    });
  });
}

// ---------- Loose cargo ----------

const CARGO: Readonly<Record<LooseKind, readonly [string, ...string[]]>> = {
  drums: ['drums-strapped', 'drums-lying', 'drums-netted'],
  pallets: ['pallets-sacks', 'pallets-leaning', 'pallets-heap'],
  crates: ['crates-stacked', 'crates-long', 'crates-barred'],
  reel: ['reel-flat', 'reel-standing'],
};
const CARGO_SHADE: Shade = [0.5, 0.47, 0.42];

function cargoPieces(): readonly DockPiece[] {
  const met = new Map<LooseKind, number>();
  return LOOSE_CARGO.map(({ kind, c, r }): DockPiece => {
    const nth = met.get(kind) ?? 0;
    met.set(kind, nth + 1);
    return { model: `dock-${pick(CARGO[kind], nth)}`, x: c + 0.5, y: r + 0.5, heading: 0, on: 'ground', shade: CARGO_SHADE };
  });
}

/** What stands along the docks' water and in their yards. */
export function quayPieces(): readonly DockPiece[] {
  return [...fixturePieces(), ...edgePieces(), ...wallPieces(), ...buoyPieces(), ...linePieces(), ...cargoPieces()];
}
