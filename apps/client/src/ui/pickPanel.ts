import { audio } from '../audio/engine.js';
import { BOOK_COLORS, bookText, loadBooks, type BookId } from '../i18n/books.js';
import { t } from '../i18n/index.js';
import { loadNotices, noticeText } from '../i18n/notices.js';
import { el, h } from './dom.js';
import { svg } from './svg.js';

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
    icon: 'tea',
    steps: [
      { prompt: 'Boil fresh water in the kettle', action: 'Boil water', taps: 1 },
      { prompt: 'Steep the tea leaves and swirl', action: 'Swirl pot', taps: 3 },
      { prompt: 'Pour into a warm cup', action: 'Pour tea', taps: 1 },
    ],
  },
  'cook.toast': {
    icon: 'toast',
    steps: [
      { prompt: 'Slice thick bread and warm the pan', action: 'Toast bread', taps: 1 },
      { prompt: 'Flip until golden and crisp', action: 'Flip toast', taps: 2 },
      { prompt: 'Spread berry jam on top', action: 'Spread jam', taps: 1 },
    ],
  },
  'cook.soup': {
    icon: 'soup',
    steps: [
      { prompt: 'Simmer broth with ginger and greens', action: 'Add broth', taps: 1 },
      { prompt: 'Stir the noodles gently', action: 'Stir pot', taps: 3 },
      { prompt: 'Ladle steaming soup into a bowl', action: 'Serve soup', taps: 1 },
    ],
  },
};

const DEFAULT_RECIPE = {
  icon: 'pan',
  steps: [
    { prompt: 'Prep the ingredients', action: 'Prep', taps: 1 },
    { prompt: 'Stir over a warm flame', action: 'Stir', taps: 3 },
    { prompt: 'Plate it up', action: 'Serve', taps: 1 },
  ],
} as const;

const STEAM_ICONS = new Set(['tea', 'toast', 'soup', 'pan', '🫖', '🍞', '🍜', '🍳']);

interface Readable {
  readonly title: string;
  readonly by: string;
  readonly pages: readonly string[];
}

const QUEST_COLOR = '#ffd27a';
const NOTE_COLORS = ['#e8d9a8', '#cfe3c4', '#f2c6b4', '#c9d8ef', '#f0e0a0'] as const;

