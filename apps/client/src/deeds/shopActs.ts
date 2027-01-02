// Buying things, acted out: notes over the counter and change back, the shopkeeper fetching what was bought, and the
// guardian eating it, putting it on or holding it up. At the barber's the keeper comes round and cuts.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { colorNumber, type CatalogItem } from '@byzantine-council/shared/economy';
import { drawBoard, drawHat, drawShades, palette } from '../game/guardianArt.js';
import { ART_SCALE } from '../game/iso.js';
import { COLORS, mix } from '../game/palette.js';
import type { Act, Cue } from './act.js';
import { clamp01, easeBack, easeIn, easeOut, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import type { ActorPose } from './pose.js';
import { levelPicture, type FoodSheet } from './foodPictures.js';
import { drawBowl, drawCape, drawCarton, drawCoconut, drawComb, drawCup, drawFishcakes, drawFolded, drawGrilledFish, drawHatBox, drawPadlock, drawPupusa, drawScissors, drawTintBrush, drawWallet } from './goods.js';
import type { Ink } from './ink.js';
import type { Npc } from './npc.js';
import { mouthful, poseOf, type Place } from './poses.js';
import { thrown, type Prop, type Served, type Spot3, type Stage } from './stage.js';

const S = ART_SCALE;

/** A counter and whoever serves at it. */
export interface Counter {
  /** Where things are put down for the customer. */
  readonly front: Spot3;
  /** Where the money goes. */
  readonly till: Spot3;
  /** Where drinks come from: a coffee machine's spout; null where everything is kept under the counter. */
  readonly spout: Spot3 | null;
  /** The depth the counter is drawn at. */
  readonly depth: number;
  readonly keeper: Npc | null;
  /** The way round from behind the counter to whoever stands before it, for work done on them there. */
  readonly round?: readonly Vec2[];
}

/** What is being bought, with what, and how to tell that the guardian has it on. */
export interface Purchase {
  readonly item: CatalogItem;
  readonly paid: readonly number[];
  readonly change: readonly number[];
  /** Whether the guardian's drawing wears the item yet. */
  readonly worn: () => boolean;
  /** Shows the item on them. */
  readonly reveal: () => void;
}

const MAX_NOTES = 5;
const SERVING: Partial<ActorPose> = { face: { face: 'happy', blink: false, talk: false } };

// Notes fanned in the hand, thrown one by one into the till, and the mint's change coming back while the goods are fetched.
function money(stage: Stage, c: Clock, counter: Counter, buy: Pick<Purchase, 'paid' | 'change'>): { readonly tick: () => void; readonly cues: readonly Cue[] } {
  const paid = buy.paid.slice(0, MAX_NOTES).map((value) => stage.note(value));
  const change = buy.change.slice(0, MAX_NOTES).map((value) => stage.note(value));
  const leaves = (i: number): number => 0.3 + (i / Math.max(1, paid.length)) * 0.32;
  const FLIGHT = 0.3;
  const back = (i: number): number => c.at('pay', 0.98) + i * 90;
  const purse = (): Spot3 => ({ x: stage.home.x, y: stage.home.y, z: 20 });
  const lands = c.at('pay', leaves(paid.length - 1) + FLIGHT);
  return {
    tick: () => {
      const t = c.t('pay');
      paid.forEach((note, i) => {
        const k = part(t, leaves(i), leaves(i) + FLIGHT);
        note.show(t > 0.12 && k < 1);
        if (k <= 0) {
          const h = stage.figure.hand('near');
          const fan = i - (paid.length - 1) / 2;
          note.pin(h.x + fan * 5 * S, h.y - 5 * S + Math.abs(fan) * S, stage.depth - 0.4 + i * 0.01).look(fan * 0.22, 0.9 * part(t, 0.12, 0.22));
          return;
        }
        note.put(thrown(stage.hand(), counter.till, smooth(k), 16), counter.depth + 3 + i * 0.01).look(-0.9 * k, lerp(0.9, 0.45, k));
      });
      change.forEach((note, i) => {
        const k = clamp01((c.ms - back(i)) / 420);
        note.show(k > 0 && k < 1);
        if (k > 0 && k < 1) note.put(thrown(counter.till, purse(), smooth(k), 20), counter.depth + 4 + i * 0.01).look(0.7 * k, lerp(0.5, 0.8, hump(k)));
      });
    },
    cues: [
      ...paid.map((_, i) => ({ at: c.at('pay', leaves(i)), run: () => { stage.sfx('paper'); } })),
      { at: lands, run: () => {
        stage.sfx('till');
        stage.sparkle(counter.till, COLORS.gold, 10, 0.7);
      } },
      ...change.map((_, i) => ({ at: back(i) + 40, run: () => { stage.sfx('paper'); } })),
    ],
  };
}

// The keeper through the paying: a nod, and a hand out for the money.
function takeMoney(keeper: Npc | null, t: number): void {
  if (keeper === null) return;
  const out = track(t, [[0.15, 0], [0.35, 1], [0.8, 1], [1, 0]]);
  keeper.act({ ...SERVING, bow: 0.1 * hump(part(t, 0.7, 1)), near: out < 0.05 ? null : { x: 12 + 5 * out, y: -15 - 12 * out, sign: 'open' } });
}

// The keeper fetching goods: at the machine or down under the counter, then up and over with them in both hands.
function fetch(keeper: Npc | null, t: number, machine: boolean): void {
  if (keeper === null) return;
  const busy = 1 - part(t, 0.4, 0.52);
  if (busy > 0) {
    const work = Math.min(1, part(t, 0, 0.14)) * busy;
    if (machine) keeper.act({ facing: 1, near: { x: 12 + 4 * work, y: -15 - 11 * work, sign: 'hold', wobble: Math.sin(t * 40) * 0.1 }, face: { face: 'calm', blink: false, talk: false } });
    else keeper.act({ bow: 0.75 * work, lift: -9 * work, near: { x: 10, y: -12, sign: 'hold' }, far: { x: -4, y: -12, sign: 'hold' } });
    return;
  }
  const give = hump(part(t, 0.5, 1.12));
  const arm = (side: 1 | -1): NonNullable<ActorPose['near']> => ({ x: side * 5 + 5 + 4 * give, y: -19 - 9 * give, sign: 'hold', layer: 'over' });
  keeper.act({ ...SERVING, bow: 0.2 * give, near: arm(1), far: arm(-1) });
}

// Where goods are while the keeper carries them: from the machine or under the counter to the front of it.
function fetched(counter: Counter, t: number): Spot3 {
  const k = smooth(part(t, 0.5, 0.94));
  const start = counter.spout ?? { x: counter.front.x + 0.12, y: counter.front.y - 0.85, z: counter.front.z - 14 };
  return thrown(start, counter.front, k, counter.spout === null ? 16 : 7);
}

/** A food and how it is eaten. */
export interface Food {
  readonly sheet: FoodSheet;
  /** Its picture with 0 to 3 bites or sips taken, and the drawing that stands in for that one. */
  readonly picture: (eaten: number) => string;
  readonly draw: (g: Ink, eaten: number) => void;
  /** Its picture on the counter, if it lies there otherwise than it is held. */
  readonly served?: string;
  readonly both: boolean;
  readonly drink: boolean;
  readonly crumbs: number;
  readonly steams: boolean;
  /** Where its foot is held, from the hand, in art units. */
  readonly hold: { readonly x: number; readonly y: number };
}

const emptied = (eaten: number): string => levelPicture(1 - eaten / 3);
const bitten = (eaten: number): number => Math.floor(eaten + 0.4);

const PUPUSA: Food = { sheet: 'pupusa', picture: (e) => `held-${String(bitten(e))}`, served: 'served', draw: (g, e) => { drawPupusa(g, bitten(e)); }, both: false, drink: false, crumbs: 0xf2cf86, steams: true, hold: { x: 0, y: 7 } };

/** Every food sold. */
export const FOODS: Readonly<Record<string, Food>> = {
  'food:coffee': { sheet: 'coffee', picture: emptied, draw: (g, e) => { drawCup(g, 0x5a3420, 1 - e / 3); }, both: false, drink: true, crumbs: 0x8a5e44, steams: true, hold: { x: -2, y: 4 } },
  'food:pupusa': PUPUSA,
  'food:coconut': { sheet: 'coconut', picture: () => 'whole', draw: (g) => { drawCoconut(g); }, both: true, drink: true, crumbs: 0xd8ecec, steams: false, hold: { x: 0, y: 8 } },
  'food:fishcake': { sheet: 'fishcake', picture: (e) => `left-${String(Math.round((3 - e) * 2))}`, draw: (g, e) => { drawFishcakes(g, 3 - e); }, both: true, drink: false, crumbs: 0xd9964a, steams: true, hold: { x: 0, y: 3 } },
  'food:grilled-fish': { sheet: 'grilled-fish', picture: (e) => `left-${String(3 - bitten(e))}`, draw: (g, e) => { drawGrilledFish(g, 1 - e / 3); }, both: true, drink: false, crumbs: 0xb8743a, steams: true, hold: { x: 0, y: 3 } },
  'food:chowder': { sheet: 'chowder', picture: emptied, draw: (g, e) => { drawBowl(g, 0xf2e2c0, 1 - e / 3, 0x3f7fae, false); }, both: true, drink: true, crumbs: 0xf2e2c0, steams: true, hold: { x: 0, y: 5 } },
};
const PLAIN_FOOD: Food = { ...PUPUSA, steams: false };

/** Whether a food takes both hands. */
export const bulky = (id: string): boolean => (FOODS[id] ?? PLAIN_FOOD).both;

/** Food in the hands of someone eating it, and the sips and bites themselves; `beat` is the beat it is eaten in. */
export function meal(stage: Stage, c: Clock, food: Food, beat: string, from = 0): { readonly tick: (prop: Served) => void; readonly cues: readonly Cue[] } {
  const share = (t: number): number => from + (1 - from) * t;
  let eaten = -1;
  let steamAt = 0;
  return {
    tick: (prop) => {
      const t = part(c.t(beat), from, 1);
      const now = mouthful(t);
      const step = Math.round(now.eaten * 12) / 12;
      if (step !== eaten) {
        eaten = step;
        prop.serve(food.picture(step), (g) => { food.draw(g, step); });
      }
      const f = stage.figure.pose.facing;
      const near = stage.figure.hand('near');
      const far = food.both ? stage.figure.hand('far') : near;
      const x = (near.x + far.x) / 2 + (food.both ? 0 : food.hold.x * f * S);
      const y = (near.y + far.y) / 2 + food.hold.y * S;
      const gone = easeIn(part(t, 0.95, 1));
      prop.rest(0).pin(x, y, stage.depth + 1).look(food.drink && !food.both ? -f * 0.5 * now.up : -f * 0.1 * now.up, 1 - gone).show(gone < 1);
      if (food.steams && c.ms > steamAt && eaten < 2.6) {
        steamAt = c.ms + 260;
        const at = stage.place({ x, y: y - 9 * S });
        stage.steam(at, 1);
      }
    },
    cues: [0.13, 0.43, 0.71].flatMap((at, i) => [
      { at: c.at(beat, share(at)), run: () => {
        stage.sfx(food.drink ? 'sip' : 'bite');
        if (!food.drink) stage.crumbs(stage.place({ x: stage.figure.hand('near').x, y: stage.figure.hand('near').y - 2 * S }), food.crumbs, 9);
      } },
      ...(i === 2 ? [{ at: c.at(beat, share(0.9)), run: () => {
        stage.sfx('yum');
        stage.rise('heart', stage.head, -1, 20);
        stage.rise('heart', { ...stage.head, z: stage.head.z - 4 }, 1, 26);
      } }] : []),
    ]),
  };
}

/** Buying something to eat or drink at a counter. */
export function eatAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase): Act {
  const food = FOODS[buy.item.id] ?? PLAIN_FOOD;
  const machine = buy.item.id === 'food:coffee' && counter.spout !== null;
  const at: Counter = machine ? counter : { ...counter, spout: null };
  const cash = money(stage, c, counter, buy);
  const dish = stage.food(food.sheet, 'shade').serve(food.served ?? food.picture(0), (g) => { food.draw(g, 0); });
  const eat = meal(stage, c, food, 'enjoy');
  let steamAt = 0;
  return {
    pose: () => poseOf(c, place, { bulky: food.both }),
    tick: () => {
      cash.tick();
      const serve = c.t('serve');
      const take = c.t('take');
      if (c.t('pay') < 1) takeMoney(counter.keeper, c.t('pay'));
      else if (serve < 1) fetch(counter.keeper, serve, machine);
      if (machine && serve > 0 && serve < 0.5 && c.ms > steamAt) {
        steamAt = c.ms + 100;
        stage.steam({ ...counter.spout, z: counter.spout.z + 10 }, 1);
      }
      if (c.t('enjoy') > 0) {
        eat.tick(dish);
        return;
      }
      const up = part(serve, 0.46, 0.6);
      if (take < 0.45) {
        const land = hump(part(serve, 0.94, 1)) * 0.16;
        dish.put(fetched(at, serve), counter.depth + (serve > 0.7 ? 2 : -0.4)).rest(part(serve, 0.9, 0.98)).show(up > 0);
        dish.node.setRotation(0).setScale(easeBack(up) * (1 + land), easeBack(up) * (1 - land)).setAlpha(1);
        return;
      }
      const k = smooth(part(take, 0.45, 0.95));
      const hand = stage.figure.hand('near');
      const goal = stage.place({ x: hand.x + food.hold.x * stage.figure.pose.facing * S, y: hand.y + food.hold.y * S });
      dish.serve(food.picture(0), (g) => { food.draw(g, 0); }).rest(1 - k * 4);
      dish.put(thrown(counter.front, goal, k, 12), k > 0.5 ? stage.depth + 1 : counter.depth + 2).look(0);
    },
    cues: [
      ...cash.cues,
      ...(machine ? [{ at: c.at('serve', 0.04), run: () => { stage.sfx('pour'); } }] : []),
      { at: c.at('serve', 0.95), run: () => { stage.sfx('clink'); } },
      { at: c.at('take', 0.5), must: true, run: () => {
        buy.reveal();
      } },
      ...eat.cues,
    ],
  };
}

