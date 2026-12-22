import type { ColyseusTestServer } from '@colyseus/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BUILDING_DOORS, CITY_MESSAGES, CITY_ROOM, CityState, DepositResultSchema, MY_HOME, SavingsResultSchema, VAULT_GATE, layoutFor, toWorld, type DepositResult, type SavingsResult } from '@byzantine-council/shared/city';
import { HARDWARE_WALLET_ID, SPENDING_CAP, walletFromAmount } from '@byzantine-council/shared/economy';
import type { CityRoom } from '../src/city/CityRoom.js';
import { MemoryProfileStore, type ProfileData } from '../src/profile/store.js';
import { COOKIE_NAME, readCookie, verifyCookie, type SessionKeys } from '../src/profile/session.js';
import { ORIGIN, freshIp, sdk, startServer, waitFor } from './helpers.js';

const PORT = 3929;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const keys: SessionKeys = { current: Buffer.from('s'.repeat(32)), previous: null, secure: false };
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

async function guest(): Promise<{ cookie: string; id: string }> {
  const res = await fetch(`${BASE}/api/session`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-real-ip': freshIp() }, body: '{}' });
  const value = /bc_guest=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? '';
  const cookie = `${COOKIE_NAME}=${value}`;
  const id = verifyCookie(keys, readCookie(cookie) ?? '', Date.now())?.id ?? null;
  if (id === null) throw new Error('no profile id');
  return { cookie, id };
}

async function setUp(id: string, fn: (data: ProfileData) => ProfileData): Promise<void> {
  await store.change(id, null, Date.now(), (data) => ({ data: fn(data), result: null }));
}

async function summary(cookie: string): Promise<{ balance: number; savings: { cold: number; held: number; cap: number; hardware: boolean } }> {
  const res = await fetch(`${BASE}/api/profile`, { headers: { origin: ORIGIN, 'x-real-ip': freshIp(), cookie } });
  return (await res.json()) as { balance: number; savings: { cold: number; held: number; cap: number; hardware: boolean } };
}

const wallet = (amount: number): number[] => {
  const w = walletFromAmount(amount);
  if (!w.ok) throw new Error('bad amount');
  return [...w.value];
};

async function enter(cookie: string) {
  const client = await sdk(PORT, { cookie }).joinOrCreate<CityState>(CITY_ROOM, { nickname: 'Saver' }, CityState);
  await waitFor(() => client.state.players.has(client.sessionId), 'joined');
  const room = colyseus.getRoomById<CityRoom>(client.roomId);
  room.toughsOff();
  const me = room.state.players.get(client.sessionId);
  if (me === undefined) throw new Error('me');
  const moves: SavingsResult[] = [];
  client.onMessage(CITY_MESSAGES.SAVINGS, (m: unknown) => moves.push(SavingsResultSchema.parse(m)));
  const deposits: DepositResult[] = [];
  client.onMessage(CITY_MESSAGES.VAULT, (m: unknown) => deposits.push(DepositResultSchema.parse(m)));
  const goHome = async (): Promise<void> => {
    const door = BUILDING_DOORS.find((d) => d.building.seed === MY_HOME.seed);
    if (door === undefined) throw new Error('no home door');
    me.x = door.at.x;
    me.y = door.at.y;
    client.send('enter');
    await waitFor(() => me.inside === MY_HOME.seed, 'home');
    const desk = layoutFor('flat', MY_HOME.seed).spots.find((s) => s.kind === 'keys');
    if (desk === undefined) throw new Error('no key desk');
    const at = toWorld({ x: desk.c + 0.5, y: desk.r + 0.5 });
    me.x = at.x;
    me.y = at.y;
  };
  return { client, me, moves, deposits, goHome };
}

describe('savings: eSats, the Mint and the hardware wallet', () => {
  it('reports savings in the profile, with the cap and no hardware wallet for a new guest', async () => {
    const { cookie } = await guest();
    expect((await summary(cookie)).savings).toEqual({ cold: 0, held: 0, cap: SPENDING_CAP, hardware: false });
  });

  it('holds a vault deposit past the cap at the Mint, and pays it out at the counter once there is room', async () => {
    const { cookie, id } = await guest();
    await setUp(id, (d) => ({ ...d, wallet: wallet(SPENDING_CAP - 40) }));
    const { client, me, moves, deposits } = await enter(cookie);
    me.x = VAULT_GATE.x;
    me.y = VAULT_GATE.y;
    me.pocket = 100;
    client.send('deposit');
    await waitFor(() => deposits.length === 1, 'deposited');
    expect(deposits[0]).toMatchObject({ paid: 100, held: 60, reason: 'paid' });
    expect(await summary(cookie)).toMatchObject({ balance: SPENDING_CAP, savings: { held: 60 } });
    client.send('savings', { op: 'collect' });
    await waitFor(() => moves.length === 1, 'collect answered');
    expect(moves[0]).toMatchObject({ reason: 'overCap', moved: 0 });
    await setUp(id, (d) => ({ ...d, wallet: wallet(1_000) }));
    client.send('savings', { op: 'collect' });
    await waitFor(() => moves.length === 2, 'collected');
    expect(moves[1]).toMatchObject({ reason: 'done', moved: 60, balance: 1_060, held: 0 });
  });

  it('refuses the desk without a hardware wallet, then saves and spends once one is bought', async () => {
    const { cookie, id } = await guest();
    await setUp(id, (d) => ({ ...d, wallet: wallet(3_000) }));
    const { client, moves, goHome } = await enter(cookie);
    await goHome();
    client.send('savings', { op: 'save', amount: 1_000 });
    await waitFor(() => moves.length === 1, 'refused');
    expect(moves[0]).toMatchObject({ reason: 'noHardwareWallet', moved: 0, balance: 3_000 });
    await setUp(id, (d) => ({ ...d, owned: [...d.owned, HARDWARE_WALLET_ID] }));
    client.send('savings', { op: 'save', amount: 2_000 });
    await waitFor(() => moves.length === 2, 'saved');
    expect(moves[1]).toMatchObject({ reason: 'done', moved: 2_000, balance: 1_000, cold: 2_000 });
    client.send('savings', { op: 'spend', amount: 500 });
    await waitFor(() => moves.length === 3, 'spent');
    expect(moves[2]).toMatchObject({ reason: 'done', moved: 500, balance: 1_500, cold: 1_500 });
    expect((await summary(cookie)).savings).toMatchObject({ cold: 1_500, hardware: true });
  });

  it('only moves sats at the right place: the desk at home, or the Mint', async () => {
    const { cookie, id } = await guest();
    await setUp(id, (d) => ({ ...d, wallet: wallet(3_000), owned: [...d.owned, HARDWARE_WALLET_ID], savings: { cold: 0, held: 400 } }));
    const { client, me, moves } = await enter(cookie);
    me.x = VAULT_GATE.x;
    me.y = VAULT_GATE.y;
    client.send('savings', { op: 'save', amount: 100 });
    await waitFor(() => moves.length === 1, 'save away from home');
    expect(moves[0]?.reason).toBe('notHere');
    client.send('savings', { op: 'withdraw' });
    await waitFor(() => moves.length === 2, 'withdraw at the Mint');
    expect(moves[1]).toMatchObject({ reason: 'done', moved: 400, cold: 400, held: 0 });
    me.x += 30;
    client.send('savings', { op: 'collect' });
    await waitFor(() => moves.length === 3, 'collect away from the Mint');
    expect(moves[2]?.reason).toBe('notHere');
  });

  it('drops malformed requests without an answer', async () => {
    const { cookie } = await guest();
    const { client, moves } = await enter(cookie);
    client.send('savings', { op: 'save', amount: -5 });
    client.send('savings', { op: 'steal' });
    client.send('savings', { op: 'spend', amount: 1.5, extra: true });
    await new Promise((r) => setTimeout(r, 300));
    expect(moves).toHaveLength(0);
  });
});
