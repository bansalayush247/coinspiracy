// How a guardian holds themselves through every deed, as plain numbers over time, so it can be tested apart from the
// drawing. Each pose starts and ends where they really stand, whatever happens in between.
import type { ScriptId } from '@byzantine-council/shared/city';
import type { FaceFrame } from '../game/guardianArt.js';
import { clamp01, easeBack, easeIn, easeOut, hump, lerp, part, smooth, track, type Clock } from './clock.js';
import { AT_REST, type ActorPose, type HandAim } from './pose.js';

/** Which way someone looks: toward the right or left of the screen, and at the viewer or away. */
export interface Turn {
  readonly facing: 1 | -1;
  readonly back: boolean;
}

/** Where a deed is played from: the way to what it is done at, and where that is. */
export interface Place {
  /** Looking at what the deed is done at. */
  readonly toward: Turn;
  /** Tiles from the guardian to the seat, bed or cushion they get onto; nowhere for a deed done standing. */
  readonly seat: { readonly dx: number; readonly dy: number; readonly lift: number };
}

/** The turn of the body, in radians, that lies someone along a bed with their head at the back wall. */
export const LYING = (63.4 * Math.PI) / 180;

const face = (mood: FaceFrame['face'], shut = false, mouth = false): FaceFrame => ({ face: mood, blink: shut, talk: mouth });
const out = (turn: Turn): Turn => ({ facing: turn.facing, back: false });
const stand = (turn: Turn, more: Partial<ActorPose> = {}): ActorPose => ({ ...AT_REST, facing: turn.facing, back: turn.back, ...more });
const aim = (x: number, y: number, more: Partial<HandAim> = {}): HandAim => ({ x, y, ...more });

// Turning on the spot: narrow for a moment in the middle, where the view changes.
function turning(t: number, from: Turn, to: Turn): Pick<ActorPose, 'facing' | 'back' | 'sx'> {
  const view = t < 0.5 ? from : to;
  return { facing: view.facing, back: view.back, sx: from.back === to.back && from.facing === to.facing ? 1 : 1 - 0.38 * hump(t) };
}

// A twirl: all the way round once, seen from every side, ending the way it began.
function twirl(t: number, turn: Turn): Pick<ActorPose, 'facing' | 'back' | 'sx'> {
  const f = turn.facing;
  const views: readonly Turn[] = [turn, { facing: f, back: true }, { facing: f === 1 ? -1 : 1, back: true }, { facing: f === 1 ? -1 : 1, back: false }, turn];
  const at = clamp01(t) * 4;
  const i = Math.min(3, Math.floor(at));
  return turning(at - i, views[i] ?? turn, views[i + 1] ?? turn);
}

// Holding something at the chest and lifting it to the mouth: `up` is 0 at the chest and 1 at the lips.
const toMouth = (up: number): HandAim => aim(lerp(8, 3.4, up), lerp(-22, -35, up), { sign: 'hold', layer: 'over' });
const steadying = (up: number): HandAim => aim(lerp(-5, -2.6, up), lerp(-20, -33, up), { sign: 'hold', layer: 'over' });

/** How near the lips a bite or a sip is at a share `t` of the way through eating, and whether the mouth is open for it. */
export function mouthful(t: number): { readonly up: number; readonly open: boolean; readonly eaten: number } {
  const up = track(t, [[0, 0], [0.12, 1], [0.25, 1], [0.34, 0.25], [0.42, 1], [0.54, 1], [0.63, 0.25], [0.7, 1], [0.82, 1], [0.92, 0]]);
  return { up, open: up > 0.85, eaten: track(t, [[0.12, 0], [0.25, 1], [0.42, 1], [0.54, 2], [0.7, 2], [0.82, 3]]) };
}

function eating(t: number, turn: Turn, both: boolean): ActorPose {
  const { up, open, eaten } = mouthful(t);
  const chew = open ? 0 : Math.sin(t * 90) * 0.012 * Math.min(1, eaten);
  return stand(out(turn), {
    near: toMouth(up),
    far: both ? steadying(up) : null,
    sy: 1 - chew,
    sx: 1 + chew,
    rot: -turn.facing * 0.06 * up,
    face: open ? face('happy', true, true) : face(eaten > 0.5 ? 'happy' : 'calm'),
  });
}