// Something drawn where it is worn, wrapped so that it turns about its own middle and not about the wearer's feet.
function worn(stage: Stage, draw: (g: Ink) => void, middle: number): Prop<Phaser.GameObjects.Container> {
  const g = new Phaser.GameObjects.Graphics(stage.scene);
  draw(g);
  return stage.wrap(g.setPosition(0, -middle * S));
}

// The twist of cloth that winds round someone changing their robe: strips in front of them and strips behind.
function cloth(stage: Stage, colors: readonly number[]): { readonly draw: (t: number) => void } {
  const behind = stage.prop();
  const front = stage.prop();
  const [lit = 0xffffff, shadow = 0x888888, trim = 0xffffff] = colors;
  return {
    draw: (t) => {
      const on = t > 0 && t < 1;
      behind.show(on);
      front.show(on);
      if (!on) return;
      const { x, y } = stage.figure.root;
      for (const [prop, side, depth] of [[behind, -1, -0.5], [front, 1, 1]] as const) {
        prop.pin(x, y, stage.depth + depth).look(0, 1, 1 - easeIn(part(t, 0.72, 1)));
        const g = prop.node;
        g.clear();
        const turns = 2.2;
        const n = 46;
        for (let i = 0; i < n; i++) {
          const u = i / n;
          if (u > easeOut(t * 1.5) || u < easeIn(part(t, 0.6, 1))) continue;
          const ang = u * Math.PI * 2 * turns - t * 13;
          const next = (u + 1 / n) * Math.PI * 2 * turns - t * 13;
          if (Math.sign(Math.sin(ang)) !== side) continue;
          const r = 17 - 4 * u + 5 * hump(t);
          const h = (v: number): number => -2 - v * 50;
          const col = i % 8 === 7 ? trim : side > 0 ? mix(lit, 0xffffff, 0.16 * (1 + Math.cos(ang))) : shadow;
          const [x0, y0, x1, y1] = [Math.cos(ang) * r, h(u) + Math.sin(ang) * 4, Math.cos(next) * r, h(u + 1 / n) + Math.sin(next) * 4];
          g.fillStyle(col, 1);
          g.fillTriangle(x0 * S, y0 * S, x1 * S, y1 * S, x1 * S, (y1 - 9) * S);
          g.fillTriangle(x0 * S, y0 * S, x1 * S, (y1 - 9) * S, x0 * S, (y0 - 9) * S);
        }
      }
    },
  };
}

