// The daily streak: UTC days in a row with a finished quest, forgiving a short miss now and then. Pure; the server moves it.
import { z } from 'zod';
import raw from './tuning/streak.json' with { type: 'json' };

/** Longest streak kept, in days: far past any real one, so the stored count stays bounded. */
export const STREAK_MAX_DAYS = 100_000;
const DAY_MAX = 10_000_000;

const Days = z.int().min(1).max(STREAK_MAX_DAYS);
const Sats = z.int().min(0).max(100_000);
const Xp = z.int().min(0).max(10_000);

/** The shape of `tuning/streak.json`: how many days in a row may be missed and how often, and what each milestone pays. */
export const StreakTuningSchema = z
  .strictObject({
    rest: z.strictObject({ days: z.int().min(0).max(6), everyDays: z.int().min(1).max(365) }),
    milestones: z.array(z.strictObject({ days: Days, sats: Sats, xp: Xp })).min(1).max(32),
    repeat: z.strictObject({ everyDays: Days, sats: Sats, xp: Xp }),
  })
  .refine((t) => t.rest.days < t.rest.everyDays, 'a rest must be shorter than the gap between rests')
  .refine((t) => t.milestones.every((m, i) => i === 0 || m.days > (t.milestones[i - 1]?.days ?? 0)), 'milestones must grow')
  .refine((t) => [...t.milestones, t.repeat].every((m) => m.sats + m.xp > 0), 'every milestone must pay something');

/** Streak tuning, checked once at load: the rest rule, the milestones, and the reward repeated after the last one. */
export const STREAK_TUNING = Object.freeze(StreakTuningSchema.parse(raw));

/** A profile's streak: its length in days, the best ever, the UTC day it last counted, and the last missed day it forgave (-1 for none). */
export interface Streak {
  readonly days: number;
  readonly best: number;
  readonly last: number;
  readonly rest: number;
}

/** A stored streak; checked on every load and save. */
export const StreakSchema = z
  .strictObject({ days: Days, best: Days, last: z.int().min(0).max(DAY_MAX), rest: z.int().min(-1).max(DAY_MAX) })
  .refine((s) => s.best >= s.days && s.rest < s.last, 'streak out of order');

/** What reaching a streak milestone pays. */
export interface StreakReward {
  readonly days: number;
  readonly sats: number;
  readonly xp: number;
}

const lastListed = (): number => STREAK_TUNING.milestones[STREAK_TUNING.milestones.length - 1]?.days ?? 0;

/** The reward for reaching `days`, or null when `days` is no milestone. */
export function streakMilestone(days: number): StreakReward | null {
  const listed = STREAK_TUNING.milestones.find((m) => m.days === days);
  if (listed !== undefined) return { days, sats: listed.sats, xp: listed.xp };
  const last = lastListed();
  const { everyDays, sats, xp } = STREAK_TUNING.repeat;
  return days > last && (days - last) % everyDays === 0 ? { days, sats, xp } : null;
}

/** The first milestone after `days`, and what it pays. */
export function nextStreakMilestone(days: number): StreakReward {
  const listed = STREAK_TUNING.milestones.find((m) => m.days > days);
  if (listed !== undefined) return { days: listed.days, sats: listed.sats, xp: listed.xp };
  const last = lastListed();
  const { everyDays, sats, xp } = STREAK_TUNING.repeat;
  return { days: last + (Math.floor((days - last) / everyDays) + 1) * everyDays, sats, xp };
}

/** Where a streak stands on a day: none yet, kept today, due today, held by a rest day, or lost. */
export const STREAK_STATES = ['none', 'kept', 'due', 'rest', 'lost'] as const;
export type StreakState = (typeof STREAK_STATES)[number];

// Days until a miss starting the day after the last counted one would be forgiven; 0 when it would be.
const restWait = (s: Streak): number => (s.rest < 0 ? 0 : Math.max(0, s.rest + STREAK_TUNING.rest.everyDays - (s.last + 1)));

// How `today` follows the last counted day: the same day or earlier (a clock gone back), the next, after a forgiven miss, or too late.
function gapOf(s: Streak, today: number): 'same' | 'next' | 'rest' | 'broken' {
  if (today <= s.last) return 'same';
  const missed = today - s.last - 1;
  if (missed === 0) return 'next';
  return missed <= STREAK_TUNING.rest.days && restWait(s) === 0 ? 'rest' : 'broken';
}

/**
 * The streak after a quest is finished on UTC day `today`, with the milestone that reaches, if any. A day counts
 * once, and a day at or before the last one counted (a clock that went back) changes nothing.
 */
export function advanceStreak(s: Streak | undefined, today: number): { readonly streak: Streak; readonly reward: StreakReward | null } {
  const gap = s === undefined ? 'broken' : gapOf(s, today);
  if (s !== undefined && gap === 'same') return { streak: s, reward: null };
  if (s === undefined || gap === 'broken') return { streak: { days: 1, best: Math.max(s?.best ?? 0, 1), last: today, rest: -1 }, reward: streakMilestone(1) };
  const days = Math.min(STREAK_MAX_DAYS, s.days + 1);
  const streak = { days, best: Math.max(s.best, days), last: today, rest: gap === 'rest' ? today - 1 : s.rest };
  return { streak, reward: days > s.days ? streakMilestone(days) : null };
}

/** How a streak stands on UTC day `today`: its state, the days it counts now, and how long the lost one was. */
export function streakStatus(s: Streak | undefined, today: number): { readonly state: StreakState; readonly days: number; readonly lost: number } {
  if (s === undefined) return { state: 'none', days: 0, lost: 0 };
  const gap = gapOf(s, today);
  if (gap === 'broken') return { state: 'lost', days: 0, lost: s.days };
  return { state: gap === 'same' ? 'kept' : gap === 'next' ? 'due' : 'rest', days: s.days, lost: 0 };
}

const RewardViewSchema = z.strictObject({ days: z.int().min(1).max(2 * STREAK_MAX_DAYS), sats: Sats, xp: Xp });

/** The streak as its owner sees it; `paid` is the milestone reached today, if any. */
export const StreakViewSchema = z.strictObject({
  state: z.enum(STREAK_STATES),
  days: z.int().min(0).max(STREAK_MAX_DAYS),
  best: z.int().min(0).max(STREAK_MAX_DAYS),
  lost: z.int().min(0).max(STREAK_MAX_DAYS),
  // Days until a missed day is forgiven again; 0 when it would be now.
  restIn: z.int().min(0).max(365),
  next: RewardViewSchema,
  paid: RewardViewSchema.extend({ day: z.int().min(0).max(DAY_MAX) }).optional(),
});
export type StreakView = z.infer<typeof StreakViewSchema>;

/** The streak on UTC day `today`, as sent to its owner. */
export function toStreakView(s: Streak | undefined, today: number): StreakView {
  const status = streakStatus(s, today);
  const holding = status.state === 'kept' || status.state === 'due';
  const paid = s !== undefined && s.last === today ? streakMilestone(s.days) : null;
  return {
    state: status.state,
    days: status.days,
    best: s?.best ?? 0,
    lost: status.lost,
    restIn: s !== undefined && holding ? restWait(s) : 0,
    next: nextStreakMilestone(status.days),
    ...(paid === null ? {} : { paid: { ...paid, day: today } }),
  };
}
