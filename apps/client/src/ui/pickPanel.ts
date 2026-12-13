import { audio } from '../audio/engine.js';
import { BOOK_COLORS, bookText, loadBooks, type BookId } from '../i18n/books.js';
import { t } from '../i18n/index.js';
import { loadNotices, noticeText } from '../i18n/notices.js';
import { el, h } from './dom.js';
import { prefersCalm, replay } from './motion.js';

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

interface Readable {
  readonly title: string;
  readonly by: string;
  readonly pages: readonly string[];
}

const QUEST_COLOR = '#ffd27a';
// How long a page takes to turn.
const TURN_MS = 480;
const NOTE_COLORS = ['#e8d9a8', '#cfe3c4', '#f2c6b4', '#c9d8ef', '#f0e0a0'] as const;

/** The one pick window on the page. */
export class PickPanel {
  readonly #root = el('pick', HTMLElement);
  readonly #eyebrow = el('pick-eyebrow', HTMLParagraphElement);
  readonly #title = el('pick-title', HTMLHeadingElement);
  readonly #hint = el('pick-hint', HTMLParagraphElement);
  readonly #list = el('pick-list', HTMLDivElement);
  readonly #book = el('pick-book', HTMLElement);
  readonly #by = el('pick-by', HTMLParagraphElement);
  readonly #paper = el('pick-paper', HTMLDivElement);
  readonly #page = el('pick-page', HTMLParagraphElement);
  readonly #count = el('pick-count', HTMLSpanElement);
  readonly #prev = el('pick-prev', HTMLButtonElement);
  readonly #next = el('pick-next', HTMLButtonElement);
  readonly #actions = el('pick-actions', HTMLDivElement);
  readonly #shelf = el('pick-shelf', HTMLButtonElement);
  readonly #turnRow = el('pick-turn', HTMLDivElement);
  readonly #tv = el('pick-tv', HTMLDivElement);
  readonly #tvScreen = el('pick-tv-screen', HTMLDivElement);
  #tvFrame: HTMLIFrameElement | null = null;
  #leaf: HTMLElement | null = null;
  #reading: { words: () => Readable; page: number } | null = null;
  #back: () => void = () => undefined;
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
    const left = this.#page.textContent;
    r.page = page;
    audio.play('page');
    this.#renderPage();
    if (!prefersCalm()) this.#turnLeaf(left, step > 0);
  }

  // The page just left turns away off the new one, or lies under it while the new one turns back over it.
  #turnLeaf(text: string, onward: boolean): void {
    this.#leaf?.remove();
    const leaf = h('p', `pick-page pick-leaf ${onward ? 'away' : 'under'}`, text);
    leaf.setAttribute('aria-hidden', 'true');
    this.#leaf = leaf;
    this.#paper.append(leaf);
    this.#page.classList.remove('back-over');
    if (!onward) replay(this.#page, 'back-over');
    window.setTimeout(() => {
      leaf.remove();
      if (this.#leaf !== leaf) return;
      this.#leaf = null;
      this.#page.classList.remove('back-over');
    }, TURN_MS);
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
