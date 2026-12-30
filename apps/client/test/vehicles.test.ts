import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { FERRY_TUNING, SHIP_ROUTES, type ShipKind } from '@byzantine-council/shared/city';
import { styleForColor, type CarStyle } from '../src/city/carArt.js';
import { BOAT_LOOKS } from '../src/city/docksLife.js';
import { shipSheetName } from '../src/city/shipPictures.js';
import type { Costume } from '../src/game/costumes.js';
import { NO_WEAR, type Wear } from '../src/game/guardianArt.js';
import { seatColors } from '../src/game/palette.js';
import type { CarSeen, ShipSeen } from '../src/drive/around.js';
import { seated, strangerAt } from '../src/drive/driver.js';
import { BONE_FLOATS, bonesAtRest, looksOf, readSculpt, type Sculpt, type SlotLook } from '../src/drive/sculpt.js';
import type { GpuSculpt } from '../src/drive/sculptPass.js';
import type { Shelved } from '../src/drive/shelf.js';
import type { V3 } from '../src/drive/types.js';
import { CHASSIS, CarMotion, Fleet, Garage, buildBowName, buildFoam, buildUnderCar, carLooks, foamTurns, shipLooks, shipModel, type Shown, type VehicleShelf } from '../src/drive/vehicles.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const SCULPTS = join(import.meta.dirname, '../src/art/sculpts');
const STYLES = Object.keys(CHASSIS) as CarStyle[];
const MOST_BYTES = { car: 1.2 * 1024 * 1024, ship: 2.5 * 1024 * 1024 };
// Every ship the city can show: those that sail by, the guardians' own ferry, and the boats at the jetties.
const SHIPS: readonly (readonly [ShipKind, number])[] = [
  ...SHIP_ROUTES.map(({ kind }, seed) => [kind, seed] as const),
  ['ferry', FERRY_TUNING.paint],
  ...BOAT_LOOKS.map((seed) => ['fishing', seed] as const),
];
const BOATS = BOAT_LOOKS.map((seed) => modelOf('fishing', seed));

function modelOf(kind: ShipKind, seed: number): string {
  const name = shipModel(kind, seed);
  if (name === null) throw new Error(`no model for ${kind} ${String(seed)}`);
  return name;
}
const read = (name: string): Sculpt => readSculpt(new Uint8Array(gunzipSync(readFileSync(join(SCULPTS, `${name}.bin`)))).buffer);
const bytesOf = (kind: string): number => readdirSync(SCULPTS).filter((file) => file.startsWith(`${kind}-`)).reduce((sum, file) => sum + statSync(join(SCULPTS, file)).size, 0);

interface Asked extends VehicleShelf {
  /** The slots every model that was coloured has, and the colours it was given. */
  readonly worn: { readonly slots: readonly string[]; readonly looks: Readonly<Record<string, SlotLook>> }[];
}

function shelfOf(): Asked {
  const models = new Map<string, Shelved>();
  const worn: Asked['worn'][number][] = [];
  return {
    worn,
    get: (name) => {
      const known = models.get(name);
      if (known !== undefined) return known;
      const { slots, bones, frames } = read(name);
      const made = { sculpt: { name } as unknown as GpuSculpt, slots, bones, frames, since: 0 };
      models.set(name, made);
      return made;
    },
    looks: ({ slots }, _key, make) => {
      const looks = make();
      worn.push({ slots, looks });
      return looksOf(slots, looks);
    },
  };
}
const namesOf = (shown: Shown | null | undefined): readonly string[] => shown?.parts.map(({ sculpt }) => (sculpt as unknown as { name: string }).name) ?? [];
const empty: VehicleShelf = { get: () => null, looks: () => new Float32Array() };

const LATER = 100;
const carOf = (style: CarStyle, occupied: boolean, more: Partial<CarSeen> = {}): CarSeen => ({ who: {}, x: 5, y: 6, heading: 0, color: 0x3f7fbf, style, occupied, alpha: 1, ...more });

