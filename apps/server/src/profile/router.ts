// Guest profile API. JSON only, bounded bodies, zod at the edge, per-network and per-profile limits.
// Responses never include the profile id, which lives only in the HTTP-only cookie.
import { Router, json, type NextFunction, type Request, type Response } from 'express';
import { SAVE_CODE_PATH, SAVE_CODE_REDEEM_PATH, SAVE_CODE_UNLINK_PATH, SIGNED_OUT_ERROR, SaveCodeRedeemSchema, cryptoRandom, normalizeSaveCode, type SaveCodeIssued, type SaveCodeStatus } from '@byzantine-council/shared';
import { ItemIdSchema, LookSchema, NoteSelectionSchema, SPENDING_CAP, ShopIdSchema, balanceOf, checkLook, checkPurchase, payWithNotes, type Look, type SavingsView } from '@byzantine-council/shared/economy';
import { z } from 'zod';
import { RerollPayloadSchema, SelectFramePayloadSchema, SelectTitlePayloadSchema, VISIT_PATH, VISIT_WRITE_GAP_MS, rerollQuest, selectFrame, selectTitle, toProgressView, toStreakView, utcDay, type TitleId, type VisitReply } from '@byzantine-council/shared/progression';
import { ipKey, requestIp } from '../clientIp.js';
import { log } from '../logger.js';
import { FixedWindowLimiter } from '../rateLimit.js';
import type { RateLimiter } from '../scaling/index.js';
import { SAVE_CODE_LIMITS, hashSaveCode, newSaveCode } from './saveCode.js';
import { clearCookieHeader, newProfileId, readCookie, setCookieHeader, signCookie, signDiscordToken, verifyCookie, type Session, type SessionKeys } from './session.js';
import { sessionCurrent } from './signIn.js';
import { loadProfile, ownsHardware, savingsOf, type ProfileData, type ProfileStore } from './store.js';

export interface ProfileRouterOptions {
  readonly store: ProfileStore;
  readonly keys: SessionKeys;
  readonly allowedOrigins: ReadonlySet<string>;
  /** Limits on trying save codes, per network and for everyone together; the router stops them. */
  readonly saveCodeRedeems: { readonly perNetwork: RateLimiter; readonly overall: RateLimiter };
  readonly now?: () => number;
}

export interface ProfileRouter {
  readonly router: Router;
  stop(): void;
}

const NoBody = z.strictObject({});

/** Where a request's session stands; `sent` means a refusal was already answered. */
type Signed = { readonly kind: 'in'; readonly session: Session } | { readonly kind: 'none' | 'out' | 'sent' };

// The gate turns a bearer token into the cookie and leaves this header, so its presence says where the session came from.
function bearer(req: Request): boolean {
  return req.headers.authorization !== undefined;
}

export function profileSummary(data: ProfileData, nowMs: number) {
  return {
    balance: balanceOf(data.wallet),
    notes: [...data.wallet],
    look: data.look,
    owned: [...data.owned],
    progress: toProgressView(data.progress, nowMs),
    savings: { ...savingsOf(data), cap: SPENDING_CAP, hardware: ownsHardware(data) } satisfies SavingsView,
  };
}

