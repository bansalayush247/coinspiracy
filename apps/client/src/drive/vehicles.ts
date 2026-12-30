// The cars and ships of the street, as models from Blender: which model stands for which, the colours of all its parts, how
// wheels roll and steer and how ships ride the swell. They come from tools/blender/streetCars.py and streetShips.py.
import { FERRY_TUNING, type ShipKind } from '@byzantine-council/shared/city';
import { TAXI_YELLOW, type CarStyle } from '../city/carArt.js';
import { lettersAspect, letters } from '../city/strokeFont.js';
import { noise } from '../game/noise.js';
import type { CarSeen, ShipSeen } from './around.js';
import { lookKey, type Part } from './dress.js';
import { SEATED, seated, strangerAt, type Driver } from './driver.js';
import { finishLooks } from './finishes.js';
import { LOOK_BYTES, MOVE_BYTES, bonesAtRest, looksOf, type Sculpt, type SlotLook } from './sculpt.js';
import { MeshWriter, packColor, packTraits } from './mesh.js';
import { addShade } from './roundShapes.js';
import { setBone, type GpuSculpt, type Sculpted } from './sculptPass.js';
import type { SculptShelf, ShelfHost, Shelved } from './shelf.js';
import type { MeshData, V3 } from './types.js';

/** What the vehicles need of the shelf that keeps the models. */
export type VehicleShelf = Pick<SculptShelf, 'get' | 'looks'>;
type Looks = Readonly<Record<string, SlotLook>>;
const TAU = Math.PI * 2;

/** Where a body has its axles, its lamps and its driver, and how large its wheels are, in tiles, as streetCars.py builds it. */
export interface Chassis {
  readonly front: number;
  readonly rear: number;
  /** How far the middle of a front wheel is from the middle of the car. */
  readonly side: number;
  readonly radius: number;
  /** Ahead, to the left and up. */
  readonly seat: V3;
  /** How far ahead, to either side and up its head lamps are, and its tail lamps. */
  readonly heads: V3;
  readonly tails: V3;
}

const ART = 39.19;
const HALF_TREAD = 0.041;
const chassis = (front: number, rear: number, half: number, radius: number, seat: V3, heads: V3, tails: V3): Chassis => ({ front, rear, side: half - HALF_TREAD, radius: radius / ART, seat, heads, tails });

/** Every body's chassis. */
export const CHASSIS: Readonly<Record<CarStyle, Chassis>> = {
  sedan: chassis(0.46, -0.44, 0.341, 4, [-0.02, 0.12, 0.1786], [0.69, 0.22, 0.225], [-0.72, 0.23, 0.245]),
  hatch: chassis(0.42, -0.43, 0.331, 3.95, [-0.02, 0.115, 0.1888], [0.61, 0.24, 0.235], [-0.65, 0.25, 0.27]),
  suv: chassis(0.47, -0.47, 0.372, 4.7, [0, 0.13, 0.2399], [0.7, 0.29, 0.285], [-0.73, 0.31, 0.31]),
  van: chassis(0.5, -0.47, 0.368, 4.15, [0.16, 0.13, 0.2348], [0.69, 0.29, 0.25], [-0.735, 0.32, 0.275]),
  pickup: chassis(0.47, -0.42, 0.376, 4.75, [0.04, 0.13, 0.2399], [0.7, 0.3, 0.29], [-0.735, 0.33, 0.3]),
  taxi: chassis(0.47, -0.44, 0.346, 3.9, [-0.01, 0.12, 0.1837], [0.73, 0.235, 0.253], [-0.7, 0.25, 0.23]),
  bus: chassis(0.87, -0.79, 0.416, 5, [1.14, 0.2, 0.2399], [1.44, 0.33, 0.175], [-1.45, 0.36, 0.22]),
};

const PLATE = 0xf4f0e2;
const SHARED: Looks = {
  pane: { color: 0x10171b, shine: 0.95, solid: 0.5 },
  gloss: { color: 0x0c0c10, stuff: 'paint', shine: 0.9 },
  chrome: { color: 0xd8dadd, stuff: 'paint', metal: 1, shine: 0.95 },
  rubber: { color: 0x1b1a1d, shine: 0.08 },
  trim: { color: 0x232227, shine: 0.25 },
  inside: { color: 0x1a181d },
  seam: { color: 0x0a0a0c },
  plate: { color: PLATE, shine: 0.3 },
};
// What each body has of its own: its rims, its seats, and what only it carries.
const OWN: Readonly<Record<CarStyle, Looks>> = {
  sedan: { alloy: { color: 0xc9ccd4, metal: 1, shine: 0.7 }, seat: { color: 0x4a3b35 } },
  hatch: { alloy: { color: 0x8f949c, metal: 1, shine: 0.7 }, seat: { color: 0x6b2a2a } },
  suv: { alloy: { color: 0x868b94, metal: 1, shine: 0.7 }, seat: { color: 0x8c6b4a } },
  van: { alloy: { color: 0xb4b8c0, metal: 1, shine: 0.55 }, seat: { color: 0x3e4550 }, wood: { color: 0xc98f3e, shine: 0.3 } },
  pickup: { alloy: { color: 0xb9bdc5, metal: 1, shine: 0.75 }, seat: { color: 0x4b4f58 }, wood: { color: 0xa3754a }, rope: { color: 0xb8a272, stuff: 'cloth' } },
  taxi: { alloy: { color: 0xdadde3, metal: 1, shine: 0.8 }, seat: { color: 0xa5835a }, plate: { color: 0xf6d23a, shine: 0.3 }, sign: { color: 0xffe9a8, glow: 1 } },
  bus: { alloy: { color: 0xd2d5da, metal: 1, shine: 0.6 }, seat: { color: 0x2f5e86, stuff: 'cloth' }, extra: { color: 0xe9e6dc, stuff: 'paint', shine: 0.4 }, wood: { color: 0xf2b632, shine: 0.4 }, sign: { color: 0xffb02e, glow: 1 } },
};

