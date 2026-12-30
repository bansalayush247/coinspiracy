// The Reef Docks for the car view: the stacks, the co-op's gear, what stands along the quays and the terminal with its
// ship and crane, replayed from the city's own drawings and set down at the height each thing stands at.
import { BERTH, CHUNK, CONTAINER_STACKS, DOCK_GEAR, JETTIES, LOOSE_CARGO, MOORINGS, onDocks } from '@byzantine-council/shared/city';
import { drawContainerStack, drawLooseCargo } from '../city/containerArt.js';
import { drawForklift, drawGear } from '../city/coopArt.js';
import { AFLOAT, drawAfloat, drawMooringLines } from '../city/docksLife.js';
import { FORKLIFT, forkliftAt, gantryAt } from '../city/gantryCycle.js';
import { drawBreakwaterRocks, drawQuayKit, quayFixtures } from '../city/quayArt.js';
import type { G } from '../city/scrapShapes.js';
import { outOf } from '../game/solid.js';
import { CRANE_LEGS, drawBoxShip, drawCraneBox, drawCraneLeg, drawCraneTop, drawCraneTrolley, terminalParts } from '../city/terminalArt.js';
import { KERB_RISE, SEA_LEVEL } from './types.js';

/** Replays a drawing with its ground at height `z`. */
type Solid = (draw: (g: G) => void, x: number, y: number, z: number) => void;

// The moment of the crane's day the car view shows: a box on its way from the ship to the quay.
const MOMENT = 9;
// The breakwater's boulders are built in this many parts each way, as there are so many of them.
const ROCKS_IN = 4;
// The docks' yards are level with the pavement round them.
const YARD = KERB_RISE;

// The terminal's ship and machines are painted steel all over, but for what says otherwise.
const steel = (draw: (g: G) => void) => (g: G): void => { outOf('steel', () => { draw(g); }); };

/**
 * Adds whatever of the docks stands in one block of the city, a piece at a time. `here` tells whether a tile lies in the
 * block and `ground` how high a place is.
 */
export function* addDocks(cx: number, cy: number, here: (c: number, r: number) => boolean, solid: Solid, ground: (x: number, y: number) => number): Generator<undefined, void> {
  const at = (x: number, y: number): boolean => here(Math.floor(x), Math.floor(y));
  for (const stack of CONTAINER_STACKS) {
    if (!here(stack.box.c1, stack.box.r1)) continue;
    solid((g) => { drawContainerStack(g, stack); }, 0, 0, YARD);
    yield;
  }
  for (const cargo of LOOSE_CARGO) if (here(cargo.c, cargo.r)) solid((g) => { drawLooseCargo(g, cargo); }, 0, 0, YARD);
  yield;
  for (const gear of DOCK_GEAR) {
    if (!here(gear.box.c1, gear.box.r1)) continue;
    solid((g) => { drawGear(g, gear); }, 0, 0, YARD);
    yield;
  }
  // Their lamps are models.
  for (const { x, y, draw } of quayFixtures(false)) if (at(x, y)) solid(draw, 0, 0, ground(x, y));
  yield;
  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) if (onDocks(c, r)) solid((g) => { drawQuayKit(g, c, r); }, 0, 0, 0);
  yield;
  // The boulders stand in the sea, which the city view draws level with the land.
  for (let i = 0; i < ROCKS_IN * ROCKS_IN; i++) {
    solid((g) => { drawBreakwaterRocks(g, cx * ROCKS_IN + (i % ROCKS_IN), cy * ROCKS_IN + Math.floor(i / ROCKS_IN), CHUNK / ROCKS_IN); }, 0, 0, SEA_LEVEL * 0.8);
    if (i % ROCKS_IN === ROCKS_IN - 1) yield;
  }
  for (const { draw, area: [, , x1, y1] } of terminalParts()) {
    if (!at(x1, y1)) continue;
    solid(steel(draw), 0, 0, YARD);
    yield;
  }
  if (here(BERTH.c1, BERTH.r1)) {
    solid(steel(drawBoxShip), 0, 0, SEA_LEVEL);
    yield;
    const moment = gantryAt(MOMENT);
    for (const leg of CRANE_LEGS) solid(steel((g) => { drawCraneLeg(g, moment.x, leg); }), 0, 0, YARD);
    solid(steel((g) => { drawCraneTop(g, moment.x); }), 0, 0, YARD);
    yield;
    solid(steel((g) => { drawCraneTrolley(g, moment); }), 0, 0, YARD);
    for (const [i, { x, y, z }] of moment.boxes.entries()) solid((g) => { drawCraneBox(g, [x, y, z], i === 0 ? 0 : 1); }, 0, 0, y > BERTH.r0 ? SEA_LEVEL : YARD);
    const { x, forks } = forkliftAt(0);
    solid(steel((g) => { drawForklift(g, { x, y: FORKLIFT.lane, dir: 1, forks }); }), 0, 0, YARD);
    yield;
  }
  for (const [i, { x, y }] of AFLOAT.entries()) if (at(x, y)) solid((g) => { drawAfloat(g, i); }, x, y, SEA_LEVEL);
  for (const mooring of MOORINGS) if (at(mooring.x, mooring.y)) solid((g) => { drawMooringLines(g, mooring, JETTIES); }, 0, 0, SEA_LEVEL * 0.5);
}