function paying(c: Clock, turn: Turn): ActorPose {
  const t = c.t('pay');
  const reach = track(t, [[0, 0], [0.22, 1], [0.72, 1], [1, 0]]);
  return stand(turn, { bow: 0.16 * reach, near: reach < 0.04 ? null : aim(lerp(10, 20, reach), lerp(-18, -33, reach), { sign: t < 0.6 ? 'hold' : 'open' }) });
}

// Waiting to be served, shifting from foot to foot.
function waiting(t: number, turn: Turn): ActorPose {
  return stand(turn, { rot: Math.sin(t * Math.PI * 3) * 0.02, sy: 1 + Math.sin(t * Math.PI * 4) * 0.008 });
}

// Reaching over the counter for what was bought and turning round with it.
function taking(t: number, turn: Turn, both: boolean): ActorPose {
  if (t < 0.45) {
    const k = smooth(t / 0.45);
    return stand(turn, { bow: 0.14 * k, near: aim(lerp(10, 20, k), lerp(-18, -33, k), { sign: 'open' }) });
  }
  const k = part(t, 0.45, 1);
  const view = turning(k, turn, out(turn));
  const held = view.back ? aim(14, -27, { sign: 'hold' }) : toMouth(0);
  return stand(view, { sx: view.sx, near: held, far: both && !view.back ? steadying(0) : null, face: face('calm') });
}

// Showing off: a hop and a twirl with both arms up.
function showing(t: number, turn: Turn): ActorPose {
  const spin = twirl(part(t, 0.08, 0.5), out(turn));
  const up = track(t, [[0, 0], [0.18, 1], [0.8, 1], [1, 0]]);
  const hop = hump(part(t, 0.06, 0.4)) * 9 + hump(part(t, 0.5, 0.72)) * 4;
  const arm = (side: 1 | -1): HandAim | null => (up < 0.05 ? null : aim(side * lerp(13, 22, up), lerp(-14, -50, up), { sign: 'open', wobble: Math.sin(t * 40) * 0.18 * up }));
  return stand(spin, { sx: spin.sx, lift: hop, near: arm(1), far: arm(-1), face: spin.back ? null : face('happy') });
}

// Being handed something to put on: turning to the viewer and looking up for it, then a squash as it lands.
function donning(t: number, turn: Turn, spins: boolean): ActorPose {
  const land = hump(part(t, 0.74, 0.94)) * 0.14;
  const ready = track(t, [[0.1, 0], [0.35, 1], [0.72, 1], [0.95, 0]]);
  const view = t < 0.3 ? turning(part(t, 0, 0.3), turn, out(turn)) : spins ? twirl(part(t, 0.3, 0.78), out(turn)) : { ...out(turn), sx: 1 };
  const arm = (side: 1 | -1): HandAim | null => (ready < 0.05 || t < 0.15 ? null : aim(side * lerp(13, 19, ready), lerp(-13, -20, ready), { sign: 'open' }));
  return stand(view, { sx: view.sx * (1 + land), sy: 1 - land, near: arm(1), far: arm(-1), face: view.back ? null : face(t < 0.74 ? 'surprised' : 'happy') });
}

// Sitting still for the barber, flinching a little at the scissors.
function trimmed(c: Clock, at: Partial<ActorPose>, turn: Turn): ActorPose {
  const t = c.t('cut');
  const nod = Math.sin(t * Math.PI * 7) * 0.025;
  return stand(turn, { ...at, rot: nod, face: face(t > 0.94 ? 'surprised' : 'calm', Math.sin(t * Math.PI * 6) > 0.2) });
}

// Off the floor and onto a seat, `t` from 0 (standing) to 1 (seated).
function sitting(t: number, place: Place): Partial<ActorPose> {
  const k = smooth(t);
  return { dx: place.seat.dx * k, dy: place.seat.dy * k, lift: place.seat.lift * easeOut(t) + hump(t) * 9, sit: smooth(part(t, 0.45, 1)), over: t > 0.4 ? 1 : 0 };
}

function chair(c: Clock, place: Place): ActorPose {
  const turn: Turn = { facing: -1, back: false };
  const sit = c.t('sit');
  if (sit < 1) {
    const view = turning(part(sit, 0, 0.5), place.toward, turn);
    return stand(view, { ...sitting(sit, place), sx: view.sx, face: view.back ? null : face('calm') });
  }
  const seated = sitting(1, place);
  if (c.t('cut') < 1) return trimmed(c, seated, turn);
  const rise = c.t('rise');
  if (rise > 0) return stand(turn, { ...sitting(1 - rise, place), face: face('happy') });
  const t = c.t('show');
  const touch = track(t, [[0.1, 0], [0.3, 1], [0.75, 1], [0.95, 0]]);
  return stand(turn, { ...seated, rot: Math.sin(t * Math.PI * 4) * 0.05 * touch, near: touch < 0.05 ? null : aim(lerp(12, 8, touch), lerp(-8, -38, touch), { sign: 'open', layer: 'over', wobble: Math.sin(t * 30) * 0.2 }), face: face('happy') });
}