/** What the lamps of a car are doing. */
export interface Lamps {
  /** Its lights are on, as they are for as long as somebody drives it. */
  readonly on: boolean;
  readonly braking: boolean;
  /** The side whose indicator is lit just now. */
  readonly blink: 'left' | 'right' | null;
}

const amber = (lit: boolean): SlotLook => (lit ? { color: 0xffa838, glow: 1, shine: 0.3 } : { color: 0xb8641a, shine: 0.6 });

/** The looks of every slot of a car. */
export function carLooks(style: CarStyle, color: number, { on, braking, blink }: Lamps): Looks {
  return {
    ...SHARED,
    ...OWN[style],
    paint: { color: style === 'taxi' ? TAXI_YELLOW : color, stuff: 'paint', shine: 0.75 },
    lamp: { color: on ? 0xb9c4cc : 0x8f9aa3, stuff: 'paint', metal: 0.55, shine: 0.95, glow: on ? 0.95 : 0 },
    led: on ? { color: 0xffffff, shine: 0.3, glow: 1 } : { color: 0xe6ebee, shine: 0.7 },
    tail: braking ? { color: 0xff2a2e, shine: 0.4, glow: 1 } : { color: 0xa81019, shine: 0.7, glow: on ? 0.75 : 0 },
    amberL: amber(blink === 'left'),
    amberR: amber(blink === 'right'),
  };
}

// The shade under a car: how much further than its wheels it reaches along and across, how deep, and how high it lies.
const UNDER = [{ along: 0.36, across: 0.24, deep: 0.5, z: 0.014 }, { along: 0.2, across: 0.02, deep: 0.8, z: 0.016 }] as const;
const SHADE = 0x1e1426;
// What the lamps of a driven car throw after dark: a gleam round each, and a pool on the road ahead.
const GLEAMS = { head: { color: 0xfff0cf, size: 0.2, alpha: 0.6 }, tail: { color: 0xff2a2e, size: 0.13, alpha: 0.5 } } as const;
const POOL = { ahead: 1.15, long: 1.3, wide: 0.62, alpha: 0.4, z: 0.02 } as const;
const GLOWS = packTraits(1, 1);
const RIM = 12;

/** Builds what lies on the road under a car facing east: its soft shade, and after dark the light of its lamps. */
export function buildUnderCar(style: CarStyle, lit: boolean): MeshData | null {
  const { front, rear, side, heads, tails } = CHASSIS[style];
  const out = new MeshWriter();
  const middle = (front + rear) / 2;
  for (const { along, across, deep, z } of UNDER) addShade(out, middle, 0, z, (front - rear) / 2 + along, side + across, deep, SHADE);
  if (!lit) return out.finish();
  addShade(out, heads[0] + POOL.ahead, 0, POOL.z, POOL.long, POOL.wide, POOL.alpha, GLEAMS.head.color, GLOWS);
  for (const [at, { color, size, alpha }] of [[heads, GLEAMS.head], [tails, GLEAMS.tail]] as const) {
    for (const way of [-1, 1]) {
      const first = out.size;
      out.vertex(at[0], at[1] * way, at[2], 0, 0, 0.05, packColor(color, alpha), GLOWS);
      for (let i = 0; i < RIM; i++) out.vertex(at[0], at[1] * way, at[2], Math.cos((i / RIM) * TAU) * size, Math.sin((i / RIM) * TAU) * size, 0.05, packColor(color, 0), GLOWS);
      for (let i = 0; i < RIM; i++) out.triangle(first, first + 1 + i, first + 1 + ((i + 1) % RIM), 'clear');
    }
  }
  return out.finish();
}

// How far a front wheel can be turned, how quickly it is, and from how slow a crawl its turning says nothing.
const STEER = { most: 0.6, settle: 9, crawl: 0.15 } as const;
// Tiles a second lost in a second that light the brake lamps, and the speed below which a driver holds the car on them.
const BRAKE = { least: 1.2, held: 0.08, settle: 12 } as const;
// Further than this in one frame, in tiles, a car has been set down somewhere else.
const JUMP = 1.5;
const BLINK = { from: 0.16, hz: 1.4 } as const;

const wrapped = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const between = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

/** How one car moves: how far its wheels have rolled, how far the front ones are turned, and whether it is braking. */
export class CarMotion {
  /** Radians the wheels have turned forward. */
  roll = 0;
  /** Radians the front wheels point to the right. */
  steer: number;
  /** Tiles a second, negative in reverse. */
  speed = 0;
  braking = false;
  #last: { readonly x: number; readonly y: number; readonly heading: number; readonly seconds: number } | null = null;
  #slowing = 0;

  /** `parked` is how the front wheels were left when it was parked. */
  constructor(parked = 0) {
    this.steer = parked;
  }

  /** Follows the car to where it is now. */
  follow({ x, y, heading }: Pick<CarSeen, 'x' | 'y' | 'heading'>, { front, rear, radius }: Chassis, seconds: number): void {
    const last = this.#last;
    const dt = last === null ? 0 : seconds - last.seconds;
    if (last !== null && dt <= 0) return;
    this.#last = { x, y, heading, seconds };
    if (last === null) return;
    const [dx, dy] = [x - last.x, y - last.y];
    if (Math.hypot(dx, dy) > JUMP) return;
    const middle = last.heading + wrapped(heading - last.heading) / 2;
    const ahead = dx * Math.cos(middle) + dy * Math.sin(middle);
    this.roll = (this.roll + ahead / radius) % TAU;
    const speed = ahead / dt;
    const settle = 1 - Math.exp(-BRAKE.settle * dt);
    this.#slowing += ((Math.abs(this.speed) - Math.abs(speed)) / dt - this.#slowing) * settle;
    this.speed += (speed - this.speed) * settle;
    this.braking = Math.abs(this.speed) < BRAKE.held || this.#slowing > BRAKE.least;
    if (Math.abs(speed) < STEER.crawl) return;
    const wanted = between(Math.atan((wrapped(heading - last.heading) * (front - rear)) / ahead), STEER.most);
    this.steer += (wanted - this.steer) * (1 - Math.exp(-STEER.settle * dt));
  }

