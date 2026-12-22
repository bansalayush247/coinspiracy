import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SAVE_CODE_PATH, SAVE_CODE_REDEEM_PATH, SaveCodeIssuedSchema } from '@byzantine-council/shared';
import { SPENDING_CAP, balanceOf, walletFromAmount } from '@byzantine-council/shared/economy';
import { STREAK_TUNING, VISIT_PATH, VISIT_WRITE_GAP_MS, VisitReplySchema, utcDay, type Streak, type VisitReply } from '@byzantine-council/shared/progression';
import { awardAcademy } from '../../src/profile/rewards.js';
import { createProfileRouter, type ProfileRouter } from '../../src/profile/router.js';
import { COOKIE_NAME, readCookie, verifyCookie, type SessionKeys } from '../../src/profile/session.js';
import { MemoryProfileStore, loadProfile, savingsOf } from '../../src/profile/store.js';
import { LocalRateLimiter } from '../../src/scaling/limiter.js';

const ORIGIN = 'http://127.0.0.1:5180';
const T0 = Date.UTC(2026, 11, 22, 12);
const D = utcDay(T0);
const MIN = 60_000;
const DAY = 86_400_000;
const HEIGHT = 925_000;
const keys: SessionKeys = { current: Buffer.from('v'.repeat(32)), previous: null, secure: false };
const [FIRST] = STREAK_TUNING.milestones;
const store = new MemoryProfileStore();
let clock = T0;
let server: Server;
let base = '';
let api: ProfileRouter;

beforeAll(async () => {
  api = createProfileRouter({
    store,
    keys,
    allowedOrigins: new Set([ORIGIN]),
    saveCodeRedeems: { perNetwork: new LocalRateLimiter({ name: 'perNet', limit: 100, windowMs: 3_600_000 }), overall: new LocalRateLimiter({ name: 'all', limit: 100, windowMs: 3_600_000 }) },
    now: () => clock,
  });
  const app = express();
  app.use(api.router);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  api.stop();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  clock = T0;
});

function post(path: string, body: unknown, cookie?: string, origin: string | null = ORIGIN, type = 'application/json'): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': type };
  if (origin !== null) headers['origin'] = origin;
  if (cookie !== undefined) headers['cookie'] = cookie;
  return fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

function cookieFrom(res: Response): string {
  const value = /bc_guest=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  if (value === undefined) throw new Error('no cookie');
  return `${COOKIE_NAME}=${value}`;
}

async function newGuest(): Promise<{ cookie: string; id: string }> {
  const res = await post('/api/session', {});
  expect(res.status).toBe(200);
  const cookie = cookieFrom(res);
  const id = verifyCookie(keys, readCookie(cookie) ?? '', clock)?.id ?? null;
  if (id === null) throw new Error('no id');
  return { cookie, id };
}

async function visit(cookie: string): Promise<VisitReply> {
  const res = await post(VISIT_PATH, {}, cookie);
  expect(res.status).toBe(200);
  return VisitReplySchema.parse(await res.json());
}

async function setStreak(id: string, streak: Streak, quests: readonly string[] = []): Promise<void> {
  await store.change(id, null, clock, (data) => ({ data: { ...data, progress: { ...data.progress, streak, quests: quests.map((q) => ({ id: q, progress: 0 })) } }, result: null }));
}

