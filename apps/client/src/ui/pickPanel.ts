// A small window for choosing one thing from a few, used indoors: a book from the shelf (then read page by page), a
// notice on a board, or something to cook in the kitchen.
import { audio } from '../audio/engine.js';
import { BOOK_COLORS, bookText, loadBooks, type BookId } from '../i18n/books.js';
import { t } from '../i18n/index.js';
import { loadNotices, noticeText } from '../i18n/notices.js';
import { el, h } from './dom.js';

/** One choice in the window: its label, an optional line under it, its colour, and what picking it does. */
export interface PickOption {
  readonly label: string;
  readonly sub?: string;
  readonly color: string;
  readonly pick: () => void;
}

/** One YouTube channel/video shown on the indoor TV. */
export interface TvChannel {
  readonly title: string;
  readonly channel: string;
  readonly videoId: string;
  readonly color: string;
}

interface CookStep {
  readonly prompt: string;
  readonly action: string;
  readonly taps: number;
}

const COOK_RECIPES: Readonly<Record<string, { readonly icon: string; readonly steps: readonly CookStep[] }>> = {
  'cook.tea': {
    icon: '🫖',
    steps: [
      { prompt: 'Boil fresh water in the kettle', action: 'Boil water', taps: 1 },
      { prompt: 'Steep the tea leaves and swirl', action: 'Swirl pot', taps: 3 },
      { prompt: 'Pour into a warm cup', action: 'Pour tea', taps: 1 },
    ],
  },
  'cook.toast': {
    icon: '🍞',
    steps: [
      { prompt: 'Slice thick bread and warm the pan', action: 'Toast bread', taps: 1 },
      { prompt: 'Flip until golden and crisp', action: 'Flip toast', taps: 2 },
      { prompt: 'Spread berry jam on top', action: 'Spread jam', taps: 1 },
    ],
  },
  'cook.soup': {
    icon: '🍜',
    steps: [
      { prompt: 'Simmer broth with ginger and greens', action: 'Add broth', taps: 1 },
      { prompt: 'Stir the noodles gently', action: 'Stir pot', taps: 3 },
      { prompt: 'Ladle steaming soup into a bowl', action: 'Serve soup', taps: 1 },
    ],
  },
};

const DEFAULT_RECIPE = {
  icon: '🍳',
  steps: [
    { prompt: 'Prep the ingredients', action: 'Prep', taps: 1 },
    { prompt: 'Stir over a warm flame', action: 'Stir', taps: 3 },
    { prompt: 'Plate it up', action: 'Serve', taps: 1 },
  ],
} as const;

// What the window reads out: a heading, who it is by, and its pages.
interface Readable {
  readonly title: string;
  readonly by: string;
  readonly pages: readonly string[];
}

const QUEST_COLOR = '#e0b84a';
const NOTE_COLORS = ['#e8d9a8', '#cfe3c4', '#f2c6b4', '#c9d8ef', '#f0e0a0'] as const;

/** The one pick window on the page. */
export class PickPanel {
  readonly #root = el('pick', HTMLElement);
  readonly #title = el('pick-title', HTMLHeadingElement);
  readonly #hint = el('pick-hint', HTMLParagraphElement);
  readonly #list = el('pick-list', HTMLDivElement);
  readonly #book = el('pick-book', HTMLElement);
  readonly #by = el('pick-by', HTMLParagraphElement);
  readonly #page = el('pick-page', HTMLParagraphElement);
  readonly #count = el('pick-count', HTMLSpanElement);
  readonly #prev = el('pick-prev', HTMLButtonElement);
  readonly #next = el('pick-next', HTMLButtonElement);
  readonly #shelf = el('pick-shelf', HTMLButtonElement);
  readonly #turnRow = el('pick-turn', HTMLDivElement);
  readonly #cook = el('pick-cook', HTMLDivElement);
  readonly #cookStage = el('pick-cook-stage', HTMLDivElement);
  readonly #cookPot = el('pick-cook-pot', HTMLDivElement);
  readonly #cookStep = el('pick-cook-step', HTMLParagraphElement);
  readonly #cookFill = el('pick-cook-fill', HTMLDivElement);
  readonly #cookAct = el('pick-cook-act', HTMLButtonElement);
  readonly #tv = el('pick-tv', HTMLDivElement);
  readonly #tvScreen = el('pick-tv-screen', HTMLDivElement);
  #tvFrame: HTMLIFrameElement | null = null;
  #reading: { words: () => Readable; page: number } | null = null;
  #back: () => void = () => undefined;
  #cookPulse: number | null = null;
  #cookTap: () => void = () => undefined;
  /** Called once each time the window closes. */
  onClosed: () => void = () => undefined;