  /** The bones of its wheels: `left`, `right` and `rear`. */
  bones({ front, rear, side, radius }: Chassis, names: readonly string[], out: Float32Array): Float32Array {
    const [c, s] = [Math.cos(this.roll), Math.sin(this.roll)];
    const turned = (bone: string, x: number, y: number, steer: number): void => {
      const [a, b] = [Math.cos(steer), Math.sin(steer)];
      const along: V3 = [c * a, c * b, -s];
      const across: V3 = [-b, a, 0];
      const up: V3 = [s * a, s * b, c];
      const moved = (k: 0 | 1 | 2): number => [x, y, radius][k] ?? 0;
      const at = (k: 0 | 1 | 2): number => moved(k) - along[k] * x - across[k] * y - up[k] * radius;
      const i = names.indexOf(bone);
      if (i >= 0) setBone(out, i, along, across, up, [at(0), at(1), at(2)]);
    };
    turned('left', front, -side, this.steer);
    turned('right', front, side, this.steer);
    turned('rear', rear, 0, 0);
    return out;
  }
}

interface Known {
  readonly motion: CarMotion;
  readonly bones: Float32Array;
  /** Who drives it when nobody known does. */
  readonly stranger: Driver;
  /** What whoever is at the wheel is made of, and what they were dressed by. */
  driver: { readonly key: string; readonly parts: readonly Part[] } | null;
}
// The robe, the hood and the face of a driver; the rest can come after. From this many tiles off only these are drawn.
const NEEDED = 3;
const PLAIN_FAR = 16;
const ROBE = 'car-driver';

// A model that has just come fades in over this many seconds.
const COME_S = 0.35;

/** The models that make up a vehicle, and whether they are fully there or still fading in over what stood in for them. */
export interface Shown {
  readonly parts: readonly Sculpted[];
  readonly there: boolean;
}

const comeIn = ({ since }: Shelved, seconds: number): number => Math.max(0, Math.min(1, (seconds - since) / COME_S));

/** The cars in the street, each with its own wheels and driver. */
export class Garage {
  readonly #known = new WeakMap<object, Known>();
  #count = 0;

  #of(who: object): Known {
    const known = this.#known.get(who);
    if (known !== undefined) return known;
    const number = this.#count++;
    // Parked cars were left with their wheels a little to one side, each its own way.
    const made = { motion: new CarMotion(Math.sin(number * 2.4 + 1) * 0.22), bones: bonesAtRest(), stranger: strangerAt(number), driver: null };
    this.#known.set(who, made);
    return made;
  }

  /** A car as it stands now, `z` being the height of the ground and `away` how many tiles off it is; null until its model is here. */
  car(shelf: VehicleShelf, { who, x, y, heading, color, style, occupied, alpha, driver }: CarSeen, z: number, seconds: number, away = 0): Shown | null {
    const known = this.#of(who);
    const { motion, bones } = known;
    const made = CHASSIS[style];
    motion.follow({ x, y, heading }, made, seconds);
    const model = shelf.get(`car-${style}`);
    if (model === null) return null;
    const blink = occupied && Math.abs(motion.steer) > BLINK.from && (seconds * BLINK.hz) % 1 < 0.5 ? (motion.steer > 0 ? 'right' : 'left') : null;
    const lamps: Lamps = { on: occupied, braking: occupied && motion.braking, blink };
    const key = `car ${style} ${String(color)} ${String(lamps.on)} ${String(lamps.braking)} ${blink ?? ''}`;
    const come = comeIn(model, seconds);
    const place = { x, y, z, heading, alpha: alpha * come };
    const parts: Sculpted[] = [{ ...place, sculpt: model.sculpt, scale: 1, looks: shelf.looks(model, key, () => carLooks(style, color, lamps)), bones: motion.bones(made, model.bones, bones) }];
    const shown = { parts, there: come >= 1 };
    if (!occupied) return shown;
    const people = this.#driverOf(known, driver ?? known.stranger).slice(0, away > PLAIN_FAR ? NEEDED : undefined).map((part) => ({ part, model: shelf.get(part.model) }));
    if (people.slice(0, NEEDED).some(({ model: one }) => one === null)) return shown;
    const [ahead, left, up] = made.seat;
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    const sits = { ...place, x: x + c * ahead + s * left, y: y + s * ahead - c * left };
    for (const { part, model: one } of people) {
      if (one === null) continue;
      // The robe was made as large as it sits there, from the belt up; the rest is made for people on foot.
      const own = part.model === ROBE;
      parts.push({ ...sits, z: z + up - (own ? 0 : SEATED.belt * SEATED.scale), sculpt: one.sculpt, scale: own ? 1 : SEATED.scale, looks: shelf.looks(one, `${part.model} ${part.key}`, part.looks) });
    }
    return shown;
  }

  #driverOf(known: Known, driver: Driver): readonly Part[] {
    const key = `${driver.self ?? ''} ${lookKey(driver.look)}`;
    if (known.driver?.key !== key) known.driver = { key, parts: seated(driver) };
    return known.driver.parts;
  }
}

// ---------- Ships ----------

