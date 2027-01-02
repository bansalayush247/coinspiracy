import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FOOD_IDS, getItem } from '@byzantine-council/shared/economy';
import type { ScriptId } from '@byzantine-council/shared/city';
import type { Act } from '../src/deeds/act.js';
import { Clock } from '../src/deeds/clock.js';
import { FOOD_SHEETS, foodFrame, levelPicture, turnPicture, type FoodFrame, type FoodSheet } from '../src/deeds/foodPictures.js';
import { soupAct, teaAct, toastAct, type Stove } from '../src/deeds/homeActs.js';
import { AT_REST } from '../src/deeds/pose.js';
import type { Place } from '../src/deeds/poses.js';
import { FOODS, eatAct, type Counter, type Purchase } from '../src/deeds/shopActs.js';
import type { Stage } from '../src/deeds/stage.js';

vi.mock('phaser', () => ({ default: {} }));

const FOLDER = join(import.meta.dirname, '../src/art/food');
const FRAME_MS = 16;
const PLACE: Place = { toward: { facing: 1, back: true }, seat: { dx: 0, dy: 0, lift: 0 } };

const sizeOf = (sheet: string): readonly [number, number] => {
  const file = readFileSync(join(FOLDER, `${sheet}.webp`));
  expect(file.toString('latin1', 8, 16), sheet).toBe('WEBPVP8X');
  return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
};

// Something to draw on or move about, which takes every call and is always at the same place.
const thing = (more: Readonly<Record<string, unknown>> = {}): never => {
  const all: unknown = new Proxy({}, { get: (_, name) => (name in more ? more[name as string] : name === 'x' || name === 'y' || name === 'rotation' ? 0 : name === 'node' ? all : () => all) });
  return all as never;
};

// A stage nothing is seen on, which writes down every picture asked for.
function listening(seen: Set<string>): Stage {
  const spot = { x: 0, y: 0, z: 0 };
  return thing({
    depth: 0, home: { x: 0, y: 0 }, head: spot, reduced: false, silent: false,
    hand: () => spot, place: () => spot,
    figure: { hand: () => ({ x: 0, y: 0 }), pose: AT_REST, root: { x: 0, y: 0 } },
    food: (sheet: FoodSheet, shade: string | null = null) => {
      if (shade !== null) seen.add(`${sheet} ${shade}`);
      const served: unknown = thing({ serve: (picture: string) => {
        seen.add(`${sheet} ${picture}`);
        return served;
      }, node: { x: 0, y: 0, rotation: 0, setRotation: () => thing() } });
      return served;
    },
  });
}

function picturesOf(script: ScriptId, set: (stage: Stage, c: Clock) => Act): Set<string> {
  const seen = new Set<string>();
  const c = new Clock(script);
  const act = set(listening(seen), c);
  while (!c.over) {
    act.pose();
    act.tick();
    c.advance(FRAME_MS);
  }
  return seen;
}

const missing = (pictures: Iterable<string>): string[] => [...pictures].filter((one) => {
  const [sheet = '', name = ''] = one.split(' ');
  return foodFrame(sheet as FoodSheet, name) === null;
});

const STOVE: Stove = { ring: { x: 0, y: 0, z: 30 }, side: { x: 1, y: 0, z: 30 }, rest: { x: -1, y: 0, z: 30 }, depth: 1, lifted: () => null };
const COUNTER: Counter = { front: { x: 0, y: -1, z: 30 }, till: { x: 0, y: -1, z: 40 }, spout: null, depth: 1, keeper: null };

describe('pictures of food', () => {
  it('has a file for every sheet, and no other', () => {
    expect(readdirSync(FOLDER).filter((file) => file.endsWith('.webp')).map((file) => file.replace('.webp', '')).sort()).toEqual([...FOOD_SHEETS].sort());
  });

  it.each(FOOD_SHEETS)('keeps the pictures of the %s on their sheet and apart', (sheet) => {
    const [wide, high] = sizeOf(sheet);
    const index = JSON.parse(readFileSync(join(FOLDER, 'places.json'), 'utf8')) as { sheets: Record<string, Record<string, unknown>> };
    const frames = Object.keys(index.sheets[sheet] ?? {}).map((name) => foodFrame(sheet, name)).filter((f): f is FoodFrame => f !== null);
    expect(frames.length).toBeGreaterThan(0);
    for (const [i, a] of frames.entries()) {
      expect(a.w * a.h).toBeGreaterThan(0);
      expect(a.x + a.w).toBeLessThanOrEqual(wide);
      expect(a.y + a.h).toBeLessThanOrEqual(high);
      for (const b of frames.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  });

  it('has a picture for all that is seen while cooking', () => {
    const cooked = {
      tea: picturesOf('tea', (stage, c) => teaAct(stage, c, PLACE, STOVE, () => undefined)),
      toast: picturesOf('toast', (stage, c) => toastAct(stage, c, PLACE, STOVE, () => undefined)),
      soup: picturesOf('soup', (stage, c) => soupAct(stage, c, PLACE, STOVE, () => undefined)),
    };
    for (const [dish, seen] of Object.entries(cooked)) {
      expect(missing(seen), dish).toEqual([]);
      expect(seen, dish).toContain('hob glow');
    }
    for (const kept of ['tea level-0', 'tea level-6']) expect(cooked.tea).toContain(kept);
    for (const kept of ['toast turn-0', 'toast turn-180', 'toast spread-5', 'toast held-3', 'toast knife-jam']) expect(cooked.toast).toContain(kept);
    for (const kept of ['soup ladle-in', 'soup ladle-full', 'soup level-6', 'soup root-4']) expect(cooked.soup).toContain(kept);
  });

  it.each(FOOD_IDS)('has a picture for all that is seen while %s is served and eaten', (id) => {
    const item = getItem(id);
    if (item === undefined) throw new Error(id);
    expect(FOODS[id], 'a food of its own').toBeDefined();
    const buy: Purchase = { item, paid: [50], change: [], worn: () => false, reveal: () => undefined };
    const seen = picturesOf('eat', (stage, c) => eatAct(stage, c, PLACE, COUNTER, buy));
    expect(missing(seen)).toEqual([]);
    expect(seen.size).toBeGreaterThan(1);
  });

  it('shows a cup fuller the more there is in it', () => {
    expect([0, 0.5, 1].map(levelPicture)).toEqual(['level-0', 'level-3', 'level-6']);
    expect([levelPicture(-1), levelPicture(4)]).toEqual(['level-0', 'level-6']);
  });

  it('turns bread over in the air by its nearest picture', () => {
    expect([0, 0.25, 0.5, 1, 1.5].map(turnPicture)).toEqual(['turn-0', 'turn-90', 'turn-180', 'turn-0', 'turn-180']);
    for (let turns = -2; turns < 2; turns += 0.01) expect(foodFrame('toast', turnPicture(turns))).not.toBeNull();
  });
});
