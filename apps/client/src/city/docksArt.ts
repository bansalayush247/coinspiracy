// Everything that stands in the Reef Docks, chunk by chunk, as pieces that sort and fade on their own: container stacks,
// loose cargo, the co-op's gear, the fittings along the quays, and the terminal with the ship alongside it.
import { tileAt, type Box } from '@byzantine-council/shared';
import { BERTH, CHUNK, CITY_MAP, CONTAINER_STACKS, DOCK_GEAR, LOOSE_CARGO, dockDeckAt, inTerminal, onDocks } from '@byzantine-council/shared/city';
import { P } from '../game/isoShapes.js';
import { ART_SCALE, TILE_H } from '../game/iso.js';
import { LOOSE_HIGH, drawContainerStack, drawLooseCargo, stackTop } from './containerArt.js';
import { GEAR_LOOKS, drawGear } from './coopArt.js';
import type { TipPiece } from './gullmoorArt.js';
import { quayFixtures } from './quayArt.js';
import { TALL } from './scrapShapes.js';
import { drawBoxShip, terminalParts } from './terminalArt.js';

type DepthOf = (x: number, y: number) => number;

// How much a one-tile step towards the viewer adds to a piece's depth.
const DEPTH_STEP = TILE_H / 2;

/** The screen box of a footprint in tiles with things standing `height` tiles tall on it. */
function screenBox(x0: number, y0: number, x1: number, y1: number, height: number): Pick<TipPiece, 'left' | 'right' | 'top' | 'bottom' | 'peak'> {
  const back = P(x0, y0);
  return { left: P(x0, y1).x, right: P(x1, y0).x, top: back.y - height * TALL * ART_SCALE, bottom: P(x1, y1).y, peak: back.x };
}

const inChunk = (c: number, r: number, cx: number, cy: number): boolean => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy;
const big = (b: Box): boolean => b.c1 > b.c0 || b.r1 > b.r0;

/** The docks' larger things, for telling who stands in front of them. */
export const DOCK_SOLIDS: readonly Box[] = [...CONTAINER_STACKS.map((s) => s.box), ...DOCK_GEAR.map((s) => s.box), BERTH].filter(big);

/** The docks' pieces whose front corner lies in one chunk; none for the rest of the city. `depthOf` sorts single tiles. */
export function dockPieces(cx: number, cy: number, depthOf: DepthOf): readonly TipPiece[] {
  const pieces: TipPiece[] = [];
  for (const stack of CONTAINER_STACKS) {
    const { c0, r0, c1, r1 } = stack.box;
    if (!inChunk(c1, r1, cx, cy)) continue;
    pieces.push({ depth: (c1 + r1 + 2) * DEPTH_STEP, faded: 0.3, draw: (g) => { drawContainerStack(g, stack); }, ...screenBox(c0, r0, c1 + 1.4, r1 + 1, stackTop(stack.tiers)) });
  }
  for (const cargo of LOOSE_CARGO) {
    const { c, r, kind } = cargo;
    if (inChunk(c, r, cx, cy)) pieces.push({ depth: depthOf(c + 0.5, r + 0.5), faded: 0.4, draw: (g) => { drawLooseCargo(g, cargo); }, ...screenBox(c, r, c + 1, r + 1, LOOSE_HIGH[kind]) });
  }
  for (const gear of DOCK_GEAR) {
    const { c0, r0, c1, r1 } = gear.box;
    if (!inChunk(c1, r1, cx, cy)) continue;
    const { high, faded, thin = 0 } = GEAR_LOOKS[gear.kind];
    pieces.push({ depth: big(gear.box) ? (c1 + r1 + 2) * DEPTH_STEP : depthOf(c0 + 0.5, r0 + 0.5), faded, draw: (g) => { drawGear(g, gear); }, ...screenBox(c0, r0, c1 + 1, r1 + 1, high), spill: thin * TALL * ART_SCALE });
  }
  for (const { area: [x0, y0, x1, y1], high, faded, draw } of terminalParts()) {
    if (inChunk(x1, y1, cx, cy)) pieces.push({ depth: depthOf(x1, y1), faded, draw, ...screenBox(x0, y0, x1, y1, high) });
  }
  // The ship stands opaque: nobody can walk behind her.
  if (inChunk(BERTH.c1, BERTH.r1, cx, cy)) pieces.push({ depth: (BERTH.c1 + BERTH.r1 + 2) * DEPTH_STEP, faded: null, draw: drawBoxShip, ...screenBox(BERTH.c0 - 0.5, BERTH.r0 - 0.5, BERTH.c1 + 1, BERTH.r1 + 1, 4.4) });
  for (const { x, y, wide, high, draw } of quayFixtures()) {
    // Nobody walks the apron, so what stands on it sorts plainly, behind the ship.
    if (inChunk(x, y, cx, cy)) pieces.push({ depth: inTerminal(Math.floor(x), Math.floor(y)) ? (x + y) * DEPTH_STEP : depthOf(x, y), faded: null, draw, ...screenBox(x - wide, y - wide, x + wide, y + wide, high) });
  }
  return pieces;
}

/** Whether the docks draw what stands on a tile themselves, so the rest of the city leaves it alone. */
export const dockOwns = (c: number, r: number): boolean => onDocks(c, r) && ('CS'.includes(tileAt(CITY_MAP, c, r)) || dockDeckAt(c, r) !== null);
