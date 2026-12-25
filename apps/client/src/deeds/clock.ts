// Time inside a deed: which beat of its script is playing and how far through it is, with the easing every move uses.
import { DEED_TUNING, HELD_BEATS, SCRIPTS, type ScriptId } from '@byzantine-council/shared/city';

/** Keeps a share between 0 and 1. */
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
/** A value a share `t` of the way from `a` to `b`. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Eases in and out. */
export const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
/** Starts fast and settles. */
export const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3;
/** Starts slow and speeds up, like something falling. */
export const easeIn = (t: number): number => clamp01(t) ** 2;
/** Overshoots a little before it settles. */
export const easeBack = (t: number): number => {
  const k = clamp01(t) - 1;
  return 1 + 2.4 * k ** 3 + 1.4 * k ** 2;
};
/** Rises to 1 in the middle of a move and falls back to 0 at its end. */
export const hump = (t: number): number => Math.sin(Math.PI * clamp01(t));
/** A share of the way through the part of a move between `from` and `to`, both shares of the whole. */
export const part = (t: number, from: number, to: number): number => clamp01((t - from) / (to - from));

/** A value that passes through each `[time, value]` in turn, easing between them and holding still past either end. */
export function track(at: number, keys: readonly (readonly [number, number])[]): number {
  let [from, value] = keys[0] ?? [0, 0];
  for (const [to, next] of keys) {
    if (at < to) return from === to ? next : lerp(value, next, smooth((at - from) / (to - from)));
    [from, value] = [to, next];
  }
  return value;
}

/** A script's running time, beat by beat. A beat that waits for something goes round until it is let go. */
export class Clock {
  readonly script: ScriptId;
  /** How long the whole script lasts, its waiting beat played once. */
  readonly total: number;
  readonly #beats: readonly { readonly name: string; readonly from: number; readonly ms: number }[];
  /** When the beat that waits starts and ends; null for a script that never waits. */
  readonly held: { readonly from: number; readonly to: number } | null;
  #ms = 0;
  #letGo = false;

  constructor(script: ScriptId, lengths: Readonly<Record<string, number>> = DEED_TUNING.beats[script]) {
    this.script = script;
    let from = 0;
    this.#beats = SCRIPTS[script].map((name) => {
      const beat = { name, from, ms: lengths[name] ?? 0 };
      from += beat.ms;
      return beat;
    });
    this.total = from;
    const held = this.#beats.find((b) => b.name === HELD_BEATS[script]);
    this.held = held === undefined ? null : { from: held.from, to: held.from + held.ms };
  }

  /** Milliseconds into the script. */
  get ms(): number {
    return this.#ms;
  }

  /** The beat that is playing; the last one once they all have. */
  get beat(): string {
    return (this.#beats.find((b) => this.#ms < b.from + b.ms) ?? this.#beats[this.#beats.length - 1])?.name ?? '';
  }

  /** Whether the last beat has played. */
  get over(): boolean {
    return this.#ms >= this.total;
  }

  /** Whether the script is in, or still before, a beat that waits to be let go. */
  get waiting(): boolean {
    return this.held !== null && !this.#letGo;
  }

  /** Moves on by `ms`; true when a waiting beat went round to its start again. */
  advance(ms: number): boolean {
    this.#ms += ms;
    const held = this.held;
    if (held === null || this.#letGo || this.#ms < held.to) return false;
    this.#ms = held.from + ((this.#ms - held.from) % (held.to - held.from));
    return true;
  }

  /** Jumps straight to `ms` into the script (wrapping inside a held beat if waiting); true if already over. */
  fastForward(ms: number): boolean {
    if (ms <= 0) return false;
    this.#ms = ms;
    const held = this.held;
    if (held !== null && !this.#letGo && this.#ms >= held.to) {
      this.#ms = held.from + ((this.#ms - held.from) % (held.to - held.from));
    }
    return this.over;
  }

  /** Goes straight on to the beat that waits; false if there is none, or it has already got that far. */
  toHeld(): boolean {
    if (this.held === null || this.#letGo || this.#ms >= this.held.from) return false;
    this.#ms = this.held.from;
    return true;
  }

  /** Ends the waiting beat: the script goes straight on to what follows it. */
  letGo(): void {
    if (this.held === null || this.#letGo) return;
    this.#letGo = true;
    this.#ms = Math.max(this.#ms, this.held.to);
  }

  /** When a beat starts, in ms from the script's start. */
  from(beat: string): number {
    return this.#beat(beat).from;
  }

  /** How long a beat lasts. */
  lasts(beat: string): number {
    return this.#beat(beat).ms;
  }

  /** How far through a beat the script is: 0 before it, 1 after. */
  t(beat: string): number {
    const { from, ms } = this.#beat(beat);
    return clamp01((this.#ms - from) / ms);
  }

  /** The moment a share `t` of the way through a beat, in ms from the script's start. */
  at(beat: string, t: number): number {
    const { from, ms } = this.#beat(beat);
    return from + ms * t;
  }

  #beat(name: string): { readonly from: number; readonly ms: number } {
    const beat = this.#beats.find((b) => b.name === name);
    if (beat === undefined) throw new Error(`${this.script} has no beat called ${name}`);
    return beat;
  }
}
