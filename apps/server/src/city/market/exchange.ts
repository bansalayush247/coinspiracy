// The Harbour Exchange inside one city room: the market replay, who is watching it, and every trade. Positions live on
// the profile, so a trade is opened and closed in one atomic profile change each; a session only closes positions it
// opened itself, and a position left open by a server that stopped is refunded on the owner's next visit.
import type { RandomSource } from '@byzantine-council/shared';
import { balanceOf, walletFromAmount } from '@byzantine-council/shared/economy';
import { dayFor } from '@byzantine-council/shared/progression';
import {
  CITY_MESSAGES,
  TRADING_TUNING,
  positionExpired,
  stakeRoom,
  tradePayout,
  type MarketMessage,
  type Position,
  type TradeMode,
  type TradePayload,
  type TradeReason,
  type TradeResult,
  type TradingAccount,
} from '@byzantine-council/shared/city';
import { log } from '../../logger.js';
import { payCapped, tradingOf, type ProfileData, type ProfileStore } from '../../profile/store.js';
import { HISTORY, Market } from './market.js';

/** What the exchange needs to know about a guardian in the room, and how to reach them. */
export interface Trader {
  readonly profileId: string | null;
  /** Whether they are inside the exchange at all. */
  readonly inside: boolean;
  /** Whether they stand at a trading terminal. */
  readonly atTerminal: boolean;
  send(type: string, message: unknown): void;
}

type Op = TradeResult['op'];
type Positions = { paper: Position | null; esats: Position | null };
interface Change {
  readonly reason: TradeReason;
  readonly payout: number;
  readonly data: ProfileData;
}

const samePosition = (a: Position | null, b: Position | null): boolean => a !== null && b !== null && a.opened === b.opened && a.day === b.day && a.stake === b.stake && a.dir === b.dir;

// Refunds positions older than the void window: a server that stopped mid-trade must never keep anyone's stake.
function refundStale(data: ProfileData, nowMs: number): ProfileData {
  const account = tradingOf(data);
  let next = data;
  let paper = account.paper;
  const open: Positions = { ...account.open };
  for (const mode of ['paper', 'esats'] as const) {
    const p = open[mode];
    if (p === null || nowMs - p.opened < TRADING_TUNING.voidAfterMs) continue;
    open[mode] = null;
    if (mode === 'paper') paper = Math.min(TRADING_TUNING.paperMax, paper + p.stake);
    else next = payCapped(next, p.stake)?.data ?? next;
  }
  return open.paper === account.open.paper && open.esats === account.open.esats ? data : { ...next, trading: { paper, open } };
}

/** The exchange's market and trades for one city room. */
export class Exchange {
  readonly market: Market;
  readonly #watchers = new Set<string>();
  readonly #busy = new Set<string>();
  // The positions each session opened itself; only these can it close.
  readonly #mine = new Map<string, Positions>();

  constructor(
    random: RandomSource,
    private readonly store: () => ProfileStore | null,
    private readonly trader: (sessionId: string) => Trader | undefined,
    private readonly now: () => number = Date.now,
  ) {
    this.market = new Market(HISTORY, random);
  }

