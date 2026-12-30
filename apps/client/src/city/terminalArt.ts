// The container terminal: the ship alongside, the crane that works her, the fence that keeps everyone else out, the gate
// hut and the boxes waiting ashore. Moving parts are drawn for a pose, so the same code serves a still quay and a busy one.
import { BERTH, TERMINAL } from '@byzantine-council/shared/city';
import { P } from '../game/isoShapes.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { solidOf } from '../game/solid.js';
import { BOX, LIVERIES, drawContainerBox, liveryOf } from './containerArt.js';
import { CRANE_RAILS } from './docksGround.js';
import { BAYS, LIFT, type GantryMoment } from './gantryCycle.js';
import { QUAY_BOLLARDS } from './quayArt.js';
import { TALL, at, drum, fill, groundShadow, rod, slab, toned, type G, type Pt, type V3 } from './scrapShapes.js';
import { letters, lettersAspect } from './strokeFont.js';

const S = ART_SCALE;
const CRANE_RED = 0xc7503c;
const CRANE_TIP = 0xf3ecdd;
const HULL = 0x274a61;
const BOOT = 0xa5413a;
const WHITE = 0xf1ece0;

/** The ship: her middle, how far it is to her bow or stern, half her beam, and how high her deck and the boxes on it stand, in tiles. */
export const SHIP = { x: BERTH.c0 + 6.62, y: 42.3, long: 6.2, half: 1.14, deck: 0.66, hatch: 0.74 } as const;

// Half her breadth at `u` from -1 at the stern to 1 at the bow, at the rail or at the waterline, where she is finer.
function breadth(u: number, low = false): number {
  const bow = u > 0.56 ? Math.sqrt(Math.max(0, 1 - ((u - 0.56) / 0.44) ** 2.1)) : 1;
  const stern = u < -0.8 ? 1 - 0.1 * ((-0.8 - u) / 0.2) ** 2 : 1;
  const flare = low ? 1 - 0.2 * Math.max(0, (u - 0.3) / 0.7) ** 1.4 : 1;
  return SHIP.half * bow * stern * flare;
}
const railAt = (u: number): number => SHIP.deck + (u > 0.66 ? 0.36 * Math.min(1, (u - 0.66) / 0.08) : u < -0.82 ? 0.14 : 0) + 0.06 * u * u;
// Her bow points west, out to sea.
const shipX = (u: number, low = false): number => SHIP.x - u * SHIP.long * (low && u > 0 ? 1 - 0.035 * u * u : 1);

