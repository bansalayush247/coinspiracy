// Doing something, from the press of a button to its end: the guardian steps up and is held still, the act plays here
// and for everyone else in the room, and any key or tap hurries it to its end without losing what it was for.
import type { Vec2 } from '@byzantine-council/shared';
import type { Deed } from '@byzantine-council/shared/city';
import { deedBar } from '../ui/deedBar.js';
import type { DeedHooks } from './play.js';
import type { BoughtWith } from './roomActs.js';

/** The scene a guardian acts in. */
export interface DeedScene {
  /** Acts a deed out on this client's own guardian; false if there is nothing to act out. */
  act(deed: Deed, hooks: DeedHooks, bought?: BoughtWith): boolean;
  /** Walks this client's own guardian somewhere near, then calls `done`. */
  stepTo(to: Vec2, done: () => void): void;
  /** The beat the act is in and how much of the whole has played; null when none is, or while it waits for a window. */
  progress(): { readonly beat: string; readonly t: number } | null;
  letGo(): void;
  /** Hurries the act on to where its window opens; false if it has none ahead. */
  hurryDeed(): boolean;
  /** Ends the act at once. */
  skipDeed(): void;
}

/** One thing to do. */
export interface Doing {
  readonly deed: Deed;
  /** Where to step up to first. */
  readonly at?: Vec2;
  /** What the bar says in each beat; nothing for an act too short to need one. */
  readonly caption?: (beat: string) => string;
  readonly bought?: BoughtWith;
  /** The act waits from here: open the window it is about. */
  readonly ready?: () => void;
  /** The moment what was bought, or the good it did, shows. Called once however the act ends. */
  readonly reveal?: () => void;
  /** It is done; `skipped` if it was hurried. */
  readonly over?: (skipped: boolean) => void;
}

// A press this soon after starting is the press that started it, not one to hurry it.
const SETTLE_MS = 300;
const HURRY_KEYS: ReadonlySet<string> = new Set(['e', 'E', 'Escape', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D']);

interface Running {
  readonly doing: Doing;
  readonly since: number;
  // Whether the guardian has stepped up and the act has started.
  begun: boolean;
  waiting: boolean;
  hurried: boolean;
}

/** Runs one thing at a time for this client's own guardian. */
export class Doings {
  #now: Running | null = null;

  constructor(
    private readonly scene: DeedScene,
    private readonly send: (deed: Deed) => void,
    private readonly hold: (still: boolean) => void,
  ) {
    window.addEventListener('keydown', (e) => {
      if (this.#now === null || e.repeat || !HURRY_KEYS.has(e.key) || !this.#ready()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.hurry();
    }, { capture: true });
    window.addEventListener('pointerdown', () => {
      if (this.#now !== null && this.#ready()) this.hurry();
    });
  }

  /** Whether something is being done. */
  get busy(): boolean {
    return this.#now !== null;
  }

  /** Does something; whatever was being done before is finished at once. */
  start(doing: Doing): void {
    this.stop();
    const now: Running = { doing, since: performance.now(), begun: false, waiting: false, hurried: false };
    this.#now = now;
    this.hold(true);
    const begin = (): void => {
      if (this.#now !== now) return;
      now.begun = true;
      this.send(doing.deed);
      const acted = this.scene.act(doing.deed, {
        ready: () => {
          now.waiting = true;
          doing.ready?.();
        },
        ...(doing.reveal === undefined ? {} : { reveal: doing.reveal }),
        over: (skipped) => {
          this.#finish(now, skipped);
        },
      }, doing.bought);
      if (!acted) {
        doing.ready?.();
        doing.reveal?.();
        this.#finish(now, true);
        return;
      }
      const { caption } = doing;
      if (caption === undefined) return;
      const bar = deedBar();
      bar.onSkip = () => {
        this.hurry();
      };
      bar.follow(() => {
        const at = this.scene.progress();
        return at === null ? null : { text: caption(at.beat), t: at.t };
      });
    };
    if (doing.at === undefined) begin();
    else this.scene.stepTo(doing.at, begin);
  }

  /** The window an act was waiting for has closed: the act plays its last beat. */
  letGo(): void {
    const now = this.#now;
    if (now === null || !now.waiting) return;
    now.waiting = false;
    this.send({ deed: 'done' });
    this.scene.letGo();
  }

  /** Hurries what is being done: on to its window if one is to open, else to its end. What it was for still happens. */
  hurry(): void {
    const now = this.#now;
    if (now === null || now.waiting || now.hurried || this.scene.hurryDeed()) return;
    now.hurried = true;
    this.send({ deed: 'done' });
    this.scene.skipDeed();
  }

  /** Finishes whatever is being done, ready for something else or to leave. */
  stop(): void {
    const now = this.#now;
    if (now === null) return;
    if (now.begun) this.scene.skipDeed();
    this.#finish(now, true);
  }

  // Keys and taps hurry an act only once it is under way and no window is open over it.
  #ready(): boolean {
    const now = this.#now;
    return now !== null && now.begun && !now.waiting && performance.now() - now.since > SETTLE_MS;
  }

  #finish(now: Running, skipped: boolean): void {
    if (this.#now !== now) return;
    this.#now = null;
    deedBar().hide();
    this.hold(false);
    now.doing.over?.(skipped);
  }
}
