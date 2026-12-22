import type { ColyseusTestServer } from '@colyseus/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BUILDING_DOORS,
  CITY_MESSAGES,
  CITY_ROOM,
  CityState,
  DOOR_TUNING,
  EXCHANGE,
  MarketMessageSchema,
  TRADING_TUNING,
  TradeResultSchema,
  layoutFor,
  toWorld,
  type MarketMessage,
  type TradeResult,
} from '@byzantine-council/shared/city';
import { walletFromAmount } from '@byzantine-council/shared/economy';
import type { CityRoom } from '../src/city/CityRoom.js';
import { MemoryProfileStore, type ProfileData } from '../src/profile/store.js';
import { COOKIE_NAME, readCookie, verifyCookie, type SessionKeys } from '../src/profile/session.js';
import { ORIGIN, freshIp, sdk, startServer, waitFor } from './helpers.js';

const PORT = 3917;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const keys: SessionKeys = { current: Buffer.from('x'.repeat(32)), previous: null, secure: false };
const store = new MemoryProfileStore();
let colyseus: ColyseusTestServer;

beforeAll(async () => {
  ({ colyseus } = await startServer(PORT, { maxSeatsPerIp: 64, profiles: { store, keys } }));
});
afterEach(async () => {
  await colyseus.cleanup();
});
afterAll(async () => {
  await colyseus.shutdown();
});

