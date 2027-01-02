// The city in 3D, from the driver's seat behind the car's own dashboard, or over the shoulder of somebody on foot. It makes
// what it needs a little each frame, nearest first, so setting off never waits for the far side of town.
import { CHUNK, CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import { pileOf } from '../city/coinPile.js';
import type { Around, CarSeen, DriveScene, DriveSwitches, PersonSeen, ShipSeen, WalkScene } from './around.js';
import { buildBlock } from './cityMesh.js';
import { complexionOf, numberOf } from './complexion.js';
import { Cockpit, type CabinSheets } from './cockpit.js';
import { Figures } from './figure.js';
import { Dockside } from './dockside.js';
import { DriveGround, groundHeight } from './ground.js';
import { LAMPS, lampKey, lampLooks, streetLamps } from './lamps.js';
import { mirrorSight, toPage } from './lens.js';
import { Head, SEAT } from './look.js';
import type { Sculpted } from './sculptPass.js';
import { SculptShelf } from './shelf.js';
import { lookKey } from './dress.js';
import { PERSON_SCALE, buildCar, buildCoins, buildFootShade, buildPerson, buildReaches, buildShip } from './movers.js';
import { DriveRenderer } from './renderer.js';
import { Skyline } from './skyline.js';
import { drawMarks, type PersonMark, type PopMark } from './streetMarks.js';
import { HungSigns } from './hungSigns.js';
import { ferrySigns, paintSign, signBoards, signedDoors, type StreetSign } from './signs.js';
import { Fleet, Garage, buildFoam, buildUnderCar, foamTurns } from './vehicles.js';
import { WALK_NEAR, seenThrough, walkLens, type WalkCamera } from './walkCamera.js';
import { cityTop } from './walkGround.js';
import { SEA_LEVEL, type Board, type Daylight, type Eye, type FigurePose, type GpuMesh, type MeshData, type Placed, type Tag } from './types.js';

type Making = Generator<undefined, MeshData | null>;

// Milliseconds a frame may spend making things, while driving and before the view opens.
const WORK_MS = { driving: 3, opening: 14 } as const;
// How far off, in tiles, things are still drawn, and how near a sign is before it is painted.
const REACH = { cars: 62, people: 34, drops: 30, ships: 130, docks: 110, lamps: 75, signs: 70, names: 15 } as const;
// Every sign keeps a small picture for the distance, and those within `near` tiles a sharp one as well: how many canvas
// pixels each of a board's own is painted with, and the most sharp ones kept.
const SIGNS = { near: 20, kept: 30, small: 1.25, sharp: { high: 5, low: 2.5 } } as const;
// A newly made car or person fades in over this many seconds.
const FADE_S = 0.35;
// How the car rides: how far it leans and dips, and how fast it settles.
const RIDE = { lean: 0.011, dip: 0.0065, most: 0.03, settle: 5 } as const;
// How much of a turned head the close-up pictures of the ground follow, so that both sides of the view keep theirs.
const GROUND_FOLLOWS = 0.6;
// How tall a person is without their hat, in tiles of their own drawing, and how much over it their name floats.
const HEAD_HIGH = 1.43;
const LYING_HIGH = 0.34;
const NAME_OVER = 0.1;
// The cosine of how far the view turns before the one it follows turns along.
const TURNED = 0.97;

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
  /** The way the view looked when they last turned their back on it or their face to it. */
  seen: number;
}

// The hour of the day as the page shows it.
const daylightNow = (): Daylight => {
  const hour = document.documentElement.dataset['daylight'];
  return hour === 'sunset' || hour === 'dusk' ? hour : 'day';
};
const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

