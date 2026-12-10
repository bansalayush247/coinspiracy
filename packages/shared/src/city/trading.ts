// The Harbour Exchange: real Bitcoin daily prices from 2013 on, replayed one day every few seconds, the same for
// everyone in the city. Guardians bet on the next move, long or short, with a paper balance for practice or with
// real eSats under a daily stake limit. A position pays its stake times the price move (2x at most, 0 at worst),
// and closes on its own after a while, or when its owner leaves the exchange.
import { z } from 'zod';
import raw from './tuning/trading.json' with { type: 'json' };

/** The shape of `tuning/trading.json`. */
export const TradingTuningSchema = z
  .strictObject({
    building: z.strictObject({ c0: z.int().min(0), r0: z.int().min(0), name: z.string().min(1).max(40) }),
    candleMs: z.int().min(250).max(60_000),
    window: z.int().min(10).max(400),
    paperStart: z.int().min(1).max(10_000_000),
    paperMax: z.int().min(1).max(10_000_000),
    paperChoices: z.array(z.int().min(1).max(10_000_000)).min(1).max(6),
    stakeChoices: z.array(z.int().min(1).max(100_000)).min(1).max(6),
    dailyStakeLimit: z.int().min(1).max(1_000_000),
    maxPayoutMultiple: z.number().min(1).max(10),
    maxOpenCandles: z.int().min(1).max(10_000),
    voidAfterMs: z.int().min(60_000).max(86_400_000),
  })
  .refine((t) => t.paperStart <= t.paperMax, 'paper start above its max')
  .refine((t) => t.stakeChoices.every((s) => s <= t.dailyStakeLimit), 'a stake choice above the daily limit');

/** The exchange's tuning: its building, how fast the market replays, balances, stakes and limits. */
export const TRADING_TUNING = Object.freeze(TradingTuningSchema.parse(raw));

/** The first day of the replayed history, 1 January 2013 (UTC). */
export const MARKET_START_MS = Date.UTC(2013, 0, 1);
const DAY_MS = 86_400_000;

/** The calendar date of a day of history, counted from `MARKET_START_MS`. */
export const marketDate = (day: number): Date => new Date(MARKET_START_MS + day * DAY_MS);

/** One day's prices in US dollars: open, high, low, close. */
export const CandleSchema = z.tuple([z.number().positive(), z.number().positive(), z.number().positive(), z.number().positive()]);
/** One day's prices. */
export type Candle = z.infer<typeof CandleSchema>;

/** Which way a trade bets: up (long) or down (short). */
export const TRADE_DIRS = ['long', 'short'] as const;
export type TradeDir = (typeof TRADE_DIRS)[number];
/** What a trade stakes: the practice balance, or real eSats. */
export const TRADE_MODES = ['paper', 'esats'] as const;
export type TradeMode = (typeof TRADE_MODES)[number];

/** An open position: its direction, stake, the price it opened at, when, and on which day of history. */
export const PositionSchema = z.strictObject({
  dir: z.enum(TRADE_DIRS),
  stake: z.int().min(1).max(10_000_000),
  entry: z.number().positive().max(10_000_000),
  opened: z.int().min(0),
  day: z.int().min(0).max(100_000),
});
export type Position = z.infer<typeof PositionSchema>;

/** A guardian's trading account: the paper balance and any open positions, kept on their profile. */
export const TradingAccountSchema = z.strictObject({
  paper: z.int().min(0).max(10_000_000),
  open: z.strictObject({ paper: PositionSchema.nullable(), esats: PositionSchema.nullable() }),
});
export type TradingAccount = z.infer<typeof TradingAccountSchema>;

/** A guardian's account before their first trade. */
export const NEW_TRADING_ACCOUNT: TradingAccount = Object.freeze({ paper: TRADING_TUNING.paperStart, open: Object.freeze({ paper: null, esats: null }) });

/**
 * What a position pays back when it closes: its stake times the price move in its favour, as a whole number of
 * sats, never below 0 and never above `maxPayoutMultiple` times the stake.
 */
export function tradePayout(stake: number, dir: TradeDir, entry: number, exit: number): number {
  if (!(stake > 0) || !(entry > 0) || !(exit > 0)) return 0;
  const moved = dir === 'long' ? exit : 2 * entry - exit;
  // Divided last and nudged past float noise, so 100 sats on a 10% move is 110, never 109.
  const paid = Math.floor((stake * moved) / entry + 1e-9);
  return Math.max(0, Math.min(Math.floor(stake * TRADING_TUNING.maxPayoutMultiple), paid));
}

/** Whether a position has been open long enough that the exchange closes it. */
export const positionExpired = (p: Position, day: number): boolean => day - p.day >= TRADING_TUNING.maxOpenCandles;

/** How much more real eSats a guardian may stake today. */
export const stakeRoom = (stakedToday: number): number => Math.max(0, TRADING_TUNING.dailyStakeLimit - stakedToday);
