// The container crane's working day and the forklift's, without any drawing. The crane lifts two boxes off the ship, sets
// them down ashore, and puts them back; the forklift carries one pallet along the quay under it, there and back.

/** Where something rests: the middle of its underside, in tiles. */
export interface Rest {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The crane at one moment: where it stands along its rails, where its trolley is over the quay, how high the spreader hangs and where its two boxes are. */
export interface GantryMoment {
  readonly x: number;
  readonly trolley: number;
  readonly spreader: number;
  readonly held: 0 | 1 | null;
  readonly boxes: readonly [Rest, Rest];
}

/** How high a container is and how high the spreader travels, in tiles: enough to carry one box over two stacked ones. */
export const LIFT = { box: 0.86, carry: 3.72 } as const;

/** The two bays the crane works: where each box sits aboard and where it is set down ashore. */
export const BAYS: readonly { readonly ship: Rest; readonly shore: Rest }[] = [
  { ship: { x: 12.5, y: 42.74, z: 1.6 }, shore: { x: 12.5, y: 35.55, z: 0 } },
  { ship: { x: 14.65, y: 42.74, z: 1.6 }, shore: { x: 14.65, y: 35.55, z: 0 } },
];

// One lift, in seconds from its start: down, lock on, up, across, down, let go, up clear.
const DOWN = 2.6;
const LOCK = 3.3;
const UP = 5.9;
const ACROSS = 11.6;
const SET = 14.2;
const FREE = 14.8;
const LIFT_TIME = 17;
const TRAVEL_TIME = 7;
const REST_TIME = 4;

type Step = { readonly kind: 'lift'; readonly bay: 0 | 1; readonly home: boolean } | { readonly kind: 'travel'; readonly to: 0 | 1; readonly ship: boolean } | { readonly kind: 'rest' };

// Ashore with one, along to the next, ashore with that; then both go back the way they came.
const DAY: readonly Step[] = [
  { kind: 'lift', bay: 0, home: false }, { kind: 'travel', to: 1, ship: true }, { kind: 'lift', bay: 1, home: false }, { kind: 'rest' },
  { kind: 'lift', bay: 1, home: true }, { kind: 'travel', to: 0, ship: false }, { kind: 'lift', bay: 0, home: true }, { kind: 'rest' },
];
const lengthOf = (step: Step): number => (step.kind === 'lift' ? LIFT_TIME : step.kind === 'travel' ? TRAVEL_TIME : REST_TIME);

/** One full round of the crane, in seconds. */
export const GANTRY_ROUND = DAY.reduce((sum, step) => sum + lengthOf(step), 0);

const smooth = (from: number, to: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

function bayOf(i: 0 | 1): (typeof BAYS)[number] {
  const bay = BAYS[i];
  if (bay === undefined) throw new RangeError('no such bay');
  return bay;
}

/** The crane `seconds` into its day. */
export function gantryAt(seconds: number): GantryMoment {
  let t = ((seconds % GANTRY_ROUND) + GANTRY_ROUND) % GANTRY_ROUND;
  const boxes: [Rest, Rest] = [bayOf(0).ship, bayOf(1).ship];
  let [x, trolley]: [number, number] = [bayOf(0).ship.x, bayOf(0).ship.y];
  for (const step of DAY) {
    const length = lengthOf(step);
    const now = t < length;
    if (step.kind === 'lift') {
      const bay = bayOf(step.bay);
      const [from, to] = step.home ? [bay.shore, bay.ship] : [bay.ship, bay.shore];
      if (!now) {
        boxes[step.bay] = to;
        trolley = to.y;
      } else {
        const across = smooth(UP, ACROSS, t);
        const lowered = t < ACROSS ? smooth(0, DOWN, t) - smooth(LOCK, UP, t) : smooth(ACROSS, SET, t) - smooth(FREE, LIFT_TIME, t);
        const low = (t < ACROSS ? from.z : to.z) + LIFT.box;
        const spreader = between(LIFT.carry, low, lowered);
        trolley = between(from.y, to.y, across);
        const held = t >= LOCK && t < FREE ? step.bay : null;
        boxes[step.bay] = held !== null ? { x: bay.ship.x, y: trolley, z: spreader - LIFT.box } : t < LOCK ? from : to;
        return { x: bay.ship.x, trolley, spreader, held, boxes };
      }
    } else if (step.kind === 'travel') {
      const bay = bayOf(step.to);
      const goal = step.ship ? bay.ship.y : bay.shore.y;
      if (now) {
        const k = smooth(0, TRAVEL_TIME, t);
        return { x: between(x, bay.ship.x, k), trolley: between(trolley, goal, k), spreader: LIFT.carry, held: null, boxes };
      }
      x = bay.ship.x;
      trolley = goal;
    } else if (now) return { x, trolley, spreader: LIFT.carry, held: null, boxes };
    t -= length;
  }
  return { x, trolley, spreader: LIFT.carry, held: null, boxes };
}

/** The forklift at one moment: the middle of its wheelbase along the quay, how high its forks are and where the pallet rests. */
export interface ForkliftMoment {
  readonly x: number;
  readonly forks: number;
  /** The pallet's middle along the quay, or null while the forks carry it. */
  readonly pallet: number | null;
}

/** The forklift's run: the lane it keeps to, how far west and east it goes, and how far ahead of it the pallet sits, in tiles. */
export const FORKLIFT = { lane: 38.86, west: 11.75, east: 15.7, reach: 0.68, lifted: 0.2 } as const;

const FLAT = 0.03;
// Its round, always facing east: lift, drive, set down, back away, wait, come back for it, reverse home with it, wait.
const SHIFT = [
  { seconds: 2, from: 0, to: 0, load: 'up' }, { seconds: 4.4, from: 0, to: 1, load: 'on' }, { seconds: 2, from: 1, to: 1, load: 'down' }, { seconds: 4, from: 1, to: 0, load: 'far' }, { seconds: 6, from: 0, to: 0, load: 'far' },
  { seconds: 4, from: 0, to: 1, load: 'far' }, { seconds: 2, from: 1, to: 1, load: 'up' }, { seconds: 4.8, from: 1, to: 0, load: 'on' }, { seconds: 2, from: 0, to: 0, load: 'down' }, { seconds: 6, from: 0, to: 0, load: 'near' },
] as const;

/** One full round of the forklift, in seconds. */
export const FORKLIFT_ROUND = SHIFT.reduce((sum, { seconds }) => sum + seconds, 0);

/** The forklift `seconds` into its day. */
export function forkliftAt(seconds: number): ForkliftMoment {
  const { west, east, reach, lifted } = FORKLIFT;
  let t = ((seconds % FORKLIFT_ROUND) + FORKLIFT_ROUND) % FORKLIFT_ROUND;
  const place = (k: number): number => between(west, east, k);
  for (const { seconds: length, from, to, load } of SHIFT) {
    if (t >= length) {
      t -= length;
      continue;
    }
    const x = between(place(from), place(to), smooth(0, length, t));
    if (load === 'on') return { x, forks: lifted, pallet: null };
    if (load === 'far') return { x, forks: FLAT, pallet: east + reach };
    if (load === 'near') return { x, forks: FLAT, pallet: west + reach };
    const k = smooth(length * 0.2, length, t);
    return { x, forks: between(FLAT, lifted, load === 'up' ? k : 1 - smooth(0, length * 0.8, t)), pallet: null };
  }
  return { x: west, forks: FLAT, pallet: west + reach };
}