// Every ship is a design of its own: the very ships the city launches, by kind and the seed of their paint. They have to be
// those of city/shipPictures.ts, whose pictures were taken of the same models.
const SHIP_MODELS: Readonly<Partial<Record<string, string>>> = {
  [`ferry-${String(FERRY_TUNING.paint)}`]: 'island-ferry',
  'ferry-1': 'steamer',
  'cargo-0': 'freighter',
  'cruise-6': 'liner',
  'sailboat-2': 'sloop',
  'sailboat-3': 'junk',
  'sailboat-5': 'cutter',
  'sailboat-7': 'dayboat',
  'sailboat-9': 'ketch',
  'fishing-1': 'gillnetter',
  'fishing-3': 'squid-boat',
  'fishing-4': 'scalloper',
  'fishing-6': 'crabber',
  'fishing-9': 'longliner',
  'fishing-12': 'lobster-boat',
  'fishing-14': 'seiner',
  'fishing-26': 'trawler',
};

/** The model a ship is drawn with, without the `ship-` of its file; null for one that has none. */
export const shipModel = (kind: ShipKind, seed: number): string | null => SHIP_MODELS[`${kind}-${String(seed)}`] ?? null;

/** The looks of a ship's slots; `dark` out, somebody has put the lights on below. */
export const shipLooks: (slots: readonly string[], dark: boolean) => Looks = finishLooks;

