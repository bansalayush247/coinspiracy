// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balanceOf, DEFAULT_LOOK, walletFromAmount } from '@byzantine-council/shared/economy';
import { newProgress, toProgressView, type Progress } from '@byzantine-council/shared/progression';
import page from '../index.html?raw';
import type { ProfileSummary } from '../src/profile/api.js';
import { VISIT_BEAT_MS, WELCOME_BACK_AFTER_DAYS, WelcomeBack, awayLongEnough, awayWords, keepNotingVisits, lastVisit, noteVisit, welcomeNews, type WelcomeAction } from '../src/profile/welcomeBack.js';
import { nextStoryAct } from '../src/ui/menu.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 20, 12);
const ALL_ACTS = ['dump', 'ransom', 'insider', 'founder', 'overflow', 'split', 'receipt', 'alert', 'dust', 'envelope', 'clock', 'book'] as const;

const at = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`no #${id}`);
  return node;
};

function summary(held: number, change: (p: Progress) => Progress = (p) => p): ProfileSummary {
  const wallet = walletFromAmount(500);
  if (!wallet.ok) throw new Error('wallet');
  return { balance: balanceOf(wallet.value), notes: [...wallet.value], look: DEFAULT_LOOK, owned: [], progress: toProgressView(change(newProgress(T0)), T0), savings: { cold: 0, held, cap: 5_000, hardware: false } };
}

const withQuests = (p: Progress): Progress => ({ ...p, quests: [{ id: 'finish2', progress: 1 }, { id: 'win1', progress: 0 }, { id: 'tasks5', progress: 5 }] });
const allStories = (p: Progress): Progress => ({ ...p, quests: [], story: Object.fromEntries(ALL_ACTS.map((a) => [a, { done: true, honest: true, marks: [] }])) });

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.replaceChildren();
});

describe('when the player was last here', () => {
  it('is unknown on a first visit and remembered after one', () => {
    expect(lastVisit()).toBeNull();
    noteVisit(T0);
    expect(lastVisit()).toBe(T0);
  });

  it('ignores anything stored that is not a time', () => {
    localStorage.setItem('bc.lastVisit', 'yesterday');
    expect(lastVisit()).toBeNull();
    localStorage.setItem('bc.lastVisit', '-5');
    expect(lastVisit()).toBeNull();
  });

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } as unknown as Storage;
    expect(lastVisit(broken)).toBeNull();
    expect(() => { noteVisit(T0, broken); }).not.toThrow();
  });

  it('keeps being noted while the game is open', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = T0;
    const stop = keepNotingVisits(() => now);
    expect(lastVisit()).toBe(T0);
    now = T0 + 5 * VISIT_BEAT_MS;
    vi.advanceTimersByTime(VISIT_BEAT_MS);
    expect(lastVisit()).toBe(now);
    now += DAY;
    window.dispatchEvent(new Event('pagehide'));
    expect(lastVisit()).toBe(now);
    stop();
    now += DAY;
    vi.advanceTimersByTime(VISIT_BEAT_MS);
    expect(lastVisit()).toBe(now - DAY);
  });
});

describe('who is welcomed back', () => {
  it('only players away long enough, never a first visit', () => {
    expect(awayLongEnough(null, T0)).toBeNull();
    expect(awayLongEnough(T0 - WELCOME_BACK_AFTER_DAYS * DAY + 1, T0)).toBeNull();
    expect(awayLongEnough(T0 - WELCOME_BACK_AFTER_DAYS * DAY, T0)).toBe(WELCOME_BACK_AFTER_DAYS * DAY);
    expect(awayLongEnough(T0 + DAY, T0)).toBeNull();
  });

  it('says how long in plain words', () => {
    expect(awayWords(2 * DAY + 3_600_000)).toBe('It’s been 2 days');
    expect(awayWords(9 * DAY)).toBe('It’s been about a week');
    expect(awayWords(22 * DAY)).toBe('It’s been 3 weeks');
    expect(awayWords(40 * DAY)).toBe('It’s been 5 weeks');
    expect(awayWords(70 * DAY)).toBe('It’s been 2 months');
    expect(awayWords(100 * DAY)).toBe('It’s been 3 months');
    expect(awayWords(400 * DAY)).toBe('It’s been over a year');
  });
});

