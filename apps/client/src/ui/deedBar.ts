// The slim bar under an act: what is happening right now, how far along it is, and a button to finish at once.
import { el } from './dom.js';

/** Where an act has got to: what to say about it, and how much of it has played, from 0 to 1. */
export interface DeedProgress {
  readonly text: string;
  readonly t: number;
}

/** The page's one act bar. */
export class DeedBar {
  readonly #root = el('deed-bar', HTMLDivElement);
  readonly #step = el('deed-step', HTMLParagraphElement);
  readonly #fill = el('deed-fill', HTMLElement);
  #frame = 0;
  /** Called when the button to finish at once is pressed. */
  onSkip: () => void = () => undefined;

  constructor() {
    el('deed-skip', HTMLButtonElement).addEventListener('click', () => {
      this.onSkip();
    });
  }

  /** Follows an act for as long as `progress` has something to say; null hides the bar until it does again. */
  follow(progress: () => DeedProgress | null): void {
    cancelAnimationFrame(this.#frame);
    const show = (): void => {
      const now = progress();
      this.#root.hidden = now === null;
      if (now !== null) {
        if (this.#step.textContent !== now.text) this.#step.textContent = now.text;
        this.#fill.style.transform = `scaleX(${now.t.toFixed(3)})`;
      }
      this.#frame = requestAnimationFrame(show);
    };
    show();
  }

  /** Puts the bar away. */
  hide(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#root.hidden = true;
  }
}

let bar: DeedBar | null = null;

/** The page's act bar, made on first use. */
export function deedBar(): DeedBar {
  bar ??= new DeedBar();
  return bar;
}