/** Buying something to wear: it is fetched, thrown over, put on, and shown off. */
export function wearAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase): Act {
  const { item } = buy;
  const cash = money(stage, c, counter, buy);
  const colors = item.hints.colors.map((s) => colorNumber(s));
  const [main = 0xffffff, second = 0x999999, trim = COLORS.gold] = colors;
  const robe = item.category === 'outfit';
  const hat = item.category === 'hat';
  const board = item.category === 'board';
  const f = place.toward.facing;
  const box = hat ? stage.prop() : null;
  const thing: Prop = robe
    ? stage.prop((g) => { drawFolded(g, main, second, trim); })
    : hat
      ? worn(stage, (g) => { drawHat(g, item.id, f); }, -53)
      : board
        ? worn(stage, (g) => { drawBoard(g, palette(item.id), f); }, -34)
        : worn(stage, (g) => { drawShades(g, item.id, f); }, -38);
  const wraps = robe ? cloth(stage, [main, second, trim]) : null;
  // Where it goes on the body, in art units above the feet, and the share of the beat it lands at.
  const goal = robe ? 30 : hat ? 53 : board ? 34 : 38;
  const LANDS = robe ? 0.34 : 0.76;
  let opened = -1;
  const onBody = (): { x: number; y: number } => ({ x: stage.figure.root.x, y: stage.figure.root.y - (goal + stage.figure.pose.lift) * S });
  return {
    pose: () => poseOf(c, place, { spins: robe || board }),
    tick: () => {
      cash.tick();
      const serve = c.t('serve');
      const don = c.t('don');
      const show = c.t('show');
      if (c.t('pay') < 1) takeMoney(counter.keeper, c.t('pay'));
      else if (serve < 1) fetch(counter.keeper, serve, false);
      else if (counter.keeper !== null && show > 0) {
        const clap = Math.abs(Math.sin(c.ms / 85)) * 3;
        counter.keeper.act({ ...SERVING, near: { x: 3 + clap, y: -27, sign: 'open', layer: 'over' }, far: { x: -3 - clap, y: -27, sign: 'open', layer: 'over' } });
      }
      if (box !== null) {
        const open = part(serve, 0.8, 1);
        const step = Math.round(open * 12);
        if (step !== opened) {
          opened = step;
          drawHatBox(box.node, mix(main, 0xfff4dc, 0.3), step / 12);
        }
        box.put(fetched(counter, serve), counter.depth + (serve > 0.7 ? 2 : -0.4)).look(0, easeBack(part(serve, 0.46, 0.6)), 1 - part(don, 0.7, 0.95)).show(serve > 0.46 && don < 0.95);
      }
      wraps?.draw(part(don, LANDS, 1));
      const resting = { ...counter.front, z: counter.front.z + (hat ? 6 : board ? 22 : robe ? 0 : 6) };
      if (don <= 0) {
        const up = hat ? part(serve, 0.92, 1) : part(serve, 0.46, 0.62);
        const from = hat ? resting : { ...fetched(counter, serve), z: fetched(counter, serve).z + (resting.z - counter.front.z) };
        thing.put(from, counter.depth + (serve > 0.7 ? 3 : -0.4)).look(board ? -0.5 : 0, easeBack(up)).show(up > 0);
        return;
      }
      const k = part(don, 0.04, LANDS);
      const landed = k >= 1;
      if (landed && (robe || buy.worn() || show > 0.96)) {
        thing.show(false);
        return;
      }
      const b = onBody();
      if (landed) {
        thing.pin(b.x, b.y, stage.depth + 1).look(0).show(!stage.figure.pose.back);
        return;
      }
      const s = stage.place(b);
      const spin = board ? Math.PI * 2 * smooth(k) : hat ? Math.sin(k * 9) * 0.3 * (1 - k) : robe ? k * 2.4 : (1 - k) * 2;
      thing.put(thrown(resting, s, smooth(k), hat ? 34 : board ? 26 : robe ? 26 : 12), k > 0.35 ? stage.depth + 2 : counter.depth + 3).look(spin, robe ? 1 - 0.4 * k : 1).show(true);
    },
    cues: [
      ...cash.cues,
      { at: c.at('serve', 0.94), run: () => { stage.sfx('clink'); } },
      { at: c.at('don', 0.06), run: () => { stage.sfx('cloth'); } },
      ...(robe ? [{ at: c.at('don', LANDS), run: () => { stage.sfx('cloth'); } }] : []),
      { at: c.at('don', robe ? 0.72 : LANDS), must: true, run: () => {
        buy.reveal();
        stage.sfx('shine');
        stage.sparkle({ ...stage.head, z: goal + 4 }, main, robe ? 26 : 16);
        stage.ring(stage.home, COLORS.gold, 1.2, 520);
      } },
      { at: c.at('show', 0.12), run: () => { stage.sfx('tada'); } },
      { at: c.at('show', 0.3), run: () => { stage.sparkle(stage.head, trim, 12, 0.8); } },
    ],
  };
}