// Draws an inline SVG emblem for indoor activities so no emoji labels appear in the UI.
function activityArt(icon: string): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 64 64', class: 'pick-cook-svg', 'aria-hidden': 'true', focusable: 'false' });
  switch (icon) {
    case 'tea':
    case '🫖':
      root.append(
        svg('path', { d: 'M18 32c0-7 6-12 14-12s14 5 14 12c0 8-5 15-14 15s-14-7-14-15Z', fill: '#d87a52', stroke: '#ffd27a', 'stroke-width': 2 }),
        svg('path', { d: 'M46 28c6 0 9 3 9 7s-3 7-9 7', fill: 'none', stroke: '#ffd27a', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
        svg('path', { d: 'M18 35l-8-7 2-3 8 5', fill: '#d87a52', stroke: '#ffd27a', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        svg('ellipse', { cx: 32, cy: 20, rx: 7, ry: 2.5, fill: '#ffd27a' }),
        svg('circle', { cx: 32, cy: 16, r: 2.2, fill: '#fff1de' }),
      );
      return root;
    case 'toast':
    case '🍞':
      root.append(
        svg('path', { d: 'M16 26c0-7 7-12 16-12s16 5 16 12c0 3-2 5-3 6v16a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3V32c-1-1-3-3-3-6Z', fill: '#e0a85c', stroke: '#8c5328', 'stroke-width': 2 }),
        svg('path', { d: 'M21 27c0-4 5-7 11-7s11 3 11 7v17H21Z', fill: '#f6dcb0' }),
        svg('ellipse', { cx: 32, cy: 33, rx: 7, ry: 5, fill: '#d9584a' }),
      );
      return root;
    case 'soup':
    case '🍜':
      root.append(
        svg('path', { d: 'M12 31h40c0 12-8 19-20 19s-20-7-20-19Z', fill: '#5fd3b0', stroke: '#fff1de', 'stroke-width': 2 }),
        svg('ellipse', { cx: 32, cy: 31, rx: 20, ry: 5, fill: '#ffd27a' }),
        svg('path', { d: 'M21 31c4 2 8-2 12 0s7 2 10 0', fill: 'none', stroke: '#d8694a', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
        svg('path', { d: 'M22 50h20v4H22Z', fill: '#2e8a72', rx: 2 }),
      );
      return root;
    case '🩺':
      root.append(
        svg('rect', { x: 14, y: 20, width: 36, height: 28, rx: 6, fill: '#fff1de', stroke: '#5fd3b0', 'stroke-width': 2.5 }),
        svg('path', { d: 'M25 20v-4a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4', fill: 'none', stroke: '#5fd3b0', 'stroke-width': 2.5 }),
        svg('path', { d: 'M32 27v14M25 34h14', stroke: '#ff6b4a', 'stroke-width': 4, 'stroke-linecap': 'round' }),
      );
      return root;
    case '🕯️':
      root.append(
        svg('rect', { x: 16, y: 46, width: 32, height: 5, rx: 2.5, fill: '#b8862f' }),
        svg('rect', { x: 20, y: 28, width: 7, height: 18, rx: 2, fill: '#fff1de' }),
        svg('rect', { x: 28.5, y: 22, width: 7, height: 24, rx: 2, fill: '#fff1de' }),
        svg('rect', { x: 37, y: 30, width: 7, height: 16, rx: 2, fill: '#fff1de' }),
        svg('path', { d: 'M23.5 19c2 3 2 6 0 7-2-1-2-4 0-7ZM32 13c2 3 2 6 0 7-2-1-2-4 0-7ZM40.5 21c2 3 2 6 0 7-2-1-2-4 0-7Z', fill: '#ffd27a' }),
      );
      return root;
    case '🪔':
      root.append(
        svg('path', { d: 'M14 38c4 9 11 13 18 13s14-4 18-13H14Z', fill: '#d89b38', stroke: '#ffd27a', 'stroke-width': 2 }),
        svg('path', { d: 'M46 38l8-4-4 7Z', fill: '#d89b38' }),
        svg('path', { d: 'M51 22c3.5 5 3.5 9 0 11-3.5-2-3.5-6 0-11Z', fill: '#ff8a5c' }),
        svg('path', { d: 'M51 25c1.8 3 1.8 5 0 6.5-1.8-1.5-1.8-3.5 0-6.5Z', fill: '#ffd27a' }),
      );
      return root;
    case '🪷':
      root.append(
        svg('ellipse', { cx: 32, cy: 46, rx: 20, ry: 6, fill: '#5fd3b0', opacity: 0.25 }),
        svg('path', { d: 'M32 16c6 8 6 18 0 25-6-7-6-17 0-25Z', fill: '#ff9c74' }),
        svg('path', { d: 'M22 23c6 5 8 13 7 18-7-2-10-10-7-18ZM42 23c-6 5-8 13-7 18 7-2 10-10 7-18Z', fill: '#ffd27a', opacity: 0.9 }),
        svg('path', { d: 'M14 33c7 1 12 5 14 9-8 1-14-3-14-9ZM50 33c-7 1-12 5-14 9 8 1 14-3 14-9Z', fill: '#ff8a9a', opacity: 0.8 }),
      );
      return root;
    default:
      root.append(
        svg('ellipse', { cx: 28, cy: 36, rx: 16, ry: 8, fill: '#392a4d', stroke: '#ffd27a', 'stroke-width': 2 }),
        svg('path', { d: 'M44 36l11-4', stroke: '#ffd27a', 'stroke-width': 3.5, 'stroke-linecap': 'round' }),
        svg('circle', { cx: 28, cy: 35, r: 5, fill: '#fff1de' }),
        svg('circle', { cx: 29, cy: 35, r: 2.5, fill: '#ff8a5c' }),
      );
      return root;
  }
}

/** The one pick window on the page. */
export class PickPanel {
  readonly #root = el('pick', HTMLElement);
  readonly #eyebrow = el('pick-eyebrow', HTMLParagraphElement);
  readonly #title = el('pick-title', HTMLHeadingElement);
  readonly #hint = el('pick-hint', HTMLParagraphElement);
  readonly #list = el('pick-list', HTMLDivElement);
  readonly #book = el('pick-book', HTMLElement);
  readonly #by = el('pick-by', HTMLParagraphElement);
  readonly #page = el('pick-page', HTMLParagraphElement);
  readonly #count = el('pick-count', HTMLSpanElement);
  readonly #prev = el('pick-prev', HTMLButtonElement);
  readonly #next = el('pick-next', HTMLButtonElement);
  readonly #actions = el('pick-actions', HTMLDivElement);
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
  choose(title: string, hint: string, options: readonly PickOption[], eyebrow?: string): void {
    this.#stopTv();
    this.#reading = null;
    this.#setEyebrow(eyebrow);
    this.#title.textContent = title;
    this.#hint.textContent = hint;
    this.#hint.hidden = hint === '';
    this.#hideSubViews();
    this.#shelf.hidden = true;
    this.#actions.hidden = true;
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
            this.#read(t('pick.library'), () => {
              const b = bookText(id);
              return { title: b.title, by: t('books.by', { author: b.author }), pages: b.pages };
            });
          },
        };
      }),
      t('pick.library'),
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
          this.#read(t('city.useBoard'), () => {
            const w = noticeText(id) ?? n;
            return { title: w.title, by: t('board.from', { who: w.from }), pages: [w.body] };
          });
        },
      }];
    });
    this.choose(
      title,
      t('board.pick'),
      [{ label: t('board.quests'), sub: t('board.questsSub'), color: QUEST_COLOR, pick: onQuests }, ...pinned],
      t('city.useBoard'),
    );
  }

  /** Runs a short step-by-step interactive activity (`steps` + `icon`), calling `onDone` when finished. */
  openActivity(title: string, icon: string, steps: readonly CookStep[], onDone: () => void, stepSound: 'stepWood' | 'click' = 'click', eyebrow?: string): void {
    const totalTaps = steps.reduce((sum, s) => sum + s.taps, 0);
    let stepIndex = 0;
    let stepTaps = 0;
    let doneTaps = 0;
    this.#stopTv();
    this.#reading = null;
    this.#setEyebrow(eyebrow);
    this.#title.textContent = title;
    this.#hint.hidden = true;
    this.#list.hidden = true;
    this.#hideSubViews();
    this.#shelf.hidden = true;
    this.#actions.hidden = true;
    this.#cook.hidden = false;
    this.#cookStage.dataset['kind'] = STEAM_ICONS.has(icon) ? 'steam' : 'calm';
    this.#cookPot.replaceChildren(activityArt(icon));
    const render = (): void => {
      const step = steps[stepIndex];
      if (step === undefined) return;
      const remaining = step.taps - stepTaps;
      this.#cookStep.textContent = t('pick.step', { n: String(stepIndex + 1), total: String(steps.length), prompt: step.prompt });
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
  }

  /** Runs a short step-by-step cooking mini-activity for `dishKey`, calling `onDone` when finished. */
  openCooking(dishLabel: string, dishKey: string, onDone: () => void): void {
    const recipe = COOK_RECIPES[dishKey] ?? DEFAULT_RECIPE;
    this.openActivity(dishLabel, recipe.icon, recipe.steps, onDone, 'stepWood', t('cook.title'));
  }

  /** Opens the TV channel list and embeds YouTube videos cleanly inside the modal. */
  openTv(channels: readonly TvChannel[], onChronicle: (() => boolean) | null): void {
    this.#back = () => {
      this.openTv(channels, onChronicle);
    };
    this.#shelf.textContent = t('pick.tvChannels');
    const options: PickOption[] = channels.map((ch) => ({
      label: ch.title,
      sub: ch.channel,
      color: ch.color,
      pick: () => {
        this.#stopTv();
        this.#reading = null;
        this.#setEyebrow(t('pick.tvEyebrow'));
        this.#title.textContent = ch.title;
        this.#hint.textContent = ch.channel;
        this.#hint.hidden = false;
        this.#list.hidden = true;
        this.#hideSubViews();
        this.#tv.hidden = false;
        this.#shelf.hidden = false;
        this.#actions.hidden = false;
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
        this.#root.focus();
      },
    }));
    if (onChronicle !== null) {
      options.push({
        label: t('pick.chronicle'),
        sub: t('pick.chronicleSub'),
        color: QUEST_COLOR,
        pick: () => {
          if (onChronicle()) this.close();
        },
      });
    }
    this.choose(t('pick.tvTitle'), t('pick.tvPick'), options, t('pick.tvEyebrow'));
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

  #setEyebrow(eyebrow: string | undefined): void {
    this.#eyebrow.textContent = eyebrow ?? '';
    this.#eyebrow.hidden = eyebrow === undefined || eyebrow === '';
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

  #read(eyebrow: string, words: () => Readable): void {
    this.#stopTv();
    this.#reading = { words, page: 0 };
    this.#setEyebrow(eyebrow);
    this.#hint.hidden = true;
    this.#list.hidden = true;
    this.#hideSubViews();
    this.#book.hidden = false;
    this.#shelf.hidden = false;
    this.#actions.hidden = false;
    this.#renderPage();
    this.#root.focus();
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
    this.#by.hidden = words.by === '';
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