/** Her hull, deck, house and the boxes that stay aboard, with the mooring lines that hold her. */
export function drawBoxShip(g: G): void {
  const { y, deck, hatch } = SHIP;
  const steps = 30;
  const stations = Array.from({ length: steps + 1 }, (_, i) => -1 + (i / steps) * 2);
  // A point on her side: `s` runs from the water at 0 to the rail at 1.
  const skin = (u: number, s: number, side = 1): V3 => {
    const flare = s ** 0.7;
    return [shipX(u, true) + (shipX(u) - shipX(u, true)) * flare, y + side * (breadth(u, true) + (breadth(u) - breadth(u, true)) * flare), railAt(u) * s];
  };
  const spot = (p: V3): Pt => at(...p);
  fill(g, 0x0b2238, [...stations.map((u) => spot([shipX(u) + 0.5, y + breadth(u) * 1.02 + 0.16, 0])), spot([shipX(-1) + 0.62, y - 0.9, 0])], 0.2);
  // Her lines go ashore behind her, so they are drawn before anything that hides them.
  const [first, last] = [QUAY_BOLLARDS[0], QUAY_BOLLARDS[4]];
  const post = BERTH.r0 - 0.21;
  for (const [u, v, x] of [[0.9, 0.5, first], [0.8, 0.9, first], [-0.97, 0.8, last], [-0.9, 1, last]] as const) mooringLine(g, [shipX(u), y - v, railAt(u)], [x, post, 0.18]);
  const bands = [[0, 0.16, BOOT], [0.16, 0.2, WHITE], [0.2, 0.86, HULL], [0.86, 1, lit(HULL, 0.14)]] as const;
  // Only a view in 3D ever sees the side she turns to the quay.
  const sides = solidOf(g) === null ? ([1] as const) : ([1, -1] as const);
  for (let i = steps - 1; i >= 0; i--) {
    const [u0, u1] = [stations[i] ?? 0, stations[i + 1] ?? 0];
    // Towards the bow her side turns away to the west.
    const turn = Math.atan2(breadth(u0) - breadth(u1), Math.max(0.01, shipX(u0) - shipX(u1)));
    for (const side of sides) {
      for (const [s0, s1, color] of bands) {
        const n: V3 = [-Math.sin(turn) * 0.8, side * Math.cos(turn), -0.1];
        fill(g, toned(color, n), [skin(u0, s0, side), skin(u1, s0, side), skin(u1, s1, side), skin(u0, s1, side)].map(spot));
      }
    }
  }
  const transom = [skin(-1, 0, -1), skin(-1, 0, 1), skin(-1, 1, 1), skin(-1, 1, -1)].map(spot);
  fill(g, shade(HULL, 0.34), transom);
  fill(g, shade(BOOT, 0.34), [skin(-1, 0, -1), skin(-1, 0, 1), skin(-1, 0.16, 1), skin(-1, 0.16, -1)].map(spot));
  // Plates along her side, and a streak of rust below each opening.
  for (const side of sides) {
    for (const s of [0.42, 0.64]) for (let i = 0; i < steps; i += 1) rod(g, skin(stations[i] ?? 0, s, side), skin(stations[i + 1] ?? 0, s, side), 0.6, shade(HULL, 0.3), 0.5);
    for (const u of [-0.72, -0.3, 0.18, 0.5]) {
      fill(g, shade(HULL, 0.5), [skin(u - 0.012, 0.7, side), skin(u + 0.012, 0.7, side), skin(u + 0.012, 0.8, side), skin(u - 0.012, 0.8, side)].map(spot));
      fill(g, 0x8d5a42, [skin(u - 0.006, 0.34, side), skin(u + 0.008, 0.3, side), skin(u + 0.01, 0.7, side), skin(u - 0.008, 0.7, side)].map(spot), 0.55);
    }
    for (let i = 0; i < steps; i++) rod(g, skin(stations[i] ?? 0, 0, side), skin(stations[i + 1] ?? 0, 0, side), 1.6, 0xe6f6f6, 0.6);
  }
  // Her name forward and her line amidships, painted on her side. West is left, so letters run from the bow; seen from the
  // quay they run toward it.
  const painted = (text: string, from: number, high0: number, high: number, color: number, width: number): void => {
    const wide = high * lettersAspect(text);
    for (const side of sides) letters(g, text, (a, b) => at(from + (side > 0 ? a : 1 - a) * wide, y + side * (SHIP.half + 0.012), high0 + b * high), width, color);
  };
  painted('GANNET LINE', SHIP.x - 1.1, 0.22, 0.28, 0xf0c766, 2.3);
  painted('GANNET', SHIP.x - 3.3, 0.42, 0.13, WHITE, 1.4);
  letters(g, 'GANNET', (a, b) => at(shipX(-1) + 0.012, y + 0.36 - a * 0.72, 0.46 + b * 0.12), 1.3, WHITE);
  letters(g, 'PORT CONCORD', (a, b) => at(shipX(-1) + 0.012, y + 0.46 - a * 0.92, 0.32 + b * 0.07), 0.9, 0xd9d3c4);
  // Deck, with the raised forecastle ahead of the boxes.
  const edge = (side: number, from: number, to: number, z: (u: number) => number, inset: number): Pt[] => stations.filter((u) => u >= from && u <= to).map((u) => at(shipX(u), y + side * Math.max(0, breadth(u) - inset), z(u)));
  const deckOf = (from: number, to: number, z: (u: number) => number, color: number, inset = 0.05): void => {
    const far = edge(-1, from, to, z, inset);
    const near = edge(1, from, to, z, inset).reverse();
    // Filled as strips, since her deck is not a convex shape.
    for (let i = 0; i < far.length - 1; i++) {
      const [a, b, c, d] = [far[i], far[i + 1], near[near.length - 2 - i], near[near.length - 1 - i]];
      if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) fill(g, color, [a, b, c, d]);
    }
  };
  deckOf(-1, 1, railAt, lit(HULL, 0.5), 0);
  deckOf(-0.98, 0.68, () => deck - 0.02, 0x7c5046);
  deckOf(0.72, 0.985, (u) => railAt(u) - 0.02, 0x8a5c50);
  fill(g, shade(WHITE, 0.2), [at(shipX(0.7), y - breadth(0.7) + 0.06, deck), at(shipX(0.7), y + breadth(0.7) - 0.06, deck), at(shipX(0.7), y + breadth(0.7) - 0.06, railAt(0.74)), at(shipX(0.7), y - breadth(0.7) + 0.06, railAt(0.74))]);
  // Windlass, anchor chains and the foremast.
  const fore = railAt(0.84);
  for (const v of [-0.22, 0.22]) slab(g, { at: [shipX(0.82), y + v, fore], size: [0.16, 0.22, 0.16] }, 0x5f8f74);
  rod(g, [shipX(0.76), y, fore], [shipX(0.76), y, fore + 1.3], 2.4, WHITE);
  rod(g, [shipX(0.76), y - 0.2, fore + 1.06], [shipX(0.76), y + 0.2, fore + 1.06], 1.4, WHITE);
  for (const v of [-0.3, 0.3]) rod(g, [shipX(0.76), y, fore + 1.24], [shipX(0.93), y + v * 0.6, fore], 0.6, 0x4a4e55, 0.8);
  drum(g, shipX(0.76), y, fore + 1.3, 0.04, 0.07, 0xffe3a0);
  // Hatches down the middle, then everything on them from the bow aft.
  slab(g, { at: [(shipX(0.66) + shipX(-0.64)) / 2, y, deck - 0.02], size: [shipX(-0.64) - shipX(0.66), 1.86, hatch - deck + 0.02] }, 0x6f8c93, ({ side, quad }) => {
    if (side !== 'top') return;
    for (let i = 1; i < 14; i++) quad(i / 14 - 0.002, 0, i / 14 + 0.002, 1, 0x4f666c);
  });
  const rails = (side: number): void => {
    const posts = quality.current === 'low' ? 14 : 28;
    for (let i = 0; i < posts; i++) {
      const [u0, u1] = [-0.98 + (i / posts) * 1.95, -0.98 + ((i + 1) / posts) * 1.95];
      const foot = (u: number, z: number): V3 => [shipX(u), y + side * (breadth(u) - 0.03), railAt(u) + z];
      rod(g, foot(u0, 0.2), foot(u1, 0.2), 1.1, WHITE);
      rod(g, foot(u0, 0.1), foot(u1, 0.1), 0.6, WHITE, 0.8);
      rod(g, foot(u0, 0), foot(u0, 0.2), 0.8, WHITE);
    }
  };
  rails(-1);
  for (const [i, x] of BAY_X.entries()) {
    for (const [row, tiers] of [[-0.45, FAR_ROW[i] ?? 1], [0.44, NEAR_ROW[i] ?? 1]] as const) {
      for (let k = 0; k < tiers; k++) drawContainerBox(g, [x, y + row, hatch + k * LIFT.box], 2, liveryOf(i * 3 + (row > 0 ? 4 : 0) + k * 5 + 1), 500 + i * 7 + k);
    }
  }
  house(g);
  rails(1);
}

