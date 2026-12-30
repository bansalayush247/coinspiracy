// How the people of the street hold themselves: the joints that tools/blender/rig.py makes every robe, hat and prop on, and
// the bones moved from there. A model looks along x, its right hand is toward y and z is up, in the units it was made in.
import { BONE_FLOATS, MOST } from './sculpt.js';
import type { V3 } from './types.js';

/** The bones of a person in the order their models have them; the last three hold what hangs at the belt. */
export const BONES = ['root', 'chest', 'head', 'upperL', 'lowerL', 'handL', 'upperR', 'lowerR', 'handR', 'kitA', 'kitB', 'kitC'] as const;
/** The name of a bone. */
export type Bone = (typeof BONES)[number];

/** Which side of the body, by the number that takes the right's places to it. */
export type Side = 1 | -1;

/** A turn and stretch in three rows, each followed by the move along its axis. */
export type Frame = readonly [number, number, number, number, number, number, number, number, number, number, number, number];

const SHOULDER: V3 = [0, 0.2, 1.36];
const ELBOW: V3 = [-0.03, 0.34, 1.07];
const WRIST: V3 = [0.13, 0.36, 0.83];
const CHEST: V3 = [0, 0, 0.96];
const HEAD: V3 = [0, 0, 1.5];

/** Nothing moved. */
export const STILL: Frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
// Shrunk to a point, so that nothing of it is drawn.
const GONE: Frame = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = long(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const across = (v: V3, side: Side): V3 => [v[0], v[1] * side, v[2]];

/** One move after another: `b` first, then `a`. */
export function after(a: Frame, b: Frame): Frame {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    const [x, y, z, t] = [a[r * 4] ?? 0, a[r * 4 + 1] ?? 0, a[r * 4 + 2] ?? 0, a[r * 4 + 3] ?? 0];
    for (let c = 0; c < 4; c++) out.push(x * (b[c] ?? 0) + y * (b[4 + c] ?? 0) + z * (b[8 + c] ?? 0) + (c === 3 ? t : 0));
  }
  return out as unknown as Frame;
}

/** Where a point ends up. */
export const moved = (f: Frame, p: V3): V3 => [
  f[0] * p[0] + f[1] * p[1] + f[2] * p[2] + f[3],
  f[4] * p[0] + f[5] * p[1] + f[6] * p[2] + f[7],
  f[8] * p[0] + f[9] * p[1] + f[10] * p[2] + f[11],
];

// A turn by its three rows, done about a point that comes to lie at `to`.
const about = (x: V3, y: V3, z: V3, at: V3, to: V3 = at): Frame => [x[0], x[1], x[2], to[0] - dot(x, at), y[0], y[1], y[2], to[1] - dot(y, at), z[0], z[1], z[2], to[2] - dot(z, at)];

/** Nods forward, tips over to the right and turns to the right, in radians and in that order from the last, about a point. */
export function bend(nod: number, tip: number, turn: number, at: V3): Frame {
  const [cn, sn, ct, st, cu, su] = [Math.cos(nod), Math.sin(nod), Math.cos(tip), Math.sin(tip), Math.cos(turn), Math.sin(turn)];
  const nods: Frame = [cn, 0, sn, 0, 0, 1, 0, 0, -sn, 0, cn, 0];
  const tips: Frame = [1, 0, 0, 0, 0, ct, st, 0, 0, -st, ct, 0];
  const turns: Frame = [cu, -su, 0, 0, su, cu, 0, 0, 0, 0, 1, 0];
  const all = after(after(nods, tips), turns);
  return about([all[0], all[1], all[2]], [all[4], all[5], all[6]], [all[8], all[9], all[10]], at);
}

// The shortest turn from one direction to another, about a point that comes to lie at `to`.
function swung(from: V3, toward: V3, at: V3, to: V3): Frame {
  const [a, b] = [unit(from), unit(toward)];
  const c = dot(a, b);
  const v = cross(a, b);
  if (c < -0.9999) {
    const side = unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const row = (i: 0 | 1 | 2): V3 => [2 * side[i] * side[0] - (i === 0 ? 1 : 0), 2 * side[i] * side[1] - (i === 1 ? 1 : 0), 2 * side[i] * side[2] - (i === 2 ? 1 : 0)];
    return about(row(0), row(1), row(2), at, to);
  }
  const k = 1 / (1 + c);
  return about(
    [c + k * v[0] * v[0], k * v[0] * v[1] - v[2], k * v[0] * v[2] + v[1]],
    [k * v[1] * v[0] + v[2], c + k * v[1] * v[1], k * v[1] * v[2] - v[0]],
    [k * v[2] * v[0] - v[1], k * v[2] * v[1] + v[0], c + k * v[2] * v[2]],
    at, to,
  );
}

// A hand's three directions: along the fingers, out of the palm, and across.
function grip(fingers: V3, palm: V3): readonly [V3, V3, V3] {
  const f = unit(fingers);
  const p = unit(plus(palm, f, -dot(palm, f)));
  return [f, p, cross(f, p)];
}

const UPPER = minus(ELBOW, SHOULDER);
const LOWER = minus(WRIST, ELBOW);
/** How far a person reaches from the shoulder to the wrist. */
export const ARM_LONG = long(UPPER) + long(LOWER);