export function createProfileRouter(options: ProfileRouterOptions): ProfileRouter {
  const now = options.now ?? Date.now;
  const router = Router();
  // New guests per network per hour, and requests per network and per profile per minute.
  const newGuests = new FixedWindowLimiter(20, 3_600_000);
  const perNetwork = new FixedWindowLimiter(120, 60_000);
  const perProfile = new FixedWindowLimiter(60, 60_000);
  const codeIssues = new FixedWindowLimiter(SAVE_CODE_LIMITS.issuesPerProfilePerHour, 3_600_000);
  const body = json({ limit: '1kb', strict: true, type: 'application/json' });

  const limited = (req: Request, res: Response, next: NextFunction): void => {
    if (!perNetwork.take(ipKey(requestIp(req)))) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    next();
  };

  // Cookie-authenticated writes must come from our own pages: an allowed Origin and a JSON body.
  const writeGuard = (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (origin === undefined || !options.allowedOrigins.has(origin)) {
      res.status(403).json({ error: 'origin_not_allowed' });
      return;
    }
    if ((req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      res.status(415).json({ error: 'json_required' });
      return;
    }
    next();
  };

  // Signature, then the per-profile limit, then the store's current epoch; an old or previous-key cookie renews at its epoch.
  const signedIn = async (req: Request, res: Response): Promise<Signed> => {
    const value = readCookie(req.headers.cookie);
    const s = value === null ? null : verifyCookie(options.keys, value, now());
    if (s === null) return { kind: 'none' };
    if (!perProfile.take(s.id)) {
      res.status(429).json({ error: 'rate_limited' });
      return { kind: 'sent' };
    }
    if (!(await sessionCurrent(options.store, s))) return { kind: 'out' };
    if (s.renew && !bearer(req)) res.setHeader('Set-Cookie', setCookieHeader(options.keys, signCookie(options.keys, s.id, now(), s.epoch)));
    return { kind: 'in', session: s };
  };

  // A signed-out browser also loses its cookie, so its next /api/session starts a fresh guest.
  const refuse = (req: Request, res: Response, kind: 'none' | 'out'): void => {
    if (kind === 'out' && !bearer(req)) res.setHeader('Set-Cookie', clearCookieHeader(options.keys));
    res.status(401).json({ error: kind === 'out' ? SIGNED_OUT_ERROR : 'no_session' });
  };

  // The signed-in session, or null once a refusal has been answered.
  const required = async (req: Request, res: Response): Promise<Session | null> => {
    const s = await signedIn(req, res);
    if (s.kind === 'in') return s.session;
    if (s.kind !== 'sent') refuse(req, res, s.kind);
    return null;
  };

  const fail = (res: Response, error: unknown): void => {
    log.error('profile request failed', error);
    if (!res.headersSent) res.status(500).json({ error: 'server_error' });
  };

  // No session makes a new guest; a signed-out browser, or a bearer host whose token failed, is told so instead.
  router.post('/api/session', limited, writeGuard, async (req, res) => {
    try {
      const s = await signedIn(req, res);
      if (s.kind === 'sent') return;
      if (s.kind === 'out' || (s.kind === 'none' && bearer(req))) {
        refuse(req, res, s.kind);
        return;
      }
      let id: string;
      if (s.kind === 'in') id = s.session.id;
      else {
        if (!newGuests.take(ipKey(requestIp(req)))) {
          res.status(429).json({ error: 'rate_limited' });
          return;
        }
        id = newProfileId();
        res.setHeader('Set-Cookie', setCookieHeader(options.keys, signCookie(options.keys, id, now())));
      }
      const data = await loadProfile(options.store, id, now());
      res.json(profileSummary(data, now()));
    } catch (error) {
      fail(res, error);
    }
  });

  router.get('/api/profile', limited, async (req, res) => {
    try {
      const s = await required(req, res);
      if (s === null) return;
      const data = await loadProfile(options.store, s.id, now());
      res.json(profileSummary(data, now()));
    } catch (error) {
      fail(res, error);
    }
  });

  // Away time is by the server's clock, so a visit on another device counts; writes are capped by VISIT_WRITE_GAP_MS.
  router.post(VISIT_PATH, limited, writeGuard, body, async (req, res) => {
    try {
      const s = await required(req, res);
      if (s === null) return;
      if (!NoBody.safeParse(req.body).success) {
        res.status(400).json({ error: 'bad_request' });
        return;
      }
      const at = now();
      const visit = await options.store.visit(s.id, at, VISIT_WRITE_GAP_MS);
      if (visit === null) {
        res.status(404).json({ error: 'no_profile' });
        return;
      }
      const away = visit.previous === null ? null : Math.max(0, at - visit.previous);
      res.json({ away, streak: toStreakView(visit.data.progress.streak, utcDay(at)) } satisfies VisitReply);
    } catch (error) {
      fail(res, error);
    }
  });

  // One write route per progression choice; the shared rules decide whether it is allowed.
  const choice = <P>(path: string, parse: (raw: unknown) => P | null, apply: (data: ProfileData, payload: P) => ProfileData | null): void => {
    router.post(path, limited, writeGuard, body, async (req, res) => {
      try {
        const s = await required(req, res);
        if (s === null) return;
        const payload = parse(req.body);
        if (payload === null) {
          res.status(400).json({ error: 'bad_request' });
          return;
        }
        const out = await options.store.change(s.id, null, now(), (data) => {
          const next = apply(data, payload);
          return next === null ? null : { data: next, result: next };
        });
        if (out.ok) res.json(profileSummary(out.result, now()));
        else res.status(409).json({ error: 'not_allowed' });
      } catch (error) {
        fail(res, error);
      }
    });
  };

  choice(
    '/api/progress/title',
    (raw) => {
      const r = SelectTitlePayloadSchema.safeParse(raw);
      return r.success ? (r.data.title as TitleId | null) : null;
    },
    (data, title) => {
      const progress = selectTitle(data.progress, title);
      return progress === null ? null : { ...data, progress };
    },
  );
  choice(
    '/api/progress/frame',
    (raw) => {
      const r = SelectFramePayloadSchema.safeParse(raw);
      return r.success ? (r.data.frame) : null;
    },
    (data, frame) => {
      const progress = selectFrame(data.progress, frame);
      return progress === null ? null : { ...data, progress };
    },
  );
  choice(
    '/api/progress/reroll',
    (raw) => {
      const r = RerollPayloadSchema.safeParse(raw);
      return r.success ? r.data.quest : null;
    },
    (data, quest) => {
      const progress = rerollQuest(data.progress, quest, cryptoRandom, now());
      return progress === null ? null : { ...data, progress };
    },
  );

  // The wardrobe: wear only items this guest owns (or the free defaults).
  const WearPayloadSchema = z.strictObject({ look: LookSchema });
  choice(
    '/api/look',
    (raw): Look | null => {
      const r = WearPayloadSchema.safeParse(raw);
      return r.success ? (r.data.look) : null;
    },
    (data, look) => {
      const checked = checkLook(look, new Set(data.owned));
      return checked.ok ? { ...data, look: checked.value } : null;
    },
  );

  // Shops: pay with the notes you choose; overpaying by a whole note is refused, and change is reissued.
  const BuyPayloadSchema = z.strictObject({ item: ItemIdSchema, shop: ShopIdSchema, notes: NoteSelectionSchema });
  choice(
    '/api/shop/buy',
    (raw) => {
      const r = BuyPayloadSchema.safeParse(raw);
      return r.success ? r.data : null;
    },
    (data, buy) => {
      const quote = checkPurchase(buy.item, buy.shop, new Set(data.owned));
      if (!quote.ok) return null;
      const paid = payWithNotes(data.wallet, buy.notes, quote.value.price);
      if (!paid.ok) return null;
      // Food is eaten on the spot; cosmetics join the wardrobe.
      const owned = quote.value.item.category === 'food' ? data.owned : [...data.owned, quote.value.item.id];
      return { ...data, wallet: paid.value.wallet, owned };
    },
  );

  // Save codes. Codes and their hashes never reach a log line, so failures log only the error's class.
  const codeFail = (res: Response, error: unknown): void => {
    log.error('save code request failed', undefined, { kind: error instanceof Error ? error.name : 'unknown' });
    if (!res.headersSent) res.status(500).json({ error: 'server_error' });
  };

  router.get(SAVE_CODE_PATH, limited, async (req, res) => {
    try {
      const s = await required(req, res);
      if (s === null) return;
      const createdAt = await options.store.saveCodeMadeAt(s.id);
      const linked = s.discordId !== null && s.discordId !== s.id;
      res.json((linked ? { createdAt, linked } : { createdAt }) satisfies SaveCodeStatus);
    } catch (error) {
      codeFail(res, error);
    }
  });

  // Makes a code in place of any old one and shows it once; it signs out every other session, and the maker gets a fresh credential.
  router.post(SAVE_CODE_PATH, limited, writeGuard, body, async (req, res) => {
    try {
      const s = await required(req, res);
      if (s === null) return;
      if (!NoBody.safeParse(req.body).success) {
        res.status(400).json({ error: 'bad_request' });
        return;
      }
      if (!codeIssues.take(s.id)) {
        res.status(429).json({ error: 'rate_limited' });
        return;
      }
      const code = newSaveCode();
      const createdAt = now();
      const linkedFrom = s.discordId !== null && s.discordId !== s.id ? s.discordId : null;
      const epoch = await options.store.setSaveCode(s.id, hashSaveCode(code.bare), createdAt, linkedFrom);
      const issued: SaveCodeIssued = { code: code.shown, createdAt };
      if (s.discordId !== null) issued.token = signDiscordToken(options.keys, s.id, epoch, s.discordId, now());
      else if (bearer(req)) issued.token = signCookie(options.keys, s.id, now(), epoch);
      else res.setHeader('Set-Cookie', setCookieHeader(options.keys, signCookie(options.keys, s.id, now(), epoch)));
      res.json(issued);
    } catch (error) {
      codeFail(res, error);
    }
  });

  // Every try counts before any lookup and every miss looks alike; a bearer request must carry a Discord sign-in.
  const redeemGate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (bearer(req)) {
      const value = readCookie(req.headers.cookie);
      if ((value === null ? null : verifyCookie(options.keys, value, now()))?.discordId == null) {
        res.status(403).json({ error: 'not_available' });
        return;
      }
    }
    if (!(await options.saveCodeRedeems.perNetwork.take(ipKey(requestIp(req)))) || !(await options.saveCodeRedeems.overall.take('all'))) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    next();
  };

  // A browser gets a cookie for the code's profile; a Discord player gets a link that every launch follows until a newer code.
  router.post(SAVE_CODE_REDEEM_PATH, limited, writeGuard, redeemGate, body, async (req, res) => {
    const parsed = SaveCodeRedeemSchema.safeParse(req.body);
    const bare = parsed.success ? normalizeSaveCode(parsed.data.code) : null;
    if (bare === null) {
      res.status(400).json({ error: 'bad_request' });
      return;
    }
    try {
      const discord = bearer(req) ? await required(req, res) : null;
      if (bearer(req) && discord === null) return;
      const found = await options.store.findSaveCode(hashSaveCode(bare));
      if (found === null) {
        res.status(404).json({ error: 'unknown_code' });
        return;
      }
      const data = await loadProfile(options.store, found.id, now());
      const discordId = discord?.discordId ?? null;
      if (discordId === null) res.setHeader('Set-Cookie', setCookieHeader(options.keys, signCookie(options.keys, found.id, now(), found.epoch)));
      else if (found.id === discordId) await options.store.unlinkDiscord(discordId);
      else await options.store.linkDiscord(discordId, found, now());
      res.json(profileSummary(data, now()));
    } catch (error) {
      codeFail(res, error);
    }
  });

  // Discord only: stop opening a code's profile; the next sign-in opens the player's own Discord profile again.
  router.post(SAVE_CODE_UNLINK_PATH, limited, writeGuard, body, async (req, res) => {
    try {
      const s = await required(req, res);
      if (s === null) return;
      if (s.discordId === null) {
        res.status(403).json({ error: 'not_available' });
        return;
      }
      if (!NoBody.safeParse(req.body).success) {
        res.status(400).json({ error: 'bad_request' });
        return;
      }
      await options.store.unlinkDiscord(s.discordId);
      res.status(204).end();
    } catch (error) {
      codeFail(res, error);
    }
  });

  return {
    router,
    stop() {
      newGuests.stop();
      perNetwork.stop();
      perProfile.stop();
      codeIssues.stop();
      options.saveCodeRedeems.perNetwork.stop();
      options.saveCodeRedeems.overall.stop();
    },
  };
}
