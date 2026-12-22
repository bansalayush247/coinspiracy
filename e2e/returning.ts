// Coming back, end to end: the welcome-back card on a second device, the daily streak on the quests page, and a
// streak reward acted out after an Academy clear. Production build, real server, headless Brave; keeps evidence.
// Run: npx tsx --conditions=source e2e/returning.ts
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import { threshold } from '@byzantine-council/shared';
import { STREAK_TUNING, utcDay, type Streak } from '@byzantine-council/shared/progression';
import { createGameServer } from '../apps/server/src/app.js';
import { COOKIE_NAME, newProfileId, signCookie, type SessionKeys } from '../apps/server/src/profile/session.js';
import { MemoryProfileStore, loadProfile, type Change, type ChangeOutcome, type ProfileData } from '../apps/server/src/profile/store.js';
import { SHOTS, check, checkNoErrors, collectErrors, finish, openRig, type Rig } from './harness.js';

const GAME_PORT = 3964;
const WEB_PORT = 3965;
const WEB = `http://127.0.0.1:${String(WEB_PORT)}`;
const OUT = 'dist-returning';
const EVIDENCE = fileURLToPath(new URL('../production/qa/evidence/returning/', import.meta.url));
const DAY = 86_400_000;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const [FIRST] = STREAK_TUNING.milestones;

// Every guest has cleared Mint Island's levels with three stars each, so Threshold Hall is open.
class OpenStore extends MemoryProfileStore {
  override change<R>(id: string, key: string | null, nowMs: number, fn: (data: ProfileData) => Change<R>): Promise<ChangeOutcome<R>> {
    return super.change(id, key, nowMs, (data) => fn(data.progress.academy[0] === 3 ? data : { ...data, progress: { ...data.progress, academy: data.progress.academy.map((s, i) => (i < 5 ? 3 : s)) } }));
  }
}

const store = new OpenStore();
const keys: SessionKeys = { current: randomBytes(32), previous: null, secure: false };

// A guest the server already knows: their streak, and when the server last saw them (on any device).
async function guest(now: number, streak: Streak | null, seenAt: number | null): Promise<string> {
  const id = newProfileId();
  await loadProfile(store, id, now);
  if (streak !== null) await store.change(id, null, now, (d) => ({ data: { ...d, progress: { ...d.progress, streak } }, result: null }));
  if (seenAt !== null) await store.visit(id, seenAt, 0);
  return id;
}

