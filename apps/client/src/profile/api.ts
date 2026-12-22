// The guest profile API. On the web the session lives in an HTTP-only cookie the page never sees (on Discord, a bearer
// token from the host's sign-in); every response is validated before it reaches the UI.
import { z } from 'zod';
import { LookSchema, SavingsViewSchema } from '@byzantine-council/shared/economy';
import { ProgressViewSchema, VISIT_PATH, VisitReplySchema, type VisitReply } from '@byzantine-council/shared/progression';
import { SAVE_CODE_PATH, SAVE_CODE_REDEEM_PATH, SAVE_CODE_UNLINK_PATH, SIGNED_OUT_ERROR, SaveCodeIssuedSchema, SaveCodeStatusSchema, type SaveCodeIssued, type SaveCodeStatus } from '@byzantine-council/shared';
import { SEASON_PATH, SeasonReplySchema, type SeasonReply } from '@byzantine-council/shared/seasons';
import type { PlatformNetwork } from '../platform/types.js';

const TIMEOUT_MS = 8000;

export const ProfileSummarySchema = z.strictObject({
  balance: z.number().int().min(0).max(10_000_000),
  notes: z.array(z.number().int().min(1)).max(64),
  look: LookSchema,
  owned: z.array(z.string().max(40)).max(200),
  progress: ProgressViewSchema,
  savings: SavingsViewSchema,
});
export type ProfileSummary = z.infer<typeof ProfileSummarySchema>;

/** How making a save code went. */
export type SaveCodeMade = { readonly kind: 'made'; readonly issued: SaveCodeIssued } | { readonly kind: 'limited' | 'failed' };

/** How using a save code went; `unknown` covers wrong, replaced and deleted codes alike. */
export type SaveCodeUsed = { readonly kind: 'switched'; readonly profile: ProfileSummary } | { readonly kind: 'unknown' | 'limited' | 'failed' };

/** The profile a page starts with, and whether this browser or Discord player was just signed out by a newer save code. */
export interface SessionStart {
  readonly profile: ProfileSummary | null;
  readonly signedOut: boolean;
}