/** Buying a hardware wallet: the carton opens, the device wakes up and locks, and goes into the guardian's robe. */
export function gearAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase): Act {
  const cash = money(stage, c, counter, buy);
  const carton = stage.prop((g) => { drawCarton(g, 0); });
  const device = stage.prop((g) => { drawWallet(g, 0); });
  const lock = stage.prop((g) => { drawPadlock(g, 1); }, true);
  const halo = stage.glow(0x5fd3b0);
  let drawn = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      cash.tick();
      const serve = c.t('serve');
      const take = c.t('take');
      const show = c.t('show');
      if (c.t('pay') < 1) takeMoney(counter.keeper, c.t('pay'));
      else if (serve < 1) fetch(counter.keeper, serve, false);
      const open = part(show, 0.04, 0.2);
      const glow = part(show, 0.36, 0.5);
      const shut = easeIn(part(show, 0.5, 0.58));
      const key = [Math.round(open * 10), Math.round(glow * 10), Math.round(shut * 10)].join();
      if (key !== drawn) {
        drawn = key;
        drawCarton(carton.node, open);
        drawWallet(device.node, glow);
        drawPadlock(lock.node, 1 - shut);
      }
      if (take < 0.45) {
        const up = part(serve, 0.46, 0.6);
        carton.put(fetched({ ...counter, spout: null }, serve), counter.depth + (serve > 0.7 ? 2 : -0.4)).look(0, easeBack(up)).show(up > 0);
        return;
      }
      const near = stage.figure.hand('near');
      const far = stage.figure.hand('far');
      const mid = { x: (near.x + far.x) / 2, y: (near.y + far.y) / 2 + 5 * S };
      if (show <= 0) {
        const k = smooth(part(take, 0.45, 0.95));
        carton.put(thrown(counter.front, stage.place({ x: near.x, y: near.y + 5 * S }), k, 12), k > 0.5 ? stage.depth + 1 : counter.depth + 2).look(0);
        return;
      }
      carton.pin(mid.x, mid.y, stage.depth + 1).look(0, 1 - part(show, 0.34, 0.46)).show(show < 0.46);
      const out = easeOut(part(show, 0.16, 0.36));
      const away = smooth(part(show, 0.82, 0.98));
      const x = mid.x;
      const y = lerp(mid.y - 4 * S - out * 14 * S + Math.sin(c.ms / 160) * S, stage.figure.root.y - 18 * S, away);
      device.pin(x, y, stage.depth + 2).look(0, Math.max(0.01, out * (1 - 0.8 * away))).show(show > 0.16 && show < 0.98);
      halo.pin(x, y - 8 * S, stage.depth + 1.5).look(0, (2.4 + Math.sin(c.ms / 120) * 0.2) * glow, 0.5 * glow * (1 - away)).show(glow > 0);
      const at = part(show, 0.44, 0.52);
      lock.pin(x + 10 * S, y - 16 * S, stage.depth + 3).look(0, easeBack(at) * (1 - away)).show(at > 0 && away < 1);
    },
    cues: [
      ...cash.cues,
      { at: c.at('serve', 0.95), run: () => { stage.sfx('clink'); } },
      { at: c.at('show', 0.05), run: () => { stage.sfx('paper'); } },
      { at: c.at('show', 0.36), run: () => { stage.sfx('beep'); } },
      { at: c.at('show', 0.57), must: true, run: () => {
        buy.reveal();
        stage.sfx('lock');
        stage.sparkle({ ...stage.head, z: 46 }, 0x5fd3b0, 14);
      } },
      { at: c.at('show', 0.84), run: () => { stage.sfx('cloth'); } },
    ],
  };
}

