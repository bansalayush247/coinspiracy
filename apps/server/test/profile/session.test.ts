import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { COOKIE_MAX_AGE_S, COOKIE_NAME, DISCORD_TOKEN_MAX_AGE_S, MAX_SESSION_EPOCH, clearCookieHeader, newProfileId, readCookie, setCookieHeader, signCookie, signDiscordToken, verifyCookie, type SessionKeys } from '../../src/profile/session.js';
import { checkSession, signedInFromCookieHeader } from '../../src/profile/signIn.js';
import { MemoryProfileStore } from '../../src/profile/store.js';
import { hashSaveCode, newSaveCode } from '../../src/profile/saveCode.js';

const KEY_A = Buffer.from('a'.repeat(32));
const KEY_B = Buffer.from('b'.repeat(32));
const keys: SessionKeys = { current: KEY_A, previous: null, secure: false };
const T0 = 1_800_000_000_000;

function legacyCookie(key: Buffer, id: string, nowMs: number): string {
  const issued = Math.floor(nowMs / 1000);
  return `${id}.${String(issued)}.${createHmac('sha256', key).update(`v1.${id}.${String(issued)}`).digest().toString('base64url')}`;
}

describe('guest session cookies', () => {
  it('round-trips a random 128-bit id', () => {
    const id = newProfileId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newProfileId()).not.toBe(id);
    expect(verifyCookie(keys, signCookie(keys, id, T0), T0)).toEqual({ id, epoch: 0, discordId: null, renew: false });
  });

  it('keeps the original form at epoch 0, so cookies from before epochs still verify', () => {
    const id = newProfileId();
    const old = legacyCookie(KEY_A, id, T0);
    expect(signCookie(keys, id, T0)).toBe(old);
    expect(verifyCookie(keys, old, T0 + 3 * 86_400_000)).toEqual({ id, epoch: 0, discordId: null, renew: false });
    expect(verifyCookie({ current: KEY_B, previous: KEY_A, secure: false }, old, T0)).toEqual({ id, epoch: 0, discordId: null, renew: true });
  });

  it('carries a later epoch under the signature', () => {
    const id = newProfileId();
    const value = signCookie(keys, id, T0, 3);
    expect(value.split('.')).toHaveLength(4);
    expect(verifyCookie(keys, value, T0)).toEqual({ id, epoch: 3, discordId: null, renew: false });
    const [, issued, , sig] = value.split('.');
    expect(verifyCookie(keys, `${id}.${issued ?? ''}.4.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${id}.${issued ?? ''}.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${id}.${issued ?? ''}.0.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${id}.${issued ?? ''}.03.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, signCookie(keys, id, T0, MAX_SESSION_EPOCH + 1), T0)).toBeNull();
  });

  it('rejects tampered, forged, malformed and expired cookies', () => {
    const id = newProfileId();
    const good = signCookie(keys, id, T0);
    const [, issued, sig] = good.split('.');
    const other = newProfileId();
    expect(verifyCookie(keys, `${other}.${issued ?? ''}.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${id}.${String(Number(issued) + 1)}.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie({ ...keys, current: KEY_B }, good, T0)).toBeNull();
    expect(verifyCookie(keys, 'garbage', T0)).toBeNull();
    expect(verifyCookie(keys, `${id}.${issued ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${good}.x.y.z`, T0)).toBeNull();
    expect(verifyCookie(keys, 'a.'.repeat(100), T0)).toBeNull();
    expect(verifyCookie(keys, good, T0 + (COOKIE_MAX_AGE_S + 1) * 1000)).toBeNull();
    expect(verifyCookie(keys, good, T0 - 3_600_000)).toBeNull();
  });

  it('accepts the previous key during rotation and asks for renewal', () => {
    const id = newProfileId();
    const old = signCookie({ ...keys, current: KEY_B }, id, T0, 2);
    expect(verifyCookie({ current: KEY_A, previous: KEY_B, secure: false }, old, T0)).toEqual({ id, epoch: 2, discordId: null, renew: true });
  });

  it('asks for renewal after a week', () => {
    const id = newProfileId();
    expect(verifyCookie(keys, signCookie(keys, id, T0), T0 + 8 * 86_400_000)?.renew).toBe(true);
  });

  it('reads the cookie out of a Cookie header among others', () => {
    const value = signCookie(keys, newProfileId(), T0);
    expect(readCookie(`theme=dark; ${COOKIE_NAME}=${value}; x=1`)).toBe(value);
    expect(readCookie(null)).toBeNull();
    expect(readCookie('x'.repeat(9000))).toBeNull();
  });

  it('sets an HTTP-only, SameSite=Lax cookie, Secure in production, and clears it the same way', () => {
    expect(setCookieHeader(keys, 'v')).toBe(`${COOKIE_NAME}=v; Max-Age=${String(COOKIE_MAX_AGE_S)}; Path=/; HttpOnly; SameSite=Lax`);
    expect(setCookieHeader({ ...keys, secure: true }, 'v')).toContain('; Secure');
    expect(clearCookieHeader(keys)).toBe(`${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
    expect(clearCookieHeader({ ...keys, secure: true })).toContain('; Secure');
  });
});

describe('discord session tokens', () => {
  it('bind the profile played to the Discord identity that signed in', () => {
    const played = newProfileId();
    const discordId = newProfileId();
    const token = signDiscordToken(keys, played, 0, discordId, T0);
    expect(token.length).toBeLessThanOrEqual(128);
    expect(verifyCookie(keys, token, T0)).toEqual({ id: played, epoch: 0, discordId, renew: false });
    expect(verifyCookie(keys, signDiscordToken(keys, played, 5, discordId, T0), T0)?.epoch).toBe(5);
  });

  it('cannot be turned into another identity or a browser cookie', () => {
    const played = newProfileId();
    const discordId = newProfileId();
    const token = signDiscordToken(keys, played, 1, discordId, T0);
    const [, issued, epoch, , sig] = token.split('.');
    expect(verifyCookie(keys, `${played}.${issued ?? ''}.${epoch ?? ''}.${newProfileId()}.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${played}.${issued ?? ''}.${epoch ?? ''}.${sig ?? ''}`, T0)).toBeNull();
    expect(verifyCookie(keys, `${discordId}.${issued ?? ''}.${epoch ?? ''}.${played}.${sig ?? ''}`, T0)).toBeNull();
  });

  it('last a day however they are sent, and are never renewed', () => {
    const token = signDiscordToken({ ...keys, current: KEY_B }, newProfileId(), 0, newProfileId(), T0);
    const rotated: SessionKeys = { current: KEY_A, previous: KEY_B, secure: false };
    expect(verifyCookie(rotated, token, T0 + (DISCORD_TOKEN_MAX_AGE_S - 60) * 1000)?.renew).toBe(false);
    expect(verifyCookie(rotated, token, T0 + (DISCORD_TOKEN_MAX_AGE_S + 1) * 1000)).toBeNull();
  });
});

describe('signed-in sessions', () => {
  it('hold until the profile makes a new save code, which signs every older value out', async () => {
    const store = new MemoryProfileStore();
    const services = { store, keys };
    const id = newProfileId();
    const first = signCookie(keys, id, T0);
    expect((await signedInFromCookieHeader(services, `a=b; ${COOKIE_NAME}=${first}`, T0))?.id).toBe(id);
    const epoch = await store.setSaveCode(id, hashSaveCode(newSaveCode().bare), T0);
    expect(epoch).toBe(1);
    expect(await checkSession(services, first, T0)).toMatchObject({ kind: 'out', session: { id, epoch: 0 } });
    expect(await signedInFromCookieHeader(services, `${COOKIE_NAME}=${first}`, T0)).toBeNull();
    const fresh = signCookie(keys, id, T0, epoch);
    expect(await checkSession(services, fresh, T0)).toMatchObject({ kind: 'in', session: { id, epoch: 1 } });
    expect(await checkSession(services, null, T0)).toEqual({ kind: 'none' });
    expect(await checkSession(services, 'garbage', T0)).toEqual({ kind: 'none' });
  });

  it('read as none when the store cannot answer', async () => {
    const store = { sessionEpoch: () => Promise.reject(new Error('down')) };
    expect(await signedInFromCookieHeader({ store, keys }, `${COOKIE_NAME}=${signCookie(keys, newProfileId(), T0)}`, T0)).toBeNull();
  });
});
