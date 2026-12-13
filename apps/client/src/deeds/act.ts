// What every act is made of: how the guardian is held, what moves around them, and what happens at set moments.
import type { ActorPose } from './pose.js';

/**
 * Something that happens once, at a moment of the script. One that `must` happen does even when the act is skipped;
 * it is told so, to leave out the sparks and sounds that only make sense one at a time.
 */
export interface Cue {
  readonly at: number;
  readonly run: (hurried: boolean) => void;
  readonly must?: boolean;
}

/** A deed as it is acted out on one stage. */
export interface Act {
  /** How the guardian is held right now. */
  readonly pose: () => ActorPose;
  /** Moves everything else to where it is right now; called after the guardian has been posed. */
  readonly tick: () => void;
  readonly cues: readonly Cue[];
  /** Puts back whatever the act moved that stays in the room. */
  readonly end?: () => void;
}
