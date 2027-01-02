// Life at home, acted out: a nap under the quilt while the room goes dark, and cooking at the stove, from the first
// flame to the last bite.
import type { Furniture } from '@byzantine-council/shared/city';
import { VESSEL_COLORS } from '../city/interiorArt.js';
import type { Lifted } from '../city/roomPictures.js';
import { P, fan } from '../game/isoShapes.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import type { Act, Cue } from './act.js';
import { easeIn, easeOut, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import { levelPicture, turnPicture } from './foodPictures.js';
import { drawBowl, drawCup, drawFlame, drawJam, drawKettle, drawKnife, drawLadle, drawLid, drawPan, drawPot, drawToast } from './goods.js';
import { oval, stroke, type Ink } from './ink.js';
import { poseOf, type Place } from './poses.js';
import { meal, type Food } from './shopActs.js';
import { thrown, type Cutout, type Served, type Spot3, type Stage } from './stage.js';

const S = ART_SCALE;
// How much of a tile an art unit across the screen is.
const ACROSS = S / 128;

/** A bed as a nap needs it: its place in the world, the quilt's colour, and the side of it that is slept on. */
export interface Bed {
  readonly f: Furniture;
  /** The bed's back corner in the world. */
  readonly corner: { readonly x: number; readonly y: number };
  readonly quilt: number;
  readonly depth: number;
}

// The quilt pulled up over someone lying along the left half of the bed, rising and falling as they breathe.
function drawQuilt(g: Ink, w: number, quilt: number, up: number, breath: number): void {
  g.clear();
  if (up <= 0.02) return;
  const x0 = 0.1;
  const x1 = w - 0.1;
  const foot = 1.92;
  const top = lerp(foot - 0.1, 1.06, up);
  const z = 21.6;
  const mid = 0.57;
  // How high the cover lies over the sleeper: highest along their middle, falling away to the mattress on both sides.
  const rise = (x: number, y: number): number => {
    const across = Math.max(0, 1 - Math.abs(x - mid) / 0.42);
    const along = Math.min(1, (foot + 0.05 - y) / 0.3) * (0.72 + 0.28 * Math.min(1, (y - 0.5) / 0.5));
    return z + (8.6 + breath * 1.8) * Math.sin((across * Math.PI) / 2) * Math.max(0, along);
  };
  const cols = 12;
  const rows = 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [xa, xb] = [x0 + ((x1 - x0) * c) / cols, x0 + ((x1 - x0) * (c + 1)) / cols];
      const [ya, yb] = [top + ((foot - top) * r) / rows, top + ((foot - top) * (r + 1)) / rows];
      const slope = rise(xb, (ya + yb) / 2) - rise(xa, (ya + yb) / 2);
      const check = (Math.floor(c / 3) + r) % 2 === 0 ? quilt : lit(quilt, 0.16);
      const base = r === 0 ? 0xfaf8f2 : check;
      fan(g, slope > 0.3 ? lit(base, 0.2) : slope < -0.3 ? shade(base, 0.22) : base, [P(xa, ya, rise(xa, ya)), P(xb, ya, rise(xb, ya)), P(xb, yb, rise(xb, yb)), P(xa, yb, rise(xa, yb))]);
    }
  }
  fan(g, shade(quilt, 0.12), [P(x0, foot, z), P(x1, foot, z), P(x1, foot, 10), P(x0, foot, 10)]);
}