function nap(c: Clock, place: Place): ActorPose {
  const turn: Turn = { facing: 1, back: false };
  const { dx, dy, lift } = place.seat;
  const climb = c.t('climb');
  if (climb < 1) {
    const hop = part(climb, 0, 0.5);
    const view = turning(part(climb, 0, 0.3), place.toward, turn);
    const fall = easeIn(part(climb, 0.5, 0.88));
    const bounce = hump(part(climb, 0.86, 1)) * 2;
    return stand(view, { sx: view.sx, dx: dx * smooth(hop), dy: dy * smooth(hop), lift: lift * easeOut(hop) + hump(hop) * 14 + bounce, rot: LYING * fall, over: hop > 0.4 ? 1 : 0, face: view.back ? null : face(climb > 0.6 ? 'happy' : 'calm', climb > 0.8) });
  }
  const wake = c.t('wake');
  if (wake <= 0) return stand(turn, { dx, dy, lift, rot: LYING, over: 1, face: face('calm', true) });
  const rise = c.t('rise');
  const up = easeBack(part(wake, 0.05, 0.4));
  const stretch = track(wake, [[0.35, 0], [0.6, 1], [0.85, 1], [1, 0]]);
  const arm = (side: 1 | -1): HandAim | null => (stretch < 0.05 ? null : aim(side * lerp(13, 20, stretch), lerp(-14, -52, stretch), { sign: 'open', wobble: Math.sin(wake * 24) * 0.12 }));
  const yawn = stretch > 0.4;
  const back = smooth(rise);
  return stand(turn, {
    dx: dx * (1 - back),
    dy: dy * (1 - back),
    lift: lift * (1 - easeIn(rise)) + hump(rise) * 10,
    rot: LYING * (1 - up),
    sy: 1 + 0.05 * stretch,
    near: arm(1),
    far: arm(-1),
    over: rise < 0.6 ? 1 : 0,
    face: face(yawn ? 'surprised' : 'happy', yawn, yawn),
  });
}

function patchUp(c: Clock, place: Place): ActorPose {
  const turn = out(place.toward);
  const pulse = c.t('pulse');
  if (pulse < 1) {
    const view = turning(part(pulse, 0, 0.25), place.toward, turn);
    const give = track(pulse, [[0.25, 0], [0.45, 1], [0.88, 1], [1, 0]]);
    return stand(view, { sx: view.sx, near: give < 0.05 || view.back ? null : aim(lerp(12, 20, give), lerp(-13, -25, give), { sign: 'open' }), face: view.back ? null : face(pulse < 0.7 ? 'worried' : 'calm') });
  }
  const wrap = c.t('wrap');
  if (wrap < 1) {
    const open = track(wrap, [[0, 0], [0.15, 1], [0.85, 1], [1, 0]]);
    const sway = Math.sin(wrap * Math.PI * 5) * 0.045 * open;
    const arm = (side: 1 | -1): HandAim | null => (open < 0.05 ? null : aim(side * lerp(13, 20, open), lerp(-13, -19, open), { sign: 'open' }));
    return stand(turn, { rot: sway, near: arm(1), far: arm(-1), face: face('curious', Math.sin(wrap * 20) > 0.94) });
  }
  return showing(c.t('show'), place.toward);
}

// At the stove with their back to the viewer: one hand works while the other steadies.
function atStove(turn: Turn, x: number, y: number, more: Partial<ActorPose> = {}): ActorPose {
  return stand(turn, { near: aim(x, y, { sign: 'hold' }), ...more });
}

