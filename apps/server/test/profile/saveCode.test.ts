import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { ColyseusTestServer } from '@colyseus/testing';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAVE_CODE_PATH, SAVE_CODE_REDEEM_PATH, SAVE_CODE_UNLINK_PATH, SaveCodeIssuedSchema, SaveCodeStatusSchema } from '@byzantine-council/shared';
import { createProfileRouter, type ProfileRouter } from '../../src/profile/router.js';
import { SAVE_CODE_LIMITS } from '../../src/profile/saveCode.js';
import { MemoryProfileStore } from '../../src/profile/store.js';
import { COOKIE_NAME, newProfileId, readCookie, signCookie, verifyCookie, type SessionKeys } from '../../src/profile/session.js';
import { LocalRateLimiter } from '../../src/scaling/limiter.js';
import { ORIGIN, createRoom, freshIp, sdk, sleep, startServer, waitFor } from '../helpers.js';

const PORT = 3937;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PER_NETWORK = 4;
const keys: SessionKeys = { current: Buffer.from('s'.repeat(32)), previous: null, secure: false };
let colyseus: ColyseusTestServer;

beforeAll(async () => {
  ({ colyseus } = await startServer(PORT, { profiles: { store: new MemoryProfileStore(), keys }, saveCodes: { redeemsPerNetworkPerHour: PER_NETWORK } }));
});

afterAll(async () => {
  await colyseus.shutdown();
});

interface Call {
  readonly cookie?: string;
  readonly origin?: string | null;
  readonly type?: string;
  readonly ip?: string;
  readonly authorization?: string;
}