/** Paying the barber, who shows the way to the chair. */
export function orderAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase, chairSide: 1 | -1): Act {
  const cash = money(stage, c, counter, buy);
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      cash.tick();
      if (c.t('pay') < 1) takeMoney(counter.keeper, c.t('pay'));
      else counter.keeper?.act({ ...SERVING, facing: chairSide, near: { x: 22, y: -32, sign: 'open' } });
    },
    cues: cash.cues,
  };
}

// Scissors, comb or a tinting brush at work round someone's head while the bits fly.
function barbering(stage: Stage, c: Clock, buy: Purchase, depth: () => number): { readonly tick: () => void; readonly cues: readonly Cue[] } {
  const { item } = buy;
  const tint = item.category === 'dye' ? (palette(item.id)[0] ?? 0x8a5e44) : null;
  const beard = item.category === 'beard';
  const cape = stage.prop();
  const tool = stage.prop(tint === null ? undefined : (g) => { drawTintBrush(g, tint); });
  const comb = stage.prop((g) => { drawComb(g); });
  const CUTS = [0.06, 0.2, 0.34, 0.48, 0.62, 0.76] as const;
  let blades = -1;
  let hung = '';
  // Hat off and hood down while the barber is at work; both go back on with the last flick of the cape.
  const bare = (): void => {
    const { hair } = stage.figure.wearing;
    const on = c.t('cape') > 0.3 && c.t('show') < 0.9;
    stage.figure.over = on ? { hat: '', ...(hair === undefined || hair === '' || hair === 'hair:hood' ? { hair: 'hair:short' } : {}) } : {};
  };
  const head = (): { x: number; y: number } => ({ x: stage.figure.root.x, y: stage.figure.root.y - (stage.figure.pose.lift + (beard ? 24 : 34)) * S });
  return {
    tick: () => {
      bare();
      const on = c.t('cape');
      const off = part(c.t('show'), 0, 0.22);
      const sway = Math.sin(c.ms / 260) * 0.2 + (1 - on) * 0.8 + off * 2;
      const key = `${String(Math.round(on * 14))}|${String(Math.round(sway * 8))}|${String(Math.round(off * 10))}`;
      if (key !== hung) {
        hung = key;
        drawCape(cape.node, easeBack(on), sway);
      }
      const { x, y } = stage.figure.root;
      const seat = stage.figure.pose;
      cape.pin(x + off * 34 * S, y - (seat.lift - seat.sit * 10) * S - off * 22 * S, depth() + 0.4).look(stage.figure.pose.rot * 0.5 + off * 0.9, 1 + off * 0.2, 1 - easeIn(off)).show(on > 0 && off < 1);
      const t = c.t('cut');
      const working = t > 0 && t < 0.92;
      tool.show(working);
      comb.show(working && tint === null);
      if (!working) return;
      const h = head();
      const a = -2.6 + Math.sin(t * Math.PI * 2.2) * 1.5;
      const r = beard ? 9 : 12;
      if (tint === null) {
        const open = Math.abs(Math.sin(t * Math.PI * 11));
        const step = Math.round(open * 6);
        if (step !== blades) {
          blades = step;
          drawScissors(tool.node, step / 6);
        }
      }
      const px = h.x - Math.cos(a) * (r + 10) * S;
      const py = h.y + Math.sin(a) * r * 0.8 * S;
      const right = px > h.x;
      tool.pin(px, py, depth() + 0.8).look(tint === null ? (right ? 0.2 : Math.PI - 0.2) : right ? 0.1 + Math.sin(c.ms / 70) * 0.25 : Math.PI + Math.sin(c.ms / 70) * 0.25);
      comb.pin(h.x * 2 - px, h.y + Math.sin(a + 1) * 4 * S, depth() + 0.8).look(Math.sin(c.ms / 120) * 0.3 + (right ? -0.5 : 0.5), 0.9);
    },
    cues: [
      { at: c.at('cape', 0.05), run: () => { stage.sfx('cloth'); } },
      ...CUTS.map((at) => ({ at: c.at('cut', at), run: () => {
        stage.sfx(tint === null ? 'snip' : 'brush');
        const h = head();
        const colour = tint ?? palette(stage.figure.wearing.dye ?? '')[0] ?? 0x2b2028;
        stage.bits(stage.place({ x: h.x + (Math.random() - 0.5) * 18 * S, y: h.y - 6 * S }), colour, tint === null ? 5 : 3, tint === null ? 'fx-shard' : 'fx-dot', 0.28);
      } })),
      { at: c.at('cut', 0.95), must: true, run: () => {
        buy.reveal();
        stage.sfx('shine');
        stage.sparkle(stage.place({ x: stage.figure.root.x, y: stage.figure.root.y - (stage.figure.pose.lift + 40) * S }), tint ?? COLORS.gold, 18);
      } },
      { at: c.at('show', 0.02), run: () => { stage.sfx('cloth'); } },
      { at: c.at('show', 0.3), run: () => { stage.sfx('tada'); } },
    ],
  };
}

