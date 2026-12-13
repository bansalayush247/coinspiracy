// How a figure is held, as plain numbers: where they are, how they sit, bow or lie, and where their hands go. Apart from
// the drawing, so poses can be worked out and tested without it.
import type { ArmLayer, ArtPoint, HandSign } from '../game/arms.js';
import type { FaceFrame } from '../game/guardianArt.js';

// The belt, where a body folds to sit or to bow, in art units above the feet.
const WAIST = 19;
// How much shorter the robe below the belt gets when sitting, and how much wider it pools at the hem.
const SIT_DROP = 0.52;
const SIT_SPREAD = 0.36;
const BOW_ANGLE = 0.62;

/** Where a hand goes: art units from the feet, `x` toward the way the figure faces. */
export interface HandAim {
  readonly x: number;
  readonly y: number;
  readonly sign?: HandSign;
  readonly layer?: ArmLayer;
  readonly wobble?: number;
}

/** How a figure is held at one moment. */
export interface ActorPose {
  /** Tiles from where they really stand. */
  readonly dx: number;
  readonly dy: number;
  /** Art units up from the floor. */
  readonly lift: number;
  readonly facing: 1 | -1;
  readonly back: boolean;
  readonly rot: number;
  readonly sx: number;
  readonly sy: number;
  /** 0 standing, 1 sat down with the robe pooled round them. */
  readonly sit: number;
  /** 0 upright, 1 bowed low the way they face. */
  readonly bow: number;
  readonly face: FaceFrame | null;
  /** The hand on the side they face, and the other one; null leaves that arm hanging. */
  readonly near: HandAim | null;
  readonly far: HandAim | null;
  /** How far in front of their own place they are drawn, for sitting on or lying in furniture; 0 sorts them as if standing. */
  readonly over: number;
}

/** Standing still, facing the viewer. */
export const AT_REST: ActorPose = Object.freeze({ dx: 0, dy: 0, lift: 0, facing: 1, back: false, rot: 0, sx: 1, sy: 1, sit: 0, bow: 0, face: null, near: null, far: null, over: 0 });

/** Where a point of the standing body goes once it sits or bows, all in art units. */
export function bend(x: number, y: number, pose: { readonly sit: number; readonly bow: number; readonly facing: 1 | -1 }): ArtPoint {
  let px = x;
  let py = y;
  if (pose.bow !== 0 && y < -WAIST + 4) {
    const up = -WAIST + 4 - y;
    const angle = pose.bow * BOW_ANGLE * pose.facing * Math.min(1, up / 12);
    px = x * Math.cos(angle) + up * Math.sin(angle);
    py = -WAIST + 4 + x * Math.sin(angle) - up * Math.cos(angle) * (1 - 0.16 * Math.abs(pose.bow));
  }
  if (pose.sit !== 0) {
    const low = Math.max(0, Math.min(1, (py + WAIST) / WAIST));
    px *= 1 + SIT_SPREAD * pose.sit * low;
    py = py > -WAIST ? py * (1 - SIT_DROP * pose.sit) : py + WAIST * SIT_DROP * pose.sit;
  }
  return { x: px, y: py };
}
