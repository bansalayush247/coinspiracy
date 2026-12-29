// The storybook: an illustrated chapter, one page at a time, with the real idea at the end.
import { ISLANDS, islandOpen } from '@byzantine-council/shared/progression';
import { audio } from '../audio/engine.js';
import { el, h } from '../ui/dom.js';
import { t } from '../i18n/index.js';
import { SITE_URL } from '../siteUrl.js';
import { CHAPTERS, NARRATOR, type Chapter } from './chapters.js';
import { illustration } from './illustration.js';

const READ_KEY = 'bc.story.read';

// Which chapters this browser has read; a convenience only, so failures just mean "unread".
function loadRead(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_KEY);
    const ids = raw === null ? [] : (JSON.parse(raw) as unknown);
    return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string').slice(0, 32) : []);
  } catch {
    return new Set();
  }
}

export function chapterOpen(chapter: Chapter, rank: number, stars: number): boolean {
  if (chapter.island === null) return true;
  const island = ISLANDS.find((i) => i.id === chapter.island);
  if (island === undefined) return false;
  // Chapters for islands still being built open with the island's rank, so the story never stalls.
  const open = island.ready ? islandOpen(island, rank, stars) : rank >= island.rank;
  return open && rank >= (chapter.rank ?? 0);
}

export class StoryBook {
  readonly #root = el('story', HTMLElement);
  readonly #art = el('story-art', HTMLDivElement);
  readonly #title = el('story-title', HTMLHeadingElement);
  readonly #text = el('story-text', HTMLParagraphElement);
  readonly #dots = el('story-book-dots', HTMLDivElement);
  readonly #pageNo = el('story-page', HTMLSpanElement);
  readonly #back = el('story-back', HTMLButtonElement);
  readonly #next = el('story-next', HTMLButtonElement);
  readonly #close = el('story-close', HTMLButtonElement);
  readonly #read = loadRead();
  #chapter: Chapter | null = null;
  #page = 0;
  onClosed: () => void = () => undefined;

  constructor() {
    this.#back.addEventListener('click', () => {
      this.#turn(-1);
    });
    this.#next.addEventListener('click', () => {
      if (this.#chapter !== null && this.#page >= this.#chapter.pages.length) this.close();
      else this.#turn(1);
    });
    this.#close.addEventListener('click', () => {
      this.close();
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
      if (e.key === 'ArrowRight') this.#turn(1);
      if (e.key === 'ArrowLeft') this.#turn(-1);
    });
  }

  isRead(id: string): boolean {
    return this.#read.has(id);
  }

  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  open(chapter: Chapter): void {
    this.#chapter = chapter;
    this.#page = 0;
    this.#art.replaceChildren(illustration(chapter.motif));
    this.#title.textContent = chapter.number === 0 ? t('book.prologue', { title: chapter.title }) : t('book.chapter', { n: String(chapter.number), title: chapter.title });
    this.#root.hidden = false;
    this.#render();
    this.#root.focus();
    audio.setMood('story');
  }

  close(): void {
    if (this.#root.hidden) return;
    const chapter = this.#chapter;
    if (chapter !== null) {
      this.#read.add(chapter.id);
      try {
        localStorage.setItem(READ_KEY, JSON.stringify([...this.#read]));
      } catch {
        // Storage blocked: the chapter shows as new again next visit.
      }
    }
    this.#root.hidden = true;
    this.#chapter = null;
    audio.setMood('menu');
    this.onClosed();
  }

  #turn(by: number): void {
    const c = this.#chapter;
    if (c === null) return;
    const next = Math.max(0, Math.min(c.pages.length, this.#page + by));
    if (next === this.#page) return;
    this.#page = next;
    audio.play('click');
    this.#render();
  }

  #render(): void {
    const c = this.#chapter;
    if (c === null) return;
    const last = this.#page >= c.pages.length;
    this.#text.classList.remove('turn');
    // Restart the page-turn fade.
    this.#text.getBoundingClientRect();
    this.#text.classList.add('turn');
    if (last) {
      this.#text.replaceChildren(h('span', 'story-idea-label', t('book.idea')), h('span', 'story-idea', c.idea));
      if (SITE_URL !== null) {
        const link = h('a', 'story-codex', t('book.codex'));
        link.href = `${SITE_URL}/codex/${c.codex}/`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        this.#text.append(link);
      }
    } else {
      this.#text.textContent = c.pages[this.#page] ?? '';
    }
    this.#pageNo.textContent = last ? `— ${NARRATOR}` : `${String(this.#page + 1)} / ${String(c.pages.length)}`;
    const total = c.pages.length + 1;
    this.#dots.replaceChildren(
      ...Array.from({ length: total }, (_, i) => {
        const dot = h('button', i === this.#page ? 'pick-dot active' : 'pick-dot');
        dot.type = 'button';
        dot.setAttribute('aria-label', `${String(i + 1)} / ${String(total)}`);
        dot.addEventListener('click', () => {
          if (i === this.#page) return;
          this.#page = i;
          audio.play('click');
          this.#render();
        });
        return dot;
      }),
    );
    this.#back.disabled = this.#page === 0;
    this.#next.textContent = t(last ? 'book.close' : 'book.next');
  }
}

export { CHAPTERS };