// Each hull at the waterline as streetShips.py prints it: how far ahead of her middle, and how wide to either side, in tiles.
const WATERLINES: Readonly<Record<string, readonly (readonly [ahead: number, half: number])[]>> = {
  'island-ferry': [[-1.387, 0.388], [-1.078, 0.434], [-0.831, 0.451], [0.119, 0.451], [0.363, 0.428], [0.546, 0.39], [0.752, 0.313], [1.316, 0.004]],
  steamer: [[-1.387, 0.388], [-1.078, 0.434], [-0.831, 0.451], [0.119, 0.451], [0.316, 0.433], [0.501, 0.396], [0.712, 0.32], [0.856, 0.247], [1.185, 0.047], [1.274, 0.004]],
  freighter: [[-2.182, 0.513], [-1.695, 0.555], [-1.305, 0.57], [0.266, 0.568], [0.717, 0.527], [1.058, 0.48], [1.181, 0.45], [1.297, 0.409], [1.552, 0.288], [2.046, 0.004]],
  liner: [[-3.08, 0.655], [-2.388, 0.697], [-1.839, 0.712], [0.263, 0.712], [0.699, 0.681], [1.306, 0.595], [1.489, 0.557], [1.742, 0.486], [2.105, 0.342], [2.66, 0.07], [2.821, 0.004]],
  sloop: [[-0.741, 0.193], [-0.612, 0.226], [-0.478, 0.245], [0.064, 0.243], [0.244, 0.188], [0.582, 0.024], [0.645, 0.004]],
  junk: [[-0.741, 0.212], [-0.578, 0.238], [-0.445, 0.247], [0.091, 0.247], [0.244, 0.237], [0.36, 0.212], [0.475, 0.165], [0.576, 0.097], [0.675, 0.004]],
  cutter: [[-0.741, 0.148], [-0.612, 0.209], [-0.478, 0.243], [0.143, 0.243], [0.269, 0.222], [0.405, 0.179], [0.542, 0.116], [0.743, 0.004]],
  dayboat: [[-0.741, 0.183], [-0.612, 0.222], [-0.478, 0.245], [-0.047, 0.247], [0.064, 0.239], [0.269, 0.182], [0.72, 0.004]],
  ketch: [[-0.741, 0.178], [-0.612, 0.22], [-0.478, 0.244], [0.064, 0.242], [0.143, 0.225], [0.269, 0.181], [0.66, 0.004]],
  gillnetter: [[-0.839, 0.177], [-0.693, 0.249], [-0.541, 0.29], [0.103, 0.29], [0.221, 0.266], [0.384, 0.211], [0.816, 0.004]],
  'squid-boat': [[-0.839, 0.247], [-0.655, 0.282], [-0.504, 0.294], [0.072, 0.294], [0.162, 0.285], [0.277, 0.259], [0.408, 0.207], [0.697, 0.03], [0.756, 0.004]],
  scalloper: [[-0.839, 0.277], [-0.504, 0.294], [0.133, 0.29], [0.249, 0.262], [0.358, 0.221], [0.79, 0.004]],
  crabber: [[-0.839, 0.271], [-0.504, 0.294], [0.133, 0.289], [0.249, 0.262], [0.383, 0.208], [0.67, 0.028], [0.731, 0.004]],
  longliner: [[-0.839, 0.253], [-0.655, 0.283], [-0.504, 0.294], [0.072, 0.294], [0.192, 0.284], [0.304, 0.256], [0.433, 0.207], [0.799, 0.004]],
  'lobster-boat': [[-0.839, 0.265], [-0.541, 0.293], [0.103, 0.288], [0.304, 0.22], [0.67, 0.031], [0.748, 0.004]],
  seiner: [[-0.839, 0.271], [-0.504, 0.294], [0.072, 0.294], [0.162, 0.286], [0.277, 0.258], [0.384, 0.215], [0.691, 0.035], [0.765, 0.004]],
  trawler: [[-0.839, 0.259], [-0.541, 0.293], [0.133, 0.29], [0.249, 0.262], [0.358, 0.22], [0.708, 0.03], [0.773, 0.004]],
};
// Where a fishing boat's name goes on her bow: stations from her middle forward, each with how far out and how high the foot
// of the letters is, and their top.
type Station = readonly [ahead: number, out0: number, up0: number, out1: number, up1: number];
const BOWS: Readonly<Record<string, readonly Station[]>> = {
  gillnetter: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.308, 0.106, 0.313, 0.175], [0.1, 0.305, 0.107, 0.309, 0.176], [0.15, 0.299, 0.108, 0.304, 0.177], [0.2, 0.29, 0.11, 0.296, 0.179], [0.25, 0.279, 0.112, 0.286, 0.181], [0.3, 0.266, 0.115, 0.273, 0.184], [0.35, 0.251, 0.119, 0.259, 0.188], [0.4, 0.233, 0.123, 0.242, 0.191], [0.45, 0.214, 0.127, 0.224, 0.196], [0.5, 0.193, 0.132, 0.203, 0.201], [0.55, 0.17, 0.138, 0.18, 0.207], [0.6, 0.146, 0.144, 0.155, 0.213]],
  'squid-boat': [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.307, 0.108, 0.313, 0.177], [0.2, 0.303, 0.11, 0.312, 0.179], [0.25, 0.297, 0.112, 0.308, 0.181], [0.3, 0.289, 0.115, 0.302, 0.184], [0.35, 0.277, 0.119, 0.293, 0.188], [0.4, 0.262, 0.123, 0.28, 0.191], [0.45, 0.244, 0.127, 0.264, 0.196], [0.5, 0.222, 0.132, 0.244, 0.201], [0.55, 0.197, 0.138, 0.22, 0.207], [0.6, 0.167, 0.144, 0.192, 0.213]],
  scalloper: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.306, 0.108, 0.311, 0.177], [0.2, 0.299, 0.11, 0.306, 0.179], [0.25, 0.288, 0.112, 0.297, 0.181], [0.3, 0.275, 0.115, 0.286, 0.184], [0.35, 0.26, 0.119, 0.272, 0.188], [0.4, 0.242, 0.123, 0.255, 0.191], [0.45, 0.221, 0.127, 0.236, 0.196], [0.5, 0.199, 0.132, 0.214, 0.201], [0.55, 0.174, 0.138, 0.189, 0.207], [0.6, 0.147, 0.144, 0.163, 0.213]],
  crabber: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.306, 0.108, 0.313, 0.177], [0.2, 0.301, 0.11, 0.31, 0.179], [0.25, 0.294, 0.112, 0.306, 0.181], [0.3, 0.284, 0.115, 0.298, 0.184], [0.35, 0.271, 0.119, 0.288, 0.188], [0.4, 0.254, 0.123, 0.274, 0.191], [0.45, 0.235, 0.127, 0.257, 0.196], [0.5, 0.212, 0.132, 0.236, 0.201], [0.55, 0.186, 0.138, 0.212, 0.207], [0.6, 0.156, 0.144, 0.183, 0.213]],
  longliner: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.307, 0.108, 0.313, 0.177], [0.2, 0.304, 0.11, 0.311, 0.179], [0.25, 0.297, 0.112, 0.306, 0.181], [0.3, 0.288, 0.115, 0.298, 0.184], [0.35, 0.276, 0.119, 0.288, 0.188], [0.4, 0.261, 0.123, 0.274, 0.191], [0.45, 0.243, 0.127, 0.257, 0.196], [0.5, 0.221, 0.132, 0.237, 0.201], [0.55, 0.197, 0.138, 0.213, 0.207], [0.6, 0.17, 0.144, 0.186, 0.213]],
  'lobster-boat': [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.308, 0.106, 0.312, 0.175], [0.1, 0.304, 0.107, 0.308, 0.176], [0.15, 0.296, 0.108, 0.302, 0.177], [0.2, 0.285, 0.11, 0.292, 0.179], [0.25, 0.271, 0.112, 0.281, 0.181], [0.3, 0.256, 0.115, 0.267, 0.184], [0.35, 0.238, 0.119, 0.252, 0.188], [0.4, 0.219, 0.123, 0.234, 0.191], [0.45, 0.198, 0.127, 0.214, 0.196], [0.5, 0.175, 0.132, 0.193, 0.201], [0.55, 0.151, 0.138, 0.169, 0.207], [0.6, 0.125, 0.144, 0.144, 0.213]],
  seiner: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.307, 0.108, 0.313, 0.177], [0.2, 0.303, 0.11, 0.311, 0.179], [0.25, 0.297, 0.112, 0.307, 0.181], [0.3, 0.287, 0.115, 0.3, 0.184], [0.35, 0.273, 0.119, 0.289, 0.188], [0.4, 0.257, 0.123, 0.275, 0.191], [0.45, 0.238, 0.127, 0.257, 0.196], [0.5, 0.215, 0.132, 0.236, 0.201], [0.55, 0.189, 0.138, 0.211, 0.207], [0.6, 0.16, 0.144, 0.183, 0.213]],
  trawler: [[-0.2, 0.309, 0.106, 0.314, 0.175], [-0.15, 0.309, 0.106, 0.314, 0.175], [-0.1, 0.309, 0.106, 0.314, 0.175], [-0.05, 0.309, 0.106, 0.314, 0.175], [0, 0.309, 0.106, 0.314, 0.175], [0.05, 0.309, 0.106, 0.314, 0.175], [0.1, 0.309, 0.107, 0.314, 0.176], [0.15, 0.306, 0.108, 0.312, 0.177], [0.2, 0.299, 0.11, 0.307, 0.179], [0.25, 0.289, 0.112, 0.299, 0.181], [0.3, 0.277, 0.115, 0.288, 0.184], [0.35, 0.262, 0.119, 0.275, 0.188], [0.4, 0.244, 0.123, 0.259, 0.191], [0.45, 0.224, 0.127, 0.24, 0.196], [0.5, 0.201, 0.132, 0.218, 0.201], [0.55, 0.176, 0.138, 0.194, 0.207], [0.6, 0.148, 0.144, 0.166, 0.213]],
};

type Spot = readonly [ahead: number, half: number];

