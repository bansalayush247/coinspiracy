import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { balanceOf } from '@byzantine-council/shared/economy';
import { SCHEMA, migrate, pgliteDatabase, SqlProfileStore } from '../../src/profile/sql.js';
import { MemoryProfileStore, START_BALANCE, RETENTION_DAYS, loadProfile, type ProfileStore } from '../../src/profile/store.js';
import { newProfileId } from '../../src/profile/session.js';
import { hashSaveCode, newSaveCode } from '../../src/profile/saveCode.js';

const T0 = Date.UTC(2026, 10, 23, 12);
const DAY = 86_400_000;
let pglite: PGlite;
let sql: SqlProfileStore;

beforeAll(async () => {
  pglite = new PGlite();
  const db = pgliteDatabase(pglite);
  await migrate(db);
  await migrate(db);
  sql = new SqlProfileStore(db);
});

afterAll(async () => {
  await sql.close();
});

describe.each([
  ['memory', () => new MemoryProfileStore() as ProfileStore],
  ['postgres (PGlite)', () => sql as ProfileStore],
])('%s profile store', (_name, make) => {
  it('creates a guest on first use with the starting balance and quests', async () => {
    const store = make();
    const data = await loadProfile(store, newProfileId(), T0);
    expect(balanceOf(data.wallet)).toBe(START_BALANCE);
    expect(data.progress.quests).toHaveLength(3);
  });

  it('applies a keyed change exactly once', async () => {
    const store = make();
    const id = newProfileId();
    const bump = () => store.change(id, `match:test:${id}`, T0, (d) => ({ data: { ...d, progress: { ...d.progress, xp: d.progress.xp + 10 } }, result: 'paid' }));
    expect(await bump()).toEqual({ ok: true, result: 'paid' });
    expect(await bump()).toEqual({ ok: false, reason: 'duplicate' });
    expect((await loadProfile(store, id, T0)).progress.xp).toBe(10);
  });

  it('keeps a refused change from consuming its key or touching the profile', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    expect(await store.change(id, `k:${id}`, T0, () => null)).toEqual({ ok: false, reason: 'refused' });
    expect((await store.change(id, `k:${id}`, T0, (d) => ({ data: d, result: 1 }))).ok).toBe(true);
  });

  it('refuses to save data that breaks the schema', async () => {
    const store = make();
    const id = newProfileId();
    await expect(store.change(id, null, T0, (d) => ({ data: { ...d, wallet: [3] }, result: 0 }))).rejects.toThrow();
    expect((await loadProfile(store, id, T0)).wallet).not.toEqual([3]);
  });

  it('serialises concurrent changes to one profile', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    await Promise.all(Array.from({ length: 10 }, (_, i) => store.change(id, `c:${id}:${String(i)}`, T0, (d) => ({ data: { ...d, progress: { ...d.progress, xp: d.progress.xp + 1 } }, result: null }))));
    expect((await loadProfile(store, id, T0)).progress.xp).toBe(10);
  });

  it('deletes guests unseen for the retention period', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    await store.purge(T0 + (RETENTION_DAYS - 1) * DAY);
    expect((await loadProfile(store, id, T0)).progress.xp).toBe(0);
    const stale = newProfileId();
    await loadProfile(store, stale, T0 - 2 * RETENTION_DAYS * DAY);
    const r = await store.purge(T0);
    expect(r.profiles).toBeGreaterThanOrEqual(1);
  });
});