// Opens the game on a browser of its own that is signed in as `id`; `local` is when this browser last saw the player.
async function device(browser: Browser, viewport: { width: number; height: number }, id: string, local: number | null, errors: string[], name: string): Promise<Page> {
  const context = await browser.newContext({ viewport, locale: 'en-US' });
  await context.addCookies([{ name: COOKIE_NAME, value: signCookie(keys, id, Date.now()), domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  if (local !== null) {
    await context.addInitScript((at) => {
      if (sessionStorage.getItem('bc.e2eSeeded') === null) localStorage.setItem('bc.lastVisit', String(at));
      sessionStorage.setItem('bc.e2eSeeded', '1');
    }, local);
  }
  const page = await context.newPage();
  collectErrors(page, errors, name);
  await page.goto(`${WEB}/`);
  await page.waitForFunction(() => document.getElementById('open-progress')?.hidden === false, undefined, { timeout: 15_000 });
  return page;
}

const welcomed = (page: Page): Promise<boolean> =>
  page
    .locator('#welcome-back')
    .waitFor({ state: 'visible', timeout: 4_000 })
    .then(() => true)
    .catch(() => false);

// Lets dialogs and tabs finish their transitions, then keeps the picture as evidence.
async function keep(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}${name}` });
  await copyFile(`${SHOTS}${name}`, `${EVIDENCE}${name}`);
}

async function openQuests(page: Page): Promise<void> {
  await page.click('#open-progress');
  await page.locator('#progress').waitFor({ state: 'visible' });
  await page.click('.progress-tabs [data-tab="quests"]');
  await page.locator('#progress .streak-card').waitFor({ state: 'visible', timeout: 5_000 });
}

// Clears Threshold Hall, reading each drill off the screen as a careful player would.
async function clearThresholdHall(page: Page): Promise<boolean> {
  await page.click('#open-academy');
  await page.locator('#academy').waitFor({ state: 'visible' });
  await page.click('#academy button[aria-label^="Play level 8,"]');
  await page.click('#academy .academy-actions button.cta');
  for (let drill = 0; drill < 6; drill++) {
    await page.locator('#academy-body .drill-options, #academy .academy-stars').first().waitFor({ state: 'visible', timeout: 10_000 });
    if (await page.locator('#academy .academy-stars').isVisible()) return true;
    const prompt = (await page.textContent('#academy-body .prompt')) ?? '';
    const answer = String(threshold(Number(/A federation of (\d+)/.exec(prompt)?.[1] ?? NaN)));
    await page.locator('#academy-body .drill-options button', { hasText: new RegExp(`^${answer}$`) }).click();
    await page.click('#academy-body > .task-body > button.cta');
    await page.waitForFunction(() => {
      const s = document.getElementById('academy-status')?.textContent ?? '';
      return s === 'Correct!' || s.startsWith('Not quite') || s.startsWith('Perfect') || s.startsWith('Cleared');
    }, undefined, { timeout: 10_000 });
    if (((await page.textContent('#academy-status')) ?? '').startsWith('Not quite')) return false;
    await page.waitForTimeout(300);
  }
  return page.locator('#academy .academy-stars').isVisible();
}

async function main(): Promise<void> {
  const game = createGameServer({ allowedOrigins: new Set([WEB]), ipPolicy: { trustedProxies: new Set() }, maxSeatsPerIp: 32, gracefullyShutdown: false, profiles: { store, keys } });
  let rig: Rig | undefined;
  try {
    await game.listen(GAME_PORT, '127.0.0.1');
    rig = await openRig({ outDir: OUT, webPort: WEB_PORT, serverUrl: `http://127.0.0.1:${String(GAME_PORT)}` });
    await mkdir(EVIDENCE, { recursive: true });
    const { browser } = rig;
    const errors: string[] = [];
    const now = Date.now();
    const today = utcDay(now);
    const restHeld: Streak = { days: 4, best: 6, last: today - 2, rest: -1 };

    for (const [viewport, label] of [[DESKTOP, 'desktop'], [PHONE, 'phone']] as const) {
      const id = await guest(now, restHeld, now - 2 * DAY - 3_600_000);
      const page = await device(browser, viewport, id, null, errors, `second-${label}`);
      check(await welcomed(page), `${label}: a browser that never saw the player welcomes them back from the server's last visit`);
      check(((await page.textContent('#welcome-away')) ?? '') === 'It’s been 2 days', `${label}: it says how long, by the server's clock`);
      const row = (await page.textContent('#welcome-list [data-kind="streak"]')) ?? '';
      check(row.includes('Your 4-day streak is still on') && row.includes('rest day is holding it'), `${label}: it asks to keep the streak a rest day is holding (${row})`);
      check(((await page.textContent('#welcome-do')) ?? '') === 'See my quests', `${label}: and offers the quests first`);
      await keep(page, `welcome-second-device-${label}.png`);
      await page.click('#welcome-do');
      await page.locator('#progress .streak-card.rest').waitFor({ state: 'visible', timeout: 5_000 });
      check(true, `${label}: the card's button opens the quests with the streak on top`);
      await page.context().close();
    }

    const yesterdayElsewhere = await guest(now, null, now - DAY);
    const stale = await device(browser, DESKTOP, yesterdayElsewhere, now - 5 * DAY, errors, 'stale');
    check(!(await welcomed(stale)), 'a visit on another device yesterday means no welcome back here, though this browser last saw the player 5 days ago');
    await stale.context().close();
    const unknown = await guest(now, null, null);
    const fallback = await device(browser, DESKTOP, unknown, now - 5 * DAY, errors, 'fallback');
    check((await welcomed(fallback)) && ((await fallback.textContent('#welcome-away')) ?? '') === 'It’s been 5 days', 'with no visit on the server, this browser’s own last visit still welcomes them back');
    await fallback.context().close();

    for (const [viewport, label] of [[DESKTOP, 'desktop'], [PHONE, 'phone']] as const) {
      const id = await guest(now, { days: 5, best: 9, last: today - 1, rest: today - 4 }, now - 3_600_000);
      const page = await device(browser, viewport, id, now - 3_600_000, errors, `quests-${label}`);
      await openQuests(page);
      const card = (await page.textContent('#progress .streak-card')) ?? '';
      check(card.includes('5 days in a row') && card.includes('Best: 9 days') && card.includes('Finish a quest today to keep it.'), `${label}: the quests page shows the streak, the best and what to do today`);
      check(card.includes('Day 7: 250 sats and 50 XP') && card.includes('ready in 3 days'), `${label}: and the next reward and when the rest day is back`);
      await keep(page, `streak-quests-${label}.png`);
      await page.context().close();
    }

    for (const [viewport, label] of [[DESKTOP, 'desktop'], [PHONE, 'phone']] as const) {
      const id = await guest(now, { days: (FIRST?.days ?? 3) - 1, best: 2, last: today - 1, rest: -1 }, now - 3_600_000);
      const page = await device(browser, viewport, id, now - 3_600_000, errors, `reward-${label}`);
      const before = await loadProfile(store, id, now);
      check(await clearThresholdHall(page), `${label}: Threshold Hall cleared from what the screen shows`);
      const card = page.locator('#achievements .achievement.streak');
      const shown = await card.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false);
      const words = shown ? ((await card.textContent()) ?? '') : '';
      check(words === `Streak reward!${String(FIRST?.days)}-day streak: +${String(FIRST?.sats)} sats, +${String(FIRST?.xp)} XP`, `${label}: finishing a quest on day ${String(FIRST?.days)} acts out the streak reward (${words})`);
      await keep(page, `streak-reward-${label}.png`);
      const after = await loadProfile(store, id, Date.now());
      check(after.progress.streak?.days === FIRST?.days && after.progress.streak?.last === today, `${label}: the server counted today, once`);
      check(after.progress.xp - before.progress.xp >= (FIRST?.xp ?? 0), `${label}: and paid the streak XP with the level's`);
      await page.click('#academy-close');
      await openQuests(page);
      check(((await page.textContent('#progress .streak-card')) ?? '').includes('Kept for today.'), `${label}: the quests page shows the streak kept for today`);
      await page.context().close();
    }
    checkNoErrors(errors);
  } finally {
    await rig?.close();
    await game.server.gracefullyShutdown(false).catch(() => undefined);
  }
  finish('returning');
}

await main();