const widthAt = (line: readonly Spot[], ahead: number): number => {
  const i = line.findIndex(([x]) => x >= ahead);
  const [a, b] = [line[Math.max(0, i - 1)], line[i < 0 ? line.length - 1 : i]];
  if (a === undefined || b === undefined) return 0;
  return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * between01((ahead - a[0]) / (b[0] - a[0]));
};
const between01 = (v: number): number => Math.max(0, Math.min(1, v));

const WHITE_WATER = 0xf2faf8;
// Dark water in the lee of a hull, and the lace that laps at it: how far out it lies, how fine it is, and how high it climbs.
const LEE = { color: 0x07202c, wide: 0.24, alpha: 0.42, z: 0.008 } as const;
const LAP = { wide: 0.085, wider: 0.15, step: 0.032, z: 0.012, high: 0.016, higher: 0.03, rings: [0, 0.18, 0.4, 0.68, 1] } as const;
// The wave folding off the bow of a ship under way, as ships.py photographs it: it runs aft and out from the hull, growing
// broader and fainter, against her length and her beam; and the wake she leaves behind her.
const WAVE = { reach: 0.7, out: [0.016, 0.276], broad: [0.055, 0.14], rows: 48, across: [-1.15, -0.7, -0.35, 0, 0.3, 0.65, 1], high: 0.055 } as const;
const WAKE = { long: 1.3, spread: 0.7, rows: 36, columns: 14, alpha: 0.9 } as const;
// How many pictures of its foam a ship goes through, and how many of them in a second.
const FOAM = { turns: 3, often: 0.45 } as const;

/** The pictures of its foam a ship is drawn with now, each fading into the next so that the water never stands still; `calm` keeps to one. */
export function foamTurns(seconds: number, calm: boolean): readonly { readonly turn: number; readonly alpha: number }[] {
  if (calm) return [{ turn: 0, alpha: 1 }];
  const at = seconds * FOAM.often;
  const [turn, share] = [Math.floor(at), at % 1];
  return [{ turn: turn % FOAM.turns, alpha: Math.cos((share * Math.PI) / 2) }, { turn: (turn + 1) % FOAM.turns, alpha: Math.sin((share * Math.PI) / 2) }];
}

// White water full of holes, from 0 to 1: the more of it the lower `least` is.
const lace = (x: number, y: number, turn: number, least: number): number => between01((noise(x * 8, y * 8, 40 + turn) * 0.45 + noise(x * 19, y * 19, 50 + turn) * 0.35 + noise(x * 43, y * 43, 60 + turn) * 0.2 - least) * 3.6);

/** Builds the water round a ship heading east: a lacy lap at rest, and a bow wave and a wake once she is `going`. */
export function buildFoam(model: string, going: boolean, turn: number): MeshData | null {
  const line = WATERLINES[model];
  const [first, last] = [line?.[0], line?.at(-1)];
  if (line === undefined || first === undefined || last === undefined) return null;
  const out = new MeshWriter();
  const put = (x: number, y: number, z: number, alpha: number, color: number = WHITE_WATER): number => out.vertex(x, y, z, 0, 0, 0.004, packColor(color, alpha), 0);
  const [wide, high] = going ? [LAP.wider, LAP.higher] : [LAP.wide, LAP.high];
  // A sheet of water between rows of points, each fading as it likes.
  const sheet = (rows: readonly (readonly number[])[]): void => {
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = [rows[i - 1] ?? [], rows[i] ?? []];
      for (let k = 1; k < a.length; k++) {
        const [p, q, r, s] = [a[k - 1] ?? 0, a[k] ?? 0, b[k] ?? 0, b[k - 1] ?? 0];
        out.triangle(p, q, r, 'clear');
        out.triangle(p, r, s, 'clear');
      }
    }
  };
  // Once round the hull, with the way out from it at every step.
  const rim: { x: number; y: number }[] = [];
  const stations = Math.ceil((last[0] - first[0]) / LAP.step);
  for (let i = 0; i <= stations; i++) {
    const x = first[0] + ((last[0] - first[0]) * i) / stations;
    rim.push({ x, y: widthAt(line, x) });
  }
  const loop = [...rim, ...rim.map(({ x, y }) => ({ x, y: -y })).reverse()];
  const ways = loop.map((_, i) => {
    const [a, b] = [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]];
    const [dx, dy] = [(b?.x ?? 0) - (a?.x ?? 0), (b?.y ?? 0) - (a?.y ?? 0)];
    const long = Math.hypot(dx, dy) || 1;
    return { x: -dy / long, y: dx / long };
  });
  interface Ring { readonly off: (x: number, y: number) => number; readonly alpha: (x: number, y: number) => number; readonly z: number }
  const round = (rings: readonly Ring[], color?: number): void => {
    const rows = loop.map(({ x, y }, i) => rings.map(({ off, alpha, z }) => {
      const far = off(x, y);
      const way = ways[i] ?? { x: 0, y: 0 };
      return put(x + way.x * far, y + way.y * far, z, alpha(x + way.x * far, y + way.y * far), color);
    }));
    const start = rows[0];
    if (start !== undefined) sheet([...rows, start]);
  };
  round([[-0.02, 1], [LEE.wide * 0.35, 0.55], [LEE.wide, 0]].map(([off = 0, share = 0]) => ({ off: () => off, alpha: () => LEE.alpha * share, z: LEE.z })), LEE.color);
  const reach = (x: number, y: number): number => wide * (0.35 + 1.3 * noise(x * 6, y * 6 + 3, 30 + turn));
  round(LAP.rings.map((k) => ({ off: (x, y) => reach(x, y) * k - 0.015, alpha: (x, y) => (k === 1 ? 0 : 0.95 * lace(x, y, turn, 0.2 + 0.62 * k)), z: LAP.z + high * (1 - k) ** 2 })));
  if (!going) return out.finish();
  const long = last[0] - first[0];
  const beam = Math.max(...line.map(([, half]) => half)) * 2;
  const broad = beam / 0.95;
  for (const side of [-1, 1]) {
    sheet(Array.from({ length: WAVE.rows + 1 }, (_, i) => {
      const run = i / WAVE.rows;
      const x = last[0] - 0.01 - run * long * WAVE.reach;
      const crest = widthAt(line, x) + (WAVE.out[0] + WAVE.out[1] * run ** 0.85) * broad;
      const fold = (WAVE.broad[0] + WAVE.broad[1] * run) * broad;
      const fade = (1 - run) ** 0.7 * between01(run * 12);
      return WAVE.across.map((k) => {
        const y = Math.max(crest + k * fold, widthAt(line, x) - 0.02);
        const white = Math.abs(k) >= 1 ? 0 : lace(x * 0.8, y * side * 0.8, turn, 0.12 + 0.4 * Math.abs(k) + 0.3 * run);
        return put(x, y * side, LAP.z + 0.004 + Math.max(0, 1 - Math.abs(k)) ** 1.4 * WAVE.high * (1 - run) * between01(run * 12) * broad, white * fade);
      });
    }));
  }
  sheet(Array.from({ length: WAKE.rows + 1 }, (_, i) => {
    const run = i / WAKE.rows;
    const x = first[0] + 0.03 - run * long * WAKE.long;
    const half = first[1] * (0.95 + WAKE.spread * run);
    return Array.from({ length: WAKE.columns + 1 }, (_unused, k) => {
      const across = (k / WAKE.columns) * 2 - 1;
      const edge = 1 - Math.abs(across) ** 6;
      return put(x, across * half, LAP.z + 0.002, WAKE.alpha * (1 - run) * edge * lace(x * 0.7, across * half * 0.9, turn, 0.24 + 0.34 * run - 0.14 * Math.abs(across)));
    });
  }));
  return out.finish();
}