describe.each([
  ['memory', () => new MemoryProfileStore() as ProfileStore],
  ['postgres (PGlite)', () => sql as ProfileStore],
])('%s save codes', (_name, make) => {
  it('map a code hash to its profile and remember when it was made', async () => {
    const store = make();
    const id = newProfileId();
    const hash = hashSaveCode(newSaveCode().bare);
    expect(await store.saveCodeMadeAt(id)).toBeNull();
    expect(await store.setSaveCode(id, hash, T0)).toBe(1);
    expect(await store.findSaveCode(hash)).toEqual({ id, epoch: 1 });
    expect(await store.saveCodeMadeAt(id)).toBe(T0);
    expect(await store.findSaveCode(hashSaveCode(newSaveCode().bare))).toBeNull();
    expect((await loadProfile(store, id, T0)).progress.quests).toHaveLength(3);
  });

  it('drop the old hash when a profile gets a new code', async () => {
    const store = make();
    const id = newProfileId();
    const first = hashSaveCode(newSaveCode().bare);
    const second = hashSaveCode(newSaveCode().bare);
    await store.setSaveCode(id, first, T0);
    await store.setSaveCode(id, second, T0 + DAY);
    expect(await store.findSaveCode(first)).toBeNull();
    expect(await store.findSaveCode(second)).toEqual({ id, epoch: 2 });
    expect(await store.saveCodeMadeAt(id)).toBe(T0 + DAY);
  });

  it('delete codes with the guests the purge removes', async () => {
    const store = make();
    const stale = newProfileId();
    const fresh = newProfileId();
    const staleHash = hashSaveCode(newSaveCode().bare);
    const freshHash = hashSaveCode(newSaveCode().bare);
    await store.setSaveCode(stale, staleHash, T0 - 2 * RETENTION_DAYS * DAY);
    await store.setSaveCode(fresh, freshHash, T0);
    await store.purge(T0);
    expect(await store.findSaveCode(staleHash)).toBeNull();
    expect(await store.saveCodeMadeAt(stale)).toBeNull();
    expect(await store.sessionEpoch(stale)).toBe(0);
    expect(await store.findSaveCode(freshHash)).toEqual({ id: fresh, epoch: 1 });
  });
});

describe.each([
  ['memory', () => new MemoryProfileStore() as ProfileStore],
  ['postgres (PGlite)', () => sql as ProfileStore],
])('%s session epochs', (_name, make) => {
  it('start at 0 and move on by one for every new code', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    expect(await store.sessionEpoch(id)).toBe(0);
    expect(await store.sessionEpoch(newProfileId())).toBe(0);
    for (const want of [1, 2, 3]) expect(await store.setSaveCode(id, hashSaveCode(newSaveCode().bare), T0)).toBe(want);
    expect(await store.sessionEpoch(id)).toBe(3);
  });

  it('give two codes made at once two epochs, the last code holding the last one', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    const hashes = [hashSaveCode(newSaveCode().bare), hashSaveCode(newSaveCode().bare)];
    const epochs = await Promise.all(hashes.map((hash) => store.setSaveCode(id, hash, T0)));
    expect([...epochs].sort()).toEqual([1, 2]);
    const winner = hashes[epochs.indexOf(2)] ?? '';
    const loser = hashes[epochs.indexOf(1)] ?? '';
    expect(await store.findSaveCode(winner)).toEqual({ id, epoch: 2 });
    expect(await store.findSaveCode(loser)).toBeNull();
  });

  it('are deleted with the profile by the purge', async () => {
    const store = make();
    const stale = newProfileId();
    await store.setSaveCode(stale, hashSaveCode(newSaveCode().bare), T0 - 2 * RETENTION_DAYS * DAY);
    expect(await store.sessionEpoch(stale)).toBe(1);
    await store.purge(T0);
    expect(await store.sessionEpoch(stale)).toBe(0);
  });
});

