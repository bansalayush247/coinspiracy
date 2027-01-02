// Port Concord end to end: production build, real server, headless Brave. Two guests enter the open city,
// see each other at the seafront, walk, stream in new chunks of the map, lose sight of each other far apart,
// then meet on the rough streets of Low Tide for a fight that ends in a knockout, and the winner vaults the coins.
// Run: npx tsx --conditions=source e2e/city.ts
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { type Browser, type Page } from 'playwright-core';
import { createGameServer } from '../apps/server/src/app.js';
import type { CityRoom } from '../apps/server/src/city/CityRoom.js';
import { BUILDING_DOORS, CITY_MAP, DOOR_TUNING, HOMES_TUNING, LOCKED_DOORS, buildingName, friendOf, PUNCH_COOLDOWN_MS, ROUGH_STREETS, SALVAGE_SHOP, VAULT_GATE, districtAt, layoutFor, shopTradeOf, toWorld } from '@byzantine-council/shared/city';
import { canStand } from '@byzantine-council/shared/pathfinding';
import { MemoryProfileStore, type ProfileData } from '../apps/server/src/profile/store.js';
import { verifyCookie } from '../apps/server/src/profile/session.js';
import { HARDWARE_WALLET_ID, walletFromAmount } from '@byzantine-council/shared/economy';
import { matchMaker } from '@colyseus/core';
import { SHOTS, check, checkNoErrors, collectErrors, finish, openRig, type Rig } from './harness.js';

const GAME_PORT = 3956;
const WEB_PORT = 3957;
const WEB = `http://127.0.0.1:${String(WEB_PORT)}`;
const OUT = 'dist-city';
const EVIDENCE = fileURLToPath(new URL('../production/qa/evidence/city-art/', import.meta.url));
const INTERIOR_SHOTS = fileURLToPath(new URL('../production/qa/evidence/interiors/', import.meta.url));


type Pos = { x: number; y: number } | null;
const pos = (page: Page): Promise<Pos> => page.evaluate(() => (window as unknown as { __bcCityPos?: () => Pos }).__bcCityPos?.() ?? null);
const chunks = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __bcCityChunks?: () => number }).__bcCityChunks?.() ?? 0);
const acting = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __bcCityActing?: () => string[] }).__bcCityActing?.() ?? []);
const population = (page: Page): Promise<string> => page.textContent('#city-pop').then((t) => t ?? '');

// Picks notes that cover the price with none to spare: the smallest one that does alone, or else the biggest until they do.
async function pay(page: Page): Promise<void> {
  const price = Number(/(\d+)\s*sats/.exec(((await page.textContent('#shop-pay-title')) ?? '').replaceAll(',', ''))?.[1] ?? 0);
  const notes = (await page.locator('#shop-notes .shop-note').allTextContents()).map(Number);
  const alone = notes.map((n, i) => ({ n, i })).filter(({ n }) => n >= price).sort((a, b) => a.n - b.n)[0];
  const picked: number[] = alone === undefined ? [] : [alone.i];
  for (let i = 0, sum = 0; alone === undefined && sum < price && i < notes.length; i++) {
    picked.push(i);
    sum += notes[i] ?? 0;
  }
  for (const i of picked) await page.locator('#shop-notes .shop-note').nth(i).click();
}