/** The car view over a pair of canvases: the city on one, the cabin on a clear one above it. */
export class DriveView {
  readonly #renderer: DriveRenderer;
  readonly #cockpit: Cockpit;
  readonly #low: boolean;
  readonly #calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  #ground: DriveGround;
  #skyline: Skyline;
  #shelf: SculptShelf;
  #figures: Figures;
  readonly #garage = new Garage();
  #fleet: Fleet;
  #docks: Dockside;
  #blocks: Block[] = [];
  #models = new Map<string, Model>();
  readonly #boards: readonly StreetSign[];
  #signs: HungSigns;
  readonly #walks = new WeakMap<object, Walk>();
  readonly #city: GpuMesh[] = [];
  readonly #things: Placed[] = [];
  readonly #sculpts: Sculpted[] = [];
  #shown: readonly Board[] = [];
  readonly #tags: Tag[] = [];
  readonly #marks: PersonMark[] = [];
  // Arms made for this frame alone.
  readonly #arms: GpuMesh[] = [];
  #floor = 0;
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
    this.#signs = this.#hang();
    this.#skyline = new Skyline(renderer);
    this.#shelf = new SculptShelf(renderer);
    this.#figures = new Figures(this.#shelf);
    this.#fleet = new Fleet(renderer);
    this.#docks = new Dockside(this.#shelf);
    renderer.onLost = () => {
      this.#lost = true;
    };
    renderer.onRestored = () => {
      this.#lost = false;
      this.#ground = this.#begin();
      this.#signs = this.#hang();
      this.#skyline = new Skyline(renderer);
      this.#shelf.close();
      this.#shelf = new SculptShelf(renderer);
      this.#figures = new Figures(this.#shelf);
      this.#fleet = new Fleet(renderer);
      this.#docks = new Dockside(this.#shelf);
    };
  }

  /** Opens the view, or returns null where the browser or the device cannot draw in 3D. `low` asks less of a slow one. */
  static open(city: HTMLCanvasElement, cabin: CabinSheets, low: boolean): DriveView | null {
    const renderer = DriveRenderer.create(city, low);
    return renderer === null ? null : new DriveView(renderer, cabin, low);
  }

  // Starts making everything from nothing, at first and whenever the graphics card has been taken away and given back.
  #begin(): DriveGround {
    this.#models = new Map();
    this.#blocks = [];
    for (let cy = 0; cy < CITY_HEIGHT / CHUNK; cy++) for (let cx = 0; cx < CITY_WIDTH / CHUNK; cx++) this.#blocks.push({ cx, cy, making: null, mesh: undefined });
    const ground = new DriveGround(this.#renderer, this.#low ? 'low' : 'high');
    this.#renderer.world(ground.world);
    return ground;
  }

  #hang(): HungSigns {
    const { near, kept, small, sharp } = SIGNS;
    return new HungSigns(this.#renderer, this.#boards, { far: REACH.signs, near, kept, small, sharp: sharp[this.#low ? 'low' : 'high'] }, paintSign);
  }

  /** Fits the view to a page of `w` by `h` CSS pixels on a screen with this many device pixels to each. */
  resize(w: number, h: number, pixelRatio: number): void {
    const sharp = Math.min(pixelRatio, this.#low ? 1.5 : 2);
    this.#w = w;
    this.#h = h;
    this.#renderer.resize(w, h, sharp);
    this.#cockpit.resize(w, h, Math.min(pixelRatio, 3));
  }

  /** Makes a little more of what is round somebody looking this way without showing it; true once the view is fit to be seen. */
  prepare(scene: Around & { readonly heading: number }): boolean {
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
    const daylight = daylightNow();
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
    this.#gather(scene, eye, fov, horizon, seconds);

    this.#renderer.draw({
      eye, fov, horizon, seconds, daylight, raining, headlights,
      heading: scene.heading,
      ground: this.#ground.patches(scene.x, scene.y, scene.heading + turn * GROUND_FOLLOWS),
      city: this.#city,
      things: this.#things,
      sculpts: this.#sculpts,
      boards: this.#shown,
      mirrors: this.#cockpit.mirrors(turn).map(({ now, ahead }) => ({ glass: now.box, corners: now.corners, ...mirrorSight(seat, fov, ahead, this.#w) })),
    });
    this.#cockpit.draw({
      x: scene.x, y: scene.y, heading: scene.heading, speed: scene.speed, steer: scene.steer, throttle: scene.throttle, carColor: scene.color, robe: scene.robe, skin: complexionOf(numberOf(scene.self), scene.tone).skin,
      headlights, radio, daylight, raining, seconds, turn, cars: scene.cars, tags: this.#tags,
    });
  }

  /** Draws one frame for somebody on foot, seen over their shoulder by `camera`. */
  stroll(scene: WalkScene, camera: WalkCamera, seconds: number): void {
    if (this.#lost) return;
    const root = document.documentElement.dataset;
    const daylight = daylightNow();
    const dt = Math.max(0, Math.min(0.1, seconds - this.#last.seconds));
    this.#last = { seconds, speed: 0 };
    const floor = groundHeight(scene.x, scene.y);
    this.#floor = Math.abs(floor - this.#floor) > 0.3 ? floor : this.#floor + (floor - this.#floor) * (1 - Math.exp(-12 * dt));
    const { eye, solid } = camera.follow(scene.x, scene.y, this.#floor, cityTop, dt);
    const { fov, horizon } = walkLens(this.#w, this.#h);
    this.#work(scene, WORK_MS.driving);
    this.#gather(scene, eye, fov, horizon, seconds, seenThrough);
    this.#addPerson(scene.me, eye, seconds, fov, horizon, solid);
    this.#renderer.draw({
      eye, fov, horizon, seconds, daylight,
      raining: root['weather'] === 'rain',
      near: WALK_NEAR,
      headlights: false,
      heading: eye.heading,
      ground: this.#ground.patches(scene.x, scene.y, eye.heading),
      city: this.#city,
      things: this.#things,
      sculpts: this.#sculpts,
      boards: this.#shown,
      mirrors: [],
    });
    const pops = scene.pops.flatMap((pop): PopMark[] => {
      const t = (seconds * 1000 - pop.from) / pop.ms;
      const z = groundHeight(pop.x, pop.y) + pop.up;
      const at = t < 0 || t >= 1 ? null : toPage(eye, fov, horizon, this.#w, this.#h, [pop.x, pop.y, z]);
      return at === null ? [] : [{ pop, x: at.x, y: at.y, tile: this.#tile(fov, at.depth), t }];
    });
    this.#cockpit.drawAfoot(this.#tags, (ctx, font) => { drawMarks(ctx, this.#marks, pops, font, seconds, this.#calm.matches); });
  }

  // How many CSS pixels a tile takes so far ahead of the eye.
  #tile(fov: number, depth: number): number {
    return this.#w / 2 / Math.tan(fov / 2) / depth;
  }

  // Finds everything that moves, and the signs, in the streets round somebody.
  #gather(scene: Around, eye: Eye, fov: number, horizon: number, seconds: number, inWay: (far: number) => number = () => 1): void {
    this.#things.length = 0;
    this.#sculpts.length = 0;
    this.#tags.length = 0;
    this.#marks.length = 0;
    for (const arm of this.#arms) this.#renderer.free(arm);
    this.#arms.length = 0;
    for (const car of scene.cars) this.#addCar(car, eye, seconds);
    for (const ship of scene.ships) this.#addShip(ship, eye, seconds);
    this.#addLamps(eye);
    this.#docks.add(this.#sculpts, eye, seconds, { calm: this.#calm.matches, dark: daylightNow() === 'dusk', far: REACH.docks });
    for (const { x, y, amount } of scene.drops) {
      if (Math.hypot(x - eye.x, y - eye.y) > REACH.drops) continue;
      const model = this.#model(`coins ${String(pileOf(amount).stacks)} ${String(pileOf(amount).height)}`, function* (): Making {
        yield;
        return buildCoins(amount);
      });
      if (model !== null) this.#place(model, x, y, groundHeight(x, y), 0, 1, 1, seconds);
    }
    for (const person of scene.people) this.#addPerson(person, eye, seconds, fov, horizon, inWay(Math.hypot(person.x - eye.x, person.y - eye.y)));
    this.#skyline.add(this.#things, eye.x, eye.y, seconds, this.#calm.matches);
    this.#shown = this.#signs.inSight(eye.x, eye.y, seconds);
  }

  /** Lets go of everything. */
  close(): void {
    this.#shelf.close();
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
  #work({ x, y }: Around, budget: number): boolean {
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

  #place(model: Model, x: number, y: number, z: number, heading: number, scale: number, alpha: number, seconds: number, pose?: FigurePose): void {
    const fade = Math.min(1, Math.max(0, (seconds - model.readyAt) / FADE_S));
    if (model.mesh !== null && alpha * fade > 0.01) this.#things.push({ mesh: model.mesh, x, y, z, heading, scale, alpha: alpha * fade, ...(pose === undefined ? {} : { pose }) });
  }

  #addCar(car: CarSeen, eye: Eye, seconds: number): void {
    const { x, y, heading, color, style, occupied, alpha } = car;
    if (Math.hypot(x - eye.x, y - eye.y) > REACH.cars) return;
    const floor = groundHeight(x, y);
    const shown = this.#garage.car(this.#shelf, car, floor, seconds, Math.hypot(car.x - eye.x, car.y - eye.y));
    if (shown !== null) {
      this.#sculpts.push(...shown.parts);
      const under = this.#model(`under car ${style} ${String(occupied)}`, function* (): Making {
        yield;
        return buildUnderCar(style, occupied);
      });
      if (under !== null) this.#place(under, x, y, floor, heading, 1, alpha, seconds);
      if (shown.there) return;
    }
    const model = this.#model(`car ${style} ${String(color)} ${String(occupied)}`, () => buildCar(style, color, occupied));
    if (model !== null) this.#place(model, x, y, floor, heading, 1, alpha, seconds);
  }

  #addShip(ship: ShipSeen, eye: Eye, seconds: number): void {
    const { kind, seed, x, y, heading, scale = 1, name = '' } = ship;
    if (Math.hypot(x - eye.x, y - eye.y) > REACH.ships) return;
    const calm = this.#calm.matches;
    const shown = this.#fleet.ship(this.#shelf, ship, SEA_LEVEL, seconds, { calm, dark: daylightNow() === 'dusk' });
    if (shown !== null) {
      this.#sculpts.push(...shown.parts);
      const { model: hull, going } = shown;
      for (const { turn, alpha } of foamTurns(seconds, calm)) {
        const foam = this.#model(`foam ${hull} ${String(going)} ${String(turn)}`, function* (): Making {
          yield;
          return buildFoam(hull, going, turn);
        });
        if (foam !== null) this.#place(foam, x, y, SEA_LEVEL, shown.heading, scale, alpha, seconds);
      }
      if (shown.there) return;
    }
    const model = this.#model(`ship ${kind} ${String(seed)} ${name}`, () => buildShip(kind, seed, name));
    const bob = calm ? 0 : Math.sin(seconds * 1.6 + seed * 1.3) * 0.02;
    if (model !== null) this.#place(model, x, y, SEA_LEVEL + bob, heading, scale, 1, seconds);
  }

  #addLamps(eye: Eye): void {
    const daylight = daylightNow();
    for (const lamp of streetLamps()) {
      const { x, y, way, design, foot } = lamp;
      if (Math.hypot(x - eye.x, y - eye.y) > REACH.lamps) continue;
      const model = this.#shelf.get(LAMPS[design].model);
      if (model !== null) this.#sculpts.push({ sculpt: model.sculpt, x, y, z: (foot > 0 ? 0 : groundHeight(x, y)) + foot, heading: way, scale: 1, alpha: 1, looks: this.#shelf.looks(model, lampKey(lamp, daylight), () => lampLooks(lamp, daylight)) });
    }
  }

  // Adds somebody as a flat figure, until their models have come; false while even that is being made.
  #addFlat({ who, x, y, look, hop, down, pose, reaches = [], showing = false, away = false }: PersonSeen, eye: Eye, seconds: number, floor: number, solid: number): boolean {
    const [dx, dy] = [x - eye.x, y - eye.y];
    const far = Math.hypot(dx, dy);
    const walk = this.#walks.get(who) ?? { x, y, way: 0, movedAt: -Infinity, facing: 1, back: away, seen: eye.heading };
    this.#walks.set(who, walk);
    const [mx, my] = [x - walk.x, y - walk.y];
    if (Math.hypot(mx, my) > 0.02) Object.assign(walk, { x, y, way: Math.atan2(my, mx), movedAt: seconds });
    const walking = seconds - walk.movedAt < 0.25;
    // Seen from here, they walk away, toward the eye or across in front of it.
    const [ux, uy] = [Math.cos(walk.way), Math.sin(walk.way)];
    const along = (ux * dx + uy * dy) / far;
    const across = (uy * dx - ux * dy) / far;
    if (walking && Math.abs(along) > 0.25) walk.back = along > 0;
    else if (!walking && !away) walk.back = false;
    // Whoever the view follows turns with it, away from the eye.
    if (walking) walk.seen = eye.heading;
    else if (away && Math.cos(eye.heading - walk.seen) < TURNED) walk.back = true;
    if (walking && Math.abs(across) > 0.2) walk.facing = across > 0 ? 1 : -1;
    const { facing } = walk;
    const back = walk.back && !showing && !down;
    const model = this.#model(`person ${lookKey(look)} ${String(facing)} ${String(back)}`, function* (): Making {
      yield;
      return buildPerson(look, facing, back);
    });
    if (model === null) return false;
    const bob = walking && !this.#calm.matches ? Math.abs(Math.sin(seconds * 9 + x)) * 0.025 : 0;
    const held = { lean: 0, wide: 1, tall: 1, across: 0, up: 0, ...pose };
    this.#place(model, x, y, floor, 0, PERSON_SCALE, solid, seconds, { ...held, up: held.up + (hop + bob) / PERSON_SCALE });
    if (reaches.length > 0 && solid > 0.5) {
      const arms = buildReaches(reaches, look.robe);
      if (arms !== null) {
        const mesh = this.#renderer.mesh(arms);
        this.#arms.push(mesh);
        // A hair nearer than the robe they come out of.
        this.#things.push({ mesh, x: x - (dx / far) * 0.02, y: y - (dy / far) * 0.02, z: floor, heading: 0, scale: PERSON_SCALE, alpha: 1 });
      }
    }
    return true;
  }

  // `solid` is how much of them shows: the eye comes so close behind its own person that they have to step aside.
  #addPerson(person: PersonSeen, eye: Eye, seconds: number, fov: number, horizon: number, solid = 1): void {
    const { x, y, hop, down, name, accent } = person;
    const far = Math.hypot(x - eye.x, y - eye.y);
    if (far > REACH.people || far < 0.2) return;
    const floor = groundHeight(x, y);
    if (this.#figures.add(this.#sculpts, person, { eye, seconds, floor, solid, calm: this.#calm.matches })) {
      const shade = this.#model('foot shade', function* (): Making {
        yield;
        return buildFootShade();
      });
      if (shade !== null) this.#place(shade, x, y, floor, 0, PERSON_SCALE, solid, seconds);
    } else if (!this.#addFlat(person, eye, seconds, floor, solid)) return;
    const top = floor + hop + (down ? LYING_HIGH : HEAD_HIGH * PERSON_SCALE);
    const health = person.health ?? null;
    if (health !== null || down || person.shielded === true || person.talking === true) {
      const [head, foot] = [top, floor + hop].map((z) => toPage(eye, fov, horizon, this.#w, this.#h, [x, y, z]));
      if (head != null && foot != null && far < REACH.names) this.#marks.push({ x: head.x, head: head.y, foot: foot.y, tile: this.#tile(fov, head.depth), health, stars: down, shielded: person.shielded === true, talking: person.talking === true });
    }
    if (name === null || far > REACH.names) return;
    const at = toPage(eye, fov, horizon, this.#w, this.#h, [x, y, top + NAME_OVER]);
    if (at !== null) this.#tags.push({ text: name, x: at.x, y: at.y - (health !== null ? 10 : 0), accent, alpha: Math.min(1, (REACH.names - far) / 3) });
  }
}