// The barber at work: scissors held to the guardian's head, or the cape being shaken out.
const snipping = (c: Clock): Partial<ActorPose> => {
  const cut = c.t('cut');
  const caping = c.t('cape');
  if (cut > 0 && cut < 0.94) return { near: { x: 18 + Math.sin(c.ms / 110) * 3, y: -38 + Math.cos(c.ms / 140) * 3, sign: 'hold' } };
  return { near: caping > 0 && caping < 1 ? { x: 18, y: -34 - 6 * hump(caping), sign: 'open' } : null };
};
// The barber is back at their post this long before a haircut ends.
const BACK_MS = 60;

/** A haircut standing at a stall that has no chair: the barber comes round to the guardian, by `walk`, and goes back; null leaves them behind the counter. */
export function trimAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase, walk: ((there: number) => Partial<ActorPose>) | null): Act {
  const cash = money(stage, c, counter, buy);
  const work = barbering(stage, c, buy, () => stage.depth + 1);
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      cash.tick();
      if (c.t('pay') < 1) takeMoney(counter.keeper, c.t('pay'));
      else if (walk !== null) {
        const there = c.t('cut') < 1 ? part(c.ms, c.from('cape'), c.at('cape', 0.92)) : 1 - part(c.ms, c.at('show', 0.28), c.total - BACK_MS);
        counter.keeper?.act({ ...SERVING, ...walk(there), ...(there < 1 ? {} : snipping(c)) });
      } else if (c.t('cut') < 1) counter.keeper?.act({ ...SERVING, ...snipping(c) });
      work.tick();
    },
    cues: [...cash.cues, ...work.cues],
  };
}

/** A haircut in the barber's chair; `walk` brings the barber round to it and back, as a share of the way there. */
export function chairAct(stage: Stage, c: Clock, place: Place, keeper: Npc | null, buy: Purchase, walk: (there: number) => Partial<ActorPose>, seatDepth: number): Act {
  const work = barbering(stage, c, buy, () => seatDepth + 1);
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const cut = c.t('cut');
      const there = cut < 1 ? part(c.ms, c.from('sit'), c.at('cape', 0.9)) : 1 - part(c.ms, c.at('show', 0.3), c.total - BACK_MS);
      keeper?.act({ ...SERVING, ...walk(there), ...(there < 1 ? {} : snipping(c)) });
      work.tick();
    },
    cues: [{ at: c.at('sit', 0.2), run: () => { stage.sfx('creak'); } }, ...work.cues],
  };
}