  /** Moves the market on a day: sends the new candle to everyone watching, and closes positions that have run their time. */
  tick(): void {
    this.market.next();
    const message: MarketMessage = { day: this.market.day, candles: [this.market.candle] };
    for (const id of this.#watchers) {
      const t = this.trader(id);
      if (t === undefined || !t.inside) this.#watchers.delete(id);
      else t.send(CITY_MESSAGES.MARKET, message);
    }
    for (const [id, mine] of this.#mine) {
      for (const mode of ['paper', 'esats'] as const) {
        const p = mine[mode];
        if (p !== null && positionExpired(p, this.market.day) && !this.#busy.has(id)) void this.#run(id, 'auto', mode, (data) => this.#close(id, data, mode, 'expired'));
      }
    }
  }

  /** Handles one trading request from a guardian. */
  async request(sessionId: string, payload: TradePayload): Promise<void> {
    const t = this.trader(sessionId);
    if (t === undefined) return;
    if (payload.op === 'unwatch') {
      this.#watchers.delete(sessionId);
      return;
    }
    if (!t.inside) {
      this.#answer(sessionId, payload.op, payload.op === 'open' || payload.op === 'close' ? payload.mode : null, 'notHere');
      return;
    }
    if (payload.op === 'watch') {
      this.#watchers.add(sessionId);
      const message: MarketMessage = { day: this.market.day, candles: this.market.recent() };
      t.send(CITY_MESSAGES.MARKET, message);
      if (t.profileId !== null) await this.#run(sessionId, 'watch', null, (data) => ({ reason: 'ok', payout: 0, data }));
      return;
    }
    if (payload.op === 'open') {
      if (!t.atTerminal) {
        this.#answer(sessionId, 'open', payload.mode, 'notHere');
        return;
      }
      await this.#run(sessionId, 'open', payload.mode, (data) => this.#open(sessionId, data, payload.mode, payload.dir, payload.stake));
      return;
    }
    if (payload.op === 'close') {
      await this.#run(sessionId, 'close', payload.mode, (data) => this.#close(sessionId, data, payload.mode, 'closed'));
      return;
    }
    await this.#run(sessionId, 'reset', 'paper', (data) => {
      const account = tradingOf(data);
      if (account.open.paper !== null || account.paper >= TRADING_TUNING.paperStart) return { reason: 'notLow', payout: 0, data };
      return { reason: 'reset', payout: 0, data: { ...data, trading: { ...account, paper: TRADING_TUNING.paperStart } } };
    });
  }

  /** A guardian left the exchange or the city: stop sending them the market and close what they had open. */
  async leave(sessionId: string): Promise<void> {
    this.#watchers.delete(sessionId);
    const mine = this.#mine.get(sessionId);
    if (mine === undefined) return;
    // Taken now: the room forgets the guardian as soon as they go.
    const profileId = this.trader(sessionId)?.profileId ?? null;
    for (const mode of ['paper', 'esats'] as const) {
      if (mine[mode] !== null) await this.#run(sessionId, 'auto', mode, (data) => this.#close(sessionId, data, mode, 'closed'), profileId);
    }
    this.#mine.delete(sessionId);
  }

  /** Whether a guardian is being sent the market; for tests. */
  watching(sessionId: string): boolean {
    return this.#watchers.has(sessionId);
  }

  #open(sessionId: string, data: ProfileData, mode: TradeMode, dir: Position['dir'], stake: number): Change {
    const account = tradingOf(data);
    if (account.open[mode] !== null) return { reason: 'alreadyOpen', payout: 0, data };
    if (!Number.isSafeInteger(stake) || stake < 1) return { reason: 'badStake', payout: 0, data };
    const position: Position = { dir, stake, entry: this.market.price, opened: this.now(), day: this.market.day };
    const open = { ...account.open, [mode]: position };
    let next: ProfileData;
    if (mode === 'paper') {
      if (stake > account.paper) return { reason: 'insufficientFunds', payout: 0, data };
      next = { ...data, trading: { paper: account.paper - stake, open } };
    } else {
      const day = dayFor(data.progress.day, this.now());
      const staked = day.staked ?? 0;
      if (stake > stakeRoom(staked)) return { reason: 'dailyLimit', payout: 0, data };
      const balance = balanceOf(data.wallet);
      if (stake > balance) return { reason: 'insufficientFunds', payout: 0, data };
      const wallet = walletFromAmount(balance - stake);
      if (!wallet.ok) return { reason: 'error', payout: 0, data };
      next = { ...data, wallet: wallet.value, trading: { ...account, open }, progress: { ...data.progress, day: { ...day, staked: staked + stake } } };
    }
    this.#mine.set(sessionId, { ...(this.#mine.get(sessionId) ?? { paper: null, esats: null }), [mode]: position });
    return { reason: 'opened', payout: 0, data: next };
  }

  #close(sessionId: string, data: ProfileData, mode: TradeMode, reason: 'closed' | 'expired'): Change {
    const account = tradingOf(data);
    const mine = this.#mine.get(sessionId) ?? { paper: null, esats: null };
    const p = account.open[mode];
    if (p === null || !samePosition(p, mine[mode])) {
      this.#mine.set(sessionId, { ...mine, [mode]: null });
      return { reason: 'noPosition', payout: 0, data };
    }
    const payout = tradePayout(p.stake, p.dir, p.entry, this.market.price);
    const open = { ...account.open, [mode]: null };
    let next: ProfileData;
    if (mode === 'paper') next = { ...data, trading: { paper: Math.min(TRADING_TUNING.paperMax, account.paper + payout), open } };
    else {
      const paid = payout > 0 ? payCapped(data, payout) : null;
      next = { ...(paid?.data ?? data), trading: { ...account, open } };
    }
    this.#mine.set(sessionId, { ...mine, [mode]: null });
    return { reason, payout, data: next };
  }

  // One request at a time per guardian, through one profile change; guests without a profile cannot trade.
  // A guardian who is leaving passes their profile id in, and waits their turn rather than being refused as busy.
  async #run(sessionId: string, op: Op, mode: TradeMode | null, fn: (data: ProfileData) => Change, leavingAs?: string | null): Promise<void> {
    const store = this.store();
    const profileId = leavingAs === undefined ? (this.trader(sessionId)?.profileId ?? null) : leavingAs;
    if (store === null || profileId === null) {
      this.#answer(sessionId, op, mode, 'noProfile');
      return;
    }
    if (leavingAs !== undefined) while (this.#busy.has(sessionId)) await new Promise((r) => setTimeout(r, 20));
    if (this.#busy.has(sessionId)) {
      this.#answer(sessionId, op, mode, 'busy');
      return;
    }
    this.#busy.add(sessionId);
    try {
      const out = await store.change<{ reason: TradeReason; payout: number; account: TradingAccount; balance: number; staked: number }>(profileId, null, this.now(), (raw) => {
        const change = fn(refundStale(raw, this.now()));
        const data = change.data;
        const result = { reason: change.reason, payout: change.payout, account: tradingOf(data), balance: balanceOf(data.wallet), staked: dayFor(data.progress.day, this.now()).staked ?? 0 };
        return { data, result };
      });
      if (!out.ok) this.#answer(sessionId, op, mode, 'error');
      else {
        const r = out.result;
        this.#send(sessionId, { op, mode, reason: r.reason, payout: r.payout, paper: r.account.paper, balance: r.balance, staked: r.staked, open: r.account.open });
      }
    } catch (error) {
      log.error('trade failed', error);
      this.#answer(sessionId, op, mode, 'error');
    } finally {
      this.#busy.delete(sessionId);
    }
  }

  #answer(sessionId: string, op: Op, mode: TradeMode | null, reason: TradeReason): void {
    this.#send(sessionId, { op, mode, reason, payout: 0, paper: 0, balance: 0, staked: 0, open: { paper: null, esats: null } });
  }

  #send(sessionId: string, result: TradeResult): void {
    this.trader(sessionId)?.send(CITY_MESSAGES.TRADE, result);
  }
}
