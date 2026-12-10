// The Harbour Exchange's market: real Bitcoin daily prices (Bitstamp BTC/USD, 2013 on), replayed one day per tick
// from a random starting day and wrapping round at the end. The history ships with the server and is checked once at
// load; no outside service is ever called.
import { z } from 'zod';
import type { RandomSource } from '@byzantine-council/shared';
import { CandleSchema, TRADING_TUNING, type Candle } from '@byzantine-council/shared/city';
import raw from './btc-daily.json' with { type: 'json' };

const HistorySchema = z.strictObject({
  source: z.string(),
  start: z.literal('2013-01-01'),
  end: z.string(),
  candles: z
    .array(CandleSchema)
    .min(TRADING_TUNING.window + TRADING_TUNING.maxOpenCandles)
    .refine((list) => list.every(([o, h, l, c]) => l <= Math.min(o, c) && Math.max(o, c) <= h), 'a candle outside its own range'),
});

/** Every day of history, in order from 1 January 2013. */
export const HISTORY: readonly Candle[] = Object.freeze(HistorySchema.parse(raw).candles);

/** One replay of the history: the day it is on, and the recent days a watcher is sent. */
export class Market {
  #day: number;

  constructor(
    private readonly history: readonly Candle[],
    random: RandomSource,
  ) {
    // Start somewhere with a full window behind it.
    this.#day = TRADING_TUNING.window + random.int(history.length - TRADING_TUNING.window);
  }

  /** The day of history the market is on, counted from 1 January 2013. */
  get day(): number {
    return this.#day;
  }

  /** Today's candle. */
  get candle(): Candle {
    const c = this.history[this.#day];
    if (c === undefined) throw new RangeError('market day outside its history');
    return c;
  }

  /** The price a trade opens or closes at: today's close. */
  get price(): number {
    return this.candle[3];
  }

  /** Moves on one day, back to the start of the history after the last; the history is always long enough to wrap. */
  next(): void {
    this.#day = this.#day + 1 >= this.history.length ? TRADING_TUNING.window : this.#day + 1;
  }

  /** The last `window` days up to today, oldest first. */
  recent(): Candle[] {
    return this.history.slice(this.#day - TRADING_TUNING.window + 1, this.#day + 1);
  }
}
