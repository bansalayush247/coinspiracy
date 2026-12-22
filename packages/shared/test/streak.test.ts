import { describe, expect, it } from 'vitest';
import raw from '../src/progression/tuning/streak.json' with { type: 'json' };
import {
  DAY_MS,
  EPOCH_TIERS,
  ProgressSchema,
  ProgressViewSchema,
  STREAK_MAX_DAYS,
  STREAK_TUNING,
  StreakTuningSchema,
  StreakViewSchema,
  VisitReplySchema,
  advanceStreak,
  applyAcademyResult,
  applyCourierDelivery,
  applyMatch,
  epochOf,
  newProgress,
  nextStreakMilestone,
  streakMilestone,
  streakStatus,
  toProgressView,
  toStreakView,
  utcDay,
  type MatchFacts,
  type PlayerFacts,
  type Progress,
  type Streak,
} from '../src/progression/index.js';

const T0 = Date.UTC(2026, 11, 22, 12);
const D = utcDay(T0);
const HEIGHT = 925_000;
const [M1, M2, M3, M4] = STREAK_TUNING.milestones;
const LAST = STREAK_TUNING.milestones.at(-1)?.days ?? 0;
const EVERY = STREAK_TUNING.rest.everyDays;

function run(days: readonly number[], from?: Streak): Streak | undefined {
  let s = from;
  for (const day of days) s = advanceStreak(s, day).streak;
  return s;
}

const span = (start: number, length: number): number[] => Array.from({ length }, (_, i) => start + i);

function withQuests(p: Progress, ids: readonly string[], streak?: Streak): Progress {
  const next: Progress = { ...p, quests: ids.map((id) => ({ id, progress: 0 })) };
  return streak === undefined ? next : { ...next, streak };
}

const match = (endedAtMs: number, over: Partial<MatchFacts> = {}): MatchFacts => ({
  matchId: 'm-1',
  startedAtMs: endedAtMs - 600_000,
  endedAtMs,
  players: 5,
  humans: 5,
  privateRoom: false,
  winner: 'honest',
  reason: 'consensusReached',
  blockHeight: HEIGHT,
  events: [],
  ...over,
});

const player: PlayerFacts = {
  role: 'honest',
  finished: true,
  afkKicked: false,
  movedTiles: 80,
  tasks: { deposit: 1, ledger: 1, route: 1, watchtower: 1 },
  legitSigned: 0,
  forgedRefused: 0,
  forgedSigned: 0,
  forgedSignaturesGathered: 0,
  byzantineVotes: 0,
  misdirections: 0,
  partitionsRepaired: 0,
  partitionsRunOut: 0,
  rotatedOut: false,
};

describe('streak tuning', () => {
  it('loads the shipped file and keeps a rest shorter than the gap between rests', () => {
    expect(StreakTuningSchema.safeParse(raw).success).toBe(true);
    expect(STREAK_TUNING.rest.days).toBeLessThan(EVERY);
    expect(STREAK_TUNING.milestones.length).toBeGreaterThan(1);
  });

  it('refuses milestones out of order, a rest as long as its gap, and a milestone that pays nothing', () => {
    const good = StreakTuningSchema.parse(raw);
    const bad = [
      { ...good, milestones: [...good.milestones].reverse() },
      { ...good, rest: { days: 7, everyDays: 7 } },
      { ...good, repeat: { ...good.repeat, sats: 0, xp: 0 } },
      { ...good, milestones: [] },
      { ...good, extra: 1 },
    ];
    for (const b of bad) expect(StreakTuningSchema.safeParse(b).success).toBe(false);
  });
});