// Four bays of boxes, how high the rows on them stand, and where the crane has two of the near row to lift.
const BAY_X = [10.36, ...BAYS.map((bay) => bay.ship.x), 16.8] as const;
const FAR_ROW = [2, 2, 1, 2] as const;
const NEAR_ROW = [1, 1, 1, 2] as const;

/** A rope hanging in its own weight from a ship or boat to the quay. */
export function mooringLine(g: G, a: V3, b: V3, width = 1.1): void {
  const steps = 8;
  const sag = 0.16 + Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.04;
  const spot = (k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k - sag * 4 * k * (1 - k)];
  for (let i = 0; i < steps; i++) rod(g, spot(i / steps), spot((i + 1) / steps), width, 0xb89a68);
}

// The accommodation: four decks of cabins, the bridge across the top, funnel and masts, and the lifeboat on its slide.
function house(g: G): void {
  const { y, deck } = SHIP;
  const [x0, x1] = [18.06, 19.2];
  const mid = (x0 + x1) / 2;
  const floor = (z: number, high: number, wide: number, color: number): void => {
    slab(g, { at: [mid, y, z], size: [x1 - x0, wide, high] }, color, ({ side, quad }) => {
      if (side === 'top') return;
      const count = side === 'south' ? 4 : 7;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.28) / count;
        quad(u, 0.36, u + 0.44 / count, 0.74, (i * 5 + Math.round(z * 10)) % 6 === 0 ? 0xffd58a : 0x33506a);
      }
      quad(0, 0.92, 1, 1, shade(color, 0.14));
    });
  };
  slab(g, { at: [mid, y, deck - 0.02], size: [x1 - x0 + 0.1, 2.06, 0.14] }, 0x7f9aa2);
  for (let i = 0; i < 4; i++) floor(deck + 0.12 + i * 0.46, 0.46, 1.8 - i * 0.1, WHITE);
  const top = deck + 0.12 + 4 * 0.46;
  // The bridge, its wings out over her sides, dark glass right round.
  slab(g, { at: [mid - 0.1, y, top], size: [0.94, 2.34, 0.08] }, 0x2f6a86);
  slab(g, { at: [mid - 0.08, y, top + 0.08], size: [0.82, 1.6, 0.4] }, WHITE, ({ side, quad }) => {
    if (side === 'top') return;
    quad(0.04, 0.36, 0.96, 0.86, 0x22384a);
    for (const u of [0.22, 0.42, 0.62, 0.82]) quad(u, 0.36, u + 0.02, 0.86, WHITE);
    quad(0.06, 0.7, 0.5, 0.82, 0x6f9db2, 0.6);
  });
  for (const v of [-1.1, 1.1]) slab(g, { at: [mid - 0.12, y + v, top + 0.08], size: [0.5, 0.12, 0.22] }, WHITE);
  slab(g, { at: [mid - 0.08, y, top + 0.48], size: [0.96, 1.76, 0.06] }, 0xe1dac9);
  const roof = top + 0.54;
  rod(g, [mid - 0.2, y, roof], [mid - 0.2, y, roof + 0.9], 2.2, WHITE);
  rod(g, [mid - 0.2, y - 0.34, roof + 0.62], [mid - 0.2, y + 0.34, roof + 0.62], 1.6, WHITE);
  slab(g, { at: [mid - 0.2, y, roof + 0.4], size: [0.1, 0.5, 0.06], yaw: 0.5 }, 0xd9d3c4);
  drum(g, mid + 0.14, y - 0.4, roof, 0.12, 0.16, WHITE, WHITE, 0.08);
  // The funnel, in the line's colours.
  slab(g, { at: [19.5, y - 0.1, deck + 0.5], size: [0.42, 0.62, 1.5] }, HULL, ({ side, quad }) => {
    if (side === 'top') quad(0.16, 0.16, 0.84, 0.84, 0x1c1b22);
    else {
      quad(0, 0.44, 1, 0.72, 0xf0c766);
      quad(0, 0.9, 1, 1, 0x2a2830);
    }
  });
  for (const v of [-0.2, 0.04]) drum(g, 19.5, y + v, deck + 2, 0.06, 0.14, 0x2a2830);
  // A free-fall lifeboat, nose down over the stern.
  slab(g, { at: [19.64, y + 0.62, deck + 0.28], size: [0.62, 0.28, 0.24], pitch: 0.42 }, 0xe8743a, ({ side, quad }) => {
    if (side === 'south') for (const u of [0.2, 0.42, 0.64]) quad(u, 0.5, u + 0.12, 0.78, 0x2f3b46);
  });
  for (const x of [19.4, 19.84]) rod(g, [x, y + 0.62, deck], [x, y + 0.62, deck + 0.34], 1.8, WHITE);
}

