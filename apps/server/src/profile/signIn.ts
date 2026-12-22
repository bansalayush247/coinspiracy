// A signed session is signed in while its epoch is the profile store's current one; the store is shared, so nothing is cached.
import { log } from '../logger.js';
import { readCookie, verifyCookie, type Session, type SessionKeys } from './session.js';
import type { ProfileStore } from './store.js';

/** What checking a session needs. */
export interface SessionServices {
  readonly store: Pick<ProfileStore, 'sessionEpoch'>;
  readonly keys: SessionKeys;
}

/** A session value's standing: signed in, signed out by a newer save code, or no valid session at all. */
export type SessionCheck = { readonly kind: 'in' | 'out'; readonly session: Session } | { readonly kind: 'none' };

/** Whether a session's epoch is still its profile's current one. */
export async function sessionCurrent(store: Pick<ProfileStore, 'sessionEpoch'>, session: { readonly id: string; readonly epoch: number }): Promise<boolean> {
  return (await store.sessionEpoch(session.id)) === session.epoch;
}

/** Checks a cookie value (or a bearer token the HTTP gate turned into one) against its profile's current epoch. */
export async function checkSession(services: SessionServices, value: string | null, nowMs: number): Promise<SessionCheck> {
  const session = value === null ? null : verifyCookie(services.keys, value, nowMs);
  if (session === null) return { kind: 'none' };
  return { kind: (await sessionCurrent(services.store, session)) ? 'in' : 'out', session };
}

/**
 * The signed-in session behind a room join's Cookie header. Signed-out and invalid values read as none, and so does a store
 * that cannot answer: the player then plays without a profile rather than not at all.
 */
export async function signedInFromCookieHeader(services: SessionServices, header: string | null | undefined, nowMs: number): Promise<Session | null> {
  try {
    const check = await checkSession(services, readCookie(header), nowMs);
    return check.kind === 'in' ? check.session : null;
  } catch (error) {
    log.error('session check failed', error);
    return null;
  }
}