function tea(c: Clock, turn: Turn): ActorPose {
  if (c.t('boil') < 1) {
    const t = c.t('boil');
    const reach = track(t, [[0, 0], [0.2, 1], [0.45, 1], [0.7, 0]]);
    return reach < 0.04 ? waiting(t, turn) : atStove(turn, lerp(12, 19, reach), lerp(-18, -35, reach), { bow: 0.1 * reach });
  }
  if (c.t('swirl') < 1) {
    const a = c.t('swirl') * Math.PI * 4;
    return atStove(turn, 19 + Math.cos(a) * 2, -36 + Math.sin(a) * 1.6, { rot: Math.sin(a) * 0.02 });
  }
  if (c.t('pour') < 1) {
    const t = c.t('pour');
    return atStove(turn, lerp(19, 15, hump(t)), lerp(-36, -42, hump(t)), { rot: turn.facing * 0.04 * hump(t) });
  }
  return supper(c.t('sip'), turn, false);
}

// The end of every dish: round to the viewer with it, and eaten.
function supper(t: number, turn: Turn, both: boolean): ActorPose {
  return t < 0.16 ? taking(0.45 + (t / 0.16) * 0.55, turn, both) : eating(part(t, 0.16, 1), turn, both);
}

function toast(c: Clock, turn: Turn): ActorPose {
  if (c.t('fry') < 1) return atStove(turn, 18 + Math.sin(c.t('fry') * Math.PI * 6) * 0.8, -32, { bow: 0.08 });
  if (c.t('flip') < 1) {
    const t = c.t('flip');
    const jerk = track(t, [[0, 0], [0.14, -1], [0.26, 1], [0.5, 0.2], [0.8, 0], [0.88, -0.6], [1, 0]]);
    return atStove(turn, 18, -32 - jerk * 6, { lift: Math.max(0, jerk) * 2, bow: 0.08 });
  }
  if (c.t('spread') < 1) {
    const a = c.t('spread') * Math.PI * 6;
    return atStove(turn, 17 + Math.cos(a) * 3, -32 + Math.sin(a) * 1.2, { bow: 0.14 });
  }
  return supper(c.t('bite'), turn, false);
}

function soup(c: Clock, turn: Turn): ActorPose {
  if (c.t('simmer') < 1) {
    const t = c.t('simmer');
    const drop = Math.abs(Math.sin(t * Math.PI * 3));
    return atStove(turn, 17, -36 - drop * 4, { bow: 0.06 });
  }
  if (c.t('stir') < 1) {
    const a = c.t('stir') * Math.PI * 6;
    return atStove(turn, 18 + Math.cos(a) * 3.4, -38 + Math.sin(a) * 1.8, { rot: Math.sin(a) * 0.03, bow: 0.1 });
  }
  if (c.t('ladle') < 1) {
    const t = c.t('ladle');
    return atStove(turn, track(t, [[0, 18], [0.4, 18], [0.75, 11], [1, 12]]), track(t, [[0, -38], [0.2, -33], [0.45, -44], [0.75, -38], [1, -30]]));
  }
  return supper(c.t('slurp'), turn, true);
}

/** Where the match is while three candles are lit: which one (0 to 2, fractions between two of them) and how close. */
export function lighting(t: number): { readonly which: number; readonly touch: number } {
  return { which: track(t, [[0, 0], [0.26, 0], [0.4, 1], [0.58, 1], [0.72, 2], [0.9, 2]]), touch: track(t, [[0, 0], [0.14, 1], [0.24, 1], [0.34, 0.2], [0.46, 1], [0.56, 1], [0.66, 0.2], [0.78, 1], [0.88, 1], [1, 0]]) };
}

function candle(c: Clock, turn: Turn): ActorPose {
  if (c.t('strike') < 1) {
    const t = c.t('strike');
    const lift = track(t, [[0, 0], [0.3, 1]]);
    const jab = hump(part(t, 0.42, 0.66));
    return stand(turn, { near: aim(lerp(11, 16, lift) + jab * 5, lerp(-14, -30, lift) + jab * 4, { sign: 'hold' }), face: turn.back ? null : face('calm') });
  }
  if (c.t('light') < 1) {
    const { which, touch } = lighting(c.t('light'));
    return stand(turn, { bow: 0.12 + 0.06 * touch, near: aim(14 + which * 3 + touch * 2, -33 + touch * 3, { sign: 'hold' }), face: turn.back ? null : face('calm') });
  }
  return bowing(c.t('bow'), turn);
}

// Head down, hands together, for a quiet moment.
function bowing(t: number, turn: Turn): ActorPose {
  const down = track(t, [[0, 0], [0.28, 1], [0.76, 1], [1, 0]]);
  const hands = (side: 1 | -1): HandAim | null => (down < 0.1 ? null : aim(side * 2.4, -21 - down * 2, { sign: 'open', layer: turn.back ? 'behind' : 'over' }));
  return stand(turn, { bow: 0.6 * down, near: hands(1), far: hands(-1), face: turn.back ? null : face('calm', down > 0.5) });
}