/** One leg of the crane, by which rail it stands on and which side of the portal it is. */
export interface CraneLeg {
  readonly dx: number;
  readonly y: number;
}

const REACH = 1.3;
/** The crane's four legs, each drawn and sorted on its own so boxes can pass between them. */
export const CRANE_LEGS: readonly CraneLeg[] = [
  { dx: -REACH, y: CRANE_RAILS.land }, { dx: REACH, y: CRANE_RAILS.land }, { dx: -REACH, y: CRANE_RAILS.sea }, { dx: REACH, y: CRANE_RAILS.sea },
];

// The crane's main heights and reaches, in tiles: its portal, its boom, the mast above it and how far the boom runs each way.
const CRANE_FRAME = { portal: 2.42, boom: 4.6, mast: 6.7, inland: 34.5, sea: 44 } as const;

/** Draws one leg on its bogie, standing for a crane whose middle is at `x`. */
export function drawCraneLeg(g: G, x: number, { dx, y }: CraneLeg): void {
  const foot = x + dx;
  groundShadow(g, foot + 0.06, y, 0.34, 0.2, 0.26);
  for (const k of [-0.2, 0.2]) drum(g, foot + k, y, 0, 0.1, 0.12, 0x3b3d45);
  slab(g, { at: [foot, y, 0.1], size: [0.66, 0.2, 0.18] }, 0xe3ab35, ({ side, quad }) => {
    if (side === 'south') for (let i = 0; i < 5; i++) quad(i * 0.2, 0, i * 0.2 + 0.1, 1, 0x2c2a2e);
  });
  slab(g, { at: [foot, y, 0.28], size: [0.2, 0.2, CRANE_FRAME.portal - 0.28] }, CRANE_RED, ({ side, quad }) => {
    if (side !== 'top') quad(0.4, 0, 0.6, 1, shade(CRANE_RED, 0.12));
  });
  slab(g, { at: [foot, y, CRANE_FRAME.portal], size: [0.18, 0.18, CRANE_FRAME.boom - CRANE_FRAME.portal] }, CRANE_RED);
}

