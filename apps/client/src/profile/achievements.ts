// Achievement cards that slide in when a seal, a look, a rank or a streak reward is earned, one after another.
import { audio } from '../audio/engine.js';
import { el, h } from '../ui/dom.js';
import { t } from '../i18n/index.js';

const SHOW_MS = 4200;
const GAP_MS = 500;
const MAX_QUEUE = 8;

/** What an achievement card celebrates. */
export type AchievementKind = 'seal' | 'look' | 'rank' | 'streak';

export class Achievements {
  readonly #root = el('achievements', HTMLDivElement);
  readonly #queue: { title: string; name: string; kind: AchievementKind }[] = [];
  #busy = false;

  announce(kind: AchievementKind, name: string): void {
    if (this.#queue.length >= MAX_QUEUE) return;
    const title = t(kind === 'seal' ? 'achievement.seal' : kind === 'look' ? 'achievement.look' : kind === 'rank' ? 'achievement.rank' : 'streak.achievement');
    this.#queue.push({ title, name, kind });
    if (!this.#busy) this.#next();
  }

  #next(): void {
    const item = this.#queue.shift();
    if (item === undefined) {
      this.#busy = false;
      return;
    }
    this.#busy = true;
    const card = h('div', `achievement ${item.kind}`);
    card.setAttribute('role', 'status');
    const icon = h('span', 'achievement-icon');
    card.append(icon, h('span', 'achievement-text'));
    const text = card.lastElementChild;
    text?.append(h('b', '', item.title), h('span', '', item.name));
    this.#root.append(card);
    audio.play(item.kind === 'rank' ? 'rankUp' : 'coin');
    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => {
        card.remove();
        this.#next();
      }, GAP_MS);
    }, SHOW_MS);
  }
}