  constructor() {
    el('pick-close', HTMLButtonElement).addEventListener('click', () => {
      this.close();
    });
    this.#shelf.addEventListener('click', () => {
      this.#stopTv();
      this.#back();
    });
    this.#cookAct.addEventListener('click', () => {
      this.#cookTap();
    });
    this.#prev.addEventListener('click', () => {
      this.#turn(-1);
    });
    this.#next.addEventListener('click', () => {
      this.#turn(1);
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowLeft' && this.#reading !== null) this.#turn(-1);
      else if (e.key === 'ArrowRight' && this.#reading !== null) this.#turn(1);
    });
  }

  /** Whether the window is showing. */
  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Shows a list of choices under a title. */
  choose(title: string, hint: string, options: readonly PickOption[]): void {
    this.#stopTv();
    this.#reading = null;
    this.#title.textContent = title;
    this.#hint.textContent = hint;
    this.#hint.hidden = false;
    this.#hideSubViews();
    this.#shelf.hidden = true;
    this.#list.hidden = false;
    this.#list.replaceChildren(
      ...options.map((o) => {
        const b = h('button', 'pick-option');
        b.type = 'button';
        const spine = h('span', 'pick-spine');
        spine.style.background = o.color;
        const words = h('span', 'pick-words');
        words.append(h('span', 'pick-label', o.label));
        if (o.sub !== undefined) words.append(h('span', 'pick-sub', o.sub));
        b.append(spine, words);
        b.addEventListener('click', () => {
          audio.play('click');
          o.pick();
        });
        return b;
      }),
    );
    this.#show();
    this.#list.querySelector('button')?.focus();
  }

  /** Shows a bookshelf holding these books, in the player's language once it has loaded. */
  async openShelf(books: readonly BookId[]): Promise<void> {
    await loadBooks();
    this.#back = () => void this.openShelf(books);
    this.#shelf.textContent = t('books.all');
    this.choose(
      t('books.title'),
      t('books.pick'),
      books.map((id) => {
        const book = bookText(id);
        return {
          label: book.title,
          sub: t('books.by', { author: book.author }),
          color: BOOK_COLORS[id],
          pick: () => {
            this.#read(() => {
              const b = bookText(id);
              return { title: b.title, by: t('books.by', { author: b.author }), pages: b.pages };
            });
          },
        };
      }),
    );
  }

  /** Shows a notice board titled `title`: today's quests first, then these notices, each opened to read. */
  async openBoard(title: string, notices: readonly string[], onQuests: () => void): Promise<void> {
    await loadNotices();
    this.#back = () => void this.openBoard(title, notices, onQuests);
    this.#shelf.textContent = t('board.all');
    const pinned = notices.flatMap((id, i) => {
      const n = noticeText(id);
      if (n === null) return [];
      return [{
        label: n.title,
        sub: t('board.from', { who: n.from }),
        color: NOTE_COLORS[i % NOTE_COLORS.length] ?? '#e8d9a8',
        pick: () => {
          this.#read(() => {
            const w = noticeText(id) ?? n;
            return { title: w.title, by: t('board.from', { who: w.from }), pages: [w.body] };
          });
        },
      }];
    });
    this.choose(title, t('board.pick'), [{ label: t('board.quests'), sub: t('board.questsSub'), color: QUEST_COLOR, pick: onQuests }, ...pinned]);
  }

  /** Runs a short step-by-step interactive activity (`steps` + `icon`), calling `onDone` when finished. */
  openActivity(title: string, icon: string, steps: readonly CookStep[], onDone: () => void, stepSound: 'stepWood' | 'click' = 'click'): void {
    const totalTaps = steps.reduce((sum, s) => sum + s.taps, 0);
    let stepIndex = 0;
    let stepTaps = 0;
    let doneTaps = 0;
    this.#stopTv();
    this.#reading = null;
    this.#title.textContent = title;
    this.#hint.hidden = true;
    this.#list.hidden = true;
    this.#hideSubViews();
    this.#shelf.hidden = true;
    this.#cook.hidden = false;
    this.#cookPot.textContent = icon;
    const render = (): void => {
      const step = steps[stepIndex];
      if (step === undefined) return;
      const remaining = step.taps - stepTaps;
      this.#cookStep.textContent = `Step ${String(stepIndex + 1)}/${String(steps.length)}: ${step.prompt}`;
      this.#cookAct.textContent = remaining > 1 ? `${step.action} (${String(remaining)}×)` : step.action;
      this.#cookFill.style.width = `${String(Math.round((doneTaps / totalTaps) * 100))}%`;
    };
    this.#cookTap = () => {
      const step = steps[stepIndex];
      if (step === undefined) return;
      stepTaps += 1;
      doneTaps += 1;
      this.#cookStage.classList.add('is-active');
      if (this.#cookPulse !== null) window.clearTimeout(this.#cookPulse);
      this.#cookPulse = window.setTimeout(() => {
        this.#cookStage.classList.remove('is-active');
        this.#cookPulse = null;
      }, 200);
      if (stepTaps >= step.taps) {
        stepIndex += 1;
        stepTaps = 0;
      }
      if (stepIndex >= steps.length) {
        this.#cookFill.style.width = '100%';
        audio.play('taskDone');
        this.close();
        onDone();
        return;
      }
      audio.play(stepSound);
      render();
    };
    render();
    this.#show();
    this.#cookAct.focus();
  }

  /** Runs a short step-by-step cooking mini-activity for `dishKey`, calling `onDone` when finished. */
  openCooking(dishLabel: string, dishKey: string, onDone: () => void): void {
    const recipe = COOK_RECIPES[dishKey] ?? DEFAULT_RECIPE;
    this.openActivity(dishLabel, recipe.icon, recipe.steps, onDone, 'stepWood');
  }

  /** Opens the TV channel list and embeds YouTube videos cleanly inside the modal. */
  openTv(channels: readonly TvChannel[], onChronicle: (() => boolean) | null): void {
    this.#back = () => {
      this.openTv(channels, onChronicle);
    };
    this.#shelf.textContent = 'Channels';
    const options: PickOption[] = channels.map((ch) => ({
      label: ch.title,
      sub: ch.channel,
      color: ch.color,
      pick: () => {
        this.#stopTv();
        this.#reading = null;
        this.#title.textContent = ch.title;
        this.#hint.textContent = ch.channel;
        this.#hint.hidden = false;
        this.#list.hidden = true;
        this.#hideSubViews();
        this.#tv.hidden = false;
        this.#shelf.hidden = false;
        audio.setDialogueOpen(true);
        const frame = document.createElement('iframe');
        frame.id = 'pick-tv-frame';
        frame.title = ch.title;
        frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.allowFullscreen = true;
        frame.src = `https://www.youtube-nocookie.com/embed/${ch.videoId}?autoplay=1&rel=0`;
        this.#tvScreen.replaceChildren(frame);
        this.#tvFrame = frame;
        this.#shelf.focus();
      },
    }));
    if (onChronicle !== null) {
      options.push({
        label: 'Port Concord Chronicle',
        sub: 'Read the latest unlocked chapter',
        color: QUEST_COLOR,
        pick: () => {
          if (onChronicle()) this.close();
        },
      });
    }
    this.choose('Port Concord TV', 'Pick a channel to watch.', options);
  }

  /** Closes the window. */
  close(): void {
    if (this.#root.hidden) return;
    this.#stopTv();
    this.#cookTap = () => undefined;
    this.#root.hidden = true;
    this.#reading = null;
    this.onClosed();
  }

  #hideSubViews(): void {
    this.#book.hidden = true;
    this.#cook.hidden = true;
    this.#tv.hidden = true;
  }

  #stopTv(): void {
    if (this.#tvFrame !== null) {
      this.#tvFrame.remove();
      this.#tvFrame = null;
      audio.setDialogueOpen(false);
    }
  }

  #read(words: () => Readable): void {
    this.#stopTv();
    this.#reading = { words, page: 0 };
    this.#hint.hidden = true;
    this.#list.hidden = true;
    this.#hideSubViews();
    this.#book.hidden = false;
    this.#shelf.hidden = false;
    this.#renderPage();
    (this.#turnRow.hidden ? this.#shelf : this.#next).focus();
  }

  #turn(step: number): void {
    const r = this.#reading;
    if (r === null) return;
    const pages = r.words().pages.length;
    const page = Math.max(0, Math.min(pages - 1, r.page + step));
    if (page === r.page) return;
    r.page = page;
    audio.play('click');
    this.#renderPage();
  }

  #renderPage(): void {
    const r = this.#reading;
    if (r === null) return;
    const words = r.words();
    this.#title.textContent = words.title;
    this.#by.textContent = words.by;
    this.#page.textContent = words.pages[r.page] ?? '';
    this.#count.textContent = t('books.page', { n: String(r.page + 1), total: String(words.pages.length) });
    this.#prev.disabled = r.page === 0;
    this.#next.disabled = r.page === words.pages.length - 1;
    this.#turnRow.hidden = words.pages.length < 2;
  }

  #show(): void {
    this.#root.hidden = false;
    this.#root.focus();
  }
}

let panel: PickPanel | null = null;

/** The page's pick window, made on first use. */
export function pickPanel(): PickPanel {
  panel ??= new PickPanel();
  return panel;
}
