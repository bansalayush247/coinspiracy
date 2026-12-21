import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { ColyseusTestServer } from '@colyseus/testing';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAVE_CODE_PATH, SAVE_CODE_REDEEM_PATH, SaveCodeIssuedSchema, SaveCodeStatusSchema } from '@byzantine-council/shared';
import { createProfileRouter, type ProfileRouter } from '../../src/profile/router.js';
import { MemoryProfileStore } from '../../src/profile/store.js';
import { COOKIE_NAME, type SessionKeys } from '../../src/profile/session.js';
import { LocalRateLimiter } from '../../src/scaling/limiter.js';
import { ORIGIN, freshIp, startServer } from '../helpers.js';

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

async function makeCode(cookie: string): Promise<string> {
  const res = await post(SAVE_CODE_PATH, {}, { cookie });
  expect(res.status).toBe(200);
  return SaveCodeIssuedSchema.parse(await res.json()).code;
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
    const status = await (await get(SAVE_CODE_PATH, { cookie })).json();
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

  it('works with a bearer session token, as in Discord', async () => {
    const cookie = await newGuest();
    const authorization = `Bearer ${cookie.slice(COOKIE_NAME.length + 1)}`;
    await chooseTitle(cookie);
    const made = await post(SAVE_CODE_PATH, {}, { authorization });
    expect(made.status).toBe(200);
    const { code } = SaveCodeIssuedSchema.parse(await made.json());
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
    const code = await makeCode(owner);
    const stranger = await newGuest();
    expect(await titleOf(stranger)).toBeNull();
    const res = await post(SAVE_CODE_REDEEM_PATH, { code: code.toLowerCase().replaceAll('-', ' ') }, { cookie: stranger });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/^bc_guest=[^;]+; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/);
    expect(((await res.json()) as { progress: { chosenTitle: string } }).progress.chosenTitle).toBe('apprentice');
    const switched = cookieFrom(res);
    expect(await titleOf(switched)).toBe('apprentice');
    expect(await titleOf(owner)).toBe('apprentice');
  });

  it('works from a browser with no session at all', async () => {
    const owner = await newGuest();
    await chooseTitle(owner);
    const code = await makeCode(owner);
    const res = await post(SAVE_CODE_REDEEM_PATH, { code });
    expect(res.status).toBe(200);
    expect(await titleOf(cookieFrom(res))).toBe('apprentice');
  });

  it('stops the old code the moment a new one is made', async () => {
    const owner = await newGuest();
    const old = await makeCode(owner);
    const fresh = await makeCode(owner);
    const stale = await post(SAVE_CODE_REDEEM_PATH, { code: old });
    expect(stale.status).toBe(404);
    expect(stale.headers.get('set-cookie')).toBeNull();
    expect((await post(SAVE_CODE_REDEEM_PATH, { code: fresh })).status).toBe(200);
  });

  it('answers a replaced code exactly like one that never existed', async () => {
    const owner = await newGuest();
    const old = await makeCode(owner);
    await makeCode(owner);
    const replaced = await post(SAVE_CODE_REDEEM_PATH, { code: old });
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
    const code = await makeCode(owner);
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { origin: null })).status).toBe(403);
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(SAVE_CODE_REDEEM_PATH, `code=${code}`, { type: 'application/x-www-form-urlencoded' })).status).toBe(415);
    expect((await post(SAVE_CODE_REDEEM_PATH, JSON.stringify({ code }), { type: 'text/plain' })).status).toBe(415);
  });

  it('is not offered to bearer sessions, whose identity comes from the host', async () => {
    const owner = await newGuest();
    const code = await makeCode(owner);
    const other = await newGuest();
    const res = await post(SAVE_CODE_REDEEM_PATH, { code }, { authorization: `Bearer ${other.slice(COOKIE_NAME.length + 1)}` });
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('limits tries per network, right or wrong', async () => {
    const owner = await newGuest();
    const code = await makeCode(owner);
    const ip = freshIp();
    for (let i = 0; i < PER_NETWORK; i += 1) expect((await post(SAVE_CODE_REDEEM_PATH, { code: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ' }, { ip })).status).toBe(404);
    const blocked = await post(SAVE_CODE_REDEEM_PATH, { code }, { ip });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('set-cookie')).toBeNull();
    expect((await post(SAVE_CODE_REDEEM_PATH, { code }, { ip: freshIp() })).status).toBe(200);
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