// Where a bone takes a point of the model.
const moved = (bones: Float32Array, bone: number, [x, y, z]: V3): number[] =>
  [0, 1, 2].map((row) => [x, y, z, 1].reduce((sum, v, k) => sum + v * (bones[bone * BONE_FLOATS + row * 4 + k] ?? 0), 0));

describe('the cars of the street', () => {
  it('have a model for every body, small enough to fetch', () => {
    for (const style of STYLES) {
      const { box, levels, bones } = read(`car-${style}`);
      expect(levels.length, style).toBe(3);
      expect(bones, style).toEqual(expect.arrayContaining(['left', 'right', 'rear']));
      expect(box.x1, style).toBeGreaterThan(CHASSIS[style].front + CHASSIS[style].radius);
      expect(box.x0, style).toBeLessThan(CHASSIS[style].rear - CHASSIS[style].radius);
      levels.slice(1).forEach((level, i) => { expect(level.indices.length, style).toBeLessThan(levels[i]?.indices.length ?? 0); });
    }
    expect(bytesOf('car')).toBeLessThan(MOST_BYTES.car);
  });

  it('leave no part uncoloured, driven or parked', () => {
    const shelf = shelfOf();
    const garage = new Garage();
    for (const style of STYLES) for (const occupied of [true, false]) for (let i = 0; i < 3; i++) garage.car(shelf, carOf(style, occupied), 0, LATER);
    expect(shelf.worn.length).toBeGreaterThan(STYLES.length);
    for (const { slots, looks } of shelf.worn) for (const slot of slots) expect(looks, slot).toHaveProperty(slot);
  });

  it('wear the paint the city gives them, but for the taxi', () => {
    const paint = 0x3f7fbf;
    const parked = { on: false, braking: false, blink: null };
    for (const style of STYLES) expect(carLooks(style, paint, parked)['paint']?.color === paint, style).toBe(style !== 'taxi');
    expect(STYLES).toContain(styleForColor(paint));
  });

  it('have a driver and lit lamps only while somebody drives them', () => {
    const [shelf, garage] = [shelfOf(), new Garage()];
    expect(garage.car(shelf, carOf('sedan', false), 0, LATER)?.parts).toHaveLength(1);
    const driven = garage.car(shelf, carOf('sedan', true), 0, LATER);
    expect(namesOf(driven).slice(0, 4)).toEqual(['car-sedan', 'car-driver', expect.stringMatching(/^(hood|cowl)-/), expect.stringMatching(/^head-/)]);
    const lamps = (on: boolean) => carLooks('sedan', 0, { on, braking: false, blink: null });
    for (const slot of ['lamp', 'led', 'tail']) {
      expect(lamps(true)[slot]?.glow, slot).toBeGreaterThan(0.5);
      expect(lamps(false)[slot]?.glow ?? 0, slot).toBe(0);
    }
    expect(buildUnderCar('sedan', true)?.vertices.byteLength).toBeGreaterThan(buildUnderCar('sedan', false)?.vertices.byteLength ?? Infinity);
  });

  it('seat their driver no higher than the roof, with the head on the robe', () => {
    const garage = new Garage();
    for (const style of STYLES) {
      const [body, robe, , head] = garage.car(shelfOf(), carOf(style, true), 0, LATER)?.parts ?? [];
      if (body === undefined || robe === undefined || head === undefined) throw new Error(`nobody drives the ${style}`);
      const [car, face] = [read(`car-${style}`).box, read('head-bare').box];
      expect(head.z + face.top * head.scale, style).toBeLessThan(car.top);
      expect(head.z + face.top * head.scale, style).toBeGreaterThan(robe.z + read('car-driver').box.top);
      expect([head.x, head.y], style).toEqual([robe.x, robe.y]);
    }
  });

  it('are driven by whoever got in, and by strangers who differ', () => {
    const garage = new Garage();
    const known = { look: { robe: seatColors(1), wear: { ...NO_WEAR, hair: 'hair:mohawk', hat: '' }, costume: null }, self: 'Rook' };
    expect(namesOf(garage.car(shelfOf(), carOf('suv', true, { driver: known }), 0, LATER))).toContain('hair-mohawk');
    const strangers = Array.from({ length: 24 }, (_, i) => seated(strangerAt(i)).map(({ model, key }) => `${model} ${key}`).join());
    expect(new Set(strangers).size).toBe(strangers.length);
    expect(seated(strangerAt(3))).toEqual(seated(strangerAt(3)).map((part) => ({ ...part, looks: expect.any(Function) as unknown })));
  });

  it('take off a hat that would go through the roof, and nothing else', () => {
    const models = (wear: Partial<Wear>, costume: Costume | null = null) => seated({ look: { robe: seatColors(1), wear: { ...NO_WEAR, ...wear }, costume }, self: 'Rook' }).map(({ model }) => model);
    expect(models({ hat: 'hat:cap' })).toContain('hat-surf');
    expect(models({ hat: 'hat:archon', shades: 'shades:classic' })).toEqual(expect.arrayContaining(['eyes-classic']));
    expect(models({ hat: 'hat:archon' })).not.toContain('hat-archon');
    expect(models({}, { head: ['topHat', 0], neck: ['scarf', 0x3b4a7a], prop: ['basket', 0] })).toEqual(expect.arrayContaining(['neck-scarf']));
    expect(models({}, { head: ['topHat', 0], prop: ['basket', 0] }).filter((model) => /^(hat|prop)-/.test(model))).toEqual([]);
  });

  it('show only the plainest of a driver far off', () => {
    const parts = (away: number) => new Garage().car(shelfOf(), carOf('van', true), 0, LATER, away)?.parts.length ?? 0;
    expect(parts(60)).toBeLessThan(parts(2));
    expect(parts(60)).toBe(4);
  });

  it('blink on the side they turn to, and brighten their tail when they brake', () => {
    const looks = (blink: 'left' | 'right' | null, braking = false) => carLooks('suv', 0, { on: true, braking, blink });
    expect(looks('left')['amberL']?.glow).toBe(1);
    expect(looks('left')['amberR']?.glow).toBeUndefined();
    expect(looks('right')['amberR']?.glow).toBe(1);
    expect(looks(null, true)['tail']?.glow).toBeGreaterThan(looks(null)['tail']?.glow ?? 1);
  });

  it('are left to the old drawing until their model is here, and fade in over it', () => {
    const garage = new Garage();
    expect(garage.car(empty, carOf('van', true), 0, LATER)).toBeNull();
    const shelf = shelfOf();
    expect(garage.car(shelf, carOf('van', true), 0, 0.1)).toMatchObject({ there: false });
    expect(garage.car(shelf, carOf('van', true), 0, LATER)).toMatchObject({ there: true });
  });
});