/** A nap: onto the bed, under the quilt, the room dark for a while, and up again with a stretch. */
export function napAct(stage: Stage, c: Clock, place: Place, bed: Bed, heal: () => void): Act {
  const quilt = stage.prop();
  const night = stage.veil(0x0e1236);
  const dawn = stage.veil(0xffb66a);
  const moon = stage.glow(0x9fb8ff, true);
  const w = bed.f.w;
  let drawn = '';
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const climb = c.t('climb');
      const sleep = c.t('sleep');
      const wake = c.t('wake');
      const up = climb < 1 ? smooth(part(climb, 0.78, 1)) : 1 - easeOut(part(wake, 0, 0.3));
      const breath = Math.sin((c.ms / 1150) * Math.PI) * 0.5 + 0.5;
      const key = `${String(Math.round(up * 20))}|${String(Math.round(breath * 8))}`;
      if (key !== drawn) {
        drawn = key;
        drawQuilt(quilt.node, w, bed.quilt, up, breath);
      }
      quilt.put({ ...bed.corner, z: 0 }, bed.depth + 1).show(up > 0.02);
      const dark = smooth(part(climb, 0.7, 1)) * (1 - smooth(part(sleep, 0.86, 1)) * 0.5) * (1 - smooth(part(wake, 0, 0.35)));
      night.setAlpha(0.62 * dark);
      dawn.setAlpha(0.22 * hump(part(wake, 0, 0.9)));
      const head = stage.figure.root;
      moon.pin(head.x + 70 * S * 0.45, head.y - 62 * S, 1).look(0, 9, 0.16 * dark).show(dark > 0.02);
    },
    cues: [
      { at: c.at('climb', 0.05), run: () => { stage.sfx('cloth'); } },
      { at: c.at('climb', 0.88), run: () => {
        stage.sfx('creak');
        stage.bits({ x: bed.corner.x + 0.6, y: bed.corner.y + 0.5, z: 26 }, 0xfdfaf2, 6, 'fx-leaf', 0.25);
      } },
      ...[0.06, 0.38, 0.7].map((at, i) => ({ at: c.at('sleep', at), run: () => {
        stage.sfx('snooze');
        stage.rise({ text: 'z', color: '#cfe0ff', size: 20 + i * 5 }, { x: bed.corner.x + 0.75, y: bed.corner.y + 0.35, z: 34 }, 1, 34);
      } })),
      ...[0.22, 0.54].map((at) => ({ at: c.at('sleep', at), run: () => {
        stage.motes({ x: bed.corner.x + 0.6, y: bed.corner.y + 0.9, z: 26 }, 0x9ff0c0, 7, 0.4);
      } })),
      { at: c.at('wake', 0.12), must: true, run: () => {
        heal();
        stage.sfx('morning');
      } },
      { at: c.at('wake', 0.5), run: () => { stage.sparkle(stage.head, 0xffd890, 12, 0.7); } },
    ],
  };
}

/** The stove a dish is made on. */
export interface Stove {
  /** The ring that what the dish is made in stands on, before and after as well. */
  readonly ring: Spot3;
  /** The worktop the dish is served on. */
  readonly side: Spot3;
  /** Where the pot's lid is laid meanwhile. */
  readonly rest: Spot3;
  readonly depth: number;
  /** The room's own picture of what is taken up, or null to have it drawn. */
  lifted(what: Lifted): Cutout | null;
}

// How large the drawn vessels are made to stand in for those of the furniture, and how high the pot's rim is.
const DRAWN = Object.freeze({ kettle: 1, pan: 0.72, pot: 0.78 });
const RIM = 9.6;
const BROTH = 0xe8a04a;
const TEA = 0xc9803a;
const TEACUP = 0xbfe0d6;
const LID_SHADE = 0x0c0a10;

// How far a ring's light reaches, and how strong it is: kept to the glass, for on a vessel beside it orange light turns enamel grey.
const FIRELIGHT = { size: 1.3, alpha: 0.24 } as const;

// The ring of the hob under a vessel, glowing through the glass, with the light it throws.
function burner(stage: Stage, stove: Stove): (on: number, ms: number) => void {
  const ring = stage.food('hob').serve('glow', (g) => {
    g.clear();
    oval(g, 0xd8401a, 0, 0, 8.4, 4.2, 0.85);
  });
  const light = stage.glow(0xffa860);
  return (on, ms) => {
    ring.show(on > 0.02).put(stove.ring, stove.depth + 1).look(0, 1, on * (0.94 + Math.sin(ms / 420) * 0.06));
    light.show(on > 0.02).put({ ...stove.ring, z: stove.ring.z + 4 }, stove.depth + 0.9).look(0, FIRELIGHT.size + Math.sin(ms / 420) * 0.04, FIRELIGHT.alpha * on);
  };
}