function diya(c: Clock, turn: Turn): ActorPose {
  if (c.t('pour') < 1) {
    const t = c.t('pour');
    const k = track(t, [[0, 0], [0.25, 1], [0.8, 1], [1, 0.6]]);
    return stand(turn, { bow: 0.34 * k, near: aim(lerp(11, 18, k), lerp(-14, -26, k), { sign: 'hold', wobble: 0.3 * k }), face: turn.back ? null : face('calm') });
  }
  if (c.t('light') < 1) {
    const t = c.t('light');
    const touch = track(t, [[0, 0.4], [0.4, 1], [0.7, 1], [1, 0]]);
    return stand(turn, { bow: 0.34 * touch + 0.1, near: aim(lerp(13, 19, touch), lerp(-28, -24, touch), { sign: 'hold' }), face: turn.back ? null : face('calm') });
  }
  return bowing(c.t('bow'), turn);
}

/** How deep a breath is at this moment: 0 let out, 1 held full. */
export function breath(c: Clock): number {
  if (c.t('in') < 1) return smooth(c.t('in'));
  return 1 - smooth(c.t('out'));
}

function breathe(c: Clock, place: Place): ActorPose {
  const turn = out(place.toward);
  const sit = c.t('sit');
  const rise = c.t('rise');
  if (sit < 1 || rise > 0) {
    const k = sit < 1 ? sit : 1 - rise;
    const view = sit < 1 ? turning(part(sit, 0, 0.5), place.toward, turn) : { ...turn, sx: 1 };
    return stand(view, { ...sitting(k, place), sx: view.sx, face: view.back ? null : face(rise > 0 ? 'happy' : 'calm') });
  }
  const b = breath(c);
  const knees = (side: 1 | -1): HandAim => aim(side * 15, -7 - b * 0.8, { sign: 'open', layer: 'over', wobble: side * 0.5 });
  return stand(turn, { ...sitting(1, place), sy: 1 + 0.05 * b, sx: 1 + 0.025 * b, near: knees(1), far: knees(-1), face: face('calm', true) });
}

function bell(c: Clock, turn: Turn): ActorPose {
  const pull = c.t('pull');
  const ring = c.t('ring');
  const grip = track(pull, [[0, 0], [0.45, 1]]) * (1 - part(ring, 0.16, 0.34));
  const down = hump(part(pull, 0.45, 1)) + 0.5 * hump(part(ring, 0.02, 0.2));
  return stand(turn, { bow: 0.12 * down, sy: 1 - 0.05 * down, near: grip < 0.05 ? null : aim(lerp(12, 17, grip), lerp(-16, -42, grip) + down * 11, { sign: 'hold' }), face: turn.back ? null : face(ring > 0.1 ? 'happy' : 'calm') });
}

function read(c: Clock, turn: Turn): ActorPose {
  const reach = c.t('reach');
  const shut = c.t('close');
  if (reach < 1) {
    const k = track(reach, [[0, 0], [0.4, 1], [0.6, 1], [1, 0.5]]);
    return stand(turn, { near: aim(lerp(11, 18, k), lerp(-16, -42, k), { sign: 'hold' }), sy: 1 + 0.02 * k, face: turn.back ? null : face('curious') });
  }
  if (shut > 0) {
    const k = track(shut, [[0, 0.5], [0.5, 1], [1, 0]]);
    const view = turning(part(shut, 0, 0.35), out(turn), turn);
    return stand(view, { sx: view.sx, near: shut > 0.94 ? null : aim(lerp(11, 18, k), lerp(-16, -42, k), { sign: 'hold' }), face: view.back ? null : face('happy') });
  }
  const view = turning(c.t('open'), turn, out(turn));
  const over = pageTurn(c.t('reading'));
  const near = aim(lerp(9, -6, hump(over)), -20 - hump(over) * 5, { sign: over > 0 && over < 1 ? 'open' : 'hold', layer: view.back ? 'behind' : 'over' });
  return stand(view, { sx: view.sx, bow: 0.1 * c.t('open'), near, far: aim(-9, -20, { sign: 'hold', layer: view.back ? 'behind' : 'over' }), face: view.back ? null : face('calm', Math.sin(c.t('reading') * 21) > 0.96) });
}

