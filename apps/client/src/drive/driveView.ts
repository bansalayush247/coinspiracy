// The view from the driver's seat: the same city, in 3D, behind the car's own dashboard. It makes what it needs a little
// each frame, nearest first, so driving off never waits for the far side of town.
import { CHUNK, CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import { pileOf } from '../city/coinPile.js';
import type { CarSeen, DriveScene, DriveSwitches, PersonSeen, ShipSeen } from './around.js';
import { buildBlock } from './cityMesh.js';
import { Cockpit, type CabinSheets } from './cockpit.js';
import { DriveGround, groundHeight } from './ground.js';
import { mirrorSight, toPage } from './lens.js';
import { Head, SEAT } from './look.js';
import { PERSON_SCALE, buildCar, buildCoins, buildPerson, buildShip, type PersonLook } from './movers.js';
import { DriveRenderer } from './renderer.js';
import { Skyline } from './skyline.js';
import { ferrySigns, paintSign, signBoards, signedDoors, type StreetSign } from './signs.js';
import { SEA_LEVEL, type Board, type Daylight, type DriveFrame, type Eye, type GpuMesh, type GpuPicture, type MeshData, type Placed, type Tag } from './types.js';

type Making = Generator<undefined, MeshData | null>;

// Milliseconds a frame may spend making things, while driving and before the view opens.
const WORK_MS = { driving: 3, opening: 14 } as const;
// How far off, in tiles, things are still drawn, and how near a sign is before it is painted.
const REACH = { cars: 62, people: 34, drops: 30, ships: 130, signs: 70, names: 15 } as const;
// Every sign keeps a small picture for the distance, and those within `near` tiles a sharp one as well: how many canvas
// pixels each of a board's own is painted with, and the most sharp ones kept.
const SIGNS = { near: 20, kept: 30, small: 1.25, sharp: { high: 5, low: 2.5 } } as const;
// A newly made car or person fades in over this many seconds.
const FADE_S = 0.35;
// How the car rides: how far it leans and dips, and how fast it settles.
const RIDE = { lean: 0.011, dip: 0.0065, most: 0.03, settle: 5 } as const;
// How much of a turned head the close-up pictures of the ground follow, so that both sides of the view keep theirs.
const GROUND_FOLLOWS = 0.6;

/** One block of the city: its mesh once made, null if nothing stands there. */
interface Block {
  readonly cx: number;
  readonly cy: number;
  making: Making | null;
  mesh: GpuMesh | null | undefined;
}

// Something made in steps and then kept, such as one look of car.
interface Model {
  making: Making | null;
  mesh: GpuMesh | null;
  readyAt: number;
}

interface Walk {
  x: number;
  y: number;
  way: number;
  movedAt: number;
  facing: 1 | -1;
  back: boolean;
}

interface HeldSign {
  small: GpuPicture | null;
  sharp: GpuPicture | null;
  nearAt: number;
}

const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));
const lookKey = ({ robe, wear, costume }: PersonLook): string => `${String(robe.lit)}|${Object.values(wear).join()}|${costume === null ? '' : JSON.stringify(costume)}`;

/** The car view over a pair of canvases: the city on one, the cabin on a clear one above it. */
export class DriveView {
  readonly #renderer: DriveRenderer;
  readonly #cockpit: Cockpit;
  readonly #low: boolean;
  readonly #calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  #ground: DriveGround;
  #skyline: Skyline;
  #blocks: Block[] = [];
  #models = new Map<string, Model>();
  #signs = new Map<string, HeldSign>();
  readonly #boards: readonly StreetSign[];
  readonly #walks = new WeakMap<object, Walk>();
  readonly #city: GpuMesh[] = [];
  readonly #things: Placed[] = [];
  readonly #shown: Board[] = [];
  readonly #tags: Tag[] = [];
  #w = 1;
  #h = 1;
  #last = { seconds: 0, speed: 0 };
  #ride = { lean: 0, dip: 0, up: 0 };
  readonly #head = new Head();
  #lost = false;

  private constructor(renderer: DriveRenderer, cockpit: CabinSheets, low: boolean) {
    this.#renderer = renderer;
    this.#cockpit = new Cockpit(cockpit);
    this.#low = low;
    this.#boards = [...signedDoors().flatMap((door) => signBoards(door, groundHeight)), ...ferrySigns(groundHeight)];
    this.#ground = this.#begin();
    this.#skyline = new Skyline(renderer);
    renderer.onLost = () => {
      this.#lost = true;
    };
    renderer.onRestored = () => {
      this.#lost = false;
      this.#ground = this.#begin();
      this.#skyline = new Skyline(renderer);
    };
  }

