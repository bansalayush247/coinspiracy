import { audio } from '../audio/engine.js';
import { BOOK_COLORS, bookText, loadBooks, type BookId } from '../i18n/books.js';
import { t, type PlainKey } from '../i18n/index.js';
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

interface RecipeStep {
  readonly prompt: PlainKey;
  readonly action: PlainKey;
  readonly taps: number;
}

const COOK_RECIPES: Readonly<Record<string, { readonly icon: string; readonly steps: readonly RecipeStep[] }>> = {
  'cook.tea': {
    icon: 'tea',
    steps: [
      { prompt: 'cook.teaPrompt1', action: 'cook.teaAct1', taps: 1 },
      { prompt: 'cook.teaPrompt2', action: 'cook.teaAct2', taps: 3 },
      { prompt: 'cook.teaPrompt3', action: 'cook.teaAct3', taps: 1 },
    ],
  },
  'cook.toast': {
    icon: 'toast',
    steps: [
      { prompt: 'cook.toastPrompt1', action: 'cook.toastAct1', taps: 1 },
      { prompt: 'cook.toastPrompt2', action: 'cook.toastAct2', taps: 2 },
      { prompt: 'cook.toastPrompt3', action: 'cook.toastAct3', taps: 1 },
    ],
  },
  'cook.soup': {
    icon: 'soup',
    steps: [
      { prompt: 'cook.soupPrompt1', action: 'cook.soupAct1', taps: 1 },
      { prompt: 'cook.soupPrompt2', action: 'cook.soupAct2', taps: 3 },
      { prompt: 'cook.soupPrompt3', action: 'cook.soupAct3', taps: 1 },
    ],
  },
};

const DEFAULT_RECIPE = {
  icon: 'pan',
  steps: [
    { prompt: 'cook.defaultPrompt1', action: 'cook.defaultAct1', taps: 1 },
    { prompt: 'cook.defaultPrompt2', action: 'cook.defaultAct2', taps: 3 },
    { prompt: 'cook.defaultPrompt3', action: 'cook.defaultAct3', taps: 1 },
  ],
} as const satisfies { readonly icon: string; readonly steps: readonly RecipeStep[] };

type ActivityKind = 'tea' | 'toast' | 'soup' | 'hospital' | 'candles' | 'diya' | 'temple' | 'pan';

const STEAM_KINDS = new Set<ActivityKind>(['tea', 'toast', 'soup', 'pan']);

function activityKind(icon: string): ActivityKind {
  switch (icon) {
    case 'tea':
    case '🫖':
      return 'tea';
    case 'toast':
    case '🍞':
      return 'toast';
    case 'soup':
    case '🍜':
      return 'soup';
    case '🩺':
      return 'hospital';
    case '🕯️':
      return 'candles';
    case '🪔':
      return 'diya';
    case '🪷':
      return 'temple';
    default:
      return 'pan';
  }
}

interface Readable {
  readonly title: string;
  readonly by: string;
  readonly pages: readonly string[];
}

const QUEST_COLOR = '#ffd27a';
const NOTE_COLORS = ['#e8d9a8', '#cfe3c4', '#f2c6b4', '#c9d8ef', '#f0e0a0'] as const;