/** A page turning while reading goes round once: 0 before it starts, 1 once it lies flat. */
export const pageTurn = (t: number): number => part(t, 0.62, 0.78);

function notice(c: Clock, turn: Turn): ActorPose {
  const lean = smooth(c.t('lean')) * (1 - smooth(c.t('back')));
  const point = track(c.t('reading'), [[0.1, 0], [0.2, 1], [0.7, 1], [0.8, 0]]);
  const y = -36 + c.t('reading') * 8;
  return stand(turn, { bow: 0.16 * lean, near: point < 0.05 || c.t('back') > 0 ? null : aim(lerp(12, 18, point), lerp(-16, y, point), { sign: 'open' }), face: turn.back ? null : face('curious') });
}

function dress(c: Clock, turn: Turn): ActorPose {
  const open = c.t('open');
  const shut = c.t('shut');
  const pull = Math.max(hump(open), hump(shut));
  if (pull > 0.02) return stand(turn, { near: aim(lerp(11, 17, pull), lerp(-16, -32, pull), { sign: 'hold' }), bow: 0.06 * pull, face: turn.back ? null : face('calm') });
  const t = c.t('choosing');
  return stand(turn, { rot: Math.sin(t * Math.PI * 2) * 0.03, near: t > 0.4 && t < 0.8 ? aim(lerp(12, 18, hump(part(t, 0.4, 0.8))), -28 - hump(part(t, 0.4, 0.8)) * 8, { sign: 'open' }) : null, face: turn.back ? null : face('curious') });
}

function watch(c: Clock, turn: Turn): ActorPose {
  const raise = track(c.t('point'), [[0, 0], [0.5, 1], [0.8, 1], [1, 0]]);
  const t = c.t('watching');
  return stand(turn, { near: raise < 0.05 ? null : aim(lerp(12, 20, raise), lerp(-14, -30, raise), { sign: 'hold' }), rot: Math.sin(t * Math.PI * 2) * 0.015, sy: 1 + Math.sin(t * Math.PI * 4) * 0.008, face: turn.back ? null : face('happy') });
}

function play(c: Clock, turn: Turn): ActorPose {
  const coin = c.t('coin');
  if (coin < 1) {
    const k = track(coin, [[0, 0], [0.35, 1], [0.7, 1], [1, 0.8]]);
    return stand(turn, { bow: 0.2 * hump(coin), near: aim(lerp(11, 18, k), lerp(-15, -24, k), { sign: 'hold' }), face: turn.back ? null : face('happy') });
  }
  if (c.t('off') > 0) return stand(turn, { face: turn.back ? null : face('happy') });
  const t = c.t('playing') * 44;
  return stand(turn, {
    rot: Math.sin(t * 0.5) * 0.045,
    dx: 0,
    near: aim(17 + Math.sin(t) * 2, -31 + Math.cos(t * 0.8) * 1.4, { sign: 'hold' }),
    far: aim(6, -33 + Math.abs(Math.sin(t * 1.7)) * 2.6, { sign: 'open' }),
    face: turn.back ? null : face(Math.sin(t * 0.3) > 0.2 ? 'happy' : 'surprised'),
  });
}

function trade(c: Clock, turn: Turn): ActorPose {
  if (c.t('off') > 0) return stand(turn);
  const k = smooth(c.t('type'));
  const t = c.ms / 90;
  const tap = (phase: number): number => Math.max(0, Math.sin(t + phase)) * 2.4;
  return stand(turn, { bow: 0.12 * k, near: aim(lerp(12, 18, k), lerp(-14, -31, k) + tap(0), { sign: 'open' }), far: aim(lerp(-10, 7, k), lerp(-14, -33, k) + tap(Math.PI), { sign: 'open' }), face: turn.back ? null : face('curious') });
}

function chat(c: Clock, turn: Turn): ActorPose {
  const hello = c.t('wave');
  const bye = c.t('bye');
  const wave = Math.max(hello < 1 ? track(hello, [[0, 0], [0.25, 1], [0.8, 1], [1, 0]]) : 0, track(bye, [[0, 0], [0.25, 1], [0.75, 1], [1, 0]]));
  const t = c.t('chatting');
  const talk = bye > 0 ? 0 : hump(part(t, 0.5, 0.9));
  const near = wave > 0.05 ? aim(lerp(13, 22, wave), lerp(-14, -46, wave), { sign: 'open', wobble: Math.sin(c.ms / 70) * 0.5 * wave }) : talk > 0.05 ? aim(lerp(12, 17, talk), lerp(-14, -27, talk), { sign: 'open', wobble: Math.sin(c.ms / 160) * 0.2 }) : null;
  return stand(turn, { near, rot: Math.sin(t * Math.PI * 2) * 0.02, face: turn.back ? null : face('happy', false, talk > 0.2 && Math.sin(c.ms / 80) > 0) });
}

