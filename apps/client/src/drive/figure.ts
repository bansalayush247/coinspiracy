// Draws the people of the street as models that walk, look round, carry things and act things out. How each of them moves is
// worked out here from where they are from frame to frame; what they wear comes from `dress`.
import type { Reach } from '../game/armArt.js';
import { GUARDIAN_HEIGHT } from '../game/guardianArt.js';
import { ART_SCALE } from '../game/iso.js';
import type { PersonSeen } from './around.js';
import { dress, lookKey, type Carry, type Outfit, type Part } from './dress.js';
import { BONE_FLOATS, MOST, bonesAtRest } from './sculpt.js';
import type { Sculpted } from './sculptPass.js';
import type { SculptShelf } from './shelf.js';
import { ARM_LONG, after, bend, dropHand, handBones, hanging, moved, pose, toward, type ArmPose, type Frame, type Side } from './skeleton.js';
import type { V3 } from './types.js';

/** Tiles to one unit of a person's model, as `PERSON` in tools/blender/rig.py. */
export const PERSON = 0.39;
// How tall a model is to the crown of its hood, in its own units.
const CROWN = 2.06;
/** Frames of the walk in a robe's model, after the one it stands still in, as `FRAMES` in tools/blender/gait.py. */
export const STEPS = 10;
// Full steps a second for somebody slow, what each tile a second adds, and the most.
const CADENCE = { least: 0.85, more: 0.55, most: 2.5 } as const;
// Slower than this many tiles a second, somebody stands.
const WALKING = 0.22;
// Seconds to set off or to come to a stand.
const SETS_OFF = 0.2;
// The part of a step at which the feet pass each other, where a walk starts.
const PASSING = 0.2;
// How fast they turn, look round, fall and take up an arm, as shares closed in a second.
const QUICK = { turn: 9, look: 4.5, fall: 7, arm: 13, speed: 10 } as const;
// How near the eye people notice it, in tiles, and how far a head turns, in radians.
const NOTICE = { near: 3.2, turn: 1.05, sees: 2.1 } as const;
// How far the view turns before the one it follows turns along, in radians.
const TURNS_ALONG = 0.7;
// Beyond this many tiles what is small is left out.
const SMALL_FAR = 13;
// The robe, the hood and the face; the rest can come after.
const NEEDED = 3;
// How far a knocked out body lies over the ground, and how far it is moved so that it lies about where it stood.
const LYING = { up: 0.17, ahead: 0.95 } as const;
// Knocked out, one arm has fallen up beside the head and the other down along the side.
const LIMP: Readonly<Record<Side, ArmPose>> = {
  1: { wrist: [-0.1, 0.62, 1.52], elbow: [-0.4, 1, -0.3], palm: [1, 0.1, 0], fingers: [0.05, 0.4, 1] },
  [-1]: { wrist: [-0.08, -0.6, 0.96], elbow: [-0.5, -1, 0], palm: [0.9, 0.3, 0], fingers: [0, -0.5, -1] },
};
const HAND = { open: 'hand-open', shaka: 'hand-shaka', hold: 'hand-hold' } as const;
type Sign = keyof typeof HAND;

interface Motion {
  x: number;
  y: number;
  seconds: number;
  heading: number;
  speed: number;
  /** How far through a full step they are, and how much they are walking, 0 to 1. */
  phase: number;
  pace: number;
  fall: number;
  look: number;
  /** How far each arm has been taken up by something else than walking, and what it last did. */
  readonly taken: [number, number];
  readonly doing: [ArmPose | null, ArmPose | null];
  readonly signs: [Sign | null, Sign | null];
  readonly bones: Float32Array;
  readonly hands: readonly [Float32Array, Float32Array];
  readonly fitted: Map<string, Float32Array>;
  key: string;
  outfit: Outfit;
}

/** From where somebody is looked at, and when. */
export interface Watch {
  readonly eye: { readonly x: number; readonly y: number; readonly heading: number };
  readonly seconds: number;
  /** The height of the ground under them. */
  readonly floor: number;
  readonly solid: number;
  /** Whether movement that is not needed is to be left out. */
  readonly calm: boolean;
}

const apart = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const close = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));
const eased = (k: number): number => k * k * (3 - 2 * k);
const TURN = Math.PI * 2;
const sides = [-1, 1] as const;

