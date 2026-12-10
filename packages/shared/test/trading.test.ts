import { describe, expect, it } from 'vitest';
import { TRADING_TUNING, TradePayloadSchema, TradingTuningSchema, marketDate, positionExpired, stakeRoom, tradePayout, type Position } from '../src/city/index.js';

const MAX = TRADING_TUNING.maxPayoutMultiple;

describe('trade payouts', () => {
  it('pays a long the stake times the rise, and a short the stake times the fall', () => {
    expect(tradePayout(100, 'long', 100, 110)).toBe(110);
    expect(tradePayout(100, 'long', 100, 90)).toBe(90);
    expect(tradePayout(100, 'short', 100, 90)).toBe(110);
    expect(tradePayout(100, 'short', 100, 110)).toBe(90);
    expect(tradePayout(100, 'long', 100, 100)).toBe(100);
  });

  it('caps a win at the payout multiple and never pays below nothing', () => {
    expect(tradePayout(100, 'long', 100, 1_000)).toBe(100 * MAX);
    expect(tradePayout(100, 'short', 100, 1)).toBe(Math.floor(100 * Math.min(MAX, 2 - 1 / 100)));
    expect(tradePayout(100, 'short', 100, 300)).toBe(0);
  });

  it('rounds down to whole sats and pays nothing for nonsense prices or stakes', () => {
    expect(tradePayout(3, 'long', 3, 4)).toBe(4);
    for (const [stake, entry, exit] of [[0, 1, 1], [-5, 1, 1], [10, 0, 1], [10, 1, 0], [10, Number.NaN, 1]] as const) expect(tradePayout(stake, 'long', entry, exit)).toBe(0);
  });
});

describe('positions and limits', () => {
  const p: Position = { dir: 'long', stake: 10, entry: 100, opened: 0, day: 500 };

  it('expires a position after its time in candles', () => {
    expect(positionExpired(p, 500 + TRADING_TUNING.maxOpenCandles - 1)).toBe(false);
    expect(positionExpired(p, 500 + TRADING_TUNING.maxOpenCandles)).toBe(true);
  });

  it('counts down today\'s stake room and never below zero', () => {
    expect(stakeRoom(0)).toBe(TRADING_TUNING.dailyStakeLimit);
    expect(stakeRoom(TRADING_TUNING.dailyStakeLimit + 50)).toBe(0);
  });

  it('dates day zero as 1 January 2013', () => {
    expect(marketDate(0).toISOString().slice(0, 10)).toBe('2013-01-01');
    expect(marketDate(365).toISOString().slice(0, 10)).toBe('2014-01-01');
  });
});

describe('trading messages and tuning', () => {
  it('accepts only well-formed requests', () => {
    expect(TradePayloadSchema.safeParse({ op: 'open', mode: 'paper', dir: 'long', stake: 100 }).success).toBe(true);
    for (const bad of [{ op: 'open', mode: 'paper', dir: 'up', stake: 1 }, { op: 'open', mode: 'gold', dir: 'long', stake: 1 }, { op: 'open', mode: 'esats', dir: 'long', stake: 1.5 }, { op: 'close' }, { op: 'buy' }, { op: 'watch', extra: 1 }]) {
      expect(TradePayloadSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('refuses tuning with a stake choice above the daily limit', () => {
    expect(TradingTuningSchema.safeParse({ ...TRADING_TUNING, stakeChoices: [TRADING_TUNING.dailyStakeLimit + 1] }).success).toBe(false);
    expect(TradingTuningSchema.safeParse({ ...TRADING_TUNING, paperStart: TRADING_TUNING.paperMax + 1 }).success).toBe(false);
  });
});