// A thin stream of something poured, from a spout to where it lands.
function drawStream(g: Ink, from: { x: number; y: number }, to: { x: number; y: number }, color: number, t: number): void {
  g.clear();
  if (t <= 0 || t >= 1) return;
  const a = Math.max(0, (t - 0.82) / 0.18);
  const b = Math.min(1, t / 0.16);
  const at = (k: number): readonly [number, number] => [(from.x + (to.x - from.x) * k ** 0.6) / S, (from.y + (to.y - from.y) * k) / S];
  const pts = [0, 0.25, 0.5, 0.75, 1].map((k) => at(a + (b - a) * k));
  stroke(g, shade(color, 0.25), 1.3, pts, 0.8);
  stroke(g, color, 0.8, pts, 0.9);
  stroke(g, mix(color, 0xffffff, 0.65), 0.25, pts, 0.75);
  if (b >= 1) oval(g, mix(color, 0xffffff, 0.35), to.x / S, to.y / S, 1.9, 0.75, 0.55);
}

// Where a point of something held lies now that it has been turned, both from the point it is held by.
const turnedPoint = (at: { readonly x: number; readonly y: number }, by: number): { x: number; y: number } => ({ x: at.x * Math.cos(by) - at.y * Math.sin(by), y: at.x * Math.sin(by) + at.y * Math.cos(by) });

// A place this many art units to the right on the screen, over the same height.
const beside = (at: Spot3, across: number): Spot3 => ({ ...at, x: at.x + across * ACROSS, y: at.y - across * ACROSS });

// Puts something down out of the guardian's hand, `k` of the way there: over their robe first, then where it is put.
function setDown(stage: Stage, prop: Served, to: Spot3, k: number, depth: number): void {
  prop.put(thrown(stage.hand(), to, smooth(k), k < 1 ? 7 : 0), k < 0.5 ? stage.depth + 1 : depth).look(0).rest(part(k, 0.8, 1)).show(k > 0);
}

const BOWL = 0x5fb3a8;

// What each dish looks like in the hands of whoever made it, from the first bite or sip to the last.
const CUP_OF_TEA: Food = { sheet: 'tea', picture: (e) => levelPicture(1 - e / 3), draw: (g, e) => { drawCup(g, TEA, 1 - e / 3, TEACUP); }, both: false, drink: true, crumbs: TEA, steams: true, hold: { x: -2, y: 4 } };
const SLICE_OF_TOAST: Food = { sheet: 'toast', picture: (e) => `held-${String(Math.floor(e + 0.4))}`, draw: (g, e) => { drawSlice(g, 1, 1, Math.floor(e + 0.4), 1); }, both: false, drink: false, crumbs: 0xc98a3e, steams: false, hold: { x: 0, y: -1 } };
const BOWL_OF_SOUP: Food = { sheet: 'soup', picture: (e) => levelPicture(1 - e / 3), draw: (g, e) => { drawBowl(g, BROTH, 1 - e / 3, BOWL, true); }, both: true, drink: true, crumbs: BROTH, steams: true, hold: { x: 0, y: 5 } };

// How flat a slice lying down is drawn, and how high the middle of a drawn one is, standing up.
const FLAT = 0.34;
const MIDDLE = 6.6;

// A drawn slice about its own middle, `up` from 0 lying flat to 1 standing.
function drawSlice(g: Ink, done: number, jam: number, bites: number, up: number): void {
  const high = lerp(FLAT, 1, up);
  drawToast(g, done, jam, bites);
  g.setScale(1, high).setPosition(0, MIDDLE * high * S);
}

// The tip of the kettle's spout from its foot, how far beside the cup it is held to pour, and how high.
const SPOUT = { x: -10.9, y: -8.7 } as const;
const KETTLE_ASIDE = 15;
const KETTLE_UP = 16;