// The letters of a name on a bow, in tiles: how high and how broad their strokes are, and where the word ends.
const NAME = { high: 2.7 / ART, stroke: 0.0052, ends: 0.56, color: 0xf6f1e4 } as const;
const NAME_STEP = 2e-4;

// Every stroke of a word, from 0 to 1 along it and up it.
function strokesOf(text: string): (readonly [number, number])[][] {
  const out: (readonly [number, number])[][] = [];
  const pen = { lineStyle: () => pen, beginPath: () => { out.push([]); }, moveTo: (x: number, y: number) => { out.at(-1)?.push([x, y]); }, lineTo: (x: number, y: number) => { out.at(-1)?.push([x, y]); }, strokePath: () => pen };
  letters(pen as unknown as Parameters<typeof letters>[0], text, (x, y) => ({ x, y }), 1, NAME.color);
  return out;
}

// A direction as two bytes, as `folded` in tools/blender/sculpt.py has them.
function folded([x, y, z]: V3): readonly [number, number] {
  const k = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [u, v] = [x / k, y / k];
  const [a, b] = z < 0 ? [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)] : [u, v];
  return [Math.round(a * 127), Math.round(b * 127)];
}

/** Letters a boat's name on both her bows, as a model of its own that rides with her; null for one that wears none. */
export function buildBowName(model: string, text: string): Sculpt | null {
  const bow = BOWS[model];
  if (bow === undefined || text === '') return null;
  const long = NAME.high * lettersAspect(text);
  const spots: { readonly at: V3; readonly way: V3 }[] = [];
  const faces: number[] = [];
  const at = (x: number, v: number): V3 => {
    const line = (k: 1 | 2 | 3 | 4): number => widthAt(bow.map((row): Spot => [row[0], row[k]]), x);
    return [x, line(1) + (line(3) - line(1)) * v, line(2) + (line(4) - line(2)) * v];
  };
  for (const side of [-1, 1]) {
    // Read from her starboard side a word runs forward, from her port side aft.
    const spot = (u: number, v: number): number => {
      const x = side > 0 ? NAME.ends - long + u * long : NAME.ends - u * long;
      const [p, ahead, over] = [at(x, v), at(x + 0.02, v), at(x, v + 0.2)];
      const [ax, ay] = [ahead[0] - p[0], ahead[1] - p[1]];
      const [uy, uz] = [over[1] - p[1], over[2] - p[2]];
      const way: V3 = [-ay * uz, ax * uz, -ax * uy];
      const size = Math.hypot(...way) || 1;
      spots.push({ at: [p[0], p[1] * side, p[2]], way: [way[0] / size, (way[1] / size) * side, way[2] / size] });
      return spots.length - 1;
    };
    const [half, tall] = [NAME.stroke / long, NAME.stroke / NAME.high];
    for (const stroke of strokesOf(text)) {
      for (let i = 1; i < stroke.length; i++) {
        const [[u0, v0], [u1, v1]] = [stroke[i - 1] ?? [0, 0], stroke[i] ?? [0, 0]];
        const [du, dv] = [(u1 - u0) * long, (v1 - v0) * NAME.high];
        const size = Math.hypot(du, dv) || 1;
        const [c, s] = [du / size, dv / size];
        const corner = (u: number, v: number, ahead: number, over: number): number => spot(u + (c * ahead - s * over) * half, v + (s * ahead + c * over) * tall);
        const [a, b, d, e] = [corner(u0, v0, -0.6, 1), corner(u1, v1, 0.6, 1), corner(u1, v1, 0.6, -1), corner(u0, v0, -0.6, -1)];
        faces.push(a, b, d, a, d, e);
      }
    }
  }
  const moves = new Uint8Array(spots.length * MOVE_BYTES);
  const [places, facing] = [new Int16Array(moves.buffer), new Int8Array(moves.buffer)];
  const looks = new Uint8Array(spots.length * LOOK_BYTES);
  spots.forEach(({ at: p, way }, i) => {
    p.forEach((v, k) => { places[i * (MOVE_BYTES / 2) + k] = Math.round(v / NAME_STEP); });
    facing.set(folded(way), i * MOVE_BYTES + 6);
    looks[i * LOOK_BYTES + 1] = 255;
  });
  const reach = Math.max(...bow.map((row) => Math.max(row[1], row[3])));
  const box = { x0: NAME.ends - long, y0: -reach, x1: NAME.ends, y1: reach, top: 1 };
  return { slots: ['name'], bones: ['root'], step: NAME_STEP, frames: 1, box, levels: [{ vertices: spots.length, moves, looks, indices: Uint16Array.from(faces), solid: faces.length }] };
}