// Draws an interactive multi-layer SVG diorama driven by `data-phase` and CSS state classes.
function activityArt(kind: ActivityKind): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 96 84', class: 'pick-cook-svg', 'aria-hidden': 'true', focusable: 'false' });
  switch (kind) {
    case 'tea': {
      const pot = svg('g', { class: 'art-kettle' });
      pot.append(
        svg('path', { d: 'M24 44c0-10 8-17 18-17s18 7 18 17c0 11-7 19-18 19s-18-8-18-19Z', fill: '#d87a52', stroke: '#ffd27a', 'stroke-width': 2 }),
        svg('path', { d: 'M60 37c8 0 11 4 11 9s-3 9-11 9', fill: 'none', stroke: '#ffd27a', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
        svg('path', { d: 'M24 48l-11-9 3-4 10 7', fill: '#d87a52', stroke: '#ffd27a', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        svg('ellipse', { cx: 42, cy: 27, rx: 9, ry: 3, fill: '#ffd27a' }),
        svg('circle', { cx: 42, cy: 22, r: 2.5, fill: '#fff1de' }),
      );
      root.append(
        svg('ellipse', { class: 'art-burner', cx: 42, cy: 67, rx: 19, ry: 4.5, fill: '#ff7a48' }),
        pot,
        svg('circle', { class: 'art-bubble b1', cx: 36, cy: 48, r: 2.2, fill: '#fff1de' }),
        svg('circle', { class: 'art-bubble b2', cx: 45, cy: 43, r: 1.8, fill: '#ffd27a' }),
        svg('circle', { class: 'art-bubble b3', cx: 41, cy: 52, r: 2, fill: '#fff1de' }),
        svg('path', { class: 'art-pour', d: 'M14 40c-3 8-2 19-1 27', fill: 'none', stroke: '#ffd27a', 'stroke-width': 3, 'stroke-linecap': 'round' }),
        svg('path', { class: 'art-cup', d: 'M6 62h16c0 6-3 10-8 10s-8-4-8-10Z', fill: '#fff1de', stroke: '#ffd27a', 'stroke-width': 1.8 }),
        svg('ellipse', { class: 'art-tea-fill', cx: 14, cy: 63, rx: 6, ry: 1.8, fill: '#d87a52' }),
      );
      return root;
    }
    case 'toast': {
      const bread = svg('g', { class: 'art-bread-group' });
      bread.append(
        svg('path', { class: 'art-crust', d: 'M26 30c0-9 10-15 22-15s22 6 22 15c0 4-2 7-4 8v21a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4V38c-2-1-4-4-4-8Z', fill: '#e0a85c', stroke: '#8c5328', 'stroke-width': 2.2 }),
        svg('path', { class: 'art-crumb', d: 'M32 31c0-5 7-9 16-9s16 4 16 9v26H32Z', fill: '#f6dcb0' }),
        svg('ellipse', { class: 'art-jam', cx: 48, cy: 42, rx: 11, ry: 8, fill: '#d9584a' }),
      );
      root.append(
        svg('ellipse', { class: 'art-burner', cx: 48, cy: 69, rx: 24, ry: 4.5, fill: '#ff7a48' }),
        svg('rect', { x: 20, y: 63, width: 56, height: 5, rx: 2.5, fill: '#47365c' }),
        bread,
        svg('circle', { class: 'art-sizzle b1', cx: 34, cy: 60, r: 1.8, fill: '#ffd27a' }),
        svg('circle', { class: 'art-sizzle b2', cx: 61, cy: 59, r: 2, fill: '#ffd27a' }),
      );
      return root;
    }
    case 'soup': {
      root.append(
        svg('ellipse', { class: 'art-burner', cx: 48, cy: 68, rx: 21, ry: 4.5, fill: '#ff7a48' }),
        svg('path', { class: 'art-bowl', d: 'M20 38h56c0 16-11 26-28 26s-28-10-28-26Z', fill: '#5fd3b0', stroke: '#fff1de', 'stroke-width': 2.2 }),
        svg('ellipse', { cx: 48, cy: 38, rx: 28, ry: 7, fill: '#ffd27a' }),
        svg('path', { class: 'art-swirl', d: 'M31 38c6 3 11-3 17 0s11 3 16 0', fill: 'none', stroke: '#d8694a', 'stroke-width': 2.8, 'stroke-linecap': 'round' }),
        svg('path', { class: 'art-ladle', d: 'M65 18 52 40', fill: 'none', stroke: '#fff1de', 'stroke-width': 3.2, 'stroke-linecap': 'round' }),
        svg('circle', { class: 'art-bubble b1', cx: 38, cy: 37, r: 2, fill: '#fff1de' }),
        svg('circle', { class: 'art-bubble b2', cx: 52, cy: 35, r: 1.8, fill: '#fff1de' }),
        svg('circle', { class: 'art-bubble b3', cx: 46, cy: 41, r: 1.6, fill: '#fff1de' }),
        svg('path', { d: 'M34 64h28v5H34Z', fill: '#2e8a72', rx: 2 }),
      );
      return root;
    }
    case 'hospital': {
      root.append(
        svg('rect', { x: 20, y: 24, width: 56, height: 42, rx: 8, fill: '#fff1de', stroke: '#5fd3b0', 'stroke-width': 2.5 }),
        svg('path', { d: 'M38 24v-6a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6', fill: 'none', stroke: '#5fd3b0', 'stroke-width': 2.5 }),
        svg('rect', { x: 28, y: 31, width: 40, height: 18, rx: 4, fill: '#1b2636' }),
        svg('path', { class: 'art-ecg', d: 'M30 40h8l3-7 4 13 4-10 3 4h14', fill: 'none', stroke: '#5fd3b0', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
        svg('path', { class: 'art-bandage', d: 'M24 54h48v6H24Z', fill: '#f3d9b8', stroke: '#d8b791', 'stroke-width': 1.2 }),
        svg('path', { class: 'art-cross', d: 'M48 39v16M40 47h16', stroke: '#ff6b4a', 'stroke-width': 4.5, 'stroke-linecap': 'round' }),
      );
      return root;
    }
    case 'candles': {
      const match = svg('g', { class: 'art-match' });
      match.append(svg('circle', { cx: 48, cy: 14, r: 2.8, fill: '#ff8a5c' }));
      root.append(
        svg('rect', { x: 22, y: 66, width: 52, height: 6, rx: 3, fill: '#b8862f' }),
        svg('rect', { x: 28, y: 40, width: 10, height: 26, rx: 2.5, fill: '#fff1de' }),
        svg('rect', { x: 43, y: 32, width: 10, height: 34, rx: 2.5, fill: '#fff1de' }),
        svg('rect', { x: 58, y: 42, width: 10, height: 24, rx: 2.5, fill: '#fff1de' }),
        svg('line', { x1: 33, y1: 37, x2: 33, y2: 40, stroke: '#3c2b33', 'stroke-width': 1.6 }),
        svg('line', { x1: 48, y1: 29, x2: 48, y2: 32, stroke: '#3c2b33', 'stroke-width': 1.6 }),
        svg('line', { x1: 63, y1: 39, x2: 63, y2: 42, stroke: '#3c2b33', 'stroke-width': 1.6 }),
        svg('circle', { class: 'art-halo c1', cx: 33, cy: 31, r: 8, fill: '#ffd27a' }),
        svg('circle', { class: 'art-halo c2', cx: 48, cy: 23, r: 9, fill: '#ffd27a' }),
        svg('circle', { class: 'art-halo c3', cx: 63, cy: 33, r: 8, fill: '#ffd27a' }),
        svg('path', { class: 'art-flame c1', d: 'M33 25c3 4 3 8 0 10-3-2-3-6 0-10Z', fill: '#ffd27a' }),
        svg('path', { class: 'art-flame c2', d: 'M48 16c3.2 4.5 3.2 9 0 11-3.2-2-3.2-6.5 0-11Z', fill: '#ffd27a' }),
        svg('path', { class: 'art-flame c3', d: 'M63 27c3 4 3 8 0 10-3-2-3-6 0-10Z', fill: '#ffd27a' }),
        match,
      );
      return root;
    }
    case 'diya': {
      root.append(
        svg('ellipse', { class: 'art-halo', cx: 74, cy: 38, rx: 13, ry: 13, fill: '#ffd27a' }),
        svg('path', { d: 'M20 50c6 13 16 19 28 19s22-6 28-19H20Z', fill: '#d89b38', stroke: '#ffd27a', 'stroke-width': 2.2 }),
        svg('ellipse', { cx: 48, cy: 50, rx: 28, ry: 5.5, fill: '#7f4d18' }),
        svg('ellipse', { class: 'art-oil', cx: 48, cy: 50, rx: 24, ry: 4.5, fill: '#ffd27a' }),
        svg('path', { d: 'M68 50l12-6-6 10Z', fill: '#d89b38' }),
        svg('path', { d: 'M72 47l4-4', stroke: '#f2e0c8', 'stroke-width': 2, 'stroke-linecap': 'round' }),
        svg('path', { class: 'art-flame', d: 'M75 24c4.5 7 4.5 13 0 16-4.5-3-4.5-9 0-16Z', fill: '#ff8a5c' }),
        svg('path', { class: 'art-flame', d: 'M75 29c2.2 4 2.2 7 0 9-2.2-2-2.2-5 0-9Z', fill: '#ffd27a' }),
      );
      return root;
    }
    case 'temple': {
      const petals = svg('g', { class: 'art-lotus' });
      petals.append(
        svg('path', { class: 'art-petal', d: 'M48 18c9 12 9 27 0 38-9-11-9-26 0-38Z', fill: '#ff9c74' }),
        svg('path', { class: 'art-petal', d: 'M33 28c9 8 12 20 11 28-11-3-16-15-11-28ZM63 28c-9 8-12 20-11 28 11-3 16-15 11-28Z', fill: '#ffd27a', opacity: 0.92 }),
        svg('path', { class: 'art-petal', d: 'M21 43c11 2 18 8 21 14-12 1-21-5-21-14ZM75 43c-11 2-18 8-21 14 12 1 21-5 21-14Z', fill: '#ff8a9a', opacity: 0.85 }),
      );
      root.append(
        svg('ellipse', { class: 'art-ring r1', cx: 48, cy: 59, rx: 32, ry: 9, fill: 'none', stroke: '#5fd3b0', 'stroke-width': 1.8 }),
        svg('ellipse', { class: 'art-ring r2', cx: 48, cy: 59, rx: 24, ry: 7, fill: 'rgba(95, 211, 176, 0.22)' }),
        petals,
      );
      return root;
    }
    default: {
      root.append(
        svg('ellipse', { class: 'art-burner', cx: 42, cy: 61, rx: 20, ry: 4.5, fill: '#ff7a48' }),
        svg('ellipse', { cx: 42, cy: 48, rx: 24, ry: 11, fill: '#392a4d', stroke: '#ffd27a', 'stroke-width': 2.2 }),
        svg('path', { d: 'M66 48l16-6', stroke: '#ffd27a', 'stroke-width': 4, 'stroke-linecap': 'round' }),
        svg('circle', { class: 'art-sizzle b1', cx: 38, cy: 46, r: 6.5, fill: '#fff1de' }),
        svg('circle', { class: 'art-sizzle b2', cx: 40, cy: 46, r: 3.2, fill: '#ff8a5c' }),
      );
      return root;
    }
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
  #cookFrame: number | null = null;
  #cookFinish: number | null = null;
  #cookPulse: number | null = null;
  #cookNudge: () => void = () => undefined;
  #cookComplete: () => void = () => undefined;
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
    this.#cookStage.addEventListener('click', () => {
      this.#cookNudge();
    });
    this.#cookAct.addEventListener('click', () => {
      this.#cookComplete();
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

  /** Runs an automatic, multi-stage interactive activity scene for `steps`, calling `onDone` when finished. */
  openActivity(title: string, icon: string, steps: readonly CookStep[], onDone: () => void, stepSound: 'stepWood' | 'click' = 'click', eyebrow?: string): void {
    this.#stopActivity();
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
    const kind = activityKind(icon);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stepMs = steps.map((s) => (reduced ? 600 : s.taps > 1 ? 1400 : 1050));
    const totalMs = Math.max(1, stepMs.reduce((a, b) => a + b, 0));
    const thresholds: number[] = [];
    let acc = 0;
    for (const ms of stepMs) {
      acc += ms;
      thresholds.push(acc / totalMs);
    }

    this.#cookStage.dataset['kind'] = STEAM_KINDS.has(kind) ? 'steam' : 'calm';
    this.#cookStage.dataset['activity'] = kind;
    this.#cookStage.dataset['phase'] = '0';
    this.#cookStage.classList.remove('lit-1', 'lit-2', 'lit-3', 'is-tapped', 'is-done');
    this.#cookPot.replaceChildren(activityArt(kind));
    this.#cookAct.textContent = t('pick.finishNow');
    this.#cookAct.disabled = false;

    let elapsed = 0;
    let lastTs = performance.now();
    let currentPhase = -1;
    let finished = false;

    const updateVisuals = (p: number): void => {
      this.#cookFill.style.width = `${String(Math.round(p * 100))}%`;
      const phaseIdx = Math.min(steps.length - 1, thresholds.findIndex((th) => p < th));
      const phase = phaseIdx < 0 ? steps.length - 1 : phaseIdx;
      if (phase !== currentPhase) {
        currentPhase = phase;
        this.#cookStage.dataset['phase'] = String(phase);
        const step = steps[phase];
        if (step !== undefined) {
          this.#cookStep.textContent = t('pick.step', { n: String(phase + 1), total: String(steps.length), prompt: step.prompt });
        }
        if (phase > 0 && p < 1) audio.play(stepSound);
      }
      if (kind === 'candles') {
        this.#cookStage.classList.toggle('lit-1', p >= 0.22);
        this.#cookStage.classList.toggle('lit-2', p >= 0.48);
        this.#cookStage.classList.toggle('lit-3', p >= 0.74);
      }
    };

    const complete = (immediate: boolean): void => {
      if (finished) return;
      finished = true;
      if (this.#cookFrame !== null) {
        cancelAnimationFrame(this.#cookFrame);
        this.#cookFrame = null;
      }
      this.#cookNudge = () => undefined;
      this.#cookComplete = () => undefined;
      updateVisuals(1);
      this.#cookStage.classList.add('lit-1', 'lit-2', 'lit-3', 'is-done');
      this.#cookAct.disabled = true;
      audio.play('taskDone');
      const delay = immediate || reduced ? 0 : 220;
      if (delay === 0) {
        this.close();
        onDone();
      } else {
        this.#cookFinish = window.setTimeout(() => {
          this.#cookFinish = null;
          this.close();
          onDone();
        }, delay);
      }
    };

    this.#cookNudge = () => {
      if (finished) return;
      elapsed += 450;
      audio.play(stepSound);
      this.#cookStage.classList.add('is-tapped');
      if (this.#cookPulse !== null) window.clearTimeout(this.#cookPulse);
      this.#cookPulse = window.setTimeout(() => {
        this.#cookStage.classList.remove('is-tapped');
        this.#cookPulse = null;
      }, 200);
      const p = Math.min(1, elapsed / totalMs);
      updateVisuals(p);
      if (p >= 1) complete(false);
    };

    this.#cookComplete = () => {
      complete(true);
    };

    const tick = (now: number): void => {
      if (finished) return;
      elapsed += Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      const p = Math.min(1, elapsed / totalMs);
      updateVisuals(p);
      if (p >= 1) {
        complete(false);
        return;
      }
      this.#cookFrame = requestAnimationFrame(tick);
    };

    updateVisuals(0);
    this.#cookFrame = requestAnimationFrame(tick);
    this.#show();
  }

  /** Runs a short step-by-step cooking mini-activity for `dishKey`, calling `onDone` when finished. */
  openCooking(dishLabel: string, dishKey: string, onDone: () => void): void {
    const recipe = COOK_RECIPES[dishKey] ?? DEFAULT_RECIPE;
    const steps = recipe.steps.map((s) => ({ prompt: t(s.prompt), action: t(s.action), taps: s.taps }));
    this.openActivity(dishLabel, recipe.icon, steps, onDone, 'stepWood', t('cook.title'));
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
    this.#stopActivity();
    this.#stopTv();
    this.#root.hidden = true;
    this.#reading = null;
    this.onClosed();
  }

  #stopActivity(): void {
    if (this.#cookFrame !== null) {
      cancelAnimationFrame(this.#cookFrame);
      this.#cookFrame = null;
    }
    if (this.#cookFinish !== null) {
      window.clearTimeout(this.#cookFinish);
      this.#cookFinish = null;
    }
    if (this.#cookPulse !== null) {
      window.clearTimeout(this.#cookPulse);
      this.#cookPulse = null;
    }
    this.#cookNudge = () => undefined;
    this.#cookComplete = () => undefined;
  }

  #setEyebrow(eyebrow: string | undefined): void {
    this.#eyebrow.textContent = eyebrow ?? '';
    this.#eyebrow.hidden = eyebrow === undefined || eyebrow === '';
  }

  #hideSubViews(): void {
    this.#stopActivity();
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