/** A pot of tea: the kettle boils, the pot is swirled, a cup is poured and drunk. */
export function teaAct(stage: Stage, c: Clock, place: Place, stove: Stove, made: () => void): Act {
  const fire = burner(stage, stove);
  const kettle = stage.lifted(stove.lifted('kettle'), stove.ring, stove.depth + 3, (g) => { drawKettle(g, VESSEL_COLORS.kettle); }, DRAWN.kettle);
  const stream = stage.prop(undefined, true);
  const cup = stage.food('tea', 'shade');
  const eat = meal(stage, c, CUP_OF_TEA, 'sip', 0.16);
  let filled = -1;
  let puff = 0;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const boil = c.t('boil');
      const swirl = c.t('swirl');
      const pour = c.t('pour');
      const sip = c.t('sip');
      fire(part(boil, 0.18, 0.3) * (1 - part(swirl, 0.02, 0.16)), c.ms);
      const shake = Math.max(0, part(boil, 0.6, 1)) * (1 - part(swirl, 0, 0.1));
      const lift = smooth(part(swirl, 0.02, 0.22)) * (1 - smooth(part(pour, 0.86, 1)));
      const a = swirl * Math.PI * 4;
      const tip = hump(part(pour, 0.04, 0.9));
      const at = thrown(stove.ring, beside({ ...stove.side, z: stove.side.z + KETTLE_UP }, KETTLE_ASIDE), smooth(part(pour, 0, 0.22)) * (1 - smooth(part(pour, 0.84, 1))), 0);
      kettle.put({ ...at, z: at.z + lift * 5 }, stove.depth + 3).look(Math.sin(c.ms / 26) * 0.035 * shake + Math.sin(a) * 0.12 * lift * (pour > 0 ? 0 : 1) - 0.62 * Math.min(1, tip * 1.4));
      const level = Math.round(part(pour, 0.22, 0.8) * 10) / 10;
      if (level !== filled && sip <= 0) {
        filled = level;
        cup.serve(levelPicture(level), (g) => { drawCup(g, TEA, level, TEACUP); });
      }
      const k = kettle.node;
      const bowl = stove.side;
      setDown(stage, cup, bowl, part(swirl, 0.5, 0.75), stove.depth + 2);
      const c0 = cup.node;
      const spout = turnedPoint(SPOUT, k.rotation);
      drawStream(stream.node, { x: k.x + spout.x * S, y: k.y + spout.y * S }, { x: c0.x, y: c0.y - (2.5 + 4 * level) * S }, TEA, part(pour, 0.2, 0.84));
      stream.node.setDepth(1).setVisible(true);
      if (c.ms > puff && boil > 0.4 && pour < 0.9) {
        puff = c.ms + (boil > 0.75 && swirl <= 0 ? 60 : 130);
        stage.steam(stage.place({ x: k.x - (boil > 0.75 ? 11 : 0) * S, y: k.y - 13 * S }), 1);
      }
      if (sip <= 0) return;
      if (sip < 0.16) {
        const hand = stage.figure.hand('near');
        cup.put(thrown(stove.side, stage.place({ x: hand.x - 2 * S, y: hand.y + 4 * S }), smooth(sip / 0.16), 10), stage.depth + 1).look(0).rest(1 - sip * 40);
      } else eat.tick(cup);
    },
    cues: [
      { at: c.at('boil', 0.08), run: () => { stage.sfx('clink'); } },
      { at: c.at('boil', 0.2), run: () => { stage.sfx('beep'); } },
      { at: c.at('boil', 0.5), run: () => { stage.sfx('bubble'); } },
      { at: c.at('boil', 0.74), run: () => { stage.sfx('whistle'); } },
      { at: c.at('swirl', 0.55), run: () => { stage.sfx('clink'); } },
      { at: c.at('pour', 0.2), run: () => { stage.sfx('pour'); } },
      { at: c.at('sip', 0.2), must: true, run: made },
      ...eat.cues,
    ],
  };
}

// How often a slice turns over in the air, how high it lies in the pan, how many steps the jam is spread in, and how long the knife's blade is.
const TURNS = 1.5;
const IN_PAN = 3;
const JAM_STEPS = 5;
const BLADE = 9;