describe('counting days', () => {
  it('starts at one and grows by one for each next UTC day with a finished quest', () => {
    const first = advanceStreak(undefined, D);
    expect(first.streak).toEqual({ days: 1, best: 1, last: D, rest: -1 });
    expect(run(span(D, 5))).toEqual({ days: 5, best: 5, last: D + 4, rest: -1 });
  });

  it('counts a day once, however many quests finish on it', () => {
    const once = run([D, D + 1]);
    const again = advanceStreak(once, D + 1);
    expect(again.streak).toBe(once);
    expect(again.reward).toBeNull();
  });

  it('ignores a day before the last one counted, so a clock that went back gains nothing', () => {
    const s = run(span(D, 2));
    for (const day of [D, D - 1, D - 30]) {
      const step = advanceStreak(s, day);
      expect(step.streak).toBe(s);
      expect(step.reward).toBeNull();
    }
    expect(advanceStreak(s, D + 2).streak.days).toBe(3);
  });

  it('splits days at UTC midnight', () => {
    const lastMs = Date.UTC(2026, 11, 22, 23, 59, 59, 999);
    const nextMs = Date.UTC(2026, 11, 23, 0, 0, 0, 0);
    expect(run([utcDay(Date.UTC(2026, 11, 22, 0, 0, 0)), utcDay(lastMs)])?.days).toBe(1);
    expect(run([utcDay(lastMs), utcDay(nextMs)])?.days).toBe(2);
    expect(utcDay(nextMs) - utcDay(lastMs)).toBe(1);
  });

  it('stays within its bound', () => {
    const s: Streak = { days: STREAK_MAX_DAYS, best: STREAK_MAX_DAYS, last: D, rest: -1 };
    const step = advanceStreak(s, D + 1);
    expect(step.streak.days).toBe(STREAK_MAX_DAYS);
    expect(step.reward).toBeNull();
  });
});

describe('rest days', () => {
  it('forgive one missed day and remember it', () => {
    const s = run([D, D + 1, D + 2, D + 4]);
    expect(s).toEqual({ days: 4, best: 4, last: D + 4, rest: D + 3 });
  });

  it('forgive only one miss every rest period', () => {
    const rested = run([D, D + 2]);
    expect(rested?.days).toBe(2);
    const soon = run([D + 4], rested);
    expect(soon).toEqual({ days: 1, best: 2, last: D + 4, rest: -1 });
    const daily = run(span(D + 3, EVERY - 2), rested);
    const last = daily?.last ?? 0;
    expect(last + 1 - (daily?.rest ?? 0)).toBe(EVERY);
    expect(run([last + 2], daily)?.days).toBe((daily?.days ?? 0) + 1);
  });

  it('never forgive two missed days in a row, but keep the best', () => {
    const s = run([...span(D, 5), D + 7]);
    expect(s).toEqual({ days: 1, best: 5, last: D + 7, rest: -1 });
  });
});

describe('milestones', () => {
  it('pay at each listed day, then every repeat after the last', () => {
    for (const m of STREAK_TUNING.milestones) expect(streakMilestone(m.days)).toEqual(m);
    const { everyDays, sats, xp } = STREAK_TUNING.repeat;
    expect(streakMilestone(LAST + everyDays)).toEqual({ days: LAST + everyDays, sats, xp });
    expect(streakMilestone(LAST + 3 * everyDays)).toEqual({ days: LAST + 3 * everyDays, sats, xp });
    for (const day of [0, 1, 2, LAST + 1, LAST + everyDays - 1]) expect(streakMilestone(day)).toBeNull();
  });

  it('name the next one to reach', () => {
    expect(nextStreakMilestone(0).days).toBe(M1?.days);
    expect(nextStreakMilestone(M1?.days ?? 0).days).toBe(M2?.days);
    expect(nextStreakMilestone((M4?.days ?? 0) - 1)).toEqual(M4);
    expect(nextStreakMilestone(LAST).days).toBe(LAST + STREAK_TUNING.repeat.everyDays);
    expect(nextStreakMilestone(LAST + STREAK_TUNING.repeat.everyDays).days).toBe(LAST + 2 * STREAK_TUNING.repeat.everyDays);
    expect(nextStreakMilestone(M3?.days ?? 0)).toEqual(M4);
  });

  it('pay once each on the way, with rests in between', () => {
    let s: Streak | undefined;
    const paid: number[] = [];
    let day = D;
    for (let i = 0; i < LAST + STREAK_TUNING.repeat.everyDays; i++) {
      const step = advanceStreak(s, day);
      s = step.streak;
      if (step.reward !== null) paid.push(step.reward.days);
      day += i % EVERY === EVERY - 1 ? 2 : 1;
    }
    expect(paid).toEqual([...STREAK_TUNING.milestones.map((m) => m.days), LAST + STREAK_TUNING.repeat.everyDays]);
  });

  it('start again from the first after a lost streak', () => {
    const lost = run([...span(D, 3), D + 10, D + 11]);
    expect(advanceStreak(lost, D + 12).reward).toEqual(M1);
  });
});

