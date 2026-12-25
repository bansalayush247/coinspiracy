// One deed being acted out: keeps its time, poses the guardian every frame, fires what happens at set moments, and can be
// hurried to its end without missing anything that has to happen.
import type { Act, Cue } from './act.js';
import type { Clock } from './clock.js';
import type { ActorPose } from './pose.js';
import type { Stage } from './stage.js';
import { worldToScreen } from '../game/iso.js';

/** What whoever started a deed wants to hear about it. */
export interface DeedHooks {
  /** The act has reached the part that waits: time to open the window it was about. */
  readonly ready?: () => void;
  /** The moment something bought or changed shows. */
  readonly reveal?: () => void;
  /** The act is over; `skipped` if it was cut short. */
  readonly over?: (skipped: boolean) => void;
}

// A frame longer than this counts as this long, so a stalled tab never jumps over half an act.
const LONGEST_FRAME_MS = 100;

/** A deed in progress. */
export class DeedPlay {
  readonly #cues: readonly Cue[];
  #next = 0;
  #last: number;
  #ready = false;
  #over = false;
  #skipped = false;

  constructor(private readonly stage: Stage, private readonly clock: Clock, private readonly act: Act, private readonly hooks: DeedHooks, private readonly seatDepth: number, now: number) {
    this.#cues = [...act.cues].sort((a, b) => a.at - b.at);
    this.#last = now;
    if (this.clock.ms > 0) {
      const skip = this.#from(this.clock.ms);
      this.stage.silent = true;
      try {
        for (const cue of this.#cues.slice(0, skip)) if (cue.must === true) cue.run(true);
      } finally {
        this.stage.silent = false;
      }
      this.#next = skip;
      if (this.clock.held !== null && this.clock.ms >= this.clock.held.from) this.#ready = true;
      this.#show(this.act.pose());
      this.act.tick();
    }
  }

  /** How far from where they really stand the guardian is drawn, in tiles. */
  get offset(): { readonly dx: number; readonly dy: number } {
    const { dx, dy } = this.stage.figure.pose;
    return { dx, dy };
  }

  /** The way the guardian was last seen to look. */
  get turn(): { readonly facing: 1 | -1; readonly back: boolean } {
    const { facing, back } = this.stage.figure.pose;
    return { facing, back };
  }

  /** Whether the guardian is lying down, so nothing should float over where their head would be. */
  get lying(): boolean {
    return Math.abs(this.stage.figure.pose.rot) > 0.6;
  }

  /** Whether the act is waiting for something, such as a window to be closed. */
  get waiting(): boolean {
    return this.#ready && this.clock.waiting;
  }

  /** The beat that is playing and how much of the whole has played; null while the act waits. */
  get progress(): { readonly beat: string; readonly t: number } | null {
    return this.waiting ? null : { beat: this.clock.beat, t: Math.min(1, this.clock.ms / this.clock.total) };
  }

  /** Plays on to this moment; false once the act is over. */
  update(now: number): boolean {
    if (this.#over) return false;
    const round = this.clock.advance(Math.min(LONGEST_FRAME_MS, Math.max(0, now - this.#last)));
    this.#last = now;
    const held = this.clock.held;
    if (round && held !== null) this.#next = this.#from(held.from);
    // Posed first, so whatever a cue throws starts from where the guardian is seen to be.
    this.#show(this.act.pose());
    this.act.tick();
    this.#fire();
    if (held !== null && !this.#ready && this.clock.ms >= held.from) {
      this.#ready = true;
      this.hooks.ready?.();
    }
    this.#over = this.clock.over;
    return !this.#over;
  }

  /** Lets go of what the act was waiting for, or has yet to wait for: it plays its last beat and ends. False if it waits for nothing. */
  letGo(): boolean {
    const held = this.clock.held;
    if (held === null || !this.clock.waiting) return false;
    this.clock.letGo();
    this.#next = Math.max(this.#next, this.#from(held.to));
    return true;
  }

  /** Hurries on to where the act waits for its window; false if there is nothing to hurry on to but its end. */
  hurry(): boolean {
    if (!this.clock.toHeld()) return false;
    const next = this.#from(this.clock.ms);
    for (const cue of this.#cues.slice(this.#next, next)) if (cue.must === true) cue.run(true);
    this.#next = Math.max(this.#next, next);
    return true;
  }

  /** Hurries to the end: whatever must happen still does, at once. */
  skip(): void {
    if (this.#over) return;
    this.#over = true;
    this.#skipped = true;
    for (const cue of this.#cues.slice(this.#next)) if (cue.must === true) cue.run(true);
    this.#next = this.#cues.length;
  }

  /** Clears the stage and stands the guardian up again. */
  end(): void {
    this.skip();
    this.act.end?.();
    this.stage.strike();
    this.stage.figure.rest();
    this.hooks.over?.(this.#skipped);
  }

  #fire(): void {
    let cue = this.#cues[this.#next];
    while (cue !== undefined && cue.at <= this.clock.ms) {
      cue.run(false);
      this.#next += 1;
      cue = this.#cues[this.#next];
    }
  }

  #from(ms: number): number {
    const i = this.#cues.findIndex((c) => c.at >= ms);
    return i < 0 ? this.#cues.length : i;
  }

  #show(pose: ActorPose): void {
    const { stage } = this;
    const calm = stage.reduced ? { ...pose, rot: pose.over > 0 ? pose.rot : 0, sx: 1, sy: 1, lift: pose.over > 0 ? pose.lift : 0 } : pose;
    const at = { x: stage.home.x + calm.dx, y: stage.home.y + calm.dy };
    const s = worldToScreen(at.x, at.y);
    stage.figure.root.setPosition(s.x, s.y).setDepth(calm.over > 0 ? this.seatDepth : stage.on.depthOf(at.x, at.y));
    stage.figure.show(calm);
  }
}