/** Draws everything of the crane above its legs' portal: beams, boom, mast, stays and the machine house. */
export function drawCraneTop(g: G, x: number): void {
  const { portal, boom, mast, inland, sea } = CRANE_FRAME;
  const rails = [CRANE_RAILS.land, CRANE_RAILS.sea] as const;
  const beam = (a: V3, b: V3, width: number, color = CRANE_RED): void => {
    rod(g, a, b, width, shade(color, 0.16));
    rod(g, [a[0], a[1], a[2] + 0.02], [b[0], b[1], b[2] + 0.02], width * 0.42, lit(color, 0.2));
  };
  // Portal beams along each rail and across between them, braced.
  for (const dx of [-REACH, REACH]) {
    const color = dx < 0 ? shade(CRANE_RED, 0.2) : CRANE_RED;
    beam([x + dx, rails[0], portal], [x + dx, rails[1], portal], 5, color);
    beam([x + dx, rails[0], portal], [x + dx, rails[1], boom], 2.4, color);
    beam([x + dx, rails[0], boom], [x + dx, rails[1], boom], 4.4, color);
  }
  for (const y of rails) {
    beam([x - REACH, y, portal], [x + REACH, y, portal], 5);
    beam([x - REACH, y, boom], [x + REACH, y, boom], 5);
  }
  // The boom: two long girders with rungs between, white and lit at the seaward end.
  const girder = (dx: number): void => {
    const color = dx < 0 ? shade(CRANE_RED, 0.22) : CRANE_RED;
    slab(g, { at: [x + dx, (inland + sea - 1.1) / 2, boom + 0.02], size: [0.14, sea - 1.1 - inland, 0.3] }, color, ({ side, quad }) => {
      if (side === 'east') for (let i = 0; i < 20; i++) quad(i / 20, 0.3, i / 20 + 0.012, 0.72, shade(color, 0.3));
    });
    slab(g, { at: [x + dx, sea - 0.55, boom + 0.02], size: [0.14, 1.1, 0.3] }, CRANE_TIP);
  };
  girder(-0.36);
  for (let y = inland + 0.3; y < sea; y += 0.62) beam([x - 0.36, y, boom + 0.1], [x + 0.36, y, boom + 0.1], 1.6, shade(CRANE_RED, 0.1));
  girder(0.36);
  beam([x - 0.4, sea, boom + 0.16], [x + 0.4, sea, boom + 0.16], 3, CRANE_TIP);
  // The machine house, riding on the landward end.
  slab(g, { at: [x, inland + 1.5, boom + 0.32], size: [1.1, 1.3, 0.66] }, WHITE, ({ side, quad, put }) => {
    if (side === 'top') return;
    quad(0, 0, 1, 0.14, CRANE_RED);
    if (side === 'south') {
      quad(0.62, 0.14, 0.82, 0.72, 0x39434b);
      letters(g, '1', (u, v) => put(0.26 + u * 0.12, 0.3 + v * 0.44), 2.6, CRANE_RED);
    } else for (const v of [0.3, 0.44, 0.58, 0.72]) quad(0.14, v, 0.5, v + 0.07, 0x9aa4aa);
  });
  // The mast over the seaward legs, and the stays that hold the boom up from it.
  const peak = (dx: number): V3 => [x + dx, rails[1] - 0.16, mast];
  for (const dx of [-0.5, 0.5]) {
    beam([x + dx * 1.7, rails[1], boom + 0.1], peak(dx), 3.6, dx < 0 ? shade(CRANE_RED, 0.2) : CRANE_RED);
    beam([x + dx * 1.7, rails[0], boom + 0.1], peak(dx), 2.2, dx < 0 ? shade(CRANE_RED, 0.2) : CRANE_RED);
  }
  beam(peak(-0.5), peak(0.5), 3);
  for (const dx of [-0.36, 0.36]) {
    for (const y of [sea - 0.5, sea - 2]) rod(g, peak(dx), [x + dx, y, boom + 0.34], 1.3, 0x3b3d45);
    rod(g, peak(dx), [x + dx, inland + 0.3, boom + 0.34], 1.3, 0x3b3d45);
  }
  // Ladders up the near leg, and lamps under the beams.
  const near = x + REACH + 0.12;
  for (let z = 0.4; z < boom; z += 0.2) rod(g, [near, rails[1] - 0.05, z], [near, rails[1] + 0.06, z], 0.9, 0xd9d3c4, 0.9);
  for (const y of [inland + 0.4, 38.6, sea - 0.2]) {
    const lamp = at(x, y, boom - 0.02);
    g.fillStyle(0xfff0c0, 1);
    g.fillEllipse(lamp.x, lamp.y, 7 * S, 3.4 * S);
    g.fillStyle(0xffe9a8, 0.16);
    g.fillEllipse(lamp.x, lamp.y + 3 * S, 22 * S, 11 * S);
  }
}