function post(path: string, body: unknown, call: Call = {}, base = BASE): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': call.type ?? 'application/json', 'x-real-ip': call.ip ?? freshIp() };
  const origin = call.origin === undefined ? ORIGIN : call.origin;
  if (origin !== null) headers['origin'] = origin;
  if (call.cookie !== undefined) headers['cookie'] = call.cookie;
  if (call.authorization !== undefined) headers['authorization'] = call.authorization;
  return fetch(`${base}${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

function get(path: string, call: Call = {}): Promise<Response> {
  const headers: Record<string, string> = { origin: ORIGIN, 'x-real-ip': freshIp() };
  if (call.cookie !== undefined) headers['cookie'] = call.cookie;
  if (call.authorization !== undefined) headers['authorization'] = call.authorization;
  return fetch(`${BASE}${path}`, { headers });
}

function cookieFrom(res: Response): string {
  const value = /bc_guest=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  if (value === undefined) throw new Error('no cookie');
  return `${COOKIE_NAME}=${value}`;
}

async function newGuest(): Promise<string> {
  const res = await post('/api/session', {});
  expect(res.status).toBe(200);
  return cookieFrom(res);
}

async function makeCode(cookie: string): Promise<{ code: string; cookie: string }> {
  const res = await post(SAVE_CODE_PATH, {}, { cookie });
  expect(res.status).toBe(200);
  const issued = SaveCodeIssuedSchema.parse(await res.json());
  expect(issued.token).toBeUndefined();
  return { code: issued.code, cookie: cookieFrom(res) };
}

async function redeem(code: string, cookie?: string): Promise<string> {
  const res = await post(SAVE_CODE_REDEEM_PATH, { code }, cookie === undefined ? {} : { cookie });
  expect(res.status).toBe(200);
  return cookieFrom(res);
}

function idOf(cookie: string): string {
  const id = verifyCookie(keys, readCookie(cookie) ?? '', Date.now())?.id;
  if (id === undefined) throw new Error('no session');
  return id;
}

function legacyCookie(id: string, nowMs: number): string {
  const issued = String(Math.floor(nowMs / 1000));
  return `${COOKIE_NAME}=${id}.${issued}.${createHmac('sha256', keys.current).update(`v1.${id}.${issued}`).digest().toString('base64url')}`;
}

async function expectSignedOut(res: Response, cleared: boolean): Promise<void> {
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: 'signed_out' });
  if (cleared) expect(res.headers.get('set-cookie')).toMatch(/^bc_guest=; Max-Age=0; Path=\/; HttpOnly; SameSite=Lax$/);
  else expect(res.headers.get('set-cookie')).toBeNull();
}

async function chooseTitle(cookie: string): Promise<void> {
  expect((await post('/api/progress/title', { title: 'apprentice' }, { cookie })).status).toBe(200);
}

async function titleOf(cookie: string): Promise<string | null> {
  const res = await get('/api/profile', { cookie });
  return ((await res.json()) as { progress: { chosenTitle: string | null } }).progress.chosenTitle;
}

describe('making a save code', () => {
  it('shows the code once, then only when it was made', async () => {
    const cookie = await newGuest();
    const before = SaveCodeStatusSchema.parse(await (await get(SAVE_CODE_PATH, { cookie })).json());
    expect(before.createdAt).toBeNull();
    const res = await post(SAVE_CODE_PATH, {}, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const issued = SaveCodeIssuedSchema.parse(await res.json());
    expect(issued.code).toMatch(/^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){4}$/);
    const status = await (await get(SAVE_CODE_PATH, { cookie: cookieFrom(res) })).json();
    expect(status).toEqual({ createdAt: issued.createdAt });
    expect(JSON.stringify(status)).not.toContain(issued.code.slice(0, 4));
  });

  it('needs a session, our Origin and a JSON body', async () => {
    const cookie = await newGuest();
    expect((await get(SAVE_CODE_PATH)).status).toBe(401);
    expect((await post(SAVE_CODE_PATH, {})).status).toBe(401);
    expect((await post(SAVE_CODE_PATH, {}, { cookie, origin: null })).status).toBe(403);
    expect((await post(SAVE_CODE_PATH, {}, { cookie, origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(SAVE_CODE_PATH, 'a=b', { cookie, type: 'application/x-www-form-urlencoded' })).status).toBe(415);
    expect((await post(SAVE_CODE_PATH, 'a=b', { cookie, type: 'text/plain' })).status).toBe(415);
    expect((await post(SAVE_CODE_PATH, { extra: 1 }, { cookie })).status).toBe(400);
    expect((await post(SAVE_CODE_PATH, 'x'.repeat(4000), { cookie })).status).toBe(413);
  });

  it('works with a bearer session token, answering with a fresh token instead of a cookie', async () => {
    const cookie = await newGuest();
    const authorization = `Bearer ${cookie.slice(COOKIE_NAME.length + 1)}`;
    await chooseTitle(cookie);
    const made = await post(SAVE_CODE_PATH, {}, { authorization });
    expect(made.status).toBe(200);
    expect(made.headers.get('set-cookie')).toBeNull();
    const { code, token } = SaveCodeIssuedSchema.parse(await made.json());
    expect(verifyCookie(keys, token ?? '', Date.now())).toMatchObject({ id: idOf(cookie), epoch: 1, discordId: null });
    expect((await get('/api/profile', { authorization: `Bearer ${token ?? ''}` })).status).toBe(200);
    const other = await newGuest();
    const res = await post(SAVE_CODE_REDEEM_PATH, { code }, { cookie: other });
    expect(res.status).toBe(200);
    expect(await titleOf(cookieFrom(res))).toBe('apprentice');
  });
});

describe('using a save code', () => {
  it('signs this browser in as the profile the code belongs to', async () => {
    const owner = await newGuest();
    await chooseTitle(owner);
    const made = await makeCode(owner);
    const stranger = await newGuest();
    expect(await titleOf(stranger)).toBeNull();
    const res = await post(SAVE_CODE_REDEEM_PATH, { code: made.code.toLowerCase().replaceAll('-', ' ') }, { cookie: stranger });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/^bc_guest=[^;]+; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/);
    expect(((await res.json()) as { progress: { chosenTitle: string } }).progress.chosenTitle).toBe('apprentice');
    const switched = cookieFrom(res);
    expect(await titleOf(switched)).toBe('apprentice');
    expect(await titleOf(made.cookie)).toBe('apprentice');
    expect(verifyCookie(keys, readCookie(switched) ?? '', Date.now())).toMatchObject({ id: idOf(owner), epoch: 1 });
  });

  it('works from a browser with no session at all', async () => {
    const owner = await newGuest();
    await chooseTitle(owner);
    const { code } = await makeCode(owner);
    const res = await post(SAVE_CODE_REDEEM_PATH, { code });
    expect(res.status).toBe(200);
    expect(await titleOf(cookieFrom(res))).toBe('apprentice');
  });

  it('stops the old code the moment a new one is made', async () => {
    const owner = await newGuest();
    const old = await makeCode(owner);
    const fresh = await makeCode(old.cookie);
    const stale = await post(SAVE_CODE_REDEEM_PATH, { code: old.code });
    expect(stale.status).toBe(404);
    expect(stale.headers.get('set-cookie')).toBeNull();
    expect((await post(SAVE_CODE_REDEEM_PATH, { code: fresh.code })).status).toBe(200);
  });

  it('answers a replaced code exactly like one that never existed', async () => {
    const owner = await newGuest();
    const old = await makeCode(owner);
    await makeCode(old.cookie);
    const replaced = await post(SAVE_CODE_REDEEM_PATH, { code: old.code });
    const never = await post(SAVE_CODE_REDEEM_PATH, { code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ' });
    expect(replaced.status).toBe(never.status);
    expect(await replaced.text()).toBe(await never.text());
  });

  it('refuses garbled codes without setting a cookie', async () => {
    for (const code of ['', 'hello', 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZ0', 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-Z', 'x'.repeat(65)]) {
      const res = await post(SAVE_CODE_REDEEM_PATH, { code });
      expect(res.status, code).toBe(400);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
    expect((await post(SAVE_CODE_REDEEM_PATH, { code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ', extra: 1 })).status).toBe(400);
    expect((await post(SAVE_CODE_REDEEM_PATH, { code: 7 })).status).toBe(400);
  });

  it('needs our Origin and a JSON body', async () => {
    const owner = await newGuest();
    const { code } = await makeCode(owner);
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { origin: null })).status).toBe(403);
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(SAVE_CODE_REDEEM_PATH, `code=${code}`, { type: 'application/x-www-form-urlencoded' })).status).toBe(415);
    expect((await post(SAVE_CODE_REDEEM_PATH, JSON.stringify({ code }), { type: 'text/plain' })).status).toBe(415);
  });

  it('is refused to bearer tokens that are not a Discord sign-in', async () => {
    const owner = await newGuest();
    const { code } = await makeCode(owner);
    const other = await newGuest();
    for (const authorization of [`Bearer ${other.slice(COOKIE_NAME.length + 1)}`, 'Bearer forged', 'Basic abc']) {
      const res = await post(SAVE_CODE_REDEEM_PATH, { code }, { authorization });
      expect(res.status, authorization).toBe(403);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
    expect((await post(SAVE_CODE_UNLINK_PATH, {}, { cookie: other })).status).toBe(403);
    expect((await post(SAVE_CODE_UNLINK_PATH, {})).status).toBe(401);
  });

  it('limits tries per network, right or wrong', async () => {
    const owner = await newGuest();
    const { code } = await makeCode(owner);
    const ip = freshIp();
    for (let i = 0; i < PER_NETWORK; i += 1) expect((await post(SAVE_CODE_REDEEM_PATH, { code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ' }, { ip })).status).toBe(404);
    const blocked = await post(SAVE_CODE_REDEEM_PATH, { code }, { ip });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('set-cookie')).toBeNull();
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { ip: freshIp() })).status).toBe(200);
  });
});

describe('a new save code', () => {
  it('keeps the maker signed in with a fresh cookie and signs out every browser on the old one', async () => {
    const owner = await newGuest();
    await chooseTitle(owner);
    const first = await makeCode(owner);
    expect(verifyCookie(keys, readCookie(first.cookie) ?? '', Date.now())).toMatchObject({ id: idOf(owner), epoch: 1 });
    const other = await redeem(first.code);
    expect(await titleOf(other)).toBe('apprentice');
    const second = await makeCode(first.cookie);
    expect(await titleOf(second.cookie)).toBe('apprentice');
    await expectSignedOut(await get('/api/profile', { cookie: other }), true);
    await expectSignedOut(await get('/api/profile', { cookie: first.cookie }), true);
    await expectSignedOut(await get('/api/profile', { cookie: owner }), true);
    const again = await post('/api/session', {}, { cookie: other });
    await expectSignedOut(again, true);
    const restart = await post('/api/session', {});
    expect(restart.status).toBe(200);
    expect(await titleOf(cookieFrom(restart))).toBeNull();
    expect(await titleOf(await redeem(second.code, cookieFrom(restart)))).toBe('apprentice');
  });

  it('signs a stale session out of every profile route and bearer token alike', async () => {
    const owner = await newGuest();
    const { cookie } = await makeCode(owner);
    const routes: (() => Promise<Response>)[] = [
      () => get('/api/profile', { cookie: owner }),
      () => get(SAVE_CODE_PATH, { cookie: owner }),
      () => post(SAVE_CODE_PATH, {}, { cookie: owner }),
      () => post('/api/progress/title', { title: 'apprentice' }, { cookie: owner }),
      () => post('/api/session', {}, { cookie: owner }),
    ];
    for (const call of routes) await expectSignedOut(await call(), true);
    const authorization = `Bearer ${owner.slice(COOKIE_NAME.length + 1)}`;
    await expectSignedOut(await get('/api/profile', { authorization }), false);
    await expectSignedOut(await post('/api/session', {}, { authorization }), false);
    expect((await get('/api/profile', { authorization: `Bearer ${cookie.slice(COOKIE_NAME.length + 1)}` })).status).toBe(200);
  });

  it('leaves cookies from before sign-out working for profiles that never made a new code', async () => {
    const id = newProfileId();
    const cookie = legacyCookie(id, Date.now());
    const res = await post('/api/session', {}, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
    await chooseTitle(cookie);
    expect(await titleOf(cookie)).toBe('apprentice');
    const old = await get('/api/profile', { cookie: legacyCookie(id, Date.now() - 8 * 86_400_000) });
    expect(old.status).toBe(200);
    expect(verifyCookie(keys, readCookie(cookieFrom(old)) ?? '', Date.now())).toEqual({ id, epoch: 0, discordId: null, renew: false });
    expect(cookieFrom(old).split('.')).toHaveLength(3);
  });

  it('renews an old cookie at the epoch it holds', async () => {
    const owner = await newGuest();
    const { cookie } = await makeCode(owner);
    const id = idOf(cookie);
    const weekOld = `${COOKIE_NAME}=${signCookie(keys, id, Date.now() - 8 * 86_400_000, 1)}`;
    const res = await get('/api/profile', { cookie: weekOld });
    expect(res.status).toBe(200);
    expect(verifyCookie(keys, readCookie(cookieFrom(res)) ?? '', Date.now())).toEqual({ id, epoch: 1, discordId: null, renew: false });
  });

  it('is limited to a few an hour per profile', async () => {
    let { cookie } = await makeCode(await newGuest());
    for (let i = 1; i < SAVE_CODE_LIMITS.issuesPerProfilePerHour; i += 1) ({ cookie } = await makeCode(cookie));
    const other = await redeem((await makeCode(await newGuest())).code);
    expect((await post(SAVE_CODE_PATH, {}, { cookie })).status).toBe(429);
    expect((await post(SAVE_CODE_PATH, {}, { cookie: other })).status).toBe(200);
  });

  it('keeps a signed-out browser from joining a room as the profile', async () => {
    const owner = await newGuest();
    const first = await makeCode(owner);
    const other = await redeem(first.code);
    const look = { outfit: 'outfit:blue', hair: 'hair:hood', dye: 'dye:dark', beard: null, hat: null, shades: null, board: null };
    expect((await post('/api/look', { look }, { cookie: other })).status).toBe(200);
    const { cookie } = await makeCode(first.cookie);
    const fresh = await createRoom(sdk(PORT, { Cookie: cookie }), { nickname: 'Owner', private: true });
    const stale = await createRoom(sdk(PORT, { Cookie: other }), { nickname: 'Other', private: true });
    await waitFor(() => fresh.state.players.get(fresh.sessionId)?.outfit === 'outfit:blue', 'the owner wears the profile look');
    await sleep(200);
    expect(stale.state.players.get(stale.sessionId)?.outfit).not.toBe('outfit:blue');
    await fresh.leave();
    await stale.leave();
  });
});

describe('the global redeem limit', () => {
  let server: Server;
  let base = '';
  let api: ProfileRouter;

  beforeAll(async () => {
    api = createProfileRouter({
      store: new MemoryProfileStore(),
      keys,
      allowedOrigins: new Set([ORIGIN]),
      saveCodeRedeems: { perNetwork: new LocalRateLimiter({ name: 'perNet', limit: 100, windowMs: 3_600_000 }), overall: new LocalRateLimiter({ name: 'all', limit: 3, windowMs: 3_600_000 }) },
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

  it('caps tries from every network together', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await post(SAVE_CODE_REDEEM_PATH, { code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ' }, {}, base)).status);
    expect(statuses).toEqual([404, 404, 404, 429, 429]);
  });
});

describe('key rotation', () => {
  let server: Server;
  let base = '';
  let api: ProfileRouter;
  const store = new MemoryProfileStore();
  const rotated: SessionKeys = { current: Buffer.from('n'.repeat(32)), previous: keys.current, secure: false };

  beforeAll(async () => {
    api = createProfileRouter({
      store,
      keys: rotated,
      allowedOrigins: new Set([ORIGIN]),
      saveCodeRedeems: { perNetwork: new LocalRateLimiter({ name: 'perNet', limit: 100, windowMs: 3_600_000 }), overall: new LocalRateLimiter({ name: 'all', limit: 100, windowMs: 3_600_000 }) },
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

  it('renews a previous-key cookie at its epoch and still signs out older epochs', async () => {
    const id = newProfileId();
    const epoch = await store.setSaveCode(id, 'a'.repeat(64), Date.now());
    const fetchWith = (cookie: string) => fetch(`${base}/api/profile`, { headers: { origin: ORIGIN, cookie } });
    const current = await fetchWith(`${COOKIE_NAME}=${signCookie(keys, id, Date.now(), epoch)}`);
    expect(current.status).toBe(200);
    expect(verifyCookie({ ...rotated, previous: null }, readCookie(cookieFrom(current)) ?? '', Date.now())).toEqual({ id, epoch, discordId: null, renew: false });
    const older = await fetchWith(`${COOKIE_NAME}=${signCookie(keys, id, Date.now())}`);
    expect(older.status).toBe(401);
    expect(older.headers.get('set-cookie')).toMatch(/^bc_guest=; Max-Age=0/);
  });
});
