import { describe, expect, it } from 'vitest';
import { BONE_FLOATS, bonesAtRest } from '../src/drive/sculpt.js';
import { ARM_LONG, STILL, after, bend, dropHand, handBones, hanging, moved, pose, toward, type ArmPose, type Frame, type Hold, type Side } from '../src/drive/skeleton.js';
import type { V3 } from '../src/drive/types.js';

const SHOULDER: V3 = [0, 0.2, 1.36];
const ELBOW: V3 = [-0.03, 0.34, 1.07];
const WRIST: V3 = [0.13, 0.36, 0.83];
const BONE = { root: 0, chest: 1, head: 2, lowerL: 4, handL: 5, upperR: 6, lowerR: 7, handR: 8, kitA: 9, kitB: 10 } as const;
const SIDES: readonly Side[] = [-1, 1];

const bone = (bones: Float32Array, i: number): Frame => Array.from(bones.subarray(i * BONE_FLOATS, (i + 1) * BONE_FLOATS)) as unknown as Frame;
const on = ([x, y, z]: V3, side: Side): V3 => [x, y * side, z];
const near = (a: V3, b: V3): void => { a.forEach((v, i) => { expect(v).toBeCloseTo(b[i] ?? NaN, 4); }); };
const atRest = (side: Side): ArmPose => hanging(side, 0, 0);
const standing: Hold = { root: STILL, chest: [0, 0, 0], head: [0, 0, 0], left: atRest(-1), right: atRest(1), kit: [true, true, true] };
const posed = (hold: Partial<Hold>): Float32Array => {
  const out = bonesAtRest();
  pose(out, { ...standing, ...hold });
  return out;
};
const long = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('how a person holds themselves', () => {
  it('leaves every bone where it was made when nothing is asked', () => {
    const bones = posed({});
    bonesAtRest().forEach((v, i) => { expect(bones[i]).toBeCloseTo(v, 4); });
  });

  it('puts one move after another', () => {
    const up: Frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 2];
    const quarter = bend(0, 0, Math.PI / 2, [0, 0, 0]);
    near(moved(after(quarter, up), [1, 0, 0]), moved(quarter, moved(up, [1, 0, 0])));
  });

  it('nods forward, tips to the right and turns to the right', () => {
    const top: V3 = [0, 0, 1];
    expect(moved(bend(0.3, 0, 0, [0, 0, 0]), top)[0]).toBeGreaterThan(0);
    expect(moved(bend(0, 0.3, 0, [0, 0, 0]), top)[1]).toBeGreaterThan(0);
    expect(moved(bend(0, 0, 0.3, [0, 0, 0]), [1, 0, 0])[1]).toBeGreaterThan(0);
    near(moved(bend(0.4, 0.3, 0.2, [1, 2, 3]), [1, 2, 3]), [1, 2, 3]);
  });

  it.each(SIDES)('brings the wrist of side %i to where it is wanted, with the arm in one piece', (side) => {
    const wrist: V3 = [0.35, 0.25 * side, 1.3];
    const bones = posed({ [side < 0 ? 'left' : 'right']: { wrist, elbow: [-0.3, side, -0.6] } });
    const [upper, lower, hand] = side < 0 ? [3, BONE.lowerL, BONE.handL] : [BONE.upperR, BONE.lowerR, BONE.handR];
    near(moved(bone(bones, hand), on(WRIST, side)), wrist);
    near(moved(bone(bones, lower), on(ELBOW, side)), moved(bone(bones, upper), on(ELBOW, side)));
    near(moved(bone(bones, upper), on(SHOULDER, side)), on(SHOULDER, side));
  });

  it('never stretches an arm that is asked to reach too far', () => {
    const bones = posed({ right: { wrist: [5, 0.2, 1.36], elbow: [0, 0, -1] } });
    const wrist = moved(bone(bones, BONE.handR), WRIST);
    expect(long(wrist, SHOULDER)).toBeLessThanOrEqual(ARM_LONG);
    expect(wrist[0]).toBeGreaterThan(ARM_LONG * 0.95);
  });

  it('turns the palm and the fingers as asked', () => {
    const bones = posed({ right: { wrist: [0.3, 0.2, 1.4], elbow: [0, 1, -0.5], palm: [1, 0, 0], fingers: [0, 0, 1] } });
    const hand = bone(bones, BONE.handR);
    const lower: V3 = [WRIST[0] - ELBOW[0], WRIST[1] - ELBOW[1], WRIST[2] - ELBOW[2]];
    const [from, to] = [moved(hand, WRIST), moved(hand, [WRIST[0] + lower[0], WRIST[1] + lower[1], WRIST[2] + lower[2]])];
    near([(to[0] - from[0]) / long(lower, [0, 0, 0]), (to[1] - from[1]) / long(lower, [0, 0, 0]), (to[2] - from[2]) / long(lower, [0, 0, 0])], [0, 0, 1]);
  });

  it('swings a hanging arm forward, bends it and holds it out', () => {
    for (const side of SIDES) {
      const rest = atRest(side).wrist;
      near(rest, on(WRIST, side));
      expect(hanging(side, 0.4, 0).wrist[0]).toBeGreaterThan(rest[0]);
      expect(hanging(side, 0, 0.4).wrist[2]).toBeGreaterThan(rest[2]);
      expect(hanging(side, 0, 0, 0.4).wrist[1] * side).toBeGreaterThan(rest[1] * side);
    }
  });

  it('goes part of the way from one pose to another', () => {
    const [a, b] = [atRest(1), { wrist: [0.4, 0, 1.4], elbow: [0, 1, 0], palm: [1, 0, 0] } as const];
    expect(toward(a, b, 0)).toBe(a);
    expect(toward(a, b, 1)).toBe(b);
    expect(toward(a, b, 0.5).wrist[2]).toBeCloseTo((a.wrist[2] + b.wrist[2]) / 2);
    expect(toward(a, b, 0.2).palm).toBeUndefined();
  });

  it('carries the head on the chest and the chest on the body', () => {
    const bones = posed({ root: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0.5], chest: [0.3, 0, 0] });
    const crown = moved(bone(bones, BONE.head), [0, 0, 1.9]);
    expect(crown[0]).toBeGreaterThan(0.2);
    expect(crown[2]).toBeGreaterThan(2);
  });

  it('draws nothing of what is not at the belt, nor of a hand that another stands in for', () => {
    const bones = posed({ kit: [false, true, false] });
    expect(bone(bones, BONE.kitA).every((v) => v === 0)).toBe(true);
    expect(bone(bones, BONE.kitB).some((v) => v !== 0)).toBe(true);
    dropHand(bones, 1);
    expect(bone(bones, BONE.handR).every((v) => v === 0)).toBe(true);
    expect(bone(bones, BONE.handL).some((v) => v !== 0)).toBe(true);
  });

  it('holds a right hand in the left one, mirrored', () => {
    const bones = posed({ left: { wrist: [0.3, -0.3, 1.2], elbow: [0, -1, -0.5] } });
    const hands = bonesAtRest();
    handBones(hands, bones, -1);
    near(moved(bone(hands, BONE.handR), WRIST), moved(bone(bones, BONE.handL), on(WRIST, -1)));
    handBones(hands, bones, 1);
    near(moved(bone(hands, BONE.handR), WRIST), moved(bone(bones, BONE.handR), WRIST));
  });
});