/** Where one arm is to be, in the chest's own space. */
export interface ArmPose {
  /** Where the wrist goes; as near to it as the arm is long. */
  readonly wrist: V3;
  /** Which way the elbow would rather point. */
  readonly elbow: V3;
  /** Which way the palm looks; as the arm brings it if left out. */
  readonly palm?: V3;
  /** Where the fingers point; along the lower arm if left out. */
  readonly fingers?: V3;
}

/** The wrist of an arm that swings from the shoulder by so many radians forward, its elbow bent by so many. */
export function hanging(side: Side, swing: number, bent: number, out = 0): ArmPose {
  const s = across(SHOULDER, side);
  const upper = bend(-swing, -out * side, 0, s);
  const elbow = moved(upper, across(ELBOW, side));
  const lower = after(upper, bend(-bent, 0, 0, across(ELBOW, side)));
  return { wrist: moved(lower, across(WRIST, side)), elbow: minus(elbow, s) };
}

/** Part of the way from one way of holding an arm to another. */
export function toward(a: ArmPose, b: ArmPose, k: number): ArmPose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const between = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  const { palm, fingers } = b;
  return { wrist: between(a.wrist, b.wrist), elbow: between(a.elbow, b.elbow), ...(palm === undefined || k < 0.5 ? {} : { palm }), ...(fingers === undefined || k < 0.5 ? {} : { fingers }) };
}

/** Everything about how somebody holds themselves at one moment. */
export interface Hold {
  /** The whole body, about the ground between their feet. */
  readonly root: Frame;
  /** Forward, over to the right and round to the right, in radians, on top of the body. */
  readonly chest: V3;
  /** The same on top of the chest. */
  readonly head: V3;
  readonly left: ArmPose;
  readonly right: ArmPose;
  /** What of the three things at the belt is worn. */
  readonly kit: readonly [boolean, boolean, boolean];
}

const put = (out: Float32Array, bone: number, f: Frame): void => { out.set(f, bone * BONE_FLOATS); };

function arm(out: Float32Array, first: number, side: Side, chest: Frame, { wrist, elbow, palm, fingers }: ArmPose): void {
  const s = across(SHOULDER, side);
  const [u, l] = [across(UPPER, side), across(LOWER, side)];
  const [ul, ll] = [long(u), long(l)];
  const line = minus(wrist, s);
  const way = unit(line);
  const far = Math.max(Math.abs(ul - ll) + 0.02, Math.min(ARM_LONG * 0.998, long(line)));
  const along = (ul * ul - ll * ll + far * far) / (2 * far);
  const off = Math.sqrt(Math.max(0, ul * ul - along * along));
  const beside = unit(plus(elbow, way, -dot(elbow, way)));
  const e = plus(plus(s, way, along), beside, off);
  const w = plus(s, way, far);
  const lower = swung(l, minus(w, e), across(ELBOW, side), e);
  put(out, first, after(chest, swung(u, minus(e, s), s, s)));
  put(out, first + 1, after(chest, lower));
  if (palm === undefined && fingers === undefined) {
    put(out, first + 2, after(chest, lower));
    return;
  }
  const [f0, p0, a0] = grip(l, [0, -side, 0]);
  const [f1, p1, a1] = grip(fingers ?? minus(w, e), palm ?? moved(about([lower[0], lower[1], lower[2]], [lower[4], lower[5], lower[6]], [lower[8], lower[9], lower[10]], [0, 0, 0]), [0, -side, 0]));
  const row = (i: 0 | 1 | 2): V3 => [f1[i] * f0[0] + p1[i] * p0[0] + a1[i] * a0[0], f1[i] * f0[1] + p1[i] * p0[1] + a1[i] * a0[1], f1[i] * f0[2] + p1[i] * p0[2] + a1[i] * a0[2]];
  put(out, first + 2, after(chest, about(row(0), row(1), row(2), across(WRIST, side), w)));
}

/** Puts every bone of a person where `hold` has it. */
export function pose(out: Float32Array, { root, chest, head, left, right, kit }: Hold): void {
  if (out.length < MOST.bones * BONE_FLOATS) throw new Error('too few bones');
  const body = after(root, bend(...chest, CHEST));
  put(out, 0, root);
  put(out, 1, body);
  put(out, 2, after(body, bend(...head, HEAD)));
  arm(out, 3, -1, body, left);
  arm(out, 6, 1, body, right);
  kit.forEach((shown, i) => { put(out, 9 + i, shown ? root : GONE); });
}

/** Leaves out both hands or one, for others drawn in their place. */
export function dropHand(out: Float32Array, side: Side): void {
  put(out, side < 0 ? 5 : 8, GONE);
}

/**
 * The bones for a right hand's model held in the left hand instead, mirrored, where `from` has the left one; or in the
 * right one, as it is.
 */
export function handBones(out: Float32Array, from: Float32Array, side: Side): void {
  const at = (side < 0 ? 5 : 8) * BONE_FLOATS;
  const f = Array.from(from.subarray(at, at + BONE_FLOATS)) as unknown as Frame;
  put(out, 8, side < 0 ? after(f, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0]) : f);
}