describe('the wheels of a car', () => {
  const made = CHASSIS.sedan;
  const NAMES = ['root', 'left', 'right', 'rear'];
  const REAR = 3;
  const STEP = 1 / 60;
  // Drives ahead at a speed, turning by so much a second, and returns how it moves then.
  const drive = (speed: number, turning: number, seconds: number): CarMotion => {
    const motion = new CarMotion();
    let [x, y, heading] = [0, 0, 0];
    for (let i = 0; i <= Math.round(seconds / STEP); i++) {
      motion.follow({ x, y, heading }, made, i * STEP);
      heading += turning * STEP;
      x += Math.cos(heading - (turning * STEP) / 2) * speed * STEP;
      y += Math.sin(heading - (turning * STEP) / 2) * speed * STEP;
    }
    return motion;
  };

  it('roll forward by as much road as the car covers', () => {
    const motion = new CarMotion();
    const quarter = (Math.PI / 2) * made.radius;
    motion.follow({ x: 0, y: 0, heading: 0 }, made, 0);
    motion.follow({ x: quarter, y: 0, heading: 0 }, made, 0.5);
    expect(motion.roll).toBeCloseTo(Math.PI / 2, 6);
    const top = moved(motion.bones(made, NAMES, bonesAtRest()), REAR, [made.rear, 0, 2 * made.radius]);
    expect(top[0]).toBeCloseTo(made.rear + made.radius, 5);
    expect(top[2]).toBeCloseTo(made.radius, 5);
  });

  it('roll the other way in reverse, and not at all when the car is set down elsewhere', () => {
    const motion = new CarMotion();
    motion.follow({ x: 0, y: 0, heading: Math.PI / 2 }, made, 0);
    motion.follow({ x: 0, y: -0.05, heading: Math.PI / 2 }, made, 0.1);
    const back = motion.roll;
    expect(back).toBeCloseTo(-0.05 / made.radius, 6);
    motion.follow({ x: 40, y: 9, heading: 0 }, made, 0.2);
    expect(motion.roll).toBe(back);
  });

  it('turn the way the car goes round, and stand on their axles as they do', () => {
    const right = drive(2, 0.8, 1.5);
    expect(right.steer).toBeCloseTo(Math.atan((0.8 * (made.front - made.rear)) / 2), 2);
    expect(drive(2, -0.8, 1.5).steer).toBeCloseTo(-right.steer, 6);
    expect(Math.abs(drive(2, 0, 1.5).steer)).toBeLessThan(1e-6);
    const bones = right.bones(made, NAMES, bonesAtRest());
    for (const [bone, side] of [[1, -made.side], [2, made.side]] as const) {
      const hub = [made.front, side, made.radius] as const;
      moved(bones, bone, hub).forEach((v, k) => { expect(v, NAMES[bone]).toBeCloseTo(hub[k] ?? 9, 5); });
    }
  });

  it('light the brake lamps as the car slows down and while it stands', () => {
    expect(drive(2, 0, 1.5).braking).toBe(false);
    expect(drive(0, 0, 1).braking).toBe(true);
    const motion = new CarMotion();
    let x = 0;
    for (let i = 0; i < 90; i++) {
      motion.follow({ x, y: 0, heading: 0 }, made, i * STEP);
      x += Math.max(0.6, 2.5 - Math.max(0, i - 60) * STEP * 4) * STEP;
    }
    expect(motion.braking).toBe(true);
  });
});