// How a ship rides the swell: how high and how often, how far she rolls and pitches, and how fast she comes round.
const SWELL = { high: 0.02, often: 1.6, apart: 1.3, roll: 0.022, pitch: 0.007, turning: 1.1 } as const;

/** How the swell lifts what floats, in tiles, and leans it over to the side and ahead; `seed` tells one floating thing from another. */
export function swellAt(seconds: number, seed: number): { readonly up: number; readonly roll: number; readonly pitch: number } {
  const beat = seconds * SWELL.often + seed * SWELL.apart;
  return { up: Math.sin(beat) * SWELL.high, roll: Math.sin(beat * 0.72 + 1) * SWELL.roll, pitch: Math.sin(beat * 0.93) * SWELL.pitch };
}

/** Leans a bone over by a ship's roll and pitch about its own nought. */
export function leanBone(bones: Float32Array, bone: number, { roll, pitch }: { readonly roll: number; readonly pitch: number }): void {
  setBone(bones, bone, [1, 0, pitch], [0, 1, roll], [-pitch, -roll, 1], [0, 0, 0]);
}

const STILL = { up: 0, roll: 0, pitch: 0 } as const;
// The speed from which a ship is under way, in tiles a second, and how soon that is noticed.
const UNDER_WAY = { least: 0.12, settle: 1.6 } as const;

interface Voyage {
  x: number;
  y: number;
  heading: number;
  speed: number;
  seconds: number;
  readonly bones: Float32Array;
}

/** A ship as she is drawn, and how the water round her lies. */
export interface Afloat extends Shown {
  readonly model: string;
  readonly heading: number;
  readonly going: boolean;
}

/** The ships on the water, each riding the swell in her own time. */
export class Fleet {
  readonly #host: ShelfHost;
  readonly #voyages = new WeakMap<object, Voyage>();
  readonly #still = new Map<string, Voyage>();
  readonly #names = new Map<string, GpuSculpt | null>();

  /** `host` takes the names painted on the bows. */
  constructor(host: ShelfHost) {
    this.#host = host;
  }

  /** A ship as she lies now, `sea` being the height of still water; null until her model is here. `calm` keeps her still, `dark` lights her cabins. */
  ship(shelf: VehicleShelf, seen: ShipSeen, sea: number, seconds: number, { calm, dark }: { readonly calm: boolean; readonly dark: boolean }): Afloat | null {
    const name = shipModel(seen.kind, seen.seed);
    const model = name === null ? null : shelf.get(`ship-${name}`);
    if (name === null || model === null) return null;
    const { x, y, seed, scale = 1 } = seen;
    const voyage = this.#follow(seen, seconds, calm);
    const swell = calm ? STILL : swellAt(seconds, seed);
    leanBone(voyage.bones, 0, swell);
    const come = comeIn(model, seconds);
    const place = { x, y, z: sea + swell.up, heading: voyage.heading, scale, alpha: come, bones: voyage.bones };
    const parts: Sculpted[] = [{ ...place, sculpt: model.sculpt, looks: shelf.looks(model, `ship ${name} ${String(dark)}`, () => shipLooks(model.slots, dark)) }];
    const painted = this.#painted(name, seen.name ?? '');
    if (painted !== null) parts.push({ ...place, sculpt: painted, looks: BOW_LOOKS });
    return { parts, there: come >= 1, model: name, heading: voyage.heading, going: voyage.speed > UNDER_WAY.least };
  }

  #painted(model: string, text: string): GpuSculpt | null {
    if (text === '') return null;
    const key = `${model} ${text}`;
    const known = this.#names.get(key);
    if (known !== undefined) return known;
    const data = buildBowName(model, text);
    const made = data === null ? null : this.#host.sculpt(data);
    this.#names.set(key, made);
    return made;
  }

  // Comes round by and by where the sea lanes turn, and tells how fast she goes.
  #follow({ who, kind, seed, x, y, heading }: ShipSeen, seconds: number, calm: boolean): Voyage {
    const key = `${kind} ${String(seed)}`;
    const known = who === undefined ? this.#still.get(key) : this.#voyages.get(who);
    if (known === undefined) {
      const made = { x, y, heading, speed: 0, seconds, bones: bonesAtRest() };
      if (who === undefined) this.#still.set(key, made);
      else this.#voyages.set(who, made);
      return made;
    }
    const dt = seconds - known.seconds;
    if (dt <= 0) return known;
    const gone = Math.hypot(x - known.x, y - known.y);
    const settle = 1 - Math.exp(-UNDER_WAY.settle * dt);
    known.speed += ((gone > JUMP ? 0 : gone / dt) - known.speed) * settle;
    known.heading = calm || gone > JUMP ? heading : known.heading + wrapped(heading - known.heading) * (1 - Math.exp(-SWELL.turning * dt));
    return Object.assign(known, { x, y, seconds });
  }
}
const BOW_LOOKS = looksOf(['name'], { name: { color: NAME.color, shine: 0.2 } });