describe('how a streak stands', () => {
  const s = run(span(D, 4));

  it('is kept on the day it counted, due the next, held by a rest after one miss, and lost after two', () => {
    expect(streakStatus(undefined, D)).toEqual({ state: 'none', days: 0, lost: 0 });
    expect(streakStatus(s, D + 3)).toEqual({ state: 'kept', days: 4, lost: 0 });
    expect(streakStatus(s, D + 4)).toEqual({ state: 'due', days: 4, lost: 0 });
    expect(streakStatus(s, D + 5)).toEqual({ state: 'rest', days: 4, lost: 0 });
    expect(streakStatus(s, D + 6)).toEqual({ state: 'lost', days: 0, lost: 4 });
    expect(streakStatus(s, D)).toEqual({ state: 'kept', days: 4, lost: 0 });
  });

  it('is lost after one miss when the rest was used lately', () => {
    const rested = run([D, D + 2, D + 3]);
    expect(streakStatus(rested, D + 5).state).toBe('lost');
    expect(toStreakView(rested, D + 3).restIn).toBe(EVERY - 3);
    expect(toStreakView(rested, D + 4).restIn).toBe(EVERY - 3);
    expect(toStreakView(rested, D + 5).restIn).toBe(0);
  });

  it('shows the next milestone, the rest wait, and what was paid only on the day it was paid', () => {
    const three = run(span(D, M1?.days ?? 0));
    const today = three?.last ?? 0;
    const view = toStreakView(three, today);
    expect(view).toEqual({ state: 'kept', days: M1?.days, best: M1?.days, lost: 0, restIn: 0, next: M2, paid: { ...M1, day: today } });
    expect(toStreakView(three, today + 1).paid).toBeUndefined();
    expect(toStreakView(three, today + 3)).toEqual({ state: 'lost', days: 0, best: M1?.days, lost: M1?.days, restIn: 0, next: M1 });
    expect(toStreakView(undefined, D)).toEqual({ state: 'none', days: 0, best: 0, lost: 0, restIn: 0, next: M1 });
    for (const v of [view, toStreakView(three, today + 3), toStreakView(undefined, D)]) expect(StreakViewSchema.safeParse(v).success).toBe(true);
    expect(VisitReplySchema.safeParse({ away: null, streak: view }).success).toBe(true);
    expect(VisitReplySchema.safeParse({ away: -1, streak: view }).success).toBe(false);
    expect(VisitReplySchema.safeParse({ away: 5, streak: view, extra: 1 }).success).toBe(false);
  });
});

