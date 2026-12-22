// Anonymous guest identity: a random profile id in an HMAC-signed, HTTP-only cookie. No sign-up,
// no personal data. Keys rotate: new cookies use the current secret, old ones still verify with the previous.
// Values carry the profile's session epoch; a new save code moves it on and signs older values out (see signIn.ts).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const COOKIE_NAME = 'bc_guest';
// Browsers cap cookie lifetimes near 400 days; renewing on use keeps active players signed in.
export const COOKIE_MAX_AGE_S = 400 * 24 * 3600;
/** Lifetime of a Discord session token however it is sent; the client fetches a fresh one on every launch. */
export const DISCORD_TOKEN_MAX_AGE_S = 24 * 3600;
/** The highest session epoch a value can carry (a Postgres integer). */
export const MAX_SESSION_EPOCH = 2_147_483_647;
const RENEW_AFTER_MS = 7 * 24 * 3600 * 1000;
const MAX_VALUE_CHARS = 160;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const ISSUED_RE = /^\d{1,12}$/;
const SIG_RE = /^[A-Za-z0-9_-]{43}$/;
const EPOCH_RE = /^(0|[1-9]\d{0,9})$/;

export interface SessionKeys {
  readonly current: Buffer;
  readonly previous: Buffer | null;
  readonly secure: boolean;
}

export function newProfileId(): string {
  return randomBytes(16).toString('base64url');
}

export function isProfileId(id: string): boolean {
  return ID_RE.test(id);
}

// Three signed shapes: v1 is a guest at epoch 0 (every cookie from before epochs), v2 a guest at a later epoch, d1 a Discord token.
function payload(id: string, issued: number, epoch: number, discordId: string | null): string {
  if (discordId !== null) return `d1.${id}.${String(issued)}.${String(epoch)}.${discordId}`;
  return epoch === 0 ? `v1.${id}.${String(issued)}` : `v2.${id}.${String(issued)}.${String(epoch)}`;
}

function mac(key: Buffer, text: string): Buffer {
  return createHmac('sha256', key).update(text).digest();
}

/** A browser session value for the profile at a session epoch (0, the default, keeps the original three-part form). */
export function signCookie(keys: SessionKeys, id: string, nowMs: number, epoch = 0): string {
  const issued = Math.floor(nowMs / 1000);
  const sig = mac(keys.current, payload(id, issued, epoch, null)).toString('base64url');
  return epoch === 0 ? `${id}.${String(issued)}.${sig}` : `${id}.${String(issued)}.${String(epoch)}.${sig}`;
}

/**
 * A Discord session token: the profile played (the player's own Discord profile, or one linked from a save code) at its
 * session epoch, bound to the Discord identity (`discordId`, the HMAC-derived id) that signed in. Valid for a day at most.
 */
export function signDiscordToken(keys: SessionKeys, id: string, epoch: number, discordId: string, nowMs: number): string {
  const issued = Math.floor(nowMs / 1000);
  const sig = mac(keys.current, payload(id, issued, epoch, discordId)).toString('base64url');
  return `${id}.${String(issued)}.${String(epoch)}.${discordId}.${sig}`;
}

/** A correctly signed, unexpired session value; whether its epoch is still current is for the profile store to say. */
export interface Session {
  readonly id: string;
  /** The profile's session epoch when the value was signed. */
  readonly epoch: number;
  /** The Discord identity behind a Discord token (its HMAC-derived profile id); null for a browser cookie. */
  readonly discordId: string | null;
  /** True when a browser cookie is old or signed with the previous key, so a fresh one should be sent; never for tokens. */
  readonly renew: boolean;
}

// maxAgeS shortens the lifetime for session tokens held by page scripts (see bearer.ts).
export function verifyCookie(keys: SessionKeys, value: string, nowMs: number, maxAgeS = COOKIE_MAX_AGE_S): Session | null {
  if (value.length > MAX_VALUE_CHARS) return null;
  const parts = value.split('.');
  if (parts.length < 3 || parts.length > 5) return null;
  const id = parts[0] ?? '';
  const issuedText = parts[1] ?? '';
  const sig = parts[parts.length - 1] ?? '';
  const epochText = parts.length === 3 ? '0' : (parts[2] ?? '');
  const discordId = parts.length === 5 ? (parts[3] ?? '') : null;
  if (!isProfileId(id) || !ISSUED_RE.test(issuedText) || !SIG_RE.test(sig) || !EPOCH_RE.test(epochText)) return null;
  if (discordId !== null && !isProfileId(discordId)) return null;
  const epoch = Number(epochText);
  // A guest at epoch 0 has exactly one form, the original one.
  if (epoch > MAX_SESSION_EPOCH || (parts.length === 4 && epoch === 0)) return null;
  const issued = Number(issuedText);
  const ageMs = nowMs - issued * 1000;
  const limitS = discordId === null ? maxAgeS : Math.min(maxAgeS, DISCORD_TOKEN_MAX_AGE_S);
  if (ageMs < -60_000 || ageMs > limitS * 1000) return null;
  const given = Buffer.from(sig, 'base64url');
  const text = payload(id, issued, epoch, discordId);
  for (const [key, isCurrent] of [[keys.current, true], [keys.previous, false]] as const) {
    if (key === null) continue;
    const want = mac(key, text);
    if (want.length === given.length && timingSafeEqual(want, given)) return { id, epoch, discordId, renew: discordId === null && (!isCurrent || ageMs > RENEW_AFTER_MS) };
  }
  return null;
}

// Reads our cookie out of a Cookie header; anything malformed reads as no cookie.
export function readCookie(header: string | null | undefined): string | null {
  if (header === null || header === undefined || header.length > 8192) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === COOKIE_NAME) return part.slice(eq + 1).trim();
  }
  return null;
}

export function setCookieHeader(keys: SessionKeys, value: string): string {
  return `${COOKIE_NAME}=${value}; Max-Age=${String(COOKIE_MAX_AGE_S)}; Path=/; HttpOnly; SameSite=Lax${keys.secure ? '; Secure' : ''}`;
}

/** Deletes the session cookie, for a browser that was signed out. */
export function clearCookieHeader(keys: SessionKeys): string {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${keys.secure ? '; Secure' : ''}`;
}
