// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, balanceOf, walletFromAmount } from '@byzantine-council/shared/economy';
import { AwardSchema, STREAK_TUNING, applyMatch, newProgress, toProgressView, toStreakView, utcDay, type MatchFacts, type PlayerFacts, type Streak } from '@byzantine-council/shared/progression';
import page from '../index.html?raw';
import { tn } from '../src/i18n/index.js';
import { Achievements } from '../src/profile/achievements.js';
import { ProfileApi, type ProfileSummary } from '../src/profile/api.js';
import { ProgressPage } from '../src/profile/progressPage.js';
import { RewardsPanel } from '../src/profile/rewards.js';

const T0 = Date.UTC(2026, 11, 22, 12);
const D = utcDay(T0);
const [FIRST, SECOND] = STREAK_TUNING.milestones;
const MATCH: MatchFacts = { matchId: 'm-1', startedAtMs: T0 - 600_000, endedAtMs: T0, players: 5, humans: 5, privateRoom: true, winner: 'honest', reason: 'consensusReached', blockHeight: 925_000, events: [] };
const PLAYER: PlayerFacts = { role: 'honest', finished: true, afkKicked: false, movedTiles: 50, tasks: { deposit: 1, ledger: 1, route: 1, watchtower: 1 }, legitSigned: 1, forgedRefused: 1, forgedSigned: 0, forgedSignaturesGathered: 0, byzantineVotes: 0, misdirections: 0, partitionsRepaired: 0, partitionsRunOut: 0, rotatedOut: false };

function summary(): ProfileSummary {
  const wallet = walletFromAmount(500);
  if (!wallet.ok) throw new Error('wallet');
  return { balance: balanceOf(wallet.value), notes: [...wallet.value], look: DEFAULT_LOOK, owned: [], progress: toProgressView(newProgress(T0), T0), savings: { cold: 0, held: 0, cap: 5_000, hardware: false } };
}

const body = (): string => document.getElementById('progress-body')?.textContent ?? '';

function openQuests(streak: Streak | undefined): ProgressPage {
  const p = new ProgressPage();
  p.setProfile(summary());
  p.setStreak(toStreakView(streak, D));
  p.open('quests');
  return p;
}

beforeEach(() => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  for (const script of doc.querySelectorAll('script')) script.remove();
  document.body.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('the streak on the quests page', () => {
  it('shows the streak, the best, what to do today and the next reward', () => {
    openQuests({ days: 5, best: 9, last: D - 1, rest: -1 });
    const card = document.querySelector('.streak-card.due');
    expect(card).not.toBeNull();
    expect(card?.querySelector('.streak-count')?.textContent).toBe('5');
    expect(body()).toContain('5 days in a row');
    expect(body()).toContain('Best: 9 days');
    expect(body()).toContain('Finish a quest today to keep it.');
    expect(body()).toContain(`Day ${String(SECOND?.days)}: ${String(SECOND?.sats)} sats and ${String(SECOND?.xp)} XP`);
    expect(body()).toContain('once every 7 days. Your rest day is ready.');
    expect(card?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe(String(SECOND?.days));
    expect(document.querySelectorAll('.quest').length).toBe(3);
  });

  it('says when it is kept, held by a rest day, lost, or not started', () => {
    openQuests({ days: 2, best: 2, last: D, rest: D - 3 });
    expect(body()).toContain('Kept for today.');
    expect(body()).toContain('Your next rest day is ready in 3 days.');
    openQuests({ days: 2, best: 2, last: D - 2, rest: -1 });
    expect(body()).toContain('your rest day is holding your streak');
    openQuests({ days: 6, best: 6, last: D - 3, rest: -1 });
    expect(body()).toContain('Your 6-day streak ended. Finish a quest to start a new one.');
    expect(document.querySelector('.streak-card.lost .streak-count')?.textContent).toBe('0');
    openQuests(undefined);
    expect(body()).toContain('Finish a quest today to start a streak.');
    expect(body()).toContain(`Day ${String(FIRST?.days)}:`);
  });

  it('marks the quests tab as chosen when the streak arrives while it is open', () => {
    const p = new ProgressPage();
    p.setProfile(summary());
    p.open();
    document.querySelector<HTMLButtonElement>('.progress-tabs [data-tab="quests"]')?.click();
    p.setStreak(toStreakView({ days: 2, best: 2, last: D - 1, rest: -1 }, D));
    expect(document.querySelector('.progress-tabs [aria-selected="true"]')?.getAttribute('data-tab')).toBe('quests');
    expect(document.querySelector('.streak-card')).not.toBeNull();
  });

  it('grows the count in front of the player when it goes up, and hides without a streak', () => {
    const p = new ProgressPage();
    p.setProfile(summary());
    p.setStreak(toStreakView({ days: 2, best: 2, last: D - 1, rest: -1 }, D));
    p.open('quests');
    expect(document.querySelector('.streak-count')?.classList.contains('grew')).toBe(false);
    p.setStreak(toStreakView({ days: 3, best: 3, last: D, rest: -1 }, D));
    expect(document.querySelector('.streak-count')?.classList.contains('grew')).toBe(true);
    p.setStreak(null);
    expect(document.querySelector('.streak-card')).toBeNull();
  });
});

describe('a streak reward', () => {
  it('joins the open match rewards, never a closed panel', () => {
    const panel = new RewardsPanel();
    const words = tn('streak.reward', 7, { sats: 250, xp: 50 });
    panel.addStreak(words);
    expect(document.querySelector('#rewards-body .streak')).toBeNull();
    panel.show(AwardSchema.parse(applyMatch(newProgress(T0), MATCH, PLAYER).award));
    panel.addStreak(words);
    expect(document.querySelector('#rewards-body .gains .streak')?.textContent).toBe('7-day streak: +250 sats, +50 XP');
  });

  it('slides in as an achievement card', () => {
    vi.useFakeTimers();
    new Achievements().announce('streak', tn('streak.reward', 3, { sats: 100, xp: 25 }));
    const card = document.querySelector('#achievements .achievement.streak');
    expect(card?.textContent).toBe('Streak reward!3-day streak: +100 sats, +25 XP');
    vi.advanceTimersByTime(10_000);
    expect(document.querySelector('#achievements .achievement')).toBeNull();
  });
});

describe('the visit call', () => {
  it('posts with credentials and accepts only a well-formed reply', async () => {
    const good = { away: 3 * 86_400_000, streak: toStreakView({ days: 4, best: 4, last: D - 1, rest: -1 }, D) };
    const calls: { url: string; init: RequestInit }[] = [];
    let reply: unknown = good;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(reply), { status: 200 }));
    });
    const api = new ProfileApi('/colyseus');
    expect(await api.visit()).toEqual(good);
    expect(calls[0]?.url).toBe('/colyseus/api/visit');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.credentials).toBe('include');
    reply = { ...good, away: -1 };
    expect(await api.visit()).toBeNull();
    reply = { ...good, extra: true };
    expect(await api.visit()).toBeNull();
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{"error":"no_session"}', { status: 401 })));
    expect(await api.visit()).toBeNull();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await api.visit()).toBeNull();
  });
});
