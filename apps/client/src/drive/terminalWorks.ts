// The container terminal in the street view: the ship alongside, the crane that works her, the two forklifts, and the fence,
// gates and hut round them. The models come from tools/blender/terminal.py, terminalLifts.py and terminalYard.py; where they
// are at any moment is what gantryCycle.ts says, so the street and the city from above always show the same.
import { DOCK_GEAR } from '@byzantine-council/shared/city';
import { PARKED } from '../city/coopArt.js';
import { CRANE_RAILS } from '../city/docksGround.js';
import { BAYS, FORKLIFT, LIFT, forkliftAt, gantryAt, type GantryMoment } from '../city/gantryCycle.js';
import { SHIP, TERMINAL_PLACES } from '../city/terminalArt.js';
import { STILL_AT, type DockPiece } from './dockside.js';
import { setBone } from './sculptPass.js';
import { KERB_RISE, SEA_LEVEL } from './types.js';
import { leanBone, swellAt } from './vehicles.js';

type Moves = NonNullable<DockPiece['moves']>;
type Lean = ReturnType<typeof swellAt>;
type V2 = readonly [number, number];

/** The middle of the crane's rails, over which its model stands. */
export const CRANE_Y = (CRANE_RAILS.land + CRANE_RAILS.sea) / 2;

// ---------- What terminal.py and terminalLifts.py have to agree with ----------

/** The crane's wheels: how far along the rail from its middle each has its axle, and how large they are. */
export const CRANE_WHEELS = { at: [-1.57, -1.4, -1.2, -1.03, 1.03, 1.2, 1.4, 1.57], radius: 0.08 } as const;
/** The festoon as built: where its cable starts, how far it is drawn out, how far short of the trolley it ends, how high it hangs, how deep, and in how many loops. */
export const FESTOON = { from: -4.1, reach: 7.855, short: 0.2, high: 4.61, deep: 0.27, loops: 11 } as const;
/** How high the spreader hangs in the model, where the ropes turn, how far over the spreader they end, and where the guides at its corners are hinged. */
export const HOIST = { hung: 3.72, sheaves: 4.68, socket: 0.27, hingeX: 1.02, hingeZ: 0.07 } as const;
/** The working forklift's axles: how far ahead of its middle each is and how large its wheels are; and where its beacon turns. */
export const TRUCK = { front: [0.22, 0.15], rear: [-0.3, 0.12], beacon: -0.2 } as const;
/** How far ahead of the ship's middle her radar turns. */
export const SCANNER = -4.73;

// ---------- How fast and how far ----------

// A loaded ship on four lines feels only this much of the swell that a boat rides.
const MOORED = { up: 0.55, roll: 0.2, pitch: 0.25, seed: 11 } as const;
const CALM: Lean = { up: 0, roll: 0, pitch: 0 };
// Radians a second.
const RADAR_TURNS = 1.7;
const BEACON_TURNS = 7;
// How far the guides swing up out of the way, and between which shares of the way down they come back.
const GUIDES = { open: 2.5, from: 0.55, to: 0.9 } as const;
// A shallow loop of cable is longer than it spans by this share of its sag, all three squared.
const LOOP_SAG = 3 / 16;
const LOOP_LONG = Math.hypot(FESTOON.reach / FESTOON.loops, FESTOON.deep / Math.sqrt(LOOP_SAG));
// How thick a pallet is under its deck, where the forks go in.
const POCKET = 0.03;
// The soft shade at the feet of what stands still: along, across and how deep.
const SHADES = { forklift: [0.6, 0.4, 0.42], hut: [0.66, 0.58, 0.42], foot: [0.3, 0.28, 0.4], box: [1.12, 0.52, 0.44], fence: [2.5, 0.09, 0.2], gates: [0.9, 0.1, 0.2], stub: [0.1, 0.09, 0.2], barrier: [0.47, 0.09, 0.2] } as const;