const exchangeDoor = BUILDING_DOORS.find((d) => d.building.seed === EXCHANGE.seed);
const layout = layoutFor('exchange', EXCHANGE.seed);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function guest(): Promise<{ cookie: string; id: string }> {
  const res = await fetch(`${BASE}/api/session`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-real-ip': freshIp() }, body: '{}' });
  const value = /bc_guest=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? '';
  const cookie = `${COOKIE_NAME}=${value}`;
  const id = verifyCookie(keys, readCookie(cookie) ?? '', Date.now())?.id ?? null;
  if (id === null) throw new Error('no profile id');
  return { cookie, id };
}

async function profile(id: string): Promise<ProfileData> {
  const out = await store.change(id, null, Date.now(), (data) => ({ data, result: data }));
  if (!out.ok) throw new Error('no profile');
  return out.result;
}

async function setUp(id: string, fn: (data: ProfileData) => ProfileData): Promise<void> {
  await store.change(id, null, Date.now(), (data) => ({ data: fn(data), result: null }));
}

async function trader(cookie: string) {
  const client = await sdk(PORT, { cookie }).joinOrCreate<CityState>(CITY_ROOM, { nickname: 'Trader' }, CityState);
  await waitFor(() => client.state.players.has(client.sessionId), 'joined');
  const room = colyseus.getRoomById<CityRoom>(client.roomId);
  room.toughsOff();
  const me = room.state.players.get(client.sessionId);
  if (me === undefined || exchangeDoor === undefined) throw new Error('setup');
  const markets: MarketMessage[] = [];
  const trades: TradeResult[] = [];
  client.onMessage(CITY_MESSAGES.MARKET, (m: unknown) => markets.push(MarketMessageSchema.parse(m)));
  client.onMessage(CITY_MESSAGES.TRADE, (m: unknown) => trades.push(TradeResultSchema.parse(m)));
  client.onMessage(CITY_MESSAGES.DOOR, () => undefined);
  const goIn = async (): Promise<void> => {
    me.x = exchangeDoor.at.x;
    me.y = exchangeDoor.at.y;
    client.send('enter');
    await waitFor(() => me.inside === EXCHANGE.seed, 'inside the exchange');
  };
  const toTerminal = (): void => {
    const spot = layout.spots.find((s) => s.kind === 'trade');
    if (spot === undefined) throw new Error('no terminal');
    const at = toWorld({ x: spot.c + 0.5, y: spot.r + 0.5 });
    me.x = at.x;
    me.y = at.y;
  };
  const ask = async (payload: object): Promise<TradeResult> => {
    const n = trades.length;
    client.send('trade', payload);
    await waitFor(() => trades.length > n, `answer to ${JSON.stringify(payload)}`);
    const last = trades[trades.length - 1];
    if (last === undefined) throw new Error('no answer');
    return last;
  };
  return { client, room, me, markets, trades, goIn, toTerminal, ask };
}

const wallet = (amount: number): number[] => {
  const w = walletFromAmount(amount);
  if (!w.ok) throw new Error('bad amount');
  return [...w.value];
};

describe('the Harbour Exchange', () => {
  it('sends the market only to guardians inside, starting with the recent days', async () => {
    const { cookie } = await guest();
    const t = await trader(cookie);
    expect((await t.ask({ op: 'watch' })).reason).toBe('notHere');
    expect(t.markets).toHaveLength(0);
    await t.goIn();
    const watched = await t.ask({ op: 'watch' });
    expect(watched).toMatchObject({ reason: 'ok', paper: TRADING_TUNING.paperStart, open: { paper: null, esats: null } });
    expect(t.markets[0]?.candles).toHaveLength(TRADING_TUNING.window);
    t.room.exchange.tick();
    await waitFor(() => t.markets.length >= 2, 'next day');
    expect(t.markets[1]?.candles).toHaveLength(1);
    expect(t.markets[1]?.day).toBe((t.markets[0]?.day ?? 0) + 1);
  });

  it('opens and closes a paper trade at a terminal, paying the stake times the move', async () => {
    const { cookie } = await guest();
    const t = await trader(cookie);
    await t.goIn();
    expect((await t.ask({ op: 'open', mode: 'paper', dir: 'long', stake: 1_000 })).reason).toBe('notHere');
    t.toTerminal();
    const opened = await t.ask({ op: 'open', mode: 'paper', dir: 'long', stake: 1_000 });
    expect(opened).toMatchObject({ reason: 'opened', paper: TRADING_TUNING.paperStart - 1_000 });
    expect(opened.open.paper).toMatchObject({ dir: 'long', stake: 1_000 });
    expect((await t.ask({ op: 'open', mode: 'paper', dir: 'short', stake: 10 })).reason).toBe('alreadyOpen');
    for (let i = 0; i < 5; i++) t.room.exchange.tick();
    const closed = await t.ask({ op: 'close', mode: 'paper' });
    expect(closed.reason).toBe('closed');
    expect(closed.payout).toBeGreaterThanOrEqual(0);
    expect(closed.payout).toBeLessThanOrEqual(1_000 * TRADING_TUNING.maxPayoutMultiple);
    expect(closed.paper).toBe(TRADING_TUNING.paperStart - 1_000 + closed.payout);
    expect(closed.open.paper).toBeNull();
    expect((await t.ask({ op: 'close', mode: 'paper' })).reason).toBe('noPosition');
  });

  it('stakes real eSats under the daily limit and pays them back on close', async () => {
    const { cookie, id } = await guest();
    await setUp(id, (d) => ({ ...d, wallet: wallet(2_000) }));
    const t = await trader(cookie);
    await t.goIn();
    t.toTerminal();
    const opened = await t.ask({ op: 'open', mode: 'esats', dir: 'short', stake: 300 });
    expect(opened).toMatchObject({ reason: 'opened', balance: 1_700, staked: 300 });
    const closed = await t.ask({ op: 'close', mode: 'esats' });
    expect(closed.balance).toBe(1_700 + closed.payout);
    expect((await t.ask({ op: 'open', mode: 'esats', dir: 'long', stake: TRADING_TUNING.dailyStakeLimit - 299 })).reason).toBe('dailyLimit');
    expect((await t.ask({ op: 'open', mode: 'esats', dir: 'long', stake: TRADING_TUNING.dailyStakeLimit - 300 })).reason).toBe('opened');
  });

  it('refuses a stake bigger than the balance', async () => {
    const { cookie, id } = await guest();
    await setUp(id, (d) => ({ ...d, wallet: wallet(50) }));
    const t = await trader(cookie);
    await t.goIn();
    t.toTerminal();
    expect((await t.ask({ op: 'open', mode: 'esats', dir: 'long', stake: 100 })).reason).toBe('insufficientFunds');
    expect((await t.ask({ op: 'open', mode: 'paper', dir: 'long', stake: TRADING_TUNING.paperStart + 1 })).reason).toBe('insufficientFunds');
  });

  it('closes open trades when the guardian walks out of the exchange', async () => {
    const { cookie, id } = await guest();
    const t = await trader(cookie);
    await t.goIn();
    t.toTerminal();
    await t.ask({ op: 'open', mode: 'paper', dir: 'long', stake: 500 });
    await sleep(DOOR_TUNING.gapMs);
    const exit = toWorld({ x: Math.floor(layout.w / 2) + 0.5, y: layout.d - 1.6 });
    t.me.x = exit.x;
    t.me.y = exit.y;
    t.client.send('exit');
    await waitFor(() => t.me.inside === 0, 'outside');
    await waitFor(() => t.trades.some((r) => r.op === 'auto' && r.reason === 'closed'), 'closed on the way out');
    expect((await profile(id)).trading?.open.paper).toBeNull();
    expect(t.room.exchange.watching(t.client.sessionId)).toBe(false);
  });

  it('refunds a position left open by a server that stopped', async () => {
    const { cookie, id } = await guest();
    const old = Date.now() - TRADING_TUNING.voidAfterMs - 1_000;
    await setUp(id, (d) => ({ ...d, wallet: wallet(100), trading: { paper: 5_000, open: { paper: { dir: 'long', stake: 400, entry: 100, opened: old, day: 900 }, esats: { dir: 'short', stake: 200, entry: 100, opened: old, day: 900 } } } }));
    const t = await trader(cookie);
    await t.goIn();
    const watched = await t.ask({ op: 'watch' });
    expect(watched).toMatchObject({ paper: 5_400, balance: 300, open: { paper: null, esats: null } });
  });

  it('resets a paper balance that has run low, and only then', async () => {
    const { cookie, id } = await guest();
    const t = await trader(cookie);
    await t.goIn();
    expect((await t.ask({ op: 'reset' })).reason).toBe('notLow');
    await setUp(id, (d) => ({ ...d, trading: { paper: 12, open: { paper: null, esats: null } } }));
    expect(await t.ask({ op: 'reset' })).toMatchObject({ reason: 'reset', paper: TRADING_TUNING.paperStart });
  });

  it('drops malformed requests without an answer', async () => {
    const { cookie } = await guest();
    const t = await trader(cookie);
    await t.goIn();
    t.client.send('trade', { op: 'open', mode: 'paper', dir: 'sideways', stake: 5 });
    t.client.send('trade', { op: 'open', mode: 'esats', dir: 'long', stake: -1 });
    t.client.send('trade', { op: 'withdraw' });
    await sleep(300);
    expect(t.trades).toHaveLength(0);
  });
});