async function enter(browser: Browser, name: string, viewport: { width: number; height: number }, errors: string[]): Promise<Page> {
  const page = await browser.newPage({ viewport, locale: 'en-US' });
  collectErrors(page, errors, name);
  await page.goto(`${WEB}/`);
  await page.locator('#open-city').waitFor({ state: 'visible', timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.locator('#nickname').fill(name);
  await page.click('#open-city');
  await page.locator('#city-hud').waitFor({ state: 'visible', timeout: 15_000 });
  return page;
}

async function main(): Promise<void> {
  const store = new MemoryProfileStore();
  const keys = { current: randomBytes(32), previous: null, secure: false };
  const game = createGameServer({ allowedOrigins: new Set([WEB]), ipPolicy: { trustedProxies: new Set() }, maxSeatsPerIp: 16, gracefullyShutdown: false, profiles: { store, keys } });
  let rig: Rig | undefined;
  try {
    await game.listen(GAME_PORT, '127.0.0.1');
    rig = await openRig({ outDir: OUT, webPort: WEB_PORT, serverUrl: `http://127.0.0.1:${String(GAME_PORT)}` });
    const { browser } = rig;
    const errors: string[] = [];
    const rook = await enter(browser, 'Rook', { width: 1280, height: 800 }, errors);
    const dani = await enter(browser, 'Dani', { width: 390, height: 844 }, errors);
    await rook.waitForFunction(() => (document.getElementById('city-pop')?.textContent ?? '').startsWith('2 in the city · 1 nearby'), undefined, { timeout: 10_000 });
    check(true, `both guardians arrive together (${await population(rook)})`);
    check(((await rook.textContent('#city-district')) ?? '') === 'Saltmarket', 'arrival is on the Saltmarket seafront');
    check((await chunks(rook)) >= 4, `map chunks streamed in around the camera (${String(await chunks(rook))})`);
    check(((await rook.textContent('#city-zone')) ?? '') === 'Safe streets' && (await rook.getAttribute('#city-punch', 'aria-disabled')) === 'true', 'the seafront is safe: no punching');
    await rook.keyboard.press('f');
    const told = await rook.waitForFunction(() => document.body.textContent.includes('Safe streets: no fighting here'), undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
    check(told, 'punching on safe streets says where brawls happen');
    await rook.screenshot({ path: `${SHOTS}city-arrive.png` });
    await dani.screenshot({ path: `${SHOTS}city-phone.png` });
    const looks = (page: Page): Promise<number | null> => page.evaluate(() => (window as unknown as { __bcCityLook?: () => number | null }).__bcCityLook?.() ?? null);
    const streetView = rook.locator('#city-cockpit');
    const inStreet = (on: boolean): Promise<boolean> => streetView.waitFor({ state: on ? 'visible' : 'hidden', timeout: 30_000 }).then(() => true).catch(() => false);
    check((await inStreet(true)) && (await rook.isHidden('#city-cabin')), 'on foot the city is seen from the street, over Rook’s shoulder');
    const north = await looks(rook);
    const stood = await pos(rook);
    await rook.keyboard.down('ArrowLeft');
    await rook.waitForTimeout(500);
    await rook.keyboard.up('ArrowLeft');
    await rook.waitForTimeout(600);
    const west = await looks(rook);
    const spun = await pos(rook);
    check(north !== null && west !== null && Math.sin(north - west) > 0.6, `left turns Rook and the whole city round (${((north ?? 0) - (west ?? 0)).toFixed(2)} radians)`);
    check(stood !== null && spun !== null && Math.hypot(stood.x - spun.x, stood.y - spun.y) < 0.05, 'and turns them on the spot');
    await rook.screenshot({ path: `${SHOTS}city-street.png` });
    await rook.mouse.move(400, 300);
    await rook.mouse.down();
    await rook.mouse.move(700, 300, { steps: 6 });
    await rook.waitForTimeout(200);
    await rook.mouse.up();
    const dragged = await looks(rook);
    check(west !== null && dragged !== null && Math.sin(dragged - west) > 0.4, 'dragging the view turns it too');
    await rook.keyboard.down('ArrowUp');
    await rook.waitForTimeout(900);
    await rook.keyboard.up('ArrowUp');
    const on = await pos(rook);
    const went = on === null || spun === null || dragged === null ? 0 : (on.x - spun.x) * Math.cos(dragged) + (on.y - spun.y) * Math.sin(dragged);
    check(went > 0.8, `up walks the way Rook looks (${went.toFixed(1)} tiles)`);
    await rook.keyboard.press('v');
    check((await inStreet(false)) && (await looks(rook)) === null, 'V shows the city from above');
    // Walk up the screen (up and left together) into the city for a few seconds.
    const before = await pos(rook);
    await rook.keyboard.down('ArrowUp');
    await rook.keyboard.down('ArrowLeft');
    await rook.waitForTimeout(3500);
    await rook.keyboard.up('ArrowLeft');
    await rook.keyboard.up('ArrowUp');
    await rook.waitForTimeout(500);
    const after = await pos(rook);
    const moved = before !== null && after !== null ? Math.hypot(after.x - before.x, after.y - before.y) : 0;
    check(moved > 4, `walking moves the guardian through the streets (${moved.toFixed(1)} tiles)`);
    await rook.screenshot({ path: `${SHOTS}city-walk.png` });
    await rook.click('#city-view');
    check(await inStreet(true), 'and its button goes back to the street');
    await rook.click('#city-emotes .emote-toggle');
    check(await rook.isVisible('#city-emotes .emote-tray'), 'the smiley button opens the six emotes');
    await rook.screenshot({ path: `${EVIDENCE}emote-picker.png` });
    await rook.click('#city-emotes .emote-pick >> nth=0');
    check(await rook.isHidden('#city-emotes .emote-tray'), 'picking an emote closes the picker');
    await rook.waitForTimeout(600);
    await rook.screenshot({ path: `${EVIDENCE}emote-action.png` });
    const harbourRoom = matchMaker.getLocalRoomById((await matchMaker.query({ name: 'city' }))[0]?.roomId ?? '') as CityRoom | undefined;
    const walker = [...(harbourRoom?.state.players.values() ?? [])].find((p) => p.name === 'Rook');
    type Snap = { ships: { kind: string; x: number; y: number; shown: boolean }[]; carsShown: number; carsMoving: number } | null;
    const traffic = (): Promise<Snap> => rook.evaluate(() => (window as unknown as { __bcTraffic?: () => Snap }).__bcTraffic?.() ?? null);
    const first = await traffic();
    check((first?.carsMoving ?? 0) > 10, `cars drive the roads (${String(first?.carsMoving ?? 0)} moving)`);
    const ferry = first?.ships.find((sh) => sh.kind === 'ferry');
    if (walker !== undefined && ferry !== undefined) {
      const x = Math.min(118, Math.max(46, Math.floor(ferry.x))) + 0.5;
      const shore = [102, 101, 100, 99, 98, 97, 96, 95, 94].map((y) => ({ x, y: y + 0.5 })).find((p) => canStand(CITY_MAP, p)) ?? { x: 61.5, y: 96.5 };
      walker.x = shore.x;
      walker.y = shore.y;
      await rook.waitForTimeout(2500);
      const later = (await traffic())?.ships.find((sh) => sh.kind === 'ferry');
      check(later !== undefined && later.shown && Math.hypot(later.x - ferry.x, later.y - ferry.y) > 1, 'the ferry sails past the seafront');
      await rook.screenshot({ path: `${SHOTS}city-harbour.png` });
      walker.x = 61.5;
      walker.y = 96.5;
      await rook.waitForTimeout(1500);
    }
    const daniBody = [...(harbourRoom?.state.players.values() ?? [])].find((p) => p.name === 'Dani');
    if (walker !== undefined && daniBody !== undefined) {
      await mkdir(INTERIOR_SHOTS, { recursive: true });
      const indoors = (page: Page, want: boolean): Promise<boolean> =>
        page.waitForFunction((w) => ((window as unknown as { __bcCityPos?: () => { x: number } | null }).__bcCityPos?.()?.x ?? 0) > 4000 === w, want, { timeout: 6000 }).then(() => true).catch(() => false);
      const shops = BUILDING_DOORS.filter((d) => d.room === 'shop');
      const flats = BUILDING_DOORS.filter((d) => d.room === 'flat');
      const visits = [
        ['shop', 'shop', shops[0]],
        ['shop', 'shop-cafe', shops.find((d) => shopTradeOf(d.building.seed) === 'cafe')],
        ['shop', 'shop-barber', shops.find((d) => shopTradeOf(d.building.seed) === 'barber')],
        ['shop', 'gullmoor-salvage', shops.find((d) => d.building.seed === SALVAGE_SHOP.seed)],
        ['electronics', 'electronics', BUILDING_DOORS.find((d) => d.room === 'electronics')],
        ['mintHall', 'mint-hall', BUILDING_DOORS.find((d) => d.room === 'mintHall')],
        ['exchange', 'exchange', BUILDING_DOORS.find((d) => d.room === 'exchange')],
        ['hospital', 'hospital', BUILDING_DOORS.find((d) => d.room === 'hospital')],
        ['flat', 'flat', flats[0]],
        ['friendHome', 'friend-teo', BUILDING_DOORS.find((d) => friendOf(d.building.seed) === 'teo')],
        ['friendHome', 'friend-ivy', BUILDING_DOORS.find((d) => friendOf(d.building.seed) === 'ivy')],
        ['cityHall', 'city-hall', BUILDING_DOORS.find((d) => d.room === 'cityHall')],
        ['chapel', 'chapel', BUILDING_DOORS.find((d) => d.room === 'chapel')],
        ['arcade', 'arcade', BUILDING_DOORS.find((d) => d.room === 'arcade')],
        ['fishMarket', 'fish-hall', BUILDING_DOORS.find((d) => d.room === 'fishMarket')],
        ['office', 'office', BUILDING_DOORS.find((d) => d.room === 'office')],
        ['temple', 'temple', BUILDING_DOORS.find((d) => d.room === 'temple')],
        ['mandir', 'mandir', BUILDING_DOORS.find((d) => d.room === 'mandir' && d.building.district === 'signet')],
        ['mandir', 'mandir-shore', BUILDING_DOORS.find((d) => d.room === 'mandir' && d.building.district === 'shallows')],
      ] as const;
      const rookCookie = (await rook.context().cookies()).find((c) => c.name === 'bc_guest');
      const rookId = rookCookie === undefined ? null : (verifyCookie(keys, rookCookie.value, Date.now())?.id ?? null);
      const seed = async (fn: (d: ProfileData) => ProfileData): Promise<void> => {
        if (rookId !== null) await store.change(rookId, null, Date.now(), (d) => ({ data: fn(d), result: null }));
      };
      const notes = (amount: number): number[] => {
        const w = walletFromAmount(amount);
        return w.ok ? [...w.value] : [];
      };
      check(rookId !== null, 'Rook has a guest profile to keep savings on');
      await seed((d) => ({ ...d, wallet: notes(4_900), savings: { cold: 0, held: 300 } }));
      for (const [kind, name, door] of visits) {
        if (door === undefined) continue;
        walker.x = door.at.x;
        walker.y = door.at.y;
        if (name === 'mint-hall') walker.pocket = 25;
        await rook.waitForTimeout(900);
        const offered = await rook.isVisible('#city-door');
        if (name === 'mint-hall') check(!(await rook.isVisible('#city-deposit')), 'the Mint Hall’s entrance only offers the way in, even with coins in the pocket');
        const doorLabel = (await rook.textContent('#city-door')) ?? '';
        if (name === 'shop' || name === 'fish-hall' || name === 'electronics') await rook.screenshot({ path: `${INTERIOR_SHOTS}${name === 'shop' ? 'door-sign' : `${name}-door`}.png` });
        await rook.keyboard.press('e');
        check(offered && (await indoors(rook, true)), `the ${kind} door offers a way in and takes Rook inside`);
        const friend = friendOf(door.building.seed);
        if (friend === null) check(doorLabel.includes(buildingName(door.building.seed)), `the ${kind} door names the building (${doorLabel})`);
        else check(doorLabel.includes(HOMES_TUNING.friends[friend].name), `the ${friend} home door names the friend (${doorLabel})`);
        await rook.waitForTimeout(400);
        check(((await rook.textContent('#city-district')) ?? '') === buildingName(door.building.seed), `inside, the HUD names ${buildingName(door.building.seed)}`);
        if (name === 'shop') {
          daniBody.x = door.at.x;
          daniBody.y = door.at.y;
          await dani.waitForTimeout(900);
          await dani.keyboard.press('e');
          check(await indoors(dani, true), 'Dani follows Rook into the shop');
          await rook.waitForTimeout(800);
          check(await rook.evaluate(() => document.querySelector('#city-pop')?.textContent.includes('1 nearby') === true), 'Rook sees Dani inside the shop');
          await dani.screenshot({ path: `${INTERIOR_SHOTS}shop-phone.png` });
        }
        await rook.waitForTimeout(700);
        await rook.screenshot({ path: `${INTERIOR_SHOTS}${name}.png` });
        const layout = layoutFor(kind, walker.inside);
        const counter = layout.spots.find((sp) => sp.kind === 'counter');
        // What was done is only told once it has been acted out, which takes a few seconds.
        const toasted = (text: string): Promise<boolean> =>
          rook.waitForFunction((w) => [...document.querySelectorAll('#toasts .toast')].some((n) => n.textContent.toLowerCase().includes(w.toLowerCase())), text, { timeout: 9000 }).then(() => true).catch(() => false);
        const reads = (id: string, text: string): Promise<boolean> =>
          rook.waitForFunction(([node, want]) => (document.getElementById(node ?? '')?.textContent ?? '').includes(want ?? ''), [id, text], { timeout: 4000 }).then(() => true).catch(() => false);
        const acts = (page: Page, who: string, going: boolean): Promise<boolean> =>
          page.waitForFunction(([name, want]) => ((window as unknown as { __bcCityActing?: () => string[] }).__bcCityActing?.() ?? []).includes(name) === want, [who, going] as const, { timeout: 12_000 }).then(() => true).catch(() => false);
        if (name === 'shop' && counter !== undefined) {
          const at = toWorld({ x: counter.c + 0.5, y: counter.r + 0.5 });
          walker.x = at.x;
          walker.y = at.y;
          await rook.waitForTimeout(900);
          const browse = await rook.isVisible('#city-shop');
          await rook.keyboard.press('e');
          const open = await rook.waitForSelector('#shop:not([hidden])', { timeout: 5000 }).then(() => true).catch(() => false);
          check(browse && open, 'the shop counter offers its wares and opens the shop');
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}shop-counter.png` });
          const tries = await rook.$$('#shop .shop-try');
          if (tries.length > 1) {
            const plain = await rook.innerHTML('#shop .shop-preview');
            await tries[1]?.click();
            await rook.waitForTimeout(300);
            const tried = await rook.innerHTML('#shop .shop-preview');
            check((await rook.$$('#shop .shop-item.trying')).length === 1 && tried !== plain, 'trying something on shows it on the guardian at once');
            await rook.screenshot({ path: `${INTERIOR_SHOTS}shop-tryon.png` });
          }
          await rook.keyboard.press('Escape');
          check(await rook.waitForSelector('#shop', { state: 'hidden', timeout: 3000 }).then(() => true).catch(() => false), 'Escape closes the shop');
          await rook.waitForTimeout(300);
          await rook.keyboard.press('e');
          await rook.waitForSelector('#shop:not([hidden])', { timeout: 5000 }).catch(() => undefined);
          const ware = rook.locator('#shop .shop-item', { has: rook.locator('.shop-buy:not([disabled])') }).first();
          const wareName = ((await ware.locator('.name').textContent()) ?? '').trim();
          await ware.locator('.shop-buy').click();
          await pay(rook);
          const purse = (await rook.textContent('#city-esats')) ?? '';
          await rook.click('#shop-pay-go');
          const shut = await rook.waitForSelector('#shop', { state: 'hidden', timeout: 5000 }).then(() => true).catch(() => false);
          check(shut && (await acts(rook, 'Rook', true)), `paying closes the shop and the ${wareName} is handed over at the counter`);
          check(await acts(dani, 'Rook', true), 'Dani sees Rook being served');
          await rook.waitForTimeout(700);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}shop-buying.png` });
          await dani.screenshot({ path: `${INTERIOR_SHOTS}shop-buying-phone.png` });
          check(await toasted(wareName.toLowerCase()), `the news comes once Rook has the ${wareName}`);
          check((await acts(rook, 'Rook', false)) && (await acts(dani, 'Rook', false)), 'it ends on both screens');
          check(((await rook.textContent('#city-esats')) ?? '') !== purse, 'and the eSats on the HUD have gone down');
          // The Mint's counter is tried later with a nearly full wallet.
          await seed((d) => ({ ...d, wallet: notes(4_900) }));
        }
        const standOn = async (kindOf: string): Promise<string> => {
          await acts(rook, 'Rook', false);
          const spot = layout.spots.find((sp) => sp.kind === kindOf);
          if (spot === undefined) return '';
          const at = toWorld({ x: spot.c + 0.5, y: spot.r + 0.5 });
          walker.x = at.x;
          walker.y = at.y;
          await rook.waitForTimeout(900);
          return (await rook.isVisible('#city-shop')) ? ((await rook.textContent('#city-shop')) ?? '') : '';
        };
        const finishNow = async (): Promise<void> => {
          await rook.waitForSelector('#deed-bar:not([hidden])', { timeout: 4000 }).catch(() => undefined);
          await rook.waitForTimeout(400);
          await rook.click('#deed-skip', { timeout: 2000 }).catch(() => undefined);
          check(await acts(rook, 'Rook', false), 'the bar’s button finishes it at once');
        };
        const panel = async (id: string, label: string, shot: string): Promise<void> => {
          await rook.keyboard.press('e');
          const open = await rook.waitForSelector(`#${id}:not([hidden])`, { timeout: 5000 }).then(() => true).catch(() => false);
          check(open, `${label} opens from its spot`);
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}${shot}.png` });
          await rook.keyboard.press('Escape');
          check(await rook.waitForSelector(`#${id}`, { state: 'hidden', timeout: 3000 }).then(() => true).catch(() => false), `Escape closes ${label}`);
          await rook.waitForTimeout(300);
        };
        const board = async (label: string, shot: string): Promise<void> => {
          await rook.keyboard.press('e');
          const options = await rook.waitForSelector('#pick .pick-option', { timeout: 5000 }).then(() => rook.$$('#pick .pick-option')).catch(() => []);
          check(options.length >= 4, `${label} pins up notices beside today’s quests (${String(options.length - 1)} notices)`);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}${shot}.png` });
          await options[1]?.click();
          check(((await rook.textContent('#pick-page')) ?? '').length > 40, `a notice on ${label} opens to read`);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}${shot}-notice.png` });
          await rook.click('#pick-shelf');
          await rook.click('#pick .pick-option');
          const quests = await rook.waitForSelector('#progress:not([hidden])', { timeout: 5000 }).then(() => true).catch(() => false);
          check(quests, `today’s quests open from ${label}`);
          await rook.keyboard.press('Escape');
          check(await rook.waitForSelector('#progress', { state: 'hidden', timeout: 3000 }).then(() => true).catch(() => false), `Escape closes the quests from ${label}`);
          await rook.waitForTimeout(300);
        };
        if (friend !== null) {
          check((await standOn('friend')).startsWith('Chat'), `${HOMES_TUNING.friends[friend].name} is home and offers a chat`);
          await rook.keyboard.press('e');
          const said = await rook.waitForSelector('#pick:not([hidden])', { timeout: 5000 }).then(() => rook.textContent('#pick')).catch(() => '');
          check((said ?? '').includes(HOMES_TUNING.friends[friend].name) && (said ?? '').length > 30, `${HOMES_TUNING.friends[friend].name} says something`);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}${name}-chat.png` });
          await rook.click('#pick .pick-option');
          await rook.waitForTimeout(300);
          check(((await rook.textContent('#pick')) ?? '') !== said, 'keep chatting brings a new line');
          await rook.keyboard.press('Escape');
          await rook.waitForTimeout(300);
        }
        if (name === 'flat') {
          check((await standOn('keys')).startsWith('Hardware wallet'), 'home has a desk for the hardware wallet');
          await rook.keyboard.press('e');
          const desk = await rook.waitForSelector('#pick:not([hidden])', { timeout: 5000 }).then(() => rook.textContent('#pick')).catch(() => '');
          check((desk ?? '').includes('Save 500'), `the desk offers to save eSats onto the hardware wallet (${(desk ?? '').slice(0, 80)})`);
          await rook.click('#pick .pick-option');
          check(await toasted('500 sats are on your hardware wallet'), 'saving moves sats onto the hardware wallet');
          check(await reads('city-saved', 'Hardware wallet 500'), 'the HUD shows the sats on the hardware wallet');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}home-key-desk.png` });
          await rook.keyboard.press('Escape');
          await rook.waitForTimeout(300);
          check((await standOn('bed')).startsWith('Rest'), 'the bed offers a rest');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-bed.png` });
          await rook.keyboard.press('e');
          check(await rook.waitForSelector('#deed-bar:not([hidden])', { timeout: 4000 }).then(() => true).catch(() => false), 'Rook gets into bed, and the bar says so');
          await rook.waitForTimeout(1_800);
          check((await acting(rook)).includes('Rook'), 'and sleeps for a while');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-asleep.png` });
          check(await toasted('wide awake'), 'resting at full health says so');
          check(await acts(rook, 'Rook', false), 'Rook gets up again');
          check((await standOn('wardrobe')).startsWith('Wardrobe'), 'the wardrobe offers a change of clothes');
          await panel('wardrobe', 'the wardrobe', 'flat-wardrobe');
          check((await standOn('tv')).startsWith('Watch'), 'the TV offers channels to watch');
          await rook.keyboard.press('e');
          check(await rook.waitForSelector('#pick .pick-option', { timeout: 4000 }).then(() => true).catch(() => false), 'the TV lists YouTube channels to watch');
          await rook.click('#pick .pick-option');
          const tvSrc = await rook.getAttribute('#pick-tv-frame', 'src');
          check(tvSrc !== null && tvSrc.includes('youtube-nocookie.com/embed/'), 'picking a channel plays a YouTube video on the TV');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-tv.png` });
          await rook.keyboard.press('Escape');
          await rook.waitForSelector('#pick', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
          check((await standOn('books')).startsWith('Browse'), 'the bookcase offers its books');
          await rook.keyboard.press('e');
          check(await rook.waitForSelector('#pick .pick-option', { timeout: 5000 }).then(() => true).catch(() => false), 'the bookshelf lists books to pick from');
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-bookshelf.png` });
          await rook.click('#pick .pick-option');
          const firstPage = (await rook.textContent('#pick-page')) ?? '';
          await rook.click('#pick-next');
          const secondPage = (await rook.textContent('#pick-page')) ?? '';
          check(firstPage.length > 40 && secondPage.length > 40 && firstPage !== secondPage, 'a book opens and its pages turn');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-book.png` });
          await rook.keyboard.press('Escape');
          check(await rook.waitForSelector('#pick', { state: 'hidden', timeout: 3000 }).then(() => true).catch(() => false), 'Escape puts the book back');
          check((await standOn('kitchen')).startsWith('Cook'), 'the kitchen offers to cook');
          await rook.keyboard.press('e');
          await rook.waitForSelector('#pick .pick-option', { timeout: 5000 }).catch(() => undefined);
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-kitchen.png` });
          await rook.click('#pick .pick-option');
          check(await reads('deed-step', 'Boil fresh water'), 'picking a dish starts Rook cooking at the stove');
          await rook.waitForTimeout(900);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}flat-cooking.png` });
          await finishNow();
          check(await toasted('You make a cup of tea'), 'cooking makes the dish picked, even hurried');
          const before = { x: walker.x, y: walker.y };
          await rook.keyboard.down('ArrowLeft');
          await rook.waitForTimeout(500);
          await rook.keyboard.up('ArrowLeft');
          await rook.waitForTimeout(300);
          check(Math.hypot(walker.x - before.x, walker.y - before.y) > 0.1, 'Rook can walk again after closing the panels');
        }
        if (name === 'mint-hall') {
          check((await standOn('board')).startsWith('Notice'), 'the notice board offers today’s quests');
          await board('the Mint Hall board', 'mint-board');
          check((await standOn('counter')).startsWith('Vault and savings') && !(await rook.isVisible('#city-deposit')), 'the Mint Hall counter has one prompt for pockets and savings');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}mint-counter.png` });
          await rook.keyboard.press('e');
          const offer = await rook.waitForSelector('#pick .pick-option', { timeout: 5000 }).then(() => rook.textContent('#pick .pick-option')).catch(() => '');
          check((offer ?? '').includes('Vault my pocket · 25'), `its window offers to vault the pocket first (${offer ?? ''})`);
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}mint-pocket.png` });
          await rook.click('#pick .pick-option');
          check(await toasted('Vaulted 25 play sats'), 'and the pocket goes into the vault');
          await acts(rook, 'Rook', false);
          await seed((d) => ({ ...d, wallet: notes(4_900) }));
          await rook.waitForTimeout(500);
          await rook.keyboard.press('e');
          const held = await rook.waitForSelector('#pick:not([hidden])', { timeout: 5000 }).then(() => rook.textContent('#pick')).catch(() => '');
          check((held ?? '').includes('holding 300'), `the Mint says what it is holding (${(held ?? '').slice(0, 80)})`);
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}mint-savings.png` });
          await rook.click('#pick .pick-option');
          check(await toasted('The Mint paid 100 sats'), 'collecting takes only what fits under the eSats cap');
          check(await reads('city-esats', '5,000 / 5,000'), 'the HUD counts eSats up to its cap');
          check(await reads('city-saved', '200'), 'the HUD shows what the Mint still holds');
          await rook.keyboard.press('Escape');
          await rook.waitForTimeout(300);
          await seed((d) => ({ ...d, owned: [...d.owned, HARDWARE_WALLET_ID] }));
        }
        if (name === 'exchange') {
          check((await standOn('trade')).startsWith('Trade'), 'the exchange has trading terminals');
          await rook.keyboard.press('e');
          check(await rook.waitForSelector('#trade:not([hidden])', { timeout: 5000 }).then(() => true).catch(() => false), 'a terminal opens the exchange window');
          check(await rook.waitForFunction(() => /\d{4}/.test(document.querySelector('#trade-date')?.textContent ?? ''), undefined, { timeout: 5000 }).then(() => true).catch(() => false), 'the chart shows the real date it is replaying');
          check(((await rook.textContent('#trade-price')) ?? '').startsWith('$'), 'the exchange shows the price in dollars');
          check(((await rook.textContent('#trade-account')) ?? '').includes('100,000'), 'a new trader starts with 100,000 paper sats');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}exchange-chart.png` });
          await rook.click('#trade-long');
          check(await toasted('Position opened with paper sats'), 'a paper long opens');
          await rook.waitForTimeout(3_500);
          check(/Long .* Now [+-]/.test((await rook.textContent('#trade-position')) ?? ''), 'the open position shows how it is doing as the days go by');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}exchange-position.png` });
          await rook.click('#trade-exit');
          check(await toasted('Position closed'), 'closing the position pays it out');
          await rook.keyboard.press('Escape');
          check(await rook.waitForSelector('#trade', { state: 'hidden', timeout: 3000 }).then(() => true).catch(() => false), 'Escape closes the exchange window');
        }
        if (name === 'electronics') {
          check((await standOn('counter')).includes('Keystone Electronics'), 'the electronics store counter is named for the store');
          await rook.keyboard.press('e');
          const open = await rook.waitForSelector('#shop:not([hidden])', { timeout: 5000 }).then(() => true).catch(() => false);
          check(open && ((await rook.textContent('#shop-items')) ?? '').includes('Hardware wallet'), 'Keystone Electronics sells a hardware wallet');
          check(((await rook.textContent('#shop-items')) ?? '').includes('1,000') || ((await rook.textContent('#shop-items')) ?? '').includes('1000'), 'the hardware wallet costs 1,000 sats');
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}electronics-counter.png` });
          await rook.keyboard.press('Escape');
          await rook.waitForSelector('#shop', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
        }
        if (name === 'hospital') {
          check((await standOn('reception')).startsWith('Get patched'), 'the hospital desk offers to patch you up');
          await rook.keyboard.press('e');
          await rook.waitForTimeout(1_200);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}hospital-patched.png` });
          await finishNow();
          check(await toasted('you are fine'), 'the desk says a healthy guardian is fine');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}hospital-desk.png` });
        }
        if (name === 'city-hall' || name === 'office') {
          check((await standOn('board')).startsWith('Notice'), `the ${kind} notice board offers today’s quests`);
          await board(`the ${kind} notice board`, `${name}-board`);
          check((await standOn('books')).startsWith('Browse'), `the ${kind} has a shelf to read from`);
        }
        if (name === 'chapel') {
          check((await standOn('candles')).startsWith('Light'), 'the chapel offers a candle to light');
          await rook.keyboard.press('e');
          check(await reads('deed-step', 'Strike a match'), 'Rook strikes a match at the altar');
          await finishNow();
          check(await toasted('You light a candle'), 'lighting a candle says so');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}chapel-candles.png` });
        }
        if (name === 'mandir' || name === 'mandir-shore') {
          check((await standOn('diya')).startsWith('Light a diya'), `${buildingName(door.building.seed)} offers a diya to light`);
          await rook.keyboard.press('e');
          await finishNow();
          check(await toasted('You light a diya'), 'lighting a diya says so');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}${name}-diya.png` });
          await rook.waitForTimeout(DOOR_TUNING.restGapMs);
          check((await standOn('bell')).startsWith('Ring'), 'the mandir bell can be rung');
          await rook.keyboard.press('e');
          check(await toasted('The brass bell rings'), 'the mandir bell rings bright');
        }
        if (name === 'temple') {
          check((await standOn('bell')).startsWith('Ring'), 'the temple offers its bell to ring');
          await rook.keyboard.press('e');
          check(await toasted('The bell hums'), 'ringing the bell says so');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}temple-bell.png` });
          await rook.waitForTimeout(DOOR_TUNING.restGapMs);
          check((await standOn('cushion')).startsWith('Sit'), 'a temple cushion offers a seat');
          await rook.keyboard.press('e');
          await finishNow();
          check(await toasted('You sit and breathe'), 'sitting on a cushion says so');
          await rook.screenshot({ path: `${INTERIOR_SHOTS}temple-cushion.png` });
        }
        if (name === 'arcade') {
          check((await standOn('arcade')).startsWith('Play'), 'an arcade cabinet offers the drills');
          await panel('academy', 'the arcade cabinet', 'arcade-drills');
        }
        if (name === 'fish-hall') {
          check((await standOn('counter')).includes(buildingName(door.building.seed)), 'the fish hall counter is named for the hall');
          await rook.keyboard.press('e');
          const open = await rook.waitForSelector('#shop:not([hidden])', { timeout: 5000 }).then(() => true).catch(() => false);
          check(open && ((await rook.textContent('#shop-title')) ?? '') === buildingName(door.building.seed) && ((await rook.textContent('#shop-items')) ?? '').includes('Grilled fish'), 'the fish hall sells fish under its own name');
          await rook.waitForTimeout(400);
          await rook.screenshot({ path: `${INTERIOR_SHOTS}fish-hall-counter.png` });
          await rook.keyboard.press('Escape');
          await rook.waitForSelector('#shop', { state: 'hidden', timeout: 3000 }).catch(() => undefined);
        }
        await acts(rook, 'Rook', false);
        await rook.waitForTimeout(DOOR_TUNING.gapMs);
        const inner = toWorld({ x: Math.floor(layout.w / 2) + 0.5, y: layout.d - 1.6 });
        walker.x = inner.x;
        walker.y = inner.y;
        await rook.waitForTimeout(700);
        await rook.keyboard.press('e');
        check(await indoors(rook, false), `Rook leaves the ${kind} by its door`);
        if (name === 'shop') check(await inStreet(true), 'and is back in the street, seen over their shoulder');
        if (name === 'shop') {
          await dani.waitForTimeout(DOOR_TUNING.gapMs);
          const out = toWorld({ x: Math.floor(layout.w / 2) + 0.5, y: layout.d - 0.5 });
          daniBody.x = out.x;
          daniBody.y = out.y;
          check(await indoors(dani, false), 'Dani walks out through the doorway');
        }
      }
      const locked = LOCKED_DOORS[0];
      if (locked !== undefined) {
        walker.x = locked.at.x;
        walker.y = locked.at.y;
        await rook.waitForTimeout(900);
        check(((await rook.textContent('#city-door')) ?? '').includes('Private home'), 'any other house shows a private, locked door');
        await rook.keyboard.press('e');
        check(await rook.waitForFunction(() => [...document.querySelectorAll('#toasts .toast')].some((n) => n.textContent.includes('locked')), undefined, { timeout: 4000 }).then(() => true).catch(() => false), 'trying a locked house says it is somebody else’s home');
        check(!(await indoors(rook, true)), 'a locked house never lets Rook in');
        await rook.screenshot({ path: `${INTERIOR_SHOTS}locked-home.png` });
      }
      walker.x = 61.5;
      walker.y = 96.5;
      await rook.waitForTimeout(1000);
    }
    const parked = harbourRoom?.carList()[0];
    if (walker !== undefined && parked !== undefined) {
      const beside = [Math.PI / 2, -Math.PI / 2].map((a) => ({ x: parked.x + Math.cos(parked.heading + a), y: parked.y + Math.sin(parked.heading + a) })).find((p) => canStand(CITY_MAP, p)) ?? { x: parked.x, y: parked.y + 1 };
      walker.x = beside.x;
      walker.y = beside.y;
      await rook.locator('#city-ride').waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
      check(await rook.isVisible('#city-ride'), 'a "Get in" button appears beside a parked car');
      await rook.keyboard.press('e');
      await rook.waitForFunction(() => document.getElementById('city-ride')?.textContent.startsWith('Get out') === true, undefined, { timeout: 5_000 }).catch(() => undefined);
      check(walker.car === parked.id, 'pressing E gets into the car');
      const seat = rook.locator('#city-cabin');
      const opens = (): Promise<boolean> => seat.waitFor({ state: 'visible', timeout: 30_000 }).then(() => true).catch(() => false);
      check(await opens(), 'the view from the driver’s seat opens over the city');
      const sharp = await rook.evaluate(() => ['city-driver-canvas', 'city-cabin-canvas'].map((id) => (document.getElementById(id) as HTMLCanvasElement).width / window.innerWidth));
      check(sharp.every((k) => k >= 0.75), `it is drawn at the screen’s own sharpness (${sharp.map((k) => k.toFixed(2)).join(' and ')} pixels to each)`);
      await rook.keyboard.press('v');
      check(await seat.waitFor({ state: 'hidden', timeout: 5_000 }).then(() => true).catch(() => false), 'V looks down on the city again');
      await rook.keyboard.press('v');
      check(await opens(), 'and V goes back to the driver’s seat');
      // How far the driver's head is turned, and the wheel as it is painted, whichever way they look.
      const turned = (): Promise<number> => rook.evaluate(() => Number(/rotateY\((-?[\d.e-]+)rad\)/.exec(document.getElementById('city-cabin')?.style.transform ?? '')?.[1] ?? 0));
      // The share of the wheel that has plainly changed since the first look at it: a browser redraws the same picture
      // with slightly different edges. Counted in the page, as the picture is too big to send for.
      const moved = (): Promise<number> => rook.evaluate(() => {
        const canvas = document.getElementById('city-cabin-canvas') as HTMLCanvasElement;
        const k = canvas.width / canvas.offsetWidth;
        const [x, y, w, h] = [innerWidth * 0.54 - canvas.offsetLeft, innerHeight * 0.74 - canvas.offsetTop, innerWidth * 0.26, innerHeight * 0.24].map((v) => Math.round(v * k)) as [number, number, number, number];
        const now = canvas.getContext('2d')?.getImageData(x, y, w, h).data ?? new Uint8ClampedArray(1);
        const page = globalThis as unknown as { wheelAtRest?: Uint8ClampedArray };
        const still = (page.wheelAtRest ??= now);
        return now.filter((v, n) => Math.abs(v - (still[n] ?? 0)) > 40).length / now.length;
      });
      await moved();
      await rook.keyboard.down('ArrowLeft');
      await rook.waitForTimeout(700);
      const parkedMoved = await moved();
      check(walker.x === parked.x && parkedMoved < 0.002, `the wheel of a parked car stays still with left held (${(parkedMoved * 100).toFixed(2)}% changed)`);
      check((await turned()) < -0.8, 'and the driver looks out of the left window instead');
      await rook.screenshot({ path: `${SHOTS}city-look-left.png` });
      // macOS does not say that a key was let go while Command was down.
      await rook.keyboard.down('Meta');
      await rook.keyboard.up('Meta');
      await rook.waitForTimeout(1500);
      check((await turned()) === 0, 'letting go faces forward again, even for a key macOS never reports');
      await rook.keyboard.up('ArrowLeft');
      await rook.keyboard.down('x');
      await rook.waitForTimeout(700);
      check((await turned()) > 0.8, 'X looks out of the right window');
      await rook.keyboard.up('x');
      await rook.waitForTimeout(1500);
      await rook.mouse.move(640, 300);
      await rook.mouse.down();
      await rook.mouse.move(400, 300, { steps: 5 });
      await rook.waitForTimeout(500);
      check((await turned()) < -0.3, 'dragging the view to the left looks that way');
      await rook.mouse.up();
      await rook.waitForTimeout(1500);
      check((await turned()) === 0, 'and it faces forward again when let go');
      const from = { x: walker.x, y: walker.y };
      await rook.keyboard.down('ArrowUp');
      await rook.waitForTimeout(1400);
      await rook.screenshot({ path: `${SHOTS}city-drive.png` });
      await rook.waitForTimeout(1000);
      await rook.keyboard.up('ArrowUp');
      const drove = Math.hypot(walker.x - from.x, walker.y - from.y);
      check(drove > 3, `holding the gas drives the car down the street (${drove.toFixed(1)} tiles)`);
      await rook.keyboard.down('ArrowDown');
      await rook.keyboard.down('ArrowLeft');
      const into = await rook.waitForFunction(() => Number(/rotateY\((-?[\d.e-]+)rad\)/.exec(document.getElementById('city-cabin')?.style.transform ?? '')?.[1] ?? 0) < -0.15, undefined, { timeout: 3_000 }).then(() => true).catch(() => false);
      const steered = await moved();
      check(into && steered > 0.02, `steering left on the move turns the wheel and the driver’s eyes that way (${(steered * 100).toFixed(1)}% changed)`);
      await rook.keyboard.up('ArrowLeft');
      await rook.keyboard.up('ArrowDown');
      await rook.waitForTimeout(1200);
      // The colour the dashboard is covered in, read off the cabin below the map.
      const cover = (): Promise<number[]> => rook.evaluate(() => {
        const canvas = document.getElementById('city-cabin-canvas') as HTMLCanvasElement;
        const k = canvas.width / canvas.offsetWidth;
        return [...(canvas.getContext('2d')?.getImageData(Math.round((innerWidth * 0.38 - canvas.offsetLeft) * k), Math.round((innerHeight * 0.985 - canvas.offsetTop) * k), 1, 1).data ?? [])];
      });
      const first = await cover();
      await rook.keyboard.press('e');
      await rook.waitForTimeout(400);
      check(walker.car === '', 'pressing E again gets out');
      check((await seat.isHidden()) && (await looks(rook)) !== null, 'and leaves the driver’s seat behind, for the street');
      const paint = (id: string): number | undefined => harbourRoom?.state.cars.get(id)?.color;
      const other = harbourRoom?.carList().find((car) => paint(car.id) !== paint(parked.id));
      const door = other === undefined ? undefined : [Math.PI / 2, -Math.PI / 2].map((a) => ({ x: other.x + Math.cos(other.heading + a), y: other.y + Math.sin(other.heading + a) })).find((p) => canStand(CITY_MAP, p));
      if (other !== undefined && door !== undefined) {
        walker.x = door.x;
        walker.y = door.y;
        await rook.locator('#city-ride').waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
        await rook.keyboard.press('e');
        check(await opens(), 'a car of another colour opens from the driver’s seat too');
        const second = await cover();
        check(first.some((v, i) => Math.abs(v - (second[i] ?? 0)) > 12), `and has a cabin of its own (${first.slice(0, 3).join(' ')} and ${second.slice(0, 3).join(' ')})`);
        await rook.keyboard.press('e');
        await rook.waitForTimeout(400);
      }
      walker.x = 61.5;
      walker.y = 96.5;
      await rook.waitForTimeout(1200);
    }
    // Send Dani across the city on the server: Rook's client must stop receiving her.
    const listing = await matchMaker.query({ name: 'city' });
    const roomId = listing[0]?.roomId ?? '';
    const room = matchMaker.getLocalRoomById(roomId) as CityRoom | undefined;
    const daniId = [...(room?.state.players.entries() ?? [])].find(([, p]) => p.name === 'Dani')?.[0];
    const far = daniId === undefined ? undefined : room?.state.players.get(daniId);
    if (far !== undefined) {
      far.x = 120.5;
      far.y = 20.5;
    }
    await rook.waitForFunction(() => (document.getElementById('city-pop')?.textContent ?? '').endsWith('0 nearby'), undefined, { timeout: 10_000 }).catch(() => undefined);
    check((await population(rook)).startsWith('2 in the city · 0 nearby'), `far guardians are not sent (${await population(rook)})`);
    await dani.waitForFunction(() => (document.getElementById('city-district')?.textContent ?? '') === 'The Heights', undefined, { timeout: 10_000 }).catch(() => undefined);
    check(((await dani.textContent('#city-district')) ?? '') === 'The Heights', 'the HUD names the district you are in');
    await dani.waitForTimeout(1500);
    await dani.screenshot({ path: `${SHOTS}city-heights.png` });
    const soloId = [...(room?.state.players.entries() ?? [])].find(([, p]) => p.name === 'Rook')?.[0];
    const solo = soloId === undefined ? undefined : room?.state.players.get(soloId);
    const tough = room?.toughs().find((t) => !t.bully);
    const toughBody = tough === undefined ? undefined : room?.state.players.get(tough.id);
    if (solo !== undefined && soloId !== undefined && toughBody !== undefined) {
      solo.x = toughBody.x;
      solo.y = toughBody.y + 0.6;
      room?.shieldOff(soloId);
      await rook.waitForTimeout(1200);
      for (let i = 0; i < 4; i++) {
        solo.x = toughBody.x;
        solo.y = toughBody.y + 0.6;
        await rook.keyboard.press('f');
        if (i === 2) await rook.screenshot({ path: `${SHOTS}city-tough.png` });
        await rook.waitForTimeout(PUNCH_COOLDOWN_MS + 80);
      }
    }
    const purse = await rook.waitForFunction(() => Number(document.getElementById('city-pocket')?.textContent ?? '0') > 0, undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
    check(purse && toughBody?.down === true, `alone on the rough streets, a street tough goes down and drops a purse (${(await rook.textContent('#city-pocket')) ?? ''})`);
    room?.toughsOff();
    if (solo !== undefined) solo.pocket = 0;
    // Both meet on a Low Tide street, where fights are allowed.
    const street = ROUGH_STREETS.find((p) => districtAt(p)?.id === 'lowtide' && ROUGH_STREETS.some((q) => q.x === p.x + 1 && q.y === p.y));
    const rookId = [...(room?.state.players.entries() ?? [])].find(([, p]) => p.name === 'Rook')?.[0];
    const me = rookId === undefined ? undefined : room?.state.players.get(rookId);
    if (street !== undefined && me !== undefined && far !== undefined && daniId !== undefined) {
      me.x = street.x;
      me.y = street.y;
      far.x = street.x + 0.7;
      far.y = street.y;
      far.pocket = 150;
      room?.shieldOff(daniId);
      const nearby = ROUGH_STREETS.find((q) => Math.hypot(q.x - street.x, q.y - street.y) > 1.4 && Math.hypot(q.x - street.x, q.y - street.y) < 2.6);
      if (nearby !== undefined) room?.dropCoins(nearby.x, nearby.y, 260);
    }
    await rook.waitForFunction(() => document.getElementById('city-zone')?.dataset['rough'] === 'true', undefined, { timeout: 10_000 }).catch(() => undefined);
    check((await rook.getAttribute('#city-punch', 'aria-disabled')) === 'false', `rough streets enable punching (${(await rook.textContent('#city-zone')) ?? ''})`);
    await rook.waitForTimeout(800);
    for (let i = 0; i < 4; i++) {
      await rook.keyboard.press('f');
      if (i === 1) await rook.screenshot({ path: `${SHOTS}city-fight.png` });
      await rook.waitForTimeout(PUNCH_COOLDOWN_MS + 80);
    }
    await dani.locator('#city-down').waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
    check(await dani.isVisible('#city-down'), 'four punches knock the other guardian out');
    await rook.waitForFunction(() => document.getElementById('city-pocket')?.textContent === '150', undefined, { timeout: 5_000 }).catch(() => undefined);
    check(((await rook.textContent('#city-pocket')) ?? '') === '150', `the winner scoops up the dropped pocket (${(await rook.textContent('#city-pocket')) ?? ''})`);
    await rook.screenshot({ path: `${SHOTS}city-knockout.png` });
    await dani.screenshot({ path: `${SHOTS}city-down-phone.png` });
    // Carry the winnings to the vault's gate on the side of the Mint Hall and put them in.
    if (me !== undefined) {
      me.x = VAULT_GATE.x;
      me.y = VAULT_GATE.y;
    }
    await rook.locator('#city-deposit').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
    check(await rook.isVisible('#city-deposit'), 'the vault button appears at the vault’s gate');
    check(!(await rook.isVisible('#city-door')) && !(await rook.isVisible('#city-ride')), 'and nothing else there answers to the same key');
    await rook.waitForTimeout(1200);
    await rook.screenshot({ path: `${SHOTS}city-vault.png` });
    await rook.keyboard.press('e');
    await rook.waitForFunction(() => document.getElementById('city-pocket')?.textContent === '0', undefined, { timeout: 5_000 }).catch(() => undefined);
    check(((await rook.textContent('#city-pocket')) ?? '') === '0', 'vaulting empties the pocket');
    const vaulted = await rook.waitForFunction(() => document.body.textContent.includes('Vaulted 150 play sats'), undefined, { timeout: 5_000 }).then(() => true).catch(() => false);
    check(vaulted, 'the vault confirms the deposit into the wallet');
    await rook.click('#city-leave');
    await rook.locator('#menu').waitFor({ state: 'visible', timeout: 10_000 });
    check(true, 'back to the menu from the city');
    checkNoErrors(errors);
  } finally {
    await rig?.close();
    await game.server.gracefullyShutdown(false).catch(() => undefined);
  }
  finish('city');
}

await main();