const UP = [0, 0, 1] as const;
const smooth = (from: number, to: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** Rolls a bone about an axle that lies across the model at `x` and `z`, as its wheel does going ahead, and lifts it by `up`. */
function roll(bones: Float32Array, bone: number, angle: number, [x, z]: V2, up = 0): void {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  setBone(bones, bone, [c, 0, -s], [0, 1, 0], [s, 0, c], [x - c * x - s * z, 0, z + s * x - c * z + up]);
}

// ---------- The ship ----------

/** How the ship lies at a moment: she stirs a little at her lines, and not at all for those who ask for less motion. */
export function shipLies(seconds: number): Lean {
  if (seconds === STILL_AT) return CALM;
  const { up, roll: over, pitch } = swellAt(seconds, MOORED.seed);
  return { up: up * MOORED.up, roll: over * MOORED.roll, pitch: pitch * MOORED.pitch };
}

const afloat: Moves = (seconds, bones, names) => {
  const lies = shipLies(seconds);
  leanBone(bones, names.indexOf('root'), lies);
  return { up: lies.up };
};

const houseAfloat: Moves = (seconds, bones, names) => {
  const { up, roll: over, pitch } = shipLies(seconds);
  leanBone(bones, names.indexOf('root'), { roll: over, pitch });
  // The scanner turns about its own mast, which leans with her.
  const [c, s] = [Math.cos(seconds * RADAR_TURNS), Math.sin(seconds * RADAR_TURNS)];
  const [x, y] = [SCANNER * (1 - c), -SCANNER * s];
  setBone(bones, names.indexOf('radar'), [c, s, c * pitch + s * over], [-s, c, -s * pitch + c * over], [-pitch, -over, 1], [x, y, x * pitch + y * over]);
  return { up };
};

/** How far the ship's stirring lifts what lies aboard her at a place; her bow points west. */
const liftedAt = (x: number, y: number, { up, roll: over, pitch }: Lean): number => up + (SHIP.x - x) * pitch + (SHIP.y - y) * over;

// ---------- The crane ----------

function firstBay(): (typeof BAYS)[number] {
  const [bay] = BAYS;
  if (bay === undefined) throw new RangeError('the crane has no bays');
  return bay;
}
const { ship: ABOARD, shore: ASHORE } = firstBay();

/** How far down the spreader is, from 0 where it travels to 1 on top of a box. */
export function loweredBy({ trolley, spreader }: Pick<GantryMoment, 'trolley' | 'spreader'>): number {
  const low = (trolley > CRANE_RAILS.sea ? ABOARD.z : ASHORE.z) + LIFT.box;
  return (LIFT.carry - spreader) / (LIFT.carry - low);
}

/**
 * What to add to the heights of gantryCycle.ts over the yard. They count from the quay ashore and from the sea aboard, which
 * lies lower in the street; and close to the deck, what hangs from the crane goes by how the ship stirs.
 */
export function dropAt(moment: Pick<GantryMoment, 'x' | 'trolley' | 'spreader'>, seconds: number): number {
  const out = smooth(CRANE_RAILS.sea, ABOARD.y, moment.trolley);
  if (out === 0) return 0;
  return out * (SEA_LEVEL - KERB_RISE + loweredBy(moment) * liftedAt(moment.x, moment.trolley, shipLies(seconds)));
}

const travels: Moves = (seconds, bones, names) => {
  const { x, trolley } = gantryAt(seconds);
  for (const [i, at] of CRANE_WHEELS.at.entries()) roll(bones, names.indexOf(`wheel${String(i)}`), x / CRANE_WHEELS.radius, [at, CRANE_WHEELS.radius]);
  // The cable is as long as ever, so its loops hang deeper the closer they are pushed together.
  const { from, reach, short, high, deep, loops } = FESTOON;
  const out = trolley - short - CRANE_Y - from;
  const [along, down] = [out / reach, Math.sqrt((LOOP_LONG ** 2 - (out / loops) ** 2) * LOOP_SAG) / deep];
  setBone(bones, names.indexOf('festoon'), [1, 0, 0], [0, along, 0], [0, 0, down], [0, from * (1 - along), high * (1 - down)]);
  return { x };
};

const hoists: Moves = (seconds, bones, names) => {
  const moment = gantryAt(seconds);
  const { hung, sheaves, socket, hingeX, hingeZ } = HOIST;
  const at = moment.spreader + dropAt(moment, seconds);
  const long = (sheaves - at - socket) / (sheaves - hung - socket);
  setBone(bones, names.indexOf('ropes'), [1, 0, 0], [0, 1, 0], [0, 0, long], [0, 0, sheaves * (1 - long)]);
  setBone(bones, names.indexOf('spreader'), [1, 0, 0], [0, 1, 0], UP, [0, 0, at - hung]);
  const swung = GUIDES.open * (1 - smooth(GUIDES.from, GUIDES.to, loweredBy(moment)));
  for (const [name, side] of [['guides-e', 1], ['guides-w', -1]] as const) roll(bones, names.indexOf(name), -side * swung, [side * hingeX, hung + hingeZ], at - hung);
  return { x: moment.x, y: moment.trolley };
};

/** One of the two boxes the crane works: aboard, in the air or ashore. */
const carried = (which: 0 | 1): Moves => (seconds) => {
  const { x, y, z } = gantryAt(seconds).boxes[which];
  // One that rests is as far down as the spreader will be when it comes for it.
  return { x, y, up: z + dropAt({ x, trolley: y, spreader: z + LIFT.box }, seconds) };
};

// ---------- The forklift ----------

const drives: Moves = (seconds, bones, names) => {
  const { x, forks } = forkliftAt(seconds);
  const { front, rear, beacon } = TRUCK;
  for (const [name, [at, radius]] of [['front', front], ['rear', rear]] as const) roll(bones, names.indexOf(name), (x - FORKLIFT.west) / radius, [at, radius]);
  setBone(bones, names.indexOf('carriage'), [1, 0, 0], [0, 1, 0], UP, [0, 0, forks]);
  const [c, s] = [Math.cos(seconds * BEACON_TURNS), Math.sin(seconds * BEACON_TURNS)];
  setBone(bones, names.indexOf('beacon'), [c, s, 0], [-s, c, 0], UP, [beacon * (1 - c), -beacon * s, 0]);
  return { x };
};

const isCarried: Moves = (seconds) => {
  const { x, forks, pallet } = forkliftAt(seconds);
  return pallet === null ? { x: x + FORKLIFT.reach, up: forks - POCKET } : { x: pallet, up: 0 };
};

// ---------- All of it ----------

function standing(): readonly DockPiece[] {
  const { fence: { y, west, east, gate: [from, to] }, hut, floodlight, box, barrier } = TERMINAL_PLACES;
  const piece = (model: string, x: number, at: number, shade: DockPiece['shade'], heading = 0): DockPiece => ({ model, x, y: at, heading, on: 'ground', ...(shade === undefined ? {} : { shade }) });
  const parked = DOCK_GEAR.filter(({ kind }) => kind === 'forklift').map(({ box: { c0, r0 } }) => piece('dock-forklift-gas', c0 + PARKED.x, r0 + PARKED.y, SHADES.forklift));
  return [
    piece('dock-fence-north', (west + from) / 2, y, SHADES.fence),
    piece('dock-gates', (from + to) / 2, y, SHADES.gates),
    piece('dock-fence-stub', (to + east) / 2, y, SHADES.stub),
    // Its board faces whoever comes along the quay from the east.
    piece('dock-fence-east', barrier.x, (barrier.y0 + barrier.y1) / 2, SHADES.barrier, -Math.PI / 2),
    piece('dock-gate-hut', ...hut, SHADES.hut),
    piece('dock-floodlight', ...floodlight, SHADES.foot),
    piece('dock-box-kelpie', ...box, SHADES.box),
    ...parked,
  ];
}

/** What stands and works in the terminal. */
export function terminalPieces(): readonly DockPiece[] {
  // She lies with her bow to the west.
  const ship = { x: SHIP.x, y: SHIP.y, heading: Math.PI, on: 'sea' } as const;
  const crane = { x: ABOARD.x, y: CRANE_Y, heading: 0, on: 'ground' } as const;
  const lane = { x: FORKLIFT.west, y: FORKLIFT.lane, heading: 0, on: 'ground' } as const;
  return [
    { model: 'dock-ship', ...ship, moves: afloat },
    { model: 'dock-ship-house', ...ship, moves: houseAfloat },
    { model: 'dock-ship-cargo', ...ship, moves: afloat },
    { model: 'dock-ship-lines', ...ship },
    { model: 'dock-crane', ...crane, moves: travels },
    { model: 'dock-crane-trolley', ...crane, moves: hoists },
    { model: 'dock-box-solan', ...crane, moves: carried(0) },
    { model: 'dock-box-vance', ...crane, moves: carried(1) },
    { model: 'dock-forklift-diesel', ...lane, moves: drives },
    { model: 'dock-pallet-load', ...lane, moves: isCarried },
    ...standing(),
  ];
}