describe('what is waiting', () => {
  it('puts sats held at the Mint first and offers to go there', () => {
    const p = summary(1_250, withQuests);
    const news = welcomeNews(p, nextStoryAct(p.progress.stories));
    expect(news.items.map((i) => i.kind)).toEqual(['sats', 'quests', 'story']);
    expect(news.items[0]?.title).toBe('The Mint is holding 1,250 sats for you');
    expect(news.action).toEqual({ kind: 'mint' });
  });

  it('lists only unfinished quests, and only the first few by name', () => {
    const news = welcomeNews(summary(0, withQuests), null);
    const quests = news.items.find((i) => i.kind === 'quests');
    expect(quests?.title).toBe('2 quests to finish');
    expect(quests?.details).toHaveLength(2);
    expect(quests?.details[0]).toMatch(/· 1 of \d+$/);
  });

  it('offers the next act of the story when no sats are held', () => {
    const p = summary(0, (q) => ({ ...q, story: { dump: { done: true, honest: true, marks: [] } } }));
    const news = welcomeNews(p, nextStoryAct(p.progress.stories));
    expect(news.items.find((i) => i.kind === 'story')?.title).toBe('Next in the story: The Ransom Call');
    expect(news.action).toEqual({ kind: 'story', act: 'ransom', title: 'The Ransom Call' });
  });

  it('shows the Epoch Road once every act is done, and offers the quests', () => {
    const p = summary(0, (q) => withQuests(allStories(q)));
    expect(nextStoryAct(p.progress.stories)).toBeNull();
    const news = welcomeNews(p, null);
    expect(news.items.map((i) => i.kind)).toEqual(['quests', 'epoch']);
    expect(news.items[1]?.title).toMatch(/^Epoch Road: tier 0 of \d+$/);
    expect(news.action).toEqual({ kind: 'quests' });
    expect(welcomeNews(summary(0, allStories), null).action).toBeNull();
  });
});

describe('the welcome-back card', () => {
  it('shows how long it has been and what is waiting, and does its own action', () => {
    const card = new WelcomeBack();
    const act = vi.fn<(a: WelcomeAction) => void>();
    card.onAction = act;
    const p = summary(40, withQuests);
    card.open(5 * DAY, welcomeNews(p, nextStoryAct(p.progress.stories)));
    expect(card.isOpen).toBe(true);
    expect(at('welcome-away').textContent).toBe('It’s been 5 days');
    expect(document.querySelectorAll('#welcome-list .welcome-item')).toHaveLength(3);
    expect(document.activeElement).toBe(at('welcome-go'));
    expect(at('welcome-do').hidden).toBe(false);
    expect(at('welcome-do').textContent).toBe('Go to the Mint');
    at('welcome-do').click();
    expect(act).toHaveBeenCalledExactlyOnceWith({ kind: 'mint' });
    expect(card.isOpen).toBe(false);
  });

  it('closes on Let’s go or Escape without doing anything else', () => {
    const card = new WelcomeBack();
    const act = vi.fn<(a: WelcomeAction) => void>();
    card.onAction = act;
    card.open(3 * DAY, welcomeNews(summary(0, allStories), null));
    expect(at('welcome-do').hidden).toBe(true);
    at('welcome-go').click();
    expect(card.isOpen).toBe(false);
    card.open(3 * DAY, welcomeNews(summary(0), nextStoryAct([])));
    expect(at('welcome-do').textContent).toBe('Play The Dump');
    at('welcome-back').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card.isOpen).toBe(false);
    expect(act).not.toHaveBeenCalled();
  });
});