describe.each([
  ['memory', () => new MemoryProfileStore() as ProfileStore],
  ['postgres (PGlite)', () => sql as ProfileStore],
])('%s discord links', (_name, make) => {
  async function codeFor(store: ProfileStore, id: string, nowMs = T0): Promise<{ hash: string; epoch: number }> {
    const hash = hashSaveCode(newSaveCode().bare);
    return { hash, epoch: await store.setSaveCode(id, hash, nowMs) };
  }

  it('open a Discord identity\'s own profile until it is linked, then the linked one', async () => {
    const store = make();
    const discordId = newProfileId();
    const shared = newProfileId();
    await loadProfile(store, discordId, T0);
    expect(await store.discordSession(discordId, T0)).toEqual({ id: discordId, epoch: 0, signedOut: false });
    const { hash } = await codeFor(store, shared);
    const found = await store.findSaveCode(hash);
    if (found === null) throw new Error('no code');
    await store.linkDiscord(discordId, found, T0);
    expect(await store.discordSession(discordId, T0)).toEqual({ id: shared, epoch: 1, signedOut: false });
    expect(await store.discordSession(discordId, T0)).toEqual({ id: shared, epoch: 1, signedOut: false });
    await store.unlinkDiscord(discordId);
    expect(await store.discordSession(discordId, T0)).toEqual({ id: discordId, epoch: 0, signedOut: false });
  });

  it('drop a link once its profile makes a new code, and say so once', async () => {
    const store = make();
    const discordId = newProfileId();
    const shared = newProfileId();
    await codeFor(store, discordId);
    const { hash } = await codeFor(store, shared);
    const found = await store.findSaveCode(hash);
    if (found === null) throw new Error('no code');
    await store.linkDiscord(discordId, found, T0);
    await codeFor(store, shared);
    expect(await store.discordSession(discordId, T0)).toEqual({ id: discordId, epoch: 1, signedOut: true });
    expect(await store.discordSession(discordId, T0)).toEqual({ id: discordId, epoch: 1, signedOut: false });
  });

  it('move only the maker\'s own link along when a linked player makes the new code', async () => {
    const store = make();
    const maker = newProfileId();
    const other = newProfileId();
    const shared = newProfileId();
    const { hash } = await codeFor(store, shared);
    const found = await store.findSaveCode(hash);
    if (found === null) throw new Error('no code');
    await store.linkDiscord(maker, found, T0);
    await store.linkDiscord(other, found, T0);
    expect(await store.setSaveCode(shared, hashSaveCode(newSaveCode().bare), T0, maker)).toBe(2);
    expect(await store.discordSession(maker, T0)).toEqual({ id: shared, epoch: 2, signedOut: false });
    expect(await store.discordSession(other, T0)).toEqual({ id: other, epoch: 0, signedOut: true });
    await store.setSaveCode(shared, hashSaveCode(newSaveCode().bare), T0, other);
    expect(await store.discordSession(other, T0)).toEqual({ id: other, epoch: 0, signedOut: false });
  });

  it('keep the identity\'s own profile alive while it plays a linked one', async () => {
    const store = make();
    const discordId = newProfileId();
    const shared = newProfileId();
    const start = T0 - 2 * RETENTION_DAYS * DAY;
    await store.change(discordId, null, start, (d) => ({ data: { ...d, progress: { ...d.progress, xp: 7 } }, result: null }));
    const { hash } = await codeFor(store, shared, start);
    const found = await store.findSaveCode(hash);
    if (found === null) throw new Error('no code');
    await store.linkDiscord(discordId, found, start);
    await loadProfile(store, shared, T0);
    await store.discordSession(discordId, T0);
    await store.purge(T0);
    expect((await loadProfile(store, discordId, T0)).progress.xp).toBe(7);
  });

  it('are deleted with the linked profile, which leaves the identity on its own profile', async () => {
    const store = make();
    const discordId = newProfileId();
    const shared = newProfileId();
    const start = T0 - 2 * RETENTION_DAYS * DAY;
    const { hash } = await codeFor(store, shared, start);
    const found = await store.findSaveCode(hash);
    if (found === null) throw new Error('no code');
    await store.linkDiscord(discordId, found, start);
    await store.purge(T0);
    expect(await store.discordSession(discordId, T0)).toEqual({ id: discordId, epoch: 0, signedOut: false });
  });
});

describe.each([
  ['memory', () => new MemoryProfileStore() as ProfileStore],
  ['postgres (PGlite)', () => sql as ProfileStore],
])('%s visits', (_name, make) => {
  const GAP = 5 * 60_000;

  it('note no visit for a profile that does not exist, and make none', async () => {
    const store = make();
    const id = newProfileId();
    expect(await store.visit(id, T0, GAP)).toBeNull();
    expect(await store.visit(id, T0 + DAY, GAP)).toBeNull();
    await loadProfile(store, id, T0 + DAY);
    expect((await store.visit(id, T0 + DAY, GAP))?.previous).toBeNull();
  });

  it('give the visit before this one with the profile, writing once a gap and never back in time', async () => {
    const store = make();
    const id = newProfileId();
    const data = await loadProfile(store, id, T0);
    const first = await store.visit(id, T0, GAP);
    expect(first?.previous).toBeNull();
    expect(first?.data.progress.quests).toEqual(data.progress.quests);
    expect((await store.visit(id, T0 + GAP - 1, GAP))?.previous).toBe(T0);
    expect((await store.visit(id, T0 + GAP, GAP))?.previous).toBe(T0);
    expect((await store.visit(id, T0 - DAY, GAP))?.previous).toBe(T0 + GAP);
    expect((await store.visit(id, T0 + 3 * DAY, GAP))?.previous).toBe(T0 + GAP);
    expect((await store.visit(id, T0 + 3 * DAY, GAP))?.previous).toBe(T0 + 3 * DAY);
  });

  it('write once when beats race', async () => {
    const store = make();
    const id = newProfileId();
    await loadProfile(store, id, T0);
    await store.visit(id, T0, GAP);
    const raced = await Promise.all([1, 2, 3, 4, 5].map((n) => store.visit(id, T0 + DAY + n, GAP)));
    const seen = raced.map((v) => v?.previous ?? -1);
    expect(seen[0]).toBe(T0);
    for (const at of seen) expect(at === T0 || (at > T0 + DAY && at <= T0 + DAY + 5)).toBe(true);
    const kept = (await store.visit(id, T0 + DAY + GAP - 1, GAP))?.previous ?? 0;
    expect(kept).toBeGreaterThan(T0 + DAY);
    expect(kept).toBeLessThanOrEqual(T0 + DAY + 5);
    expect((await store.visit(id, T0 + DAY + GAP - 1, GAP))?.previous).toBe(kept);
  });

  it('go with the guests the purge removes', async () => {
    const store = make();
    const stale = newProfileId();
    await loadProfile(store, stale, T0 - 2 * RETENTION_DAYS * DAY);
    await store.visit(stale, T0 - 2 * RETENTION_DAYS * DAY, GAP);
    await store.purge(T0);
    expect(await store.visit(stale, T0, GAP)).toBeNull();
    await loadProfile(store, stale, T0);
    expect((await store.visit(stale, T0, GAP))?.previous).toBeNull();
  });
});