  /** Opens the view, or returns null where the browser or the device cannot draw in 3D. `low` asks less of a slow one. */
  static open(city: HTMLCanvasElement, cabin: CabinSheets, low: boolean): DriveView | null {
    const renderer = DriveRenderer.create(city);
    return renderer === null ? null : new DriveView(renderer, cabin, low);
  }

  // Starts making everything from nothing, at first and whenever the graphics card has been taken away and given back.
  #begin(): DriveGround {
    this.#models = new Map();
    this.#signs = new Map();
    this.#blocks = [];
    for (let cy = 0; cy < CITY_HEIGHT / CHUNK; cy++) for (let cx = 0; cx < CITY_WIDTH / CHUNK; cx++) this.#blocks.push({ cx, cy, making: null, mesh: undefined });
    const ground = new DriveGround(this.#renderer, this.#low ? 'low' : 'high');
    this.#renderer.world(ground.world);
    return ground;
  }

  /** Fits the view to a page of `w` by `h` CSS pixels on a screen with this many device pixels to each. */
  resize(w: number, h: number, pixelRatio: number): void {
    const sharp = Math.min(pixelRatio, this.#low ? 1.5 : 2);
    this.#w = w;
    this.#h = h;
    this.#renderer.resize(w, h, sharp);
    this.#cockpit.resize(w, h, Math.min(pixelRatio, 3));
  }

  /** Makes a little more of what is round the car without showing it; true once the view is fit to be seen. */
  prepare(scene: DriveScene): boolean {
    if (this.#lost) return false;
    this.#head.face();
    const warm = this.#renderer.prepare();
    this.#ground.patches(scene.x, scene.y, scene.heading);
    const near = this.#work(scene, WORK_MS.opening);
    return warm && this.#ground.ready && near;
  }

  /** Whether the graphics card has been taken away and not yet given back. */
  get lost(): boolean {
    return this.#lost;
  }

  /** Draws one frame of the drive. */
  draw(scene: DriveScene, { headlights, radio, glance }: DriveSwitches, seconds: number): void {
    if (this.#lost) return;
    const root = document.documentElement.dataset;
    const daylight: Daylight = root['daylight'] === 'sunset' || root['daylight'] === 'dusk' ? root['daylight'] : 'day';
    const raining = root['weather'] === 'rain';
    const { fov } = this.#cockpit;
    const { steer, throttle, speed } = scene;
    const dt = Math.max(0, Math.min(0.1, seconds - this.#last.seconds));
    const turn = this.#head.step({ steer, throttle, speed, ...glance }, fov, dt, this.#calm.matches);
    const seat = this.#sit(scene, seconds);
    // Looking aside, the car leans and dips along the view instead of across it.
    const level = Math.cos(turn);
    const eye: Eye = { ...seat, heading: seat.heading + turn, roll: seat.roll * level };
    const horizon = this.#cockpit.horizon + this.#ride.dip * level;
    this.#work(scene, WORK_MS.driving);

    this.#things.length = 0;
    this.#tags.length = 0;
    for (const car of scene.cars) this.#addCar(car, eye, seconds);
    for (const ship of scene.ships) this.#addShip(ship, eye, seconds);
    for (const { x, y, amount } of scene.drops) {
      if (Math.hypot(x - eye.x, y - eye.y) > REACH.drops) continue;
      const model = this.#model(`coins ${String(pileOf(amount).stacks)} ${String(pileOf(amount).height)}`, function* (): Making {
        yield;
        return buildCoins(amount);
      });
      if (model !== null) this.#place(model, x, y, groundHeight(x, y), 0, 1, 1, seconds);
    }
    for (const person of scene.people) this.#addPerson(person, eye, seconds, fov, horizon);
    this.#skyline.add(this.#things, eye.x, eye.y, seconds, this.#calm.matches);
    this.#hangSigns(eye, seconds);

    const frame: DriveFrame = {
      eye, fov, horizon, seconds, daylight, raining, headlights,
      heading: scene.heading,
      ground: this.#ground.patches(scene.x, scene.y, scene.heading + turn * GROUND_FOLLOWS),
      city: this.#city,
      things: this.#things,
      boards: this.#shown,
      mirrors: this.#cockpit.mirrors(turn).map(({ now, ahead }) => ({ glass: now.box, corners: now.corners, ...mirrorSight(seat, fov, ahead, this.#w) })),
    };
    this.#renderer.draw(frame);
    this.#cockpit.draw({
      x: scene.x, y: scene.y, heading: scene.heading, speed: scene.speed, steer: scene.steer, throttle: scene.throttle, carColor: scene.color, robe: scene.robe,
      headlights, radio, daylight, raining, seconds, turn, cars: scene.cars, tags: this.#tags,
    });
  }

  /** Lets go of everything. */
  close(): void {
    this.#ground.destroy();
    this.#renderer.destroy();
  }

  // Where the driver's eyes are: in the seat, leaning out of a turn and dipping with the brakes.
  #sit({ x, y, heading, speed, steer }: DriveScene, seconds: number): Eye {
    const dt = Math.max(0.001, Math.min(0.1, seconds - this.#last.seconds));
    const ride = this.#ride;
    const settle = 1 - Math.exp(-RIDE.settle * dt);
    const pull = clamp((speed - this.#last.speed) / dt, 12);
    const calm = this.#calm.matches;
    ride.lean += ((calm ? 0 : clamp(steer * speed * RIDE.lean, RIDE.most)) - ride.lean) * settle;
    ride.dip += ((calm ? 0 : clamp(-pull * RIDE.dip * 0.2, RIDE.most)) - ride.dip) * settle * 0.6;
    const floor = groundHeight(x, y);
    ride.up = Math.abs(floor - ride.up) > 0.3 ? floor : ride.up + (floor - ride.up) * (1 - Math.exp(-14 * dt));
    this.#last = { seconds, speed };
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    return { x: x + c * SEAT.ahead - s * SEAT.side, y: y + s * SEAT.ahead + c * SEAT.side, z: SEAT.up + ride.up, heading, roll: ride.lean };
  }

  // Spends up to `budget` milliseconds making what is nearest; true once the blocks right round the car stand.
  #work({ x, y }: DriveScene, budget: number): boolean {
    const until = performance.now() + budget;
    const away = ({ cx, cy }: Block): number => Math.max(Math.abs((cx + 0.5) * CHUNK - x), Math.abs((cy + 0.5) * CHUNK - y));
    let next: Block | null = null;
    let nearest = Infinity;
    const find = (): void => {
      next = null;
      nearest = Infinity;
      for (const block of this.#blocks) {
        const far = block.mesh === undefined ? away(block) : Infinity;
        if (far < nearest) [next, nearest] = [block, far];
      }
    };
    find();
    while (performance.now() < until) {
      const model = this.#unfinished();
      const block = next as Block | null;
      // Cars and people already in the street come before blocks that are still far off.
      if (model !== null && (block === null || nearest > CHUNK * 1.6)) {
        this.#step(model);
        continue;
      }
      if (block === null) break;
      block.making ??= buildBlock(block.cx, block.cy, groundHeight);
      const step = block.making.next();
      if (step.done !== true) continue;
      block.making = null;
      block.mesh = step.value === null ? null : this.#renderer.mesh(step.value);
      if (block.mesh !== null) this.#city.push(block.mesh);
      find();
    }
    return nearest > CHUNK * 1.6;
  }

  #unfinished(): Model | null {
    for (const model of this.#models.values()) if (model.making !== null) return model;
    return null;
  }

  #step(model: Model): void {
    const step = model.making?.next();
    if (step === undefined || step.done !== true) return;
    model.making = null;
    model.mesh = step.value === null ? null : this.#renderer.mesh(step.value);
    model.readyAt = this.#last.seconds;
  }

  // A look that has been made before, or one that is now being made; null until it is ready.
  #model(key: string, make: () => Making): Model | null {
    let model = this.#models.get(key);
    if (model === undefined) {
      model = { making: make(), mesh: null, readyAt: Infinity };
      this.#models.set(key, model);
    }
    return model.mesh === null ? null : model;
  }

  #place(model: Model, x: number, y: number, z: number, heading: number, scale: number, alpha: number, seconds: number): void {
    const fade = Math.min(1, Math.max(0, (seconds - model.readyAt) / FADE_S));
    if (model.mesh !== null && alpha * fade > 0.01) this.#things.push({ mesh: model.mesh, x, y, z, heading, scale, alpha: alpha * fade });
  }