/** Toast and jam: the bread fries, flips high in the air, and is spread with jam. */
export function toastAct(stage: Stage, c: Clock, place: Place, stove: Stove, made: () => void): Act {
  const fire = burner(stage, stove);
  const pan = stage.lifted(stove.lifted('pan'), stove.ring, stove.depth + 2, (g) => { drawPan(g); }, DRAWN.pan);
  const bread = stage.food('toast', 'shade');
  const jam = stage.food('toast', 'jar-shade').serve('jar', drawJam);
  const knife = stage.food('toast');
  const eat = meal(stage, c, SLICE_OF_TOAST, 'bite', 0.16);
  let spit = 0;
  return {
    pose: () => poseOf(c, place),
    tick: () => {
      const fry = c.t('fry');
      const flip = c.t('flip');
      const spread = c.t('spread');
      const bite = c.t('bite');
      fire(part(fry, 0.05, 0.2) * (1 - part(flip, 0.94, 1)), c.ms);
      const toss = track(flip, [[0, 0], [0.14, -2], [0.26, 5], [0.5, 1], [0.84, 0], [0.9, -1.4], [1, 0]]);
      pan.put({ ...stove.ring, z: stove.ring.z + toss }, stove.depth + 2).look(-0.05 * toss);
      if (bite > 0.16) {
        eat.tick(bread);
        jam.show(false);
        knife.show(false);
        return;
      }
      const done = Math.round((0.5 * fry + 0.5 * flip) * 8) / 8;
      const jammy = Math.round(part(spread, 0.3, 0.84) * JAM_STEPS) / JAM_STEPS;
      const air = part(flip, 0.24, 0.84);
      const flying = air > 0 && air < 1;
      const inPan = { ...stove.ring, z: stove.ring.z + IN_PAN + toss };
      const laid = part(fry, 0.05, 0.18);
      const up = spread > 0 ? smooth(part(spread, 0.02, 0.24)) : 0;
      const at = thrown(inPan, { ...stove.side, z: stove.side.z + 1 }, up, 9);
      // One and a half turns in the air bring the side that fried up; the crumb is still pale on the other.
      const picture = spread > 0 ? (bite > 0.08 ? 'held-0' : `spread-${String(Math.round(jammy * JAM_STEPS))}`) : turnPicture(TURNS * air);
      bread.serve(picture, (g) => { drawSlice(g, done, jammy, 0, bite > 0.08 ? 1 : flying ? Math.abs(Math.cos(TURNS * air * Math.PI * 2)) * 0.5 : 0); });
      if (laid < 1) bread.put(thrown(stage.hand(), inPan, smooth(laid), 9), laid < 0.5 ? stage.depth + 1 : stove.depth + 4);
      else bread.put({ ...at, z: at.z + hump(air) * 34 }, stove.depth + 4);
      bread.look(0).rest(part(up, 0.8, 1) * (1 - part(bite, 0, 0.03))).show(laid > 0);
      // The jar and the knife come out of the guardian's hand, and go back into it.
      const away = 1 - smooth(part(spread, 0.86, 1));
      setDown(stage, jam, { x: stove.side.x + 0.24, y: stove.side.y - 0.1, z: stove.side.z }, part(spread, 0, 0.16) * away, stove.depth + 2);
      const b = bread.node;
      const a = spread * Math.PI * 6;
      const held = stage.figure.hand('near');
      const reach = smooth(part(spread, 0.18, 0.3)) * away;
      const lean = -0.5 + Math.sin(a) * 0.16;
      // Its point, a blade's length from the handle, goes to and fro over the bread.
      const tip = { x: b.x + (Math.cos(a) * 3 + Math.cos(lean) * BLADE) * S, y: b.y + (Math.sin(a) * 1.2 + Math.sin(lean) * BLADE - 1) * S };
      knife.serve(jammy > 0 ? 'knife-jam' : 'knife', drawKnife);
      knife.pin(lerp(held.x, tip.x, reach), lerp(held.y, tip.y, reach), reach < 0.5 ? stage.depth + 1 : stove.depth + 5).look(lean).show(reach > 0);
      if (c.ms > spit && fry > 0.25 && flip < 0.95 && air <= 0) {
        spit = c.ms + 150;
        stage.spit({ ...stove.ring, z: stove.ring.z + 4 }, 0xffe0a0, 2);
        stage.steam({ ...stove.ring, z: stove.ring.z + 8 }, 1);
      }
      if (bite > 0) {
        const hand = stage.figure.hand('near');
        bread.put(thrown({ ...stove.side, z: stove.side.z + 1 }, stage.place({ x: hand.x, y: hand.y + SLICE_OF_TOAST.hold.y * S }), smooth(bite / 0.16), 10), stage.depth + 1);
      }
    },
    cues: [
      { at: c.at('fry', 0.04), run: () => { stage.sfx('beep'); } },
      { at: c.at('fry', 0.18), run: () => { stage.sfx('sizzle'); } },
      { at: c.at('fry', 0.7), run: () => { stage.sfx('sizzle'); } },
      { at: c.at('flip', 0.22), run: () => { stage.sfx('whiff'); } },
      { at: c.at('flip', 0.85), run: () => {
        stage.sfx('sizzle');
        stage.spit({ ...stove.ring, z: stove.ring.z + 4 }, 0xffc860, 9);
      } },
      ...[0.34, 0.52, 0.7].map((at) => ({ at: c.at('spread', at), run: () => { stage.sfx('brush'); } })),
      { at: c.at('bite', 0.2), must: true, run: made },
      ...eat.cues,
    ],
  };
}