describe('the streak in progress', () => {
  it('advances when an Academy clear finishes a quest, paying the milestone with the quest', () => {
    const ranked: Progress = { ...newProgress(T0), xp: 30_000, epoch: { index: epochOf(HEIGHT), xp: 2_000, tier: EPOCH_TIERS } };
    const before = withQuests(ranked, ['academy1'], { days: (M1?.days ?? 1) - 1, best: 2, last: D - 1, rest: -1 });
    const plain = applyAcademyResult(withQuests(ranked, ['academy1'], { days: 1, best: 1, last: D - 1, rest: -1 }), 1, 3, T0, HEIGHT);
    const milestone = applyAcademyResult(before, 1, 3, T0, HEIGHT);
    expect(milestone.award.questsDone.map((q) => q.id)).toEqual(['academy1']);
    expect(milestone.progress.streak).toEqual({ days: M1?.days, best: M1?.days, last: D, rest: -1 });
    expect(milestone.award.sats - plain.award.sats).toBe(M1?.sats);
    expect(milestone.award.xpAfter - plain.award.xpAfter).toBe(M1?.xp);
    expect(milestone.progress.epoch.xp - plain.progress.epoch.xp).toBe(M1?.xp);
  });

  it('advances from a match that finishes a quest, on the day the match ended', () => {
    const p = withQuests(newProgress(T0), ['tasks5', 'win1']);
    const night = Date.UTC(2026, 11, 22, 23, 59, 59);
    const out = applyMatch(p, match(night), player);
    expect(out.award.questsDone.map((q) => q.id)).toEqual(['win1']);
    expect(out.progress.streak).toEqual({ days: 1, best: 1, last: utcDay(night), rest: -1 });
    const next = applyMatch(withQuests(out.progress, ['win1']), match(night + 2000, { matchId: 'm-2' }), player);
    expect(next.progress.streak?.days).toBe(2);
  });

  it('stays put when nothing finishes: progress without a quest done, practice, a courier run or a replay', () => {
    const s: Streak = { days: 2, best: 2, last: D - 1, rest: -1 };
    const p = withQuests(newProgress(T0), ['finish2', 'win1'], s);
    expect(applyMatch(p, match(T0, { humans: 3 }), player).progress.streak).toBe(s);
    expect(applyCourierDelivery(p, T0, HEIGHT).progress.streak).toBe(s);
    expect(applyAcademyResult(p, 1, 3, T0, HEIGHT).progress.streak).toBe(s);
    expect(applyMatch(withQuests(newProgress(T0), ['finish2']), match(T0), player).progress.streak).toBeUndefined();
  });

  it('counts the day once when a second quest finishes later the same day', () => {
    const first = applyAcademyResult(withQuests(newProgress(T0), ['academy1', 'stars3'], { days: 1, best: 1, last: D - 1, rest: -1 }), 1, 3, T0, HEIGHT);
    expect(first.award.questsDone).toHaveLength(2);
    expect(first.progress.streak?.days).toBe(2);
    const later = applyAcademyResult(withQuests(first.progress, ['academy1']), 2, 1, T0 + 3_600_000, HEIGHT);
    expect(later.award.questsDone).toHaveLength(1);
    expect(later.progress.streak).toBe(first.progress.streak);
  });

  it('loads profiles saved before streaks, and refuses a broken stored streak', () => {
    const old = newProgress(T0);
    expect('streak' in old).toBe(false);
    expect(ProgressSchema.parse(old)).toEqual(old);
    const good: Streak = { days: 3, best: 5, last: D, rest: D - 2 };
    expect(ProgressSchema.parse({ ...old, streak: good }).streak).toEqual(good);
    for (const streak of [
      { ...good, days: 0 },
      { ...good, best: 2 },
      { ...good, rest: D },
      { ...good, rest: -2 },
      { ...good, last: -1 },
      { ...good, days: 1.5, best: 2 },
      { ...good, days: STREAK_MAX_DAYS + 1, best: STREAK_MAX_DAYS + 1 },
      { ...good, extra: true },
    ]) {
      expect(ProgressSchema.safeParse({ ...old, streak }).success).toBe(false);
    }
  });

  it('leaves the progress view as older clients know it', () => {
    const p = withQuests(newProgress(T0), [], { days: 3, best: 3, last: D, rest: -1 });
    const view = toProgressView(p, T0 + DAY_MS);
    expect('streak' in view).toBe(false);
    expect(ProgressViewSchema.safeParse(view).success).toBe(true);
  });
});