  #addCar({ x, y, heading, color, style, occupied, alpha }: CarSeen, eye: Eye, seconds: number): void {
    if (Math.hypot(x - eye.x, y - eye.y) > REACH.cars) return;
    const model = this.#model(`car ${style} ${String(color)} ${String(occupied)}`, () => buildCar(style, color, occupied));
    if (model !== null) this.#place(model, x, y, groundHeight(x, y), heading, 1, alpha, seconds);
  }

  #addShip({ kind, seed, x, y, heading, scale = 1, name = '' }: ShipSeen, eye: Eye, seconds: number): void {
    if (Math.hypot(x - eye.x, y - eye.y) > REACH.ships) return;
    const model = this.#model(`ship ${kind} ${String(seed)} ${name}`, () => buildShip(kind, seed, name));
    const bob = this.#calm.matches ? 0 : Math.sin(seconds * 1.6 + seed * 1.3) * 0.02;
    if (model !== null) this.#place(model, x, y, SEA_LEVEL + bob, heading, scale, 1, seconds);
  }

  #addPerson({ who, x, y, look, hop, down, name, accent }: PersonSeen, eye: Eye, seconds: number, fov: number, horizon: number): void {
    const [dx, dy] = [x - eye.x, y - eye.y];
    const far = Math.hypot(dx, dy);
    if (far > REACH.people || far < 0.2) return;
    const walk = this.#walks.get(who) ?? { x, y, way: 0, movedAt: -Infinity, facing: 1, back: false };
    this.#walks.set(who, walk);
    const [mx, my] = [x - walk.x, y - walk.y];
    if (Math.hypot(mx, my) > 0.02) Object.assign(walk, { x, y, way: Math.atan2(my, mx), movedAt: seconds });
    const walking = seconds - walk.movedAt < 0.25;
    // Seen from here, they walk away, toward the car or across in front of it.
    const [ux, uy] = [Math.cos(walk.way), Math.sin(walk.way)];
    const along = (ux * dx + uy * dy) / far;
    const across = (uy * dx - ux * dy) / far;
    if (!walking) walk.back = false;
    else if (Math.abs(along) > 0.25) walk.back = along > 0;
    if (walking && Math.abs(across) > 0.2) walk.facing = across > 0 ? 1 : -1;
    const { facing, back } = walk;
    const model = this.#model(`person ${lookKey(look)} ${String(facing)} ${String(back)}`, function* (): Making {
      yield;
      return buildPerson(look, facing, back);
    });
    if (model === null) return;
    const bob = walking && !this.#calm.matches ? Math.abs(Math.sin(seconds * 9 + x)) * 0.025 : 0;
    const z = groundHeight(x, y) + hop + bob;
    this.#place(model, x, y, z, 0, down ? PERSON_SCALE * 0.5 : PERSON_SCALE, 1, seconds);
    if (name === null || far > REACH.names) return;
    const at = toPage(eye, fov, horizon, this.#w, this.#h, [x, y, z + 0.94]);
    if (at !== null) this.#tags.push({ text: name, x: at.x, y: at.y, accent, alpha: Math.min(1, (REACH.names - far) / 3) });
  }

  // The boards in sight, painting at most one picture a frame and letting go of the sharp one not needed for longest.
  #hangSigns(eye: Eye, seconds: number): void {
    this.#shown.length = 0;
    const near = this.#boards.flatMap((sign) => {
      const [a, b] = sign.corners;
      const far = Math.hypot((a[0] + b[0]) / 2 - eye.x, (a[1] + b[1]) / 2 - eye.y);
      return far < REACH.signs ? [{ sign, far }] : [];
    }).sort((p, q) => p.far - q.far);
    let painted = false;
    const paint = (sign: StreetSign, sharpness: number): GpuPicture | null => {
      if (painted) return null;
      painted = true;
      return this.#renderer.picture(paintSign(sign, sharpness));
    };
    for (const { sign, far } of near) {
      let held = this.#signs.get(sign.key);
      if (held === undefined) {
        held = { small: null, sharp: null, nearAt: -Infinity };
        this.#signs.set(sign.key, held);
      }
      held.small ??= paint(sign, SIGNS.small);
      if (far < SIGNS.near) {
        held.nearAt = seconds;
        held.sharp ??= paint(sign, SIGNS.sharp[this.#low ? 'low' : 'high']);
      }
      const picture = held.sharp ?? held.small;
      if (picture !== null) this.#shown.push({ picture, corners: sign.corners });
    }
    const sharp = [...this.#signs.values()].filter((held) => held.sharp !== null);
    if (sharp.length <= SIGNS.kept) return;
    const oldest = sharp.reduce((p, q) => (q.nearAt < p.nearAt ? q : p));
    if (oldest.sharp === null || oldest.nearAt === seconds) return;
    this.#renderer.free(oldest.sharp);
    oldest.sharp = null;
  }
}