function jsonPost(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

function orNone(p: ProfileSummary | typeof SIGNED_OUT_ERROR | null): ProfileSummary | null {
  return p === SIGNED_OUT_ERROR ? null : p;
}

function isSignedOut(status: number, body: unknown): boolean {
  return status === 401 && typeof body === 'object' && body !== null && (body as { error?: unknown }).error === SIGNED_OUT_ERROR;
}

export class ProfileApi {
  /** Called when any call finds this session signed out by a newer save code (not during start()). */
  onSignedOut: (() => void) | null = null;
  #launchSeen = false;

  // On hosts without cookies the session is a bearer token from the host's sign-in, or there is no profile at all.
  constructor(
    private readonly base: string,
    private readonly network: PlatformNetwork | null = null,
  ) {}

  async #call(path: string, init: RequestInit = {}): Promise<ProfileSummary | null> {
    return this.#request(path, init, (status, body) => {
      if (status < 200 || status > 299) return null;
      const parsed = ProfileSummarySchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    });
  }

  // Sends with this host's credentials and hands the status and JSON body to read; null when offline or signed out.
  async #request<T>(path: string, init: RequestInit, read: (status: number, body: unknown) => T, quiet = false): Promise<T | null> {
    const heard = (status: number, body: unknown): T => {
      if (!quiet && isSignedOut(status, body)) this.onSignedOut?.();
      return read(status, body);
    };
    if (this.network === null) return this.#send(path, { ...init, credentials: 'include' }, heard);
    const credential = await this.network.credential;
    if (credential.kind === 'none') return null;
    return this.#send(path, { ...init, credentials: 'omit', headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${credential.token}` } }, heard);
  }

  async #send<T>(path: string, init: RequestInit, read: (status: number, body: unknown) => T): Promise<T | null> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
    }, TIMEOUT_MS);
    try {
      const res = await fetch(`${this.base}${path}`, { ...init, signal: controller.signal });
      const body: unknown = await res.json().catch(() => null);
      return read(res.status, body);
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }

  #post(path: string, body: unknown): Promise<ProfileSummary | null> {
    return this.#call(path, jsonPost(body));
  }

  // Starts or resumes the guest session; null when profiles are unavailable.
  session(): Promise<ProfileSummary | null> {
    return this.#post('/api/session', {});
  }

  /**
   * Starts the page's session; `recovering` after another call was told it was signed out. A browser signed out by a newer save
   * code has had its cookie cleared, so it goes on as a fresh guest; a Discord player signs in again and gets their own
   * profile back, which counts as signed out only when it dropped a save code link.
   */
  async start(recovering = false): Promise<SessionStart> {
    const first = await this.#begin();
    if (first !== SIGNED_OUT_ERROR) return { profile: first, signedOut: this.network === null ? recovering : await this.#launchSignedOut() };
    if (this.network === null) return { profile: orNone(await this.#begin()), signedOut: true };
    this.#launchSeen = true;
    const again = await this.network.refresh?.();
    return { profile: orNone(await this.#begin()), signedOut: again?.kind === 'bearer' && again.signedOut === true };
  }

  async #begin(): Promise<ProfileSummary | typeof SIGNED_OUT_ERROR | null> {
    const out = await this.#request(
      '/api/session',
      jsonPost({}),
      (status, body) => {
        if (isSignedOut(status, body)) return SIGNED_OUT_ERROR;
        const parsed = ProfileSummarySchema.safeParse(body);
        return status === 200 && parsed.success ? parsed.data : null;
      },
      true,
    );
    return out ?? null;
  }

  // The Discord sign-in reports a dropped save code link once, on the first start.
  async #launchSignedOut(): Promise<boolean> {
    if (this.network === null || this.#launchSeen) return false;
    this.#launchSeen = true;
    const credential = await this.network.credential;
    return credential.kind === 'bearer' && credential.signedOut === true;
  }

  profile(): Promise<ProfileSummary | null> {
    return this.#call('/api/profile');
  }

  chooseTitle(title: string | null): Promise<ProfileSummary | null> {
    return this.#post('/api/progress/title', { title });
  }

  chooseFrame(frame: string | null): Promise<ProfileSummary | null> {
    return this.#post('/api/progress/frame', { frame });
  }

  buy(item: string, shop: string, notes: readonly number[]): Promise<ProfileSummary | null> {
    return this.#post('/api/shop/buy', { item, shop, notes });
  }

  wear(look: unknown): Promise<ProfileSummary | null> {
    return this.#post('/api/look', { look });
  }

  reroll(quest: string): Promise<ProfileSummary | null> {
    return this.#post('/api/progress/reroll', { quest });
  }

  /** Tells the server the player is here; how long they were away and how their streak stands, or null when it cannot be told. */
  visit(): Promise<VisitReply | null> {
    return this.#request(VISIT_PATH, jsonPost({}), (status, body) => {
      const parsed = VisitReplySchema.safeParse(body);
      return status === 200 && parsed.success ? parsed.data : null;
    });
  }

  /** Whether this profile has a save code and when it was made; null when it cannot be told. */
  saveCodeStatus(): Promise<SaveCodeStatus | null> {
    return this.#request(SAVE_CODE_PATH, {}, (status, body) => {
      const parsed = SaveCodeStatusSchema.safeParse(body);
      return status === 200 && parsed.success ? parsed.data : null;
    });
  }

  /** Makes a new save code for this profile; any old code stops working and every other session is signed out. */
  async makeSaveCode(): Promise<SaveCodeMade> {
    const out = await this.#request(SAVE_CODE_PATH, jsonPost({}), (status, body): SaveCodeMade => {
      const parsed = SaveCodeIssuedSchema.safeParse(body);
      if (status === 200 && parsed.success) return { kind: 'made', issued: parsed.data };
      return { kind: status === 429 ? 'limited' : 'failed' };
    });
    if (out?.kind === 'made' && out.issued.token !== undefined) this.network?.renew?.(out.issued.token);
    return out ?? { kind: 'failed' };
  }

  /** Discord only: stop opening a save code's profile; the next sign-in opens the player's own Discord profile. */
  async leaveLinkedProfile(): Promise<boolean> {
    return (await this.#request(SAVE_CODE_UNLINK_PATH, jsonPost({}), (status) => status === 204)) === true;
  }

  /** Makes this browser the profile a save code belongs to; in Discord, every launch opens it from then on. */
  async useSaveCode(code: string): Promise<SaveCodeUsed> {
    const out = await this.#request(SAVE_CODE_REDEEM_PATH, jsonPost({ code }), (status, body): SaveCodeUsed => {
      const parsed = ProfileSummarySchema.safeParse(body);
      if (status === 200 && parsed.success) return { kind: 'switched', profile: parsed.data };
      if (status === 404 || status === 400) return { kind: 'unknown' };
      return { kind: status === 429 ? 'limited' : 'failed' };
    });
    return out ?? { kind: 'failed' };
  }

  // The featured seasonal event; no cookie needed, and null on any failure.
  async season(): Promise<SeasonReply | null> {
    try {
      const res = await fetch(`${this.base}${SEASON_PATH}`, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) return null;
      const parsed = SeasonReplySchema.safeParse(await res.json());
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