// The arm that a thing is carried with, as tools/blender/worn.py has it when it makes the thing.
function carried(carry: Carry, side: Side, sway: number): ArmPose {
  switch (carry) {
    case 'phone':
      return { wrist: [0.33, 0.13 * side, 1.27 + sway * 0.01], elbow: [-0.3, 0.7 * side, -1], palm: [-0.9, -0.2 * side, 0.3], fingers: [0.25, -0.35 * side, 1] };
    case 'book':
      return { wrist: [0.22, 0.33 * side, 0.93 + sway * 0.012], elbow: [-1, 0.5 * side, -0.5], palm: [-0.1, -1 * side, 0.1], fingers: [0.75, -0.1 * side, -0.6] };
    case 'basket':
      return { wrist: [0.27, 0.3 * side, 1.02 + sway * 0.012], elbow: [-1, 0.6 * side, -0.7], palm: [0, -1 * side, 0.2], fingers: [1, -0.25 * side, 0.1] };
  }
}

// Where a drawn arm points, for somebody who faces whoever looks at them: the picture's right is their left.
function reached({ wrist, sign, wobble }: Reach, side: Side): { readonly arm: ArmPose; readonly sign: Sign } {
  const unit = CROWN / (GUARDIAN_HEIGHT / ART_SCALE);
  const [y, z] = [-wrist.x * unit, -wrist.y * unit];
  const flat = Math.hypot(y - 0.2 * side, z - 1.36);
  const ahead = 0.16 + 0.75 * Math.sqrt(Math.max(0, (ARM_LONG * 0.92) ** 2 - flat * flat));
  const at: V3 = [ahead, y, z];
  const fingers: V3 = [0.12, y * 0.35 - Math.sin(wobble) * 0.9, 1];
  return { sign, arm: { wrist: at, elbow: [-0.25, 0.9 * side, -0.8], palm: [1, 0, -0.1], ...(z > 1.2 ? { fingers } : {}) } };
}

/** Which frames of a robe's model somebody is between, and how far. */
export function strideFrame(phase: number, pace: number): V3 {
  if (pace <= 0) return [0, 0, 0];
  if (pace < 1) return [0, 1 + (Math.round(phase * STEPS) % STEPS), eased(pace)];
  const at = (((phase % 1) + 1) % 1) * STEPS;
  const from = Math.floor(at) % STEPS;
  return [1 + from, 1 + ((from + 1) % STEPS), at - Math.floor(at)];
}

/** The people of the street; the models they are made of come from a shelf. */
export class Figures {
  readonly #shelf: SculptShelf;
  readonly #moving = new WeakMap<object, Motion>();

  constructor(shelf: SculptShelf) {
    this.#shelf = shelf;
  }