/** Draws the trolley, the driver's cab under it, the ropes and the spreader for one moment of the crane's day. */
export function drawCraneTrolley(g: G, { x, trolley, spreader }: GantryMoment): void {
  const { boom } = CRANE_FRAME;
  slab(g, { at: [x, trolley, boom + 0.06], size: [0.66, 0.5, 0.16] }, 0x4a5058);
  slab(g, { at: [x + 0.62, trolley + 0.1, boom - 0.46], size: [0.34, 0.4, 0.42] }, WHITE, ({ side, quad }) => {
    if (side !== 'top') quad(0.08, 0.22, 0.92, 0.86, 0x2b4454);
  });
  rod(g, [x + 0.5, trolley, boom + 0.06], [x + 0.62, trolley + 0.1, boom - 0.04], 2, 0x3b3d45);
  const top = spreader + 0.1;
  for (const [dx, dy] of [[-0.5, -0.2], [0.5, -0.2], [-0.5, 0.2], [0.5, 0.2]] as const) rod(g, [x + dx * 0.6, trolley + dy, boom + 0.06], [x + dx, trolley + dy, top], 1, 0x2b2a2f);
  slab(g, { at: [x, trolley, spreader], size: [1.96, 0.2, 0.1] }, 0xe3ab35);
  for (const dx of [-0.92, 0.92]) slab(g, { at: [x + dx, trolley, spreader], size: [0.12, 0.8, 0.09] }, 0xe3ab35);
}

/** Draws one of the crane's two boxes at `middle` of its underside. */
export function drawCraneBox(g: G, middle: V3, which: 0 | 1): void {
  if (middle[2] < 0.5) fill(g, 0x24183c, [at(middle[0] - 1, middle[1] + 0.43), at(middle[0] + 1, middle[1] + 0.43), at(middle[0] + 1.3, middle[1] + 0.46), at(middle[0] + 1.3, middle[1] - 0.3), at(middle[0] + 1, middle[1] - 0.4)], 0.2);
  drawContainerBox(g, middle, 2, LIVERIES[which === 0 ? 4 : 0] ?? liveryOf(0), 900 + which);
}

/** One thing standing inside the terminal's fence: how to draw it, the ground it covers and how high it reaches, in tiles. */
export interface TerminalPart {
  readonly draw: (g: G) => void;
  readonly area: readonly [x0: number, y0: number, x1: number, y1: number];
  readonly high: number;
  readonly faded: number | null;
}

const FENCE_Y = TERMINAL.r0 + 0.08;

/** Where what stands still in the terminal is, in tiles: the fence along the road with its gate, the hut and the floodlight inside it, the box waiting there, and the short fence across the quay. */
export const TERMINAL_PLACES = {
  fence: { y: FENCE_Y, west: TERMINAL.c0 + 0.08, east: TERMINAL.c1 + 1, gate: [15.1, 16.9] },
  hut: [14.36, 33.72],
  floodlight: [10.6, 33.8],
  box: [11.95, 34.42],
  barrier: { x: 21.97, y0: 40.02, y1: 40.96 },
} as const;

