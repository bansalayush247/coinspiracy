// Asks a player who comes back to a story night they left partway through whether to carry on from where they left
// off or start again. The server keeps the checkpoint; this only asks.
import type { StoryAct } from '@byzantine-council/shared/city';
import { t } from '../i18n/index.js';
import { storyT } from '../i18n/story.js';
import { el } from '../ui/dom.js';

export type CarryOnChoice = 'resume' | 'fresh';

export class CarryOn {
  readonly #root = el('carry-on', HTMLElement);
  #answer: ((choice: CarryOnChoice | null) => void) | null = null;

  constructor() {
    el('carry-on-resume', HTMLButtonElement).addEventListener('click', () => {
      this.#close('resume');
    });
    el('carry-on-fresh', HTMLButtonElement).addEventListener('click', () => {
      this.#close('fresh');
    });
    el('carry-on-close', HTMLButtonElement).addEventListener('click', () => {
      this.#close(null);
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.#close(null);
    });
  }

  /** Shows the question for an act and the step it was left at; resolves with the answer, or null if it was closed. */
  ask(act: StoryAct, step: string): Promise<CarryOnChoice | null> {
    this.#close(null);
    el('carry-on-left', HTMLElement).textContent = t('carryOn.left', { title: storyT(act.title) });
    const objective = act.objectives[step];
    const where = el('carry-on-where', HTMLElement);
    where.hidden = objective === undefined;
    where.textContent = objective === undefined ? '' : t('carryOn.where', { objective: storyT(objective) });
    this.#root.hidden = false;
    el('carry-on-resume', HTMLButtonElement).focus({ preventScroll: true });
    return new Promise((resolve) => {
      this.#answer = resolve;
    });
  }

  #close(choice: CarryOnChoice | null): void {
    this.#root.hidden = true;
    const answer = this.#answer;
    this.#answer = null;
    answer?.(choice);
  }
}
