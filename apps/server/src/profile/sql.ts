// Postgres-backed profile store (pg in production, PGlite in tests). Parameterised queries only;
// each change is one transaction holding a row lock, with the idempotency key in the same transaction.
import type { PGlite } from '@electric-sql/pglite';
import type { Pool, PoolClient } from 'pg';
import { KEY_RETENTION_DAYS, RETENTION_DAYS, newProfileData, parseProfileData, utcDayOf, type Change, type ChangeOutcome, type DiscordSession, type ProfileData, type ProfileEpoch, type ProfileStore, type Visit } from './store.js';

export interface Sql {
  query(text: string, params?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface SqlDatabase extends Sql {
  transaction<R>(fn: (tx: Sql) => Promise<R>): Promise<R>;
  close(): Promise<void>;
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS profiles (
    id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{22}$'),
    created_day integer NOT NULL,
    last_seen_day integer NOT NULL,
    data jsonb NOT NULL CHECK (octet_length(data::text) < 16384)
  )`,
  'CREATE INDEX IF NOT EXISTS profiles_last_seen ON profiles (last_seen_day)',
  `CREATE TABLE IF NOT EXISTS applied_keys (
    key text PRIMARY KEY CHECK (length(key) <= 128),
    day integer NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS applied_keys_day ON applied_keys (day)',
  `CREATE TABLE IF NOT EXISTS daily_stats (
    day integer NOT NULL,
    key text NOT NULL CHECK (length(key) <= 64),
    count bigint NOT NULL,
    PRIMARY KEY (day, key)
  )`,
  // One save code per profile, stored only as its SHA-256; deleting a profile deletes its code.
  `CREATE TABLE IF NOT EXISTS save_codes (
    hash text PRIMARY KEY CHECK (hash ~ '^[0-9a-f]{64}$'),
    profile_id text NOT NULL UNIQUE REFERENCES profiles (id) ON DELETE CASCADE,
    created_ms bigint NOT NULL
  )`,
  // When each player was last here (ms), apart from the profile row so the visit beat never rewrites the profile.
  `CREATE TABLE IF NOT EXISTS profile_visits (
    profile_id text PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
    at_ms bigint NOT NULL CHECK (at_ms >= 0)
  )`,
  // A profile's session epoch, one more for every new save code; no row means 0, the epoch of every older session.
  `CREATE TABLE IF NOT EXISTS session_epochs (
    profile_id text PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
    epoch integer NOT NULL CHECK (epoch > 0)
  )`,
  // A Discord identity (its HMAC-derived id, never the Discord id) playing a profile from a save code while its epoch holds.
  `CREATE TABLE IF NOT EXISTS discord_links (
    discord_id text PRIMARY KEY CHECK (discord_id ~ '^[A-Za-z0-9_-]{22}$'),
    profile_id text NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
    epoch integer NOT NULL CHECK (epoch >= 0),
    created_ms bigint NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS discord_links_profile ON discord_links (profile_id)',
] as const;

export function pgDatabase(pool: Pool): SqlDatabase {
  const wrap = (c: Pool | PoolClient): Sql => ({
    async query(text, params) {
      const r = await c.query(text, params === undefined ? [] : [...params]);
      return { rows: r.rows as Record<string, unknown>[] };
    },
  });
  return {
    ...wrap(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export function pgliteDatabase(db: PGlite): SqlDatabase {
  const wrap = (c: Pick<PGlite, 'query'>): Sql => ({
    async query(text, params) {
      const r = await c.query(text, params === undefined ? [] : [...params]);
      return { rows: r.rows as Record<string, unknown>[] };
    },
  });
  return {
    ...wrap(db),
    transaction: (fn) => db.transaction((tx) => fn(wrap(tx))),
    close: () => db.close(),
  };
}

export async function migrate(db: Sql): Promise<void> {
  for (const statement of SCHEMA) await db.query(statement);
}

// Signals a refused change so the transaction rolls back and the key is not consumed.
class Refused extends Error {}

export class SqlProfileStore implements ProfileStore {
  constructor(private readonly db: SqlDatabase) {}

  async change<R>(id: string, key: string | null, nowMs: number, fn: (data: ProfileData) => Change<R>): Promise<ChangeOutcome<R>> {
    const day = utcDayOf(nowMs);
    try {
      const result = await this.db.transaction(async (tx) => {
        if (key !== null) {
          const claimed = await tx.query('INSERT INTO applied_keys (key, day) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key', [key, day]);
          if (claimed.rows.length === 0) return { duplicate: true as const };
        }
        await tx.query('INSERT INTO profiles (id, created_day, last_seen_day, data) VALUES ($1, $2, $2, $3) ON CONFLICT (id) DO NOTHING', [id, day, JSON.stringify(newProfileData(nowMs))]);
        const row = await tx.query('SELECT data FROM profiles WHERE id = $1 FOR UPDATE', [id]);
        const raw = row.rows[0]?.['data'];
        const current = parseProfileData(typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw);
        const out = fn(current);
        if (out === null) throw new Refused();
        const next = parseProfileData(out.data);
        await tx.query('UPDATE profiles SET data = $2, last_seen_day = $3 WHERE id = $1', [id, JSON.stringify(next), day]);
        return { duplicate: false as const, value: out.result };
      });
      return result.duplicate ? { ok: false, reason: 'duplicate' } : { ok: true, result: result.value };
    } catch (error) {
      if (error instanceof Refused) return { ok: false, reason: 'refused' };
      throw error;
    }
  }

  async count(day: number, key: string, n = 1): Promise<void> {
    await this.db.query('INSERT INTO daily_stats (day, key, count) VALUES ($1, $2, $3) ON CONFLICT (day, key) DO UPDATE SET count = daily_stats.count + EXCLUDED.count', [day, key, n]);
  }

  async purge(nowMs: number): Promise<{ profiles: number }> {
    const today = utcDayOf(nowMs);
    const gone = await this.db.query('DELETE FROM profiles WHERE last_seen_day < $1 RETURNING id', [today - RETENTION_DAYS]);
    await this.db.query('DELETE FROM applied_keys WHERE day < $1', [today - KEY_RETENTION_DAYS]);
    return { profiles: gone.rows.length };
  }

  // Code and epoch change in one transaction, so a reader sees the old code with the old epoch or the new with the new.
  async setSaveCode(id: string, hash: string, nowMs: number, keepLink: string | null = null): Promise<number> {
    const day = utcDayOf(nowMs);
    return this.db.transaction(async (tx) => {
      await tx.query('INSERT INTO profiles (id, created_day, last_seen_day, data) VALUES ($1, $2, $2, $3) ON CONFLICT (id) DO NOTHING', [id, day, JSON.stringify(newProfileData(nowMs))]);
      await tx.query('INSERT INTO save_codes (hash, profile_id, created_ms) VALUES ($1, $2, $3) ON CONFLICT (profile_id) DO UPDATE SET hash = EXCLUDED.hash, created_ms = EXCLUDED.created_ms', [hash, id, nowMs]);
      const bumped = await tx.query('INSERT INTO session_epochs (profile_id, epoch) VALUES ($1, 1) ON CONFLICT (profile_id) DO UPDATE SET epoch = session_epochs.epoch + 1 RETURNING epoch', [id]);
      const epoch = Number(bumped.rows[0]?.['epoch']);
      if (keepLink !== null) await tx.query('UPDATE discord_links SET epoch = $3 WHERE discord_id = $1 AND profile_id = $2', [keepLink, id, epoch]);
      return epoch;
    });
  }

  async findSaveCode(hash: string): Promise<ProfileEpoch | null> {
    const r = await this.db.query('SELECT c.profile_id, COALESCE(e.epoch, 0) AS epoch FROM save_codes c LEFT JOIN session_epochs e ON e.profile_id = c.profile_id WHERE c.hash = $1', [hash]);
    const row = r.rows[0];
    const id = row?.['profile_id'];
    return typeof id === 'string' ? { id, epoch: Number(row?.['epoch']) } : null;
  }

  async sessionEpoch(id: string): Promise<number> {
    const r = await this.db.query('SELECT epoch FROM session_epochs WHERE profile_id = $1', [id]);
    const raw = r.rows[0]?.['epoch'];
    return raw === undefined || raw === null ? 0 : Number(raw);
  }

  async linkDiscord(discordId: string, profile: ProfileEpoch, nowMs: number): Promise<void> {
    await this.db.query(
      'INSERT INTO discord_links (discord_id, profile_id, epoch, created_ms) SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM profiles WHERE id = $2) ON CONFLICT (discord_id) DO UPDATE SET profile_id = EXCLUDED.profile_id, epoch = EXCLUDED.epoch, created_ms = EXCLUDED.created_ms',
      [discordId, profile.id, profile.epoch, nowMs],
    );
  }

  async unlinkDiscord(discordId: string): Promise<void> {
    await this.db.query('DELETE FROM discord_links WHERE discord_id = $1', [discordId]);
  }

  // One read decides; dropping a stale link is guarded by its epoch, so a link made again meanwhile is never lost.
  async discordSession(discordId: string, nowMs: number): Promise<DiscordSession> {
    const r = await this.db.query('SELECT l.profile_id, l.epoch AS link_epoch, COALESCE(e.epoch, 0) AS epoch FROM discord_links l LEFT JOIN session_epochs e ON e.profile_id = l.profile_id WHERE l.discord_id = $1', [discordId]);
    const link = r.rows[0];
    const linked = link?.['profile_id'];
    if (typeof linked === 'string' && Number(link?.['link_epoch']) === Number(link?.['epoch'])) {
      await this.db.query('UPDATE profiles SET last_seen_day = GREATEST(last_seen_day, $2) WHERE id = $1', [discordId, utcDayOf(nowMs)]);
      return { id: linked, epoch: Number(link?.['epoch']), signedOut: false };
    }
    if (typeof linked === 'string') await this.db.query('DELETE FROM discord_links WHERE discord_id = $1 AND profile_id = $2 AND epoch = $3', [discordId, linked, Number(link?.['link_epoch'])]);
    return { id: discordId, epoch: await this.sessionEpoch(discordId), signedOut: typeof linked === 'string' };
  }

  async saveCodeMadeAt(id: string): Promise<number | null> {
    const r = await this.db.query('SELECT created_ms FROM save_codes WHERE profile_id = $1', [id]);
    const raw = r.rows[0]?.['created_ms'];
    return raw === undefined || raw === null ? null : Number(raw);
  }

  async visit(id: string, nowMs: number, minGapMs: number): Promise<Visit | null> {
    const r = await this.db.query('SELECT p.data, v.at_ms FROM profiles p LEFT JOIN profile_visits v ON v.profile_id = p.id WHERE p.id = $1', [id]);
    const row = r.rows[0];
    if (row === undefined) return null;
    const raw = row['data'];
    const data = parseProfileData(typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw);
    const at = row['at_ms'];
    const previous = at === undefined || at === null ? null : Number(at);
    if (previous === null || previous <= nowMs - minGapMs) {
      // The guard repeats the check inside the write, so racing beats write once and never move the visit back.
      await this.db.query(
        'INSERT INTO profile_visits (profile_id, at_ms) SELECT $1::text, $2::bigint WHERE EXISTS (SELECT 1 FROM profiles WHERE id = $1::text) ON CONFLICT (profile_id) DO UPDATE SET at_ms = EXCLUDED.at_ms WHERE profile_visits.at_ms <= $3::bigint',
        [id, nowMs, nowMs - minGapMs],
      );
    }
    return { previous, data };
  }

  close(): Promise<void> {
    return this.db.close();
  }
}
