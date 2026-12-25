// What a scene needs for its guardians to act: starting and ending a deed on one of them, and walking this client's own
// guardian up to where something is done.
import type Phaser from 'phaser';
import { PLAYER_SPEED, TICK_SECONDS, type Vec2 } from '@byzantine-council/shared';
import type { ScriptId } from '@byzantine-council/shared/city';
import type { EmoteAction } from '../game/emoteActions.js';
import { drawGuardian, type Wear } from '../game/guardianArt.js';
import { robeColors } from '../game/wear.js';
import { Clock } from './clock.js';
import { Figure } from './figure.js';
import { DeedPlay, type DeedHooks } from './play.js';
import type { Staged } from './roomActs.js';
import { Stage, type Backdrop } from './stage.js';

/** A guardian as a scene keeps them. */
export interface Actor {
  readonly root: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Graphics;
  /** Where they really stand; moved by the scene, and read live by the act. */
  readonly pos: Vec2;
  seat: number;
  wear: Wear;
  facing: 1 | -1;
  back: boolean;
  action: EmoteAction | null;
  deed: DeedPlay | null;
}

/** Starts a deed on a guardian, finishing any they were in; false if `set` finds nothing to act out where they are or `elapsedMs` is already past its end. */
export function startDeed(a: Actor, script: ScriptId | null, on: Backdrop, set: (stage: Stage, clock: Clock) => Staged | null, hooks: DeedHooks, now: number, elapsedMs = 0): boolean {
  endDeed(a);
  if (script === null) return false;
  a.action?.end(a.body, true);
  a.action = null;
  const figure = new Figure(on.scene, a.root, a.body, () => ({ colors: robeColors(a.seat, a.wear), wear: a.wear }));
  const stage = new Stage(on, figure, a.pos);
  const clock = new Clock(script);
  if (clock.fastForward(elapsedMs)) {
    stage.strike();
    return false;
  }
  const staged = set(stage, clock);
  if (staged === null) {
    stage.strike();
    return false;
  }
  a.deed = new DeedPlay(stage, clock, staged.act, hooks, staged.seatDepth, now);
  return true;
}

/** Ends a guardian's deed, if they are in one, and leaves them standing the way it left them looking. */
export function endDeed(a: Actor): void {
  const deed = a.deed;
  if (deed === null) return;
  a.deed = null;
  const { facing, back } = deed.turn;
  deed.end();
  a.facing = facing;
  a.back = back;
  drawGuardian(a.body, robeColors(a.seat, a.wear), a.facing, a.wear, a.back);
}

// Near enough to a point on the way to count as there, in tiles.
const THERE = 0.05;

/** This client's own guardian on their way to a spot near by, a tick's step at a time. */
export class Errand {
  readonly #way: Vec2[];

  /** Follows `way`, then calls `done`; also after `until`, wherever they have got to. */
  constructor(way: readonly Vec2[], private readonly until: number, private readonly done: () => void) {
    this.#way = [...way];
  }

  /** The step to take from `at` this tick; null, once `done` has been called, when there is none left. */
  step(at: Vec2, now: number): Vec2 | null {
    let next = this.#way[0];
    while (next !== undefined && Math.hypot(next.x - at.x, next.y - at.y) <= THERE) {
      this.#way.shift();
      next = this.#way[0];
    }
    if (next === undefined || now > this.until) {
      this.done();
      return null;
    }
    const dx = next.x - at.x;
    const dy = next.y - at.y;
    const k = 1 / Math.max(Math.hypot(dx, dy), PLAYER_SPEED * TICK_SECONDS);
    return { x: dx * k, y: dy * k };
  }
}

/** The longest walking up to a spot may take before the deed starts from wherever the guardian has got to. */
export const STEP_UP_MS = 1_100;
