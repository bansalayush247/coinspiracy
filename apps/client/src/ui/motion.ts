// Small movements for things on the page: a class whose animation plays from its start, and a number that counts to its
// new value instead of jumping there.

/** Whether the player has asked their device for less movement. */
export const prefersCalm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts a class on an element so that its animation plays from the start, even if the class is already there. */
export function replay(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  // Reading the layout makes the browser notice the class has gone before it comes back.
  node.getBoundingClientRect();
  node.classList.add(cls);
}

const ROLL_MS = 700;

/** A number on the page that counts to its new value, lighting up for a moment on the way. */
export class RollingNumber {
  #shown: number | null = null;
  #from = 0;
  #goal = 0;
  #since = 0;
  #frame: number | null = null;
  #text: (n: number) => string = String;

  constructor(private readonly node: HTMLElement) {}

  /** Shows a value, worded by `text`: counted to from the one there now, or simply written if there is none. */
  show(value: number, text: (n: number) => string): void {
    this.#text = text;
    const shown = this.#shown;
    if (shown === null || prefersCalm()) {
      this.#stop();
      this.#goal = value;
      this.#write(value);
      return;
    }
    if (value === this.#goal) {
      this.#write(shown);
      return;
    }
    this.#from = shown;
    this.#goal = value;
    this.#since = performance.now();
    this.node.classList.remove(value > shown ? 'went-down' : 'went-up');
    replay(this.node, value > shown ? 'went-up' : 'went-down');
    this.#frame ??= requestAnimationFrame(this.#step);
  }

  /** Forgets the number there now, so the next one is simply written. */
  forget(): void {
    this.#stop();
    this.#shown = null;
    this.node.classList.remove('went-up', 'went-down');
  }

  readonly #step = (now: number): void => {
    const t = Math.min(1, Math.max(0, (now - this.#since) / ROLL_MS));
    this.#write(Math.round(this.#from + (this.#goal - this.#from) * (1 - (1 - t) ** 3)));
    this.#frame = t < 1 ? requestAnimationFrame(this.#step) : null;
  };

  #write(n: number): void {
    this.#shown = n;
    this.node.textContent = this.#text(n);
  }

  #stop(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }
}