// Moving sats: an open hand out over the counter or the desk while coins stream from it or into it.
function moving(c: Clock, turn: Turn, first: string, last: string): ActorPose {
  const k = track(c.ms, [[c.from(first), 0], [c.at(first, 0.8), 1], [c.at(last, 0.3), 1], [c.at(last, 1), 0]]);
  return stand(turn, { bow: 0.12 * k, near: k < 0.05 ? null : aim(lerp(11, 20, k), lerp(-14, -32, k) + Math.sin(c.ms / 60) * 0.6 * k, { sign: 'open' }), face: turn.back ? null : face('calm') });
}

/** How a guardian is held at this moment of a script. `bulky` is food that takes both hands; `spins` is something put on by turning into it. */
export function poseOf(c: Clock, place: Place, with_: { readonly bulky?: boolean; readonly spins?: boolean } = {}): ActorPose {
  const { toward } = place;
  const script: ScriptId = c.script;
  switch (script) {
    case 'eat':
      if (c.t('pay') < 1) return paying(c, toward);
      if (c.t('serve') < 1) return waiting(c.t('serve'), toward);
      if (c.t('take') < 1) return taking(c.t('take'), toward, with_.bulky === true);
      return eating(c.t('enjoy'), toward, with_.bulky === true);
    case 'wear':
      if (c.t('pay') < 1) return paying(c, toward);
      if (c.t('serve') < 1) return waiting(c.t('serve'), toward);
      if (c.t('don') < 1) return donning(c.t('don'), toward, with_.spins === true);
      return showing(c.t('show'), toward);
    case 'gear':
      if (c.t('pay') < 1) return paying(c, toward);
      if (c.t('serve') < 1) return waiting(c.t('serve'), toward);
      if (c.t('take') < 1) return taking(c.t('take'), toward, true);
      return admiring(c.t('show'), toward);
    case 'order':
      return c.t('pay') < 1 ? paying(c, toward) : waiting(c.t('nod'), toward);
    case 'trim': {
      if (c.t('pay') < 1) return paying(c, toward);
      if (c.t('cape') < 1) {
        const view = turning(c.t('cape'), toward, out(toward));
        return stand(view, { sx: view.sx, face: view.back ? null : face('calm') });
      }
      return c.t('cut') < 1 ? trimmed(c, {}, out(toward)) : showing(c.t('show'), toward);
    }
    case 'chair':
      return chair(c, place);
    case 'nap':
      return nap(c, place);
    case 'patchUp':
      return patchUp(c, place);
    case 'tea':
      return tea(c, toward);
    case 'toast':
      return toast(c, toward);
    case 'soup':
      return soup(c, toward);
    case 'candle':
      return candle(c, toward);
    case 'diya':
      return diya(c, toward);
    case 'breathe':
      return breathe(c, place);
    case 'bell':
      return bell(c, toward);
    case 'read':
      return read(c, toward);
    case 'notice':
      return notice(c, toward);
    case 'dress':
      return dress(c, toward);
    case 'watch':
      return watch(c, toward);
    case 'play':
      return play(c, toward);
    case 'trade':
      return trade(c, toward);
    case 'chat':
      return chat(c, toward);
    case 'save':
    case 'spend':
      return moving(c, toward, 'reach', 'lock');
    case 'vault':
    case 'collect':
    case 'withdraw':
      return moving(c, toward, 'open', 'shut');
  }
}

// Holding something new up to the light with both hands.
function admiring(t: number, turn: Turn): ActorPose {
  const up = track(t, [[0, 0], [0.2, 1], [0.82, 1], [1, 0]]);
  return stand(out(turn), { near: aim(9, lerp(-21, -27, up), { sign: 'hold', layer: 'over' }), far: aim(-9, lerp(-20, -27, up), { sign: 'hold', layer: 'over' }), lift: hump(part(t, 0.3, 0.55)) * 4, face: face('happy') });
}