  /** Adds somebody's models to `out`; false while they are on their way, when something simpler has to stand in. */
  add(out: Sculpted[], person: PersonSeen, watch: Watch): boolean {
    const m = this.#follow(person, watch);
    const far = Math.hypot(person.x - watch.eye.x, person.y - watch.eye.y);
    const parts = m.outfit.parts.filter(({ small }) => small !== true || far < SMALL_FAR);
    const models = parts.map(({ model }) => this.#shelf.get(model));
    if (models.slice(0, NEEDED).includes(null)) return false;
    if (watch.solid < 0.01) return true;
    const stand = this.#hold(person, m, watch);
    const at = { x: stand.x, y: stand.y, z: stand.z, heading: m.heading, scale: PERSON * m.outfit.tall, alpha: watch.solid };
    for (const [i, side] of sides.entries()) {
      const sign = m.signs[i] ?? null;
      const hand = sign === null ? null : this.#shelf.get(HAND[sign]);
      if (hand === null || sign === null) continue;
      const bones = m.hands[i];
      if (bones === undefined) continue;
      handBones(bones, m.bones, side);
      dropHand(m.bones, side);
      out.push({ ...at, sculpt: hand.sculpt, looks: this.#shelf.looks(hand, `${HAND[sign]} ${m.outfit.hands.key}`, m.outfit.hands.looks), bones });
    }
    for (const [i, part] of parts.entries()) {
      const model = models[i];
      if (model != null) out.push({ ...at, sculpt: model.sculpt, looks: this.#shelf.looks(model, `${part.model} ${part.key}`, part.looks), frame: stand.frame, bones: part.fit === undefined ? m.bones : this.#fitted(m, part) });
    }
    return true;
  }

  // Where they are now and how they have moved since the last frame.
  #follow(person: PersonSeen, { eye, seconds, calm }: Watch): Motion {
    const { who, x, y, look, self, down, away = false, showing = false } = person;
    const key = lookKey(look);
    const toEye = Math.atan2(eye.y - y, eye.x - x);
    let m = this.#moving.get(who);
    if (m === undefined) {
      const outfit = dress(look, self);
      m = {
        x, y, seconds, heading: away ? eye.heading : ((outfit.own % 628) / 100), speed: 0, phase: PASSING, pace: 0, fall: down ? 1 : 0, look: 0, taken: [0, 0], doing: [null, null], signs: [null, null],
        bones: bonesAtRest(), hands: [bonesAtRest(), bonesAtRest()], fitted: new Map(), key, outfit,
      };
      this.#moving.set(who, m);
    }
    if (m.key !== key) Object.assign(m, { key, outfit: dress(look, self) });
    const dt = Math.max(0, Math.min(0.1, seconds - m.seconds));
    if (dt === 0) return m;
    const [mx, my] = [x - m.x, y - m.y];
    const gone = Math.hypot(mx, my);
    // Someone who is put elsewhere has not walked there.
    const speed = gone > 1.5 ? 0 : gone / dt;
    m.speed += (speed - m.speed) * close(QUICK.speed, dt);
    const walking = m.speed > WALKING && !down;
    const sees = Math.hypot(x - eye.x, y - eye.y) < NOTICE.near;
    let way = m.heading;
    if (showing) way = toEye;
    else if (walking && gone > 1e-4) way = Math.atan2(my, mx);
    else if (away && Math.abs(apart(eye.heading, m.heading)) > TURNS_ALONG) way = eye.heading;
    else if (person.talking === true && sees && !away) way = toEye;
    if (!down) m.heading += apart(way, m.heading) * close(QUICK.turn, dt);
    const gaze = away ? eye.heading : sees || showing ? toEye : m.heading;
    const off = down || Math.abs(apart(gaze, m.heading)) > NOTICE.sees ? 0 : clamp(apart(gaze, m.heading), NOTICE.turn);
    m.look += (off - m.look) * close(QUICK.look, dt);
    m.fall += ((down ? 1 : 0) - m.fall) * close(QUICK.fall, dt);
    if (walking && m.pace >= 1) m.phase = (m.phase + dt * Math.min(CADENCE.most, CADENCE.least + CADENCE.more * m.speed)) % 1;
    else if (walking && m.pace <= 0) m.phase = PASSING;
    else m.phase = Math.round(m.phase * STEPS) / STEPS;
    m.pace = calm ? (walking ? 1 : 0) : Math.max(0, Math.min(1, m.pace + ((walking ? 1 : -1) * dt) / SETS_OFF));
    Object.assign(m, { x, y, seconds });
    return m;
  }

  // Holds them as they are at this moment, and says where they stand and in which frames of their robe.
  #hold(person: PersonSeen, m: Motion, { eye, seconds, floor, calm }: Watch): { readonly x: number; readonly y: number; readonly z: number; readonly frame: V3 } {
    const { hop, pose: drawn, reaches = [], showing = false } = person;
    const { own, left, right, kit } = m.outfit;
    const still = calm ? 0 : 1;
    const beat = seconds + (own % 97);
    const breath = Math.sin(beat * 1.7) * still;
    const pace = eased(m.pace);
    const step = m.phase * TURN;
    const quick = Math.min(1, m.speed / 3.5);
    const swing = pace * (0.34 + 0.2 * quick);
    const leaps = hop > 0.02 && !showing;
    const lean = showing && drawn !== undefined ? drawn.lean : 0;
    const strike = showing || drawn === undefined || person.down ? 0 : Math.min(1, Math.abs(drawn.across) * 9);

    for (const [i, side] of sides.entries()) {
      // The arm goes with the leg of the other side.
      const ahead = Math.cos(step) * side;
      const free = person.down ? toward(hanging(side, 0, 0), LIMP[side], m.fall) : hanging(side, ahead * swing - pace * 0.14 + breath * 0.015 + (leaps ? 0.5 : 0), pace * (0.05 + 0.4 * quick) + Math.max(0, ahead) * swing * 0.4 - 0.06, 0.03 + (leaps ? 0.35 : 0));
      const thing = side < 0 ? left : right;
      const reach = reaches.find((r) => (r.side < 0 ? 1 : -1) === side);
      let busy: { readonly arm: ArmPose; readonly sign: Sign | null } | null = null;
      if (person.down) busy = null;
      else if (reach !== undefined) busy = reached(reach, side);
      else if (strike > 0.08 && side > 0) busy = { sign: 'hold', arm: { wrist: [0.2 + 0.4 * strike, 0.06, 1.32], elbow: [-0.2, 0.9, -0.5] } };
      else if (thing !== null) busy = { sign: null, arm: carried(thing, side, breath + Math.sin(step * 2) * pace) };
      else if (person.talking === true && side > 0) busy = { sign: null, arm: { wrist: [0.32, 0.27 + 0.05 * Math.sin(beat * 3.1) * still, 1.08 + 0.07 * Math.sin(beat * 4.3) * still], elbow: [-0.6, 0.7, -0.8], palm: [0.2, -0.5, 1] } };
      if (busy !== null) {
        m.doing[i] = busy.arm;
        m.signs[i] = busy.sign;
      }
      // What is carried is held from the start; anything else is taken up and let go of again.
      const carries = busy !== null && thing !== null && reach === undefined;
      const goal = busy === null ? 0 : 1;
      const taken = carries ? 1 : (m.taken[i] ?? 0) + (goal - (m.taken[i] ?? 0)) * close(QUICK.arm, 1 / 60);
      m.taken[i] = taken;
      if (taken < 0.3) m.signs[i] = null;
      const last = m.doing[i] ?? null;
      this.#arms[i] = last === null || taken < 0.01 ? free : toward(free, last, eased(taken));
    }

    const wide = Math.abs(drawn?.wide ?? 1);
    const tall = drawn?.tall ?? 1;
    const fell = eased(m.fall);
    const bob = pace * -0.02 * (0.5 + 0.5 * Math.cos(step * 2)) * (0.4 + still * 0.6);
    // Facing whoever looks on, their left is the picture's right.
    let root: Frame = bend(pace * (0.03 + 0.09 * quick) + 0.1 * strike, -lean, 0, [0, 0, 0]);
    if (showing) root = after([wide, 0, 0, 0, 0, wide, 0, 0, 0, 0, tall, 0], root);
    if (fell > 0.001) root = after([1, 0, 0, LYING.ahead * fell, 0, 1, 0, 0, 0, 0, 1, LYING.up * fell], bend((-Math.PI / 2) * fell, 0, 0, [0, 0, 0]));
    root = after([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, bob], root);
    const sway = Math.sin(step) * pace;
    const reads = right === 'phone' && !showing ? 0.34 : 0;
    const turned = -0.07 * Math.cos(step) * pace + 0.45 * strike;
    pose(m.bones, {
      root,
      chest: [0.012 * breath + 0.02 * pace, 0.025 * sway - lean * 0.5, turned + m.look * 0.18],
      head: [reads - 0.02 * pace - 0.01 * breath + 0.05 * m.fall, lean * 0.7 + 0.02 * Math.sin(beat * 0.6) * still, m.look * 0.82 * (reads > 0 ? 0.3 : 1) - turned + 0.05 * Math.sin(beat * 0.37) * still],
      left: this.#arms[0],
      right: this.#arms[1],
      kit,
    });
    const across = showing ? (drawn?.across ?? 0) : 0;
    const ahead = strike * 0.1;
    return {
      x: person.x - Math.sin(eye.heading) * across + Math.cos(m.heading) * ahead,
      y: person.y + Math.cos(eye.heading) * across + Math.sin(m.heading) * ahead,
      z: floor + hop,
      frame: leaps ? [0, 1, 0.75] : strideFrame(m.phase, person.down ? 0 : m.pace),
    };
  }

  readonly #arms: [ArmPose, ArmPose] = [hanging(-1, 0, 0), hanging(1, 0, 0)];

  // The bones with the head's a little larger, for what lies on bulky hair.
  #fitted(m: Motion, { model, fit }: Part): Float32Array {
    let bones = m.fitted.get(model);
    if (bones === undefined) {
      bones = new Float32Array(MOST.bones * BONE_FLOATS);
      m.fitted.set(model, bones);
    }
    bones.set(m.bones);
    if (fit === undefined) return bones;
    const at = 2 * BONE_FLOATS;
    const head = Array.from(m.bones.subarray(at, at + BONE_FLOATS)) as unknown as Frame;
    const [hx, hy, hz]: V3 = [0, 0, 1.5];
    const k = fit.scale;
    bones.set(after(head, [k, 0, 0, hx * (1 - k) + fit.at[0], 0, k, 0, hy * (1 - k) + fit.at[1], 0, 0, k, hz * (1 - k) + fit.at[2]]), at);
    return bones;
  }
}

/** Where a person's hand is, in tiles from between their feet, for what is drawn beside them. */
export const handAt = (bones: Float32Array, side: Side): V3 => {
  const at = (side < 0 ? 5 : 8) * BONE_FLOATS;
  const [x, y, z] = moved(Array.from(bones.subarray(at, at + BONE_FLOATS)) as unknown as Frame, [0.13, 0.36 * side, 0.83]);
  return [x * PERSON, y * PERSON, z * PERSON];
};