describe('the ships off the city', () => {
  it('are the very ones the view from above shows, each with a model, small enough to fetch', () => {
    for (const [kind, seed] of SHIPS) expect(shipModel(kind, seed), `${kind} ${String(seed)}`).toBe(shipSheetName(kind, seed));
    expect(new Set(SHIPS.map(([kind, seed]) => shipModel(kind, seed))).size).toBeGreaterThanOrEqual(SHIPS.length - 1);
    for (const file of readdirSync(SCULPTS).filter((name) => name.startsWith('ship-'))) expect(read(file.replace('.bin', '')).levels, file).toHaveLength(3);
    expect(bytesOf('ship')).toBeLessThan(MOST_BYTES.ship);
  });

  it('leave no part uncoloured, by day and by night', () => {
    for (const [kind, seed] of SHIPS) {
      const { slots } = read(`ship-${modelOf(kind, seed)}`);
      const [day, night] = [shipLooks(slots, false), shipLooks(slots, true)];
      for (const slot of slots) {
        const [, color] = slot.split('-');
        expect(day[slot]?.color, slot).toBe(parseInt(color ?? '', 16));
        expect(night[slot], slot).toBeDefined();
      }
    }
  });

  it('have their cabins lit once it is dark', () => {
    expect(shipLooks(['cabin-1f2c34'], false)['cabin-1f2c34']?.glow ?? 0).toBe(0);
    expect(shipLooks(['cabin-1f2c34'], true)['cabin-1f2c34']?.glow).toBe(1);
  });

  it('ride the swell, but lie still for those who want no movement', () => {
    const fleet = new Fleet({ sculpt: () => ({}) as GpuSculpt });
    const shelf = shelfOf();
    const seen: ShipSeen = { kind: 'cargo', seed: 0, x: 50, y: 117, heading: 0 };
    const sea = -0.29;
    const at = (seconds: number, calm: boolean) => fleet.ship(shelf, seen, sea, seconds, { calm, dark: false })?.parts[0];
    expect(new Set([LATER, LATER + 0.7, LATER + 1.4].map((seconds) => at(seconds, false)?.z)).size).toBe(3);
    for (const seconds of [LATER + 2, LATER + 2.7]) {
      const still = at(seconds, true);
      expect(still?.z).toBe(sea);
      expect([...(still?.bones ?? [])].map((v) => v + 0)).toEqual([...bonesAtRest()]);
    }
  });

  it('are left to the old drawing until their model is here, or when there is none', () => {
    const fleet = new Fleet({ sculpt: () => ({}) as GpuSculpt });
    const how = { calm: false, dark: false };
    expect(fleet.ship(empty, { kind: 'cruise', seed: 6, x: 0, y: 0, heading: 0 }, 0, LATER, how)).toBeNull();
    expect(fleet.ship(shelfOf(), { kind: 'cruise', seed: 77, x: 0, y: 0, heading: 0 }, 0, LATER, how)).toBeNull();
  });

  it('push a wave and trail a wake once they are under way', () => {
    const fleet = new Fleet({ sculpt: () => ({}) as GpuSculpt });
    const [shelf, who] = [shelfOf(), {}];
    const at = (seconds: number, x: number) => fleet.ship(shelf, { who, kind: 'fishing', seed: 3, x, y: 54, heading: 0 }, 0, seconds, { calm: false, dark: false })?.going;
    expect(at(LATER, 0)).toBe(false);
    for (let i = 1; i < 60; i++) at(LATER + i / 20, (i / 20) * 0.6);
    expect(at(LATER + 3, 1.8)).toBe(true);
    for (const [kind, seed] of SHIPS) {
      const model = modelOf(kind, seed);
      const [still, going] = [buildFoam(model, false, 0), buildFoam(model, true, 0)];
      expect(still, model).not.toBeNull();
      expect(going?.vertices.byteLength, model).toBeGreaterThan(still?.vertices.byteLength ?? Infinity);
    }
  });

  it('keep the water round them moving, or one picture of it for those who want no movement', () => {
    expect(foamTurns(3.3, true)).toEqual([{ turn: 0, alpha: 1 }]);
    const [from, to] = foamTurns(3.3, false);
    expect(from?.turn).not.toBe(to?.turn);
    expect((from?.alpha ?? 0) ** 2 + (to?.alpha ?? 0) ** 2).toBeCloseTo(1, 6);
  });
});

describe('the names on the bows', () => {
  it('stand on both sides of every fishing boat at the jetties', () => {
    for (const model of BOATS) {
      const name = buildBowName(model, 'ALTAIR');
      const { box } = read(`ship-${model}`);
      expect(name, model).not.toBeNull();
      expect(name?.box.x1, model).toBeLessThan(box.x1);
      const level = name?.levels[0];
      const places = new Int16Array(level?.moves.slice().buffer ?? new ArrayBuffer(0));
      const sides = Array.from({ length: level?.vertices ?? 0 }, (_, i) => Math.sign(places[i * 4 + 1] ?? 0));
      expect(sides.filter((side) => side > 0).length, model).toBe(sides.filter((side) => side < 0).length);
    }
  });

  it('are left out where there is nothing to write or nowhere to write it', () => {
    expect(buildBowName('trawler', '')).toBeNull();
    expect(buildBowName('liner', 'ALTAIR')).toBeNull();
  });
});
