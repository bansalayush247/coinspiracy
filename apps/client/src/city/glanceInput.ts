// How a driver asks to look aside: Z and X held for the left and the right window, or the view dragged with a mouse or a
// finger toward what they want to see. It comes back by itself when they let go.
import type { Glance } from '../drive/look.js';
import { isEditable } from '../game/input.js';

type Way = -1 | 1;

const KEYS: Readonly<Record<string, Way>> = { KeyZ: -1, KeyX: 1 };
// Dragged by this share of the page's width, the view is turned as far as a side window; never less than so many pixels.
const DRAG = { share: 0.42, least: 150 } as const;

/** Listens for a driver looking aside, or somebody on foot dragging the view round, while `enabled`. */
export class GlanceInput {
  readonly #held = new Set<Way>();
  #pointer: number | null = null;
  #from = 0;
  #by = 0;
  #at = 0;
  #seen = 0;
  #enabled = false;

  /** `view` is what can be dragged: the view from the driver's seat. */
  constructor(view: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      const way = KEYS[e.code];
      if (way === undefined || !this.#enabled || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      this.#held.add(way);
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      const way = KEYS[e.code];
      if (way !== undefined) this.#held.delete(way);
    });
    window.addEventListener('blur', () => {
      this.clear();
    });
    view.addEventListener('pointerdown', (e) => {
      if (!this.#enabled || this.#pointer !== null || e.button !== 0) return;
      this.#pointer = e.pointerId;
      this.#from = e.clientX;
      this.#by = 0;
      this.#seen = e.clientX;
      this.#at = e.clientX;
      view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.#pointer) return;
      this.#at = e.clientX;
      this.#by = (e.clientX - this.#from) / Math.max(DRAG.least, window.innerWidth * DRAG.share);
    });
    const release = (e: PointerEvent): void => {
      if (e.pointerId === this.#pointer) this.#pointer = null;
    };
    for (const over of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) view.addEventListener(over, release);
    // Pinching on a trackpad would otherwise enlarge the whole page.
    view.addEventListener('wheel', (e) => {
      e.preventDefault();
    }, { passive: false });
  }

  /** Whether the driver is looking through the windscreen; nothing is asked for otherwise. */
  set enabled(on: boolean) {
    this.#enabled = on;
    if (!on) this.clear();
  }

  /** What they ask to see at this moment. */
  get now(): Glance {
    const left = this.#held.has(-1);
    const right = this.#held.has(1);
    return { aside: left === right ? 0 : left ? -1 : 1, drag: this.#pointer === null ? null : this.#by };
  }

  /** How far the view was dragged since this was last asked, as a share of the page's width. */
  dragged(): number {
    if (this.#pointer === null) return 0;
    const by = (this.#at - this.#seen) / Math.max(1, window.innerWidth);
    this.#seen = this.#at;
    return by;
  }

  /** Lets go of everything, as when the window is left. */
  clear(): void {
    this.#held.clear();
    this.#pointer = null;
  }
}