const GREENS = [0x6ab04a, 0xff9a5a, 0xf2e6c0, 0x8ac85a, 0xe0574b] as const;
const BUBBLES = 6;
// How far the ladle's cup hangs under the hand, where its lip is, and how far beside the bowl it is held to pour.
const LADLE = 12;
const LIP = { x: 3.6, y: 10.2 } as const;
const LADLE_ASIDE = 7;

/** Noodle soup: vegetables into the pot, a long stir, and a ladle into a bowl. */
export function soupAct(stage: Stage, c: Clock, place: Place, stove: Stove, made: () => void): Act {
  const fire = burner(stage, stove);
  const pot = stage.lifted(stove.lifted('pot'), stove.ring, stove.depth + 2, (g) => { drawPot(g, VESSEL_COLORS.pot, BROTH); }, DRAWN.pot);
  const ladle = stage.food('soup');
  const bowl = stage.food('soup', 'shade');
  const stream = stage.prop(undefined, true);
  const roots = GREENS.map((col, i) => stage.food('soup').serve(`root-${String(i)}`, (g) => {
    g.clear();
    oval(g, shade(col, 0.2), 0.3, 0.3, 4, 3.4);
    oval(g, col, 0, 0, 3.8, 3.2);
  }));
  const bubbles = Array.from({ length: BUBBLES }, () => stage.food('soup').serve('bubble', (g) => {
    g.clear();
    oval(g, mix(BROTH, 0xfff4dc, 0.5), 0, 0, 4, 2.4, 0.9);
  }));
  const lidShade = stage.prop((g) => { oval(g, LID_SHADE, 0, 0.8, 16, 7.6, 0.5); });
  const lid = stage.lifted(stove.lifted('lid'), stove.ring, stove.depth + 4, (g) => { drawLid(g, VESSEL_COLORS.pot, RIM / DRAWN.pot); }, DRAWN.pot);
  const eat = meal(stage, c, BOWL_OF_SOUP, 'slurp', 0.16);
  let level = -1;
  let puff = 0;
  const drops = [0.16, 0.32, 0.48, 0.62, 0.76] as const;
  return {
    pose: () => poseOf(c, place, { bulky: true }),
    tick: () => {
      const simmer = c.t('simmer');
      const stir = c.t('stir');
      const ladling = c.t('ladle');
      const slurp = c.t('slurp');
      fire(part(simmer, 0.02, 0.14) * (1 - part(ladling, 0.7, 0.9)), c.ms);
      const rim = { ...stove.ring, z: stove.ring.z + RIM };
      pot.put(stove.ring, stove.depth + 2).look(Math.sin(c.ms / 40) * 0.008 * simmer * (1 - part(slurp, 0, 0.1)));
      const off = smooth(part(simmer, 0, 0.09)) * (1 - smooth(part(slurp, 0.22, 0.38)));
      lid.put(thrown(stove.ring, { ...stove.rest, z: stove.rest.z - RIM }, off, 12), stove.depth + 4).look(0.16 * hump(off));
      lidShade.put(stove.rest, stove.depth + 1).look(0, 1, part(off, 0.7, 1)).show(off > 0.7);
      roots.forEach((root, i) => {
        const k = part(simmer, (drops[i] ?? 0) - 0.12, drops[i] ?? 0);
        root.show(k > 0 && k < 1);
        if (k > 0 && k < 1) root.put(thrown(stage.hand(), rim, k, 14), stove.depth + 5).look(k * 6 + i);
      });
      bubbles.forEach((bubble, i) => {
        const t = (c.ms / 620 + i * 0.37) % 1;
        const across = Math.cos(i * 2.3) * 4;
        bubble.put(beside({ ...rim, z: rim.z - 1 - Math.sin(i * 1.7) * 1.4 }, across), stove.depth + 3).look(0, 0.2 + 0.8 * hump(t), 1 - t ** 6).show(off > 0.4);
      });
      const a = stir * Math.PI * 6;
      const over = part(ladling, 0.42, 0.72);
      const side = beside({ ...stove.side, z: stove.side.z + 21 }, LADLE_ASIDE);
      const dip = track(ladling, [[0, -4], [0.2, -4.6], [0.42, 7]]);
      const working = ladling > 0 ? thrown({ ...rim, z: rim.z + LADLE + dip }, side, smooth(over), 6) : { ...rim, x: rim.x + Math.cos(a) * 0.05, y: rim.y + Math.sin(a) * 0.04, z: rim.z + LADLE - 4 };
      // The ladle, too, is the guardian's: out of the hand to stir with, and back when the bowl is full.
      const inHand = 1 - smooth(part(stir, 0, 0.1)) + smooth(part(ladling, 0.88, 1));
      const tool = thrown(working, stage.hand(), inHand, 0);
      const full = ladling > 0.24 && ladling < 0.8;
      // Its cup is under the broth for as long as it stirs.
      const under = inHand < 0.1 && ladling < 0.24;
      const lean = 0.7 * hump(part(ladling, 0.7, 0.96));
      ladle.serve(full ? 'ladle-full' : under ? 'ladle-in' : 'ladle', (g) => { drawLadle(g, full); });
      ladle.put(tool, inHand > 0.5 ? stage.depth + 1 : stove.depth + 5).look(Math.sin(a) * 0.2 * (ladling > 0 ? 0 : 1) + lean).show(stir > 0 && ladling < 1);
      const lip = turnedPoint(LIP, lean);
      const from = { x: ladle.node.x + lip.x * S, y: ladle.node.y + lip.y * S };
      drawStream(stream.node, from, { x: from.x + S, y: bowl.node.y - 4 * S }, BROTH, part(ladling, 0.74, 0.9));
      stream.node.setVisible(true);
      const now = Math.round(part(ladling, 0.74, 0.92) * 8) / 8;
      if (now !== level && slurp <= 0) {
        level = now;
        bowl.serve(levelPicture(now), (g) => { drawBowl(g, BROTH, now, BOWL, now > 0.4); });
      }
      setDown(stage, bowl, stove.side, part(stir, 0.7, 0.95), stove.depth + 3);
      if (c.ms > puff && simmer > 0.2 && slurp < 0.3) {
        puff = c.ms + 170;
        stage.steam({ ...rim, z: rim.z + 4 }, 1);
      }
      if (slurp <= 0) return;
      if (slurp < 0.16) {
        const near = stage.figure.hand('near');
        bowl.put(thrown(stove.side, stage.place({ x: near.x, y: near.y + 5 * S }), smooth(slurp / 0.16), 10), stage.depth + 1).look(0).rest(1 - slurp * 40);
      } else eat.tick(bowl);
    },
    cues: [
      { at: c.at('simmer', 0.03), run: () => { stage.sfx('beep'); } },
      ...drops.map((at): Cue => ({ at: c.at('simmer', at), run: () => {
        stage.sfx('pop');
        stage.spit({ ...stove.ring, z: stove.ring.z + 12 }, BROTH, 5);
      } })),
      { at: c.at('simmer', 0.86), run: () => { stage.sfx('bubble'); } },
      ...[0.1, 0.5, 0.86].map((at) => ({ at: c.at('stir', at), run: () => { stage.sfx('bubble'); } })),
      { at: c.at('stir', 0.74), run: () => { stage.sfx('clink'); } },
      { at: c.at('ladle', 0.7), run: () => { stage.sfx('pour'); } },
      { at: c.at('slurp', 0.2), must: true, run: made },
      ...eat.cues,
    ],
  };
}

/** A flame that stays burning on the spot it was lit, leaning and flickering on its own. */
export function burning(g: Ink, ms: number, seed: number, size: number): void {
  drawFlame(g, size * (1 + Math.sin(ms / 90 + seed) * 0.07), Math.sin(ms / 130 + seed * 2) * 0.7 * easeIn(1));
}