describe('migrating a database from before visits', () => {
  it('adds the visits table and keeps every profile', async () => {
    const old = new PGlite();
    const db = pgliteDatabase(old);
    for (const statement of SCHEMA.filter((s) => !s.includes('profile_visits'))) await db.query(statement);
    const before = new SqlProfileStore(db);
    const id = newProfileId();
    await loadProfile(before, id, T0);
    await expect(before.visit(id, T0, 60_000)).rejects.toThrow();
    await migrate(db);
    const after = new SqlProfileStore(db);
    const v = await after.visit(id, T0 + DAY, 60_000);
    expect(v?.previous).toBeNull();
    expect(v?.data.progress.quests).toHaveLength(3);
    expect((await after.visit(id, T0 + 2 * DAY, 60_000))?.previous).toBe(T0 + DAY);
    await after.close();
  });
});

describe('memory store eviction', () => {
  it('removes the evicted guest\'s code too', async () => {
    const store = new MemoryProfileStore(1);
    const old = newProfileId();
    const hash = hashSaveCode(newSaveCode().bare);
    await store.setSaveCode(old, hash, T0 - DAY);
    await loadProfile(store, newProfileId(), T0);
    expect(await store.findSaveCode(hash)).toBeNull();
    expect(await store.sessionEpoch(old)).toBe(0);
  });
});

describe('save code storage', () => {
  it('adds its tables to a database made before them, keeping every row', async () => {
    const db = new PGlite();
    const before = pgliteDatabase(db);
    for (const statement of SCHEMA.filter((s) => !/session_epochs|discord_links/.test(s))) await before.query(statement);
    const id = newProfileId();
    const legacy = new SqlProfileStore(before);
    await loadProfile(legacy, id, T0);
    await before.query('INSERT INTO save_codes (hash, profile_id, created_ms) VALUES ($1, $2, $3)', [hashSaveCode(newSaveCode().bare), id, T0]);
    await migrate(before);
    const store = new SqlProfileStore(before);
    expect(await store.sessionEpoch(id)).toBe(0);
    expect(await store.saveCodeMadeAt(id)).toBe(T0);
    expect(await store.setSaveCode(id, hashSaveCode(newSaveCode().bare), T0)).toBe(1);
    await store.close();
  });

  it('keeps only a hash in Postgres', async () => {
    const code = newSaveCode();
    const id = newProfileId();
    await sql.setSaveCode(id, hashSaveCode(code.bare), T0);
    const rows = await pglite.query<{ hash: string }>('SELECT hash FROM save_codes WHERE profile_id = $1', [id]);
    expect(rows.rows[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows.rows)).not.toContain(code.bare);
  });
});

describe('daily aggregates', () => {
  it('count anonymously per day and key', async () => {
    await sql.count(20_000, 'matches');
    await sql.count(20_000, 'matches', 2);
    const rows = await pglite.query<{ count: string }>("SELECT count FROM daily_stats WHERE day = 20000 AND key = 'matches'");
    expect(Number(rows.rows[0]?.count)).toBe(3);
  });
});