describe('noting visits', () => {
  it('knows of no visit before the first, then says how long the player was away', async () => {
    const { cookie } = await newGuest();
    expect((await visit(cookie)).away).toBeNull();
    clock = T0 + 3 * DAY;
    expect((await visit(cookie)).away).toBe(3 * DAY);
    clock += MIN;
    expect((await visit(cookie)).away).toBe(MIN);
  });

  it('counts a visit on another device, so no welcome back there the next day', async () => {
    const phone = await newGuest();
    await visit(phone.cookie);
    const made = await post(SAVE_CODE_PATH, {}, phone.cookie);
    const code = SaveCodeIssuedSchema.parse(await made.json()).code;
    const phoneNow = cookieFrom(made);
    clock = T0 + 2 * DAY;
    const switched = await post(SAVE_CODE_REDEEM_PATH, { code });
    expect(switched.status).toBe(200);
    const laptop = cookieFrom(switched);
    expect((await visit(laptop)).away).toBe(2 * DAY);
    clock = T0 + 3 * DAY;
    expect((await visit(phoneNow)).away).toBe(DAY);
  });

  it('writes at most once a gap however often it is told, and never moves back with the clock', async () => {
    const { cookie } = await newGuest();
    await visit(cookie);
    for (const at of [MIN, 2 * MIN, VISIT_WRITE_GAP_MS - 1]) {
      clock = T0 + at;
      expect((await visit(cookie)).away).toBe(at);
    }
    clock = T0 + VISIT_WRITE_GAP_MS;
    expect((await visit(cookie)).away).toBe(VISIT_WRITE_GAP_MS);
    clock = T0 + MIN;
    expect((await visit(cookie)).away).toBe(0);
    clock = T0 + VISIT_WRITE_GAP_MS + MIN;
    expect((await visit(cookie)).away).toBe(MIN);
  });

  it('refuses callers without a session, a JSON body from our pages, or an empty body', async () => {
    const { cookie } = await newGuest();
    expect((await post(VISIT_PATH, {})).status).toBe(401);
    expect((await post(VISIT_PATH, {}, `${cookie}x`)).status).toBe(401);
    expect((await post(VISIT_PATH, {}, cookie, null)).status).toBe(403);
    expect((await post(VISIT_PATH, {}, cookie, 'https://evil.example')).status).toBe(403);
    expect((await post(VISIT_PATH, {}, cookie, ORIGIN, 'text/plain')).status).toBe(415);
    expect((await post(VISIT_PATH, { at: 1 }, cookie)).status).toBe(400);
  });

  it('never carries the profile id', async () => {
    const { cookie, id } = await newGuest();
    const res = await post(VISIT_PATH, {}, cookie);
    expect(await res.text()).not.toContain(id);
  });
});

describe('the streak a visit reports', () => {
  it('says what is due today, then what a rest day holds, then what was lost', async () => {
    const { cookie, id } = await newGuest();
    expect((await visit(cookie)).streak).toMatchObject({ state: 'none', days: 0, best: 0 });
    await setStreak(id, { days: 6, best: 6, last: D - 1, rest: -1 });
    expect((await visit(cookie)).streak).toMatchObject({ state: 'due', days: 6, best: 6, restIn: 0 });
    clock = T0 + DAY;
    expect((await visit(cookie)).streak).toMatchObject({ state: 'rest', days: 6 });
    clock = T0 + 2 * DAY;
    expect((await visit(cookie)).streak).toMatchObject({ state: 'lost', days: 0, lost: 6, best: 6, next: FIRST });
  });

  it('is paid by the server with the quest that keeps it, through the wallet cap, once', async () => {
    const { cookie, id } = await newGuest();
    await setStreak(id, { days: (FIRST?.days ?? 1) - 1, best: 4, last: D - 1, rest: -1 }, ['academy1']);
    const before = await loadProfile(store, id, clock);
    const award = await awardAcademy(store, id, 'run-1', 1, 3, clock, HEIGHT);
    expect(award?.questsDone.map((q) => q.id)).toEqual(['academy1']);
    const after = await loadProfile(store, id, clock);
    expect(after.progress.streak).toEqual({ days: FIRST?.days, best: 4, last: D, rest: -1 });
    expect(balanceOf(after.wallet) - balanceOf(before.wallet)).toBe(award?.sats);
    expect((award?.sats ?? 0) >= (FIRST?.sats ?? 0)).toBe(true);
    const reply = await visit(cookie);
    expect(reply.streak).toMatchObject({ state: 'kept', days: FIRST?.days, paid: { ...FIRST, day: D } });
    expect(await awardAcademy(store, id, 'run-1', 1, 3, clock, HEIGHT)).toBeNull();
    expect((await loadProfile(store, id, clock)).progress.streak).toEqual(after.progress.streak);
  });

  it('sends streak sats past the spending cap to the Mint to hold', async () => {
    const { id } = await newGuest();
    const full = walletFromAmount(SPENDING_CAP);
    if (!full.ok) throw new Error('wallet');
    await store.change(id, null, clock, (data) => ({ data: { ...data, wallet: full.value, progress: { ...data.progress, streak: { days: (FIRST?.days ?? 1) - 1, best: 2, last: D - 1, rest: -1 }, quests: [{ id: 'academy1', progress: 0 }] } }, result: null }));
    const award = await awardAcademy(store, id, 'run-cap', 1, 3, clock, HEIGHT);
    const after = await loadProfile(store, id, clock);
    expect(balanceOf(after.wallet)).toBe(SPENDING_CAP);
    expect(savingsOf(after).held).toBe(award?.sats);
    expect(after.progress.streak?.days).toBe(FIRST?.days);
  });
});