// Chain link between posts, three strands of barbed wire above it.
function fenceRun(g: G, a: readonly [number, number], b: readonly [number, number], high = 0.92): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const posts = Math.max(1, Math.round(length / 0.72));
  const spot = (k: number, z: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, z];
  fill(g, 0x9aa7ae, [spot(0, 0.05), spot(1, 0.05), spot(1, high), spot(0, high)].map((p) => at(...p)), 0.16);
  const mesh = quality.current === 'low' ? 0 : Math.round(length * 7);
  for (let i = 0; i < mesh; i++) {
    const k = i / mesh;
    const lean = 0.9 / length;
    rod(g, spot(k, 0.05), spot(Math.min(1, k + lean * Math.min(1, (1 - k) / lean)), 0.05 + (high - 0.05) * Math.min(1, (1 - k) / lean)), 0.6, 0xb9c4ca, 0.5);
    rod(g, spot(k, high), spot(Math.min(1, k + lean * Math.min(1, (1 - k) / lean)), high - (high - 0.05) * Math.min(1, (1 - k) / lean)), 0.6, 0x8d999f, 0.5);
  }
  for (let i = 0; i <= posts; i++) {
    const [px, py] = spot(i / posts, 0);
    rod(g, [px, py, 0], [px, py, high + 0.04], 2, 0x7c868c);
    rod(g, [px, py, high + 0.04], [px, py - 0.1, high + 0.22], 1.4, 0x7c868c);
  }
  rod(g, spot(0, high), spot(1, high), 1.6, 0xa7b1b6);
  for (const z of [0.1, 0.16, 0.22]) {
    const back = (k: number): V3 => {
      const [px, py] = spot(k, 0);
      return [px, py - z * 0.45, high + z];
    };
    rod(g, back(0), back(1), 0.6, 0x6b757b);
  }
}

const BOARD_THICK = 0.06;

function board(g: G, x: number, y: number, z: number, wide: number, high: number, lines: readonly string[], field: number, ink: number): void {
  const spot = (u: number, v: number): Pt => at(x + (u - 0.5) * wide, y, z + v * high);
  // In 3D the board is thick enough that its words never show through its back.
  const back = y - (solidOf(g) === null ? 0.004 : BOARD_THICK);
  fill(g, shade(field, 0.4), [at(x - wide / 2 - 0.02, back, z - 0.02), at(x + wide / 2 + 0.02, back, z - 0.02), at(x + wide / 2 + 0.02, back, z + high + 0.02), at(x - wide / 2 - 0.02, back, z + high + 0.02)]);
  fill(g, field, [spot(0, 0), spot(1, 0), spot(1, 1), spot(0, 1)]);
  const row = 1 / lines.length;
  for (const [i, text] of lines.entries()) {
    const tall = row * 0.56;
    const across = Math.min(0.86, (tall * high * lettersAspect(text)) / wide);
    letters(g, text, (u, v) => spot(0.5 - across / 2 + u * across, 1 - row * (i + 1) + row * 0.22 + v * tall), 1.2, ink);
  }
}

function gateHut(g: G): void {
  const [x, y] = TERMINAL_PLACES.hut;
  groundShadow(g, x + 0.1, y, 0.6, 0.5, 0.24);
  slab(g, { at: [x, y, 0], size: [0.94, 0.8, 0.92] }, WHITE, ({ side, quad }) => {
    if (side === 'top') return;
    quad(0, 0, 1, 0.16, 0x2c4a66);
    quad(0.12, 0.42, 0.88, 0.84, 0x2f4656);
    quad(0.16, 0.46, 0.5, 0.8, 0xffd892);
    quad(0.54, 0.46, 0.84, 0.8, 0x9fc4cd);
  });
  slab(g, { at: [x, y, 0.92], size: [1.12, 0.98, 0.08] }, 0x2c4a66);
  drum(g, x + 0.3, y - 0.2, 1, 0.05, 0.1, 0xffa53a, 0xffd08a);
}

function floodlight(g: G, x: number, y: number): void {
  groundShadow(g, x + 0.05, y, 0.24, 0.2, 0.24);
  slab(g, { at: [x, y, 0], size: [0.3, 0.3, 0.14] }, 0x9a9389);
  rod(g, [x, y, 0.14], [x, y, 4.4], 3, 0x5b656c);
  rod(g, [x - 0.014, y, 0.14], [x - 0.014, y, 4.4], 0.9, 0x98a3a9);
  rod(g, [x - 0.4, y, 4.3], [x + 0.4, y, 4.3], 2.4, 0x5b656c);
  for (const dx of [-0.34, -0.11, 0.12, 0.35]) {
    slab(g, { at: [x + dx, y + 0.06, 4.3], size: [0.17, 0.12, 0.16] }, 0x39434b, ({ side, quad }) => {
      if (side === 'south') quad(0.1, 0.12, 0.9, 0.88, 0xfff2c8);
    });
  }
}

