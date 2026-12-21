// The card a returning player sees once on arrival after days away; the last visit is kept in this browser.
import { storyT } from '../i18n/story.js';
import { t, tn } from '../i18n/index.js';
import { el, h } from '../ui/dom.js';
import type { StoryAct } from '../ui/menu.js';
import type { ProfileSummary } from './api.js';

/** Days away before arriving shows the welcome-back card. */
export const WELCOME_BACK_AFTER_DAYS = 2;
/** How often an open game, in view, notes that the player is still here. */
export const VISIT_BEAT_MS = 60_000;
/** Most quests the card lists by name. */
export const WELCOME_QUESTS_SHOWN = 2;

const DAY_MS = 86_400_000;
const LAST_VISIT_KEY = 'bc.lastVisit';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** When this browser last saw the player, in ms; null on a first visit or when storage is blocked. */
export function lastVisit(store: Storage | null = storage()): number | null {
  try {
    const raw = store?.getItem(LAST_VISIT_KEY) ?? null;
    const at = raw === null ? Number.NaN : Number(raw);
    return Number.isSafeInteger(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

/** Notes that the player is here now. */
export function noteVisit(nowMs: number, store: Storage | null = storage()): void {
  try {
    store?.setItem(LAST_VISIT_KEY, String(Math.floor(nowMs)));
  } catch {
    // Storage blocked: no welcome back next time.
  }
}

/** Notes the visit now and again while the game stays open and in view, so the last visit is when the player last was here. */
export function keepNotingVisits(now: () => number = Date.now, store: Storage | null = storage()): () => void {
  const note = (): void => {
    noteVisit(now(), store);
  };
  const beat = (): void => {
    if (document.visibilityState === 'visible') note();
  };
  note();
  const timer = window.setInterval(beat, VISIT_BEAT_MS);
  document.addEventListener('visibilitychange', note);
  window.addEventListener('pagehide', note);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', note);
    window.removeEventListener('pagehide', note);
  };
}

/** How long the player was away, when it is long enough to welcome them back; null for a first visit, a clock that went back, or a short break. */
export function awayLongEnough(last: number | null, nowMs: number): number | null {
  if (last === null) return null;
  const away = nowMs - last;
  return away >= WELCOME_BACK_AFTER_DAYS * DAY_MS ? away : null;
}

/** How long the player was away, in plain words. */
export function awayWords(ms: number): string {
  const days = Math.floor(ms / DAY_MS);
  if (days < 7) return tn('welcome.awayDays', days);
  if (days < 14) return t('welcome.awayWeek');
  if (days < 60) return tn('welcome.awayWeeks', Math.floor(days / 7));
  if (days < 365) return tn('welcome.awayMonths', Math.floor(days / 30));
  return t('welcome.awayYear');
}

/** One thing waiting for the player. */
export interface WelcomeItem {
  readonly kind: 'sats' | 'quests' | 'story' | 'epoch';
  readonly title: string;
  readonly details: readonly string[];
}

/** The one thing the card offers to do straight away, besides carrying on. */
export type WelcomeAction = { readonly kind: 'mint' } | { readonly kind: 'story'; readonly act: StoryAct['act']; readonly title: string } | { readonly kind: 'quests' };

/** What is waiting for the player, and the most useful thing to do about it. */
export function welcomeNews(p: ProfileSummary, next: StoryAct | null): { readonly items: readonly WelcomeItem[]; readonly action: WelcomeAction | null } {
  const items: WelcomeItem[] = [];
  const held = p.savings.held;
  if (held > 0) items.push({ kind: 'sats', title: tn('welcome.held', held), details: [t('welcome.heldHow')] });
  const open = p.progress.quests.filter((q) => q.progress < q.target);
  if (open.length > 0) {
    items.push({
      kind: 'quests',
      title: tn('welcome.quests', open.length),
      details: open.slice(0, WELCOME_QUESTS_SHOWN).map((q) => t('welcome.quest', { text: q.text, progress: q.progress, target: q.target })),
    });
  }
  const story = next === null ? null : storyT(next.title);
  if (story !== null) items.push({ kind: 'story', title: t('welcome.story', { title: story }), details: [] });
  else {
    const e = p.progress.epoch;
    items.push({ kind: 'epoch', title: t('welcome.epoch', { tier: e.tier, tiers: e.tiers }), details: [] });
  }
  const action: WelcomeAction | null = held > 0 ? { kind: 'mint' } : next !== null && story !== null ? { kind: 'story', act: next.act, title: story } : open.length > 0 ? { kind: 'quests' } : null;
  return { items, action };
}

/** The welcome-back card. */
export class WelcomeBack {
  readonly #root = el('welcome-back', HTMLElement);
  readonly #away = el('welcome-away', HTMLParagraphElement);
  readonly #list = el('welcome-list', HTMLUListElement);
  readonly #go = el('welcome-go', HTMLButtonElement);
  readonly #do = el('welcome-do', HTMLButtonElement);
  #action: WelcomeAction | null = null;
  /** Called with the card's own action when the player picks it; the card has closed by then. */
  onAction: (action: WelcomeAction) => void = () => undefined;

  constructor() {
    this.#go.addEventListener('click', () => {
      this.close();
    });
    this.#do.addEventListener('click', () => {
      const action = this.#action;
      this.close();
      if (action !== null) this.onAction(action);
    });
    this.#root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
  }

  /** Whether the card is showing. */
  get isOpen(): boolean {
    return !this.#root.hidden;
  }

  /** Shows the card for a player away `awayMs` with this waiting for them. */
  open(awayMs: number, news: ReturnType<typeof welcomeNews>): void {
    this.#away.textContent = awayWords(awayMs);
    this.#list.replaceChildren(
      ...news.items.map((item) => {
        const li = h('li', 'welcome-item');
        li.dataset['kind'] = item.kind;
        const words = h('div', 'welcome-words');
        words.append(h('b', '', item.title), ...item.details.map((d) => h('span', 'welcome-detail', d)));
        li.append(h('span', 'welcome-mark'), words);
        return li;
      }),
    );
    this.#action = news.action;
    this.#do.hidden = news.action === null;
    if (news.action !== null) this.#do.textContent = news.action.kind === 'mint' ? t('welcome.toMint') : news.action.kind === 'story' ? t('welcome.play', { title: news.action.title }) : t('welcome.seeQuests');
    this.#root.hidden = false;
    this.#go.focus();
  }

  close(): void {
    this.#root.hidden = true;
    this.#action = null;
  }
}