/** Everything of the terminal that stands still, back to front. */
export function terminalParts(): readonly TerminalPart[] {
  const { fence: { west, east, gate }, floodlight: light, box, barrier } = TERMINAL_PLACES;
  const stacked = (x: number, y: number, tiers: number, seed: number): TerminalPart => ({
    area: [x - 1, y - 0.41, x + 1, y + 0.41],
    high: tiers * BOX.high,
    faded: 0.35,
    draw: (g) => {
      fill(g, 0x24183c, [at(x - 1, y + 0.43), at(x + 1, y + 0.43), at(x + 1 + tiers * 0.3, y + 0.46), at(x + 1 + tiers * 0.3, y - 0.3), at(x + 1, y - 0.4)], 0.2);
      for (let k = 0; k < tiers; k++) drawContainerBox(g, [x, y, k * BOX.high], 2, liveryOf(seed + k * 3), seed * 7 + k);
    },
  });
  return [
    {
      area: [west, FENCE_Y - 0.2, east, FENCE_Y],
      high: 1.2,
      faded: null,
      draw: (g) => {
        fenceRun(g, [west, FENCE_Y], [gate[0], FENCE_Y]);
        fenceRun(g, [gate[1], FENCE_Y], [east, FENCE_Y]);
        // The gates themselves, shut, with stripes along their feet.
        board(g, 13, FENCE_Y + 0.01, 0.34, 1.2, 0.44, ['PORT AREA', 'KEEP OUT'], 0x2c4a66, WHITE);
        for (const [a, b] of [[gate[0], (gate[0] + gate[1]) / 2 - 0.02], [(gate[0] + gate[1]) / 2 + 0.02, gate[1]]] as const) {
          for (const z of [0.12, 0.96]) rod(g, [a, FENCE_Y, z], [b, FENCE_Y, z], 2.2, 0xd9dde0);
          for (let i = 0; i <= 7; i++) rod(g, [a + ((b - a) * i) / 7, FENCE_Y, 0.12], [a + ((b - a) * i) / 7, FENCE_Y, 0.96], i % 7 === 0 ? 2.4 : 1.2, 0xc6ccd0);
          for (let i = 0; i < 6; i++) fill(g, i % 2 === 0 ? 0xcf4a44 : 0xf4efe4, [at(a + ((b - a) * i) / 6, FENCE_Y, 0.42), at(a + ((b - a) * (i + 1)) / 6, FENCE_Y, 0.42), at(a + ((b - a) * (i + 1)) / 6, FENCE_Y, 0.56), at(a + ((b - a) * i) / 6, FENCE_Y, 0.56)]);
        }
      },
    },
    { area: [13.8, 33.2, 15.1, 34.3], high: 1.2, faded: 0.4, draw: gateHut },
    { area: [10.2, 33.4, 11, 34.2], high: 4.6, faded: null, draw: (g) => { floodlight(g, ...light); } },
    stacked(...box, 1, 6),
    {
      area: [21.9, 40, 22.1, 41],
      high: 1.3,
      faded: null,
      draw: (g) => {
        fenceRun(g, [barrier.x, barrier.y1], [barrier.x, barrier.y0]);
        // Turned to face whoever comes along the quay.
        const spot = (u: number, v: number): Pt => at(21.99, 40.9 - u * 0.8, 0.28 + v * 0.58);
        if (solidOf(g) !== null) fill(g, 0x8a8f94, ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([u, v]) => at(21.99 - BOARD_THICK, 40.9 - u * 0.8, 0.28 + v * 0.58)));
        fill(g, 0xcf4a44, [spot(0, 0), spot(1, 0), spot(1, 1), spot(0, 1)]);
        letters(g, 'NO', (u, v) => spot(0.34 + u * 0.32, 0.58 + v * 0.25), 1.5, WHITE);
        letters(g, 'ENTRY', (u, v) => spot(0.12 + u * 0.76, 0.17 + v * 0.25), 1.5, WHITE);
      },
    },
  ];
}

/** Where the top of the crane's mast is on the screen for a crane at `x`, for its warning lamp. */
export const craneLamp = (x: number): Pt => P(x, CRANE_RAILS.sea - 0.16, (CRANE_FRAME.mast + 0.08) * TALL);
