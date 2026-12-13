import type { ColyseusTestServer } from '@colyseus/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BUILDING_DOORS, CITY_MESSAGES, CITY_ROOM, CityState, DEED_TUNING, DOOR_TUNING, DeedLineSchema, VAULT_DOOR, barberSeats, layoutFor, shopIn, toWorld, type DeedLine, type SpotKind } from '@byzantine-council/shared/city';
import type { CityRoom } from '../src/city/CityRoom.js';
import { sdk, startServer, waitFor } from './helpers.js';

const PORT = 3927;
let colyseus: ColyseusTestServer;

beforeAll(async () => {
  ({ colyseus } = await startServer(PORT, { maxSeatsPerIp: 64 }));
});
afterEach(async () => {
  await colyseus.cleanup();
});
afterAll(async () => {
  await colyseus.shutdown();
});

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const shopSelling = (shop: string) => BUILDING_DOORS.filter((d) => shopIn(d.room, d.building.seed) === shop)[0];
const [home] = BUILDING_DOORS.filter((d) => d.room === 'flat');
const [chapel] = BUILDING_DOORS.filter((d) => d.room === 'chapel');
const cafe = shopSelling('cafe');
const barber = shopSelling('barber');

async function arrive(name: string) {
  const client = await sdk(PORT).joinOrCreate<CityState>(CITY_ROOM, { nickname: name }, CityState);
  await waitFor(() => client.state.players.has(client.sessionId), 'joined');
  const room = colyseus.getRoomById<CityRoom>(client.roomId);
  room.toughsOff();
  const me = room.state.players.get(client.sessionId);
  if (me === undefined) throw new Error('me');
  const heard: DeedLine[] = [];
  client.onMessage(CITY_MESSAGES.DEED, (m: unknown) => heard.push(DeedLineSchema.parse(m)));
  const goIn = async (door: (typeof BUILDING_DOORS)[number] | undefined): Promise<void> => {
    if (door === undefined) throw new Error('no such door');
    me.x = door.at.x;
    me.y = door.at.y;
    client.send('enter');
    await waitFor(() => me.inside === door.building.seed, `${name} is inside`);
  };
  const standAt = (door: (typeof BUILDING_DOORS)[number] | undefined, kind: SpotKind): void => {
    const spot = door === undefined ? undefined : layoutFor(door.room, door.building.seed).spots.find((s) => s.kind === kind);
    if (spot === undefined) throw new Error(`no ${kind}`);
    const at = toWorld({ x: spot.c + 0.5, y: spot.r + 0.5 });
    me.x = at.x;
    me.y = at.y;
  };
  return { client, room, me, heard, goIn, standAt };
}

describe('deeds seen by others', () => {
  it('shows a purchase to everyone in the shop but the buyer, and to nobody outside', async () => {
    const buyer = await arrive('Ana');
    const beside = await arrive('Bo');
    const outside = await arrive('Cy');
    await buyer.goIn(cafe);
    await beside.goIn(cafe);
    outside.me.x = cafe?.at.x ?? 0;
    outside.me.y = cafe?.at.y ?? 0;
    buyer.standAt(cafe, 'counter');
    await waitFor(() => beside.client.state.players.has(buyer.client.sessionId), 'Bo sees Ana');
    const what = { deed: 'buy', item: 'food:coffee' } as const;
    buyer.client.send('deed', what);
    await waitFor(() => beside.heard.length === 1, 'Bo is shown it');
    expect(beside.heard[0]).toEqual({ from: buyer.client.sessionId, what });
    await sleep(150);
    expect(buyer.heard).toEqual([]);
    expect(outside.heard).toEqual([]);
  });

  it('shows nothing away from the spot, for another shop’s wares, too soon after the last, or sent wrong', async () => {
    const a = await arrive('Ana');
    const b = await arrive('Bo');
    await a.goIn(cafe);
    await b.goIn(cafe);
    await waitFor(() => b.client.state.players.has(a.client.sessionId), 'Bo sees Ana');
    a.client.send('deed', { deed: 'buy', item: 'food:coffee' });
    await sleep(120);
    a.standAt(cafe, 'counter');
    a.client.send('deed', { deed: 'buy', item: 'hat:straw' });
    a.client.send('deed', { deed: 'nap' });
    a.client.send('deed', { deed: 'done' });
    await sleep(200);
    expect(b.heard).toEqual([]);
    a.client.send('deed', { deed: 'buy', item: 'food:coffee' });
    a.client.send('deed', { deed: 'buy', item: 'food:coffee' });
    await waitFor(() => b.heard.length > 0, 'the first is shown');
    await sleep(200);
    expect(b.heard).toHaveLength(1);
    await sleep(DEED_TUNING.gapMs);
    a.client.send('deed', { deed: 'buy', item: 'food:coffee' });
    await waitFor(() => b.heard.length === 2, 'another, after a gap');
    await sleep(DEED_TUNING.gapMs);
    a.client.send('deed', { deed: 'buy', item: 'food:moon' });
    await sleep(200);
    expect(b.heard).toHaveLength(2);
  });

  it('tells the room once that a deed is done', async () => {
    const a = await arrive('Ana');
    const b = await arrive('Bo');
    await a.goIn(chapel);
    await b.goIn(chapel);
    a.standAt(chapel, 'candles');
    await waitFor(() => b.client.state.players.has(a.client.sessionId), 'Bo sees Ana');
    a.client.send('deed', { deed: 'candle' });
    for (let i = 0; i < 5; i++) a.client.send('deed', { deed: 'done' });
    await waitFor(() => b.heard.length >= 2, 'the candle and its end');
    await sleep(200);
    expect(b.heard.map((l) => l.what.deed)).toEqual(['candle', 'done']);
  });

  it('keeps what is done in a private flat from anyone else in theirs', async () => {
    const a = await arrive('Ana');
    const b = await arrive('Bo');
    await a.goIn(home);
    await b.goIn(home);
    a.standAt(home, 'bed');
    b.standAt(home, 'bed');
    await waitFor(() => !b.client.state.players.has(a.client.sessionId), 'Bo has the flat alone');
    a.client.send('deed', { deed: 'nap' });
    await sleep(250);
    expect(b.heard).toEqual([]);
  });

  it('shows a haircut in the barber’s chair right after it is paid for', async () => {
    const a = await arrive('Ana');
    const b = await arrive('Bo');
    await a.goIn(barber);
    await b.goIn(barber);
    a.standAt(barber, 'counter');
    await waitFor(() => b.client.state.players.has(a.client.sessionId), 'Bo sees Ana');
    a.client.send('deed', { deed: 'buy', item: 'hair:curls' });
    await waitFor(() => b.heard.length === 1, 'paid');
    await sleep(DEED_TUNING.gapMs + 50);
    const [seat] = barber === undefined ? [] : barberSeats(layoutFor(barber.room, barber.building.seed));
    if (seat === undefined) throw new Error('no chair');
    const at = toWorld(seat.stand);
    a.me.x = at.x;
    a.me.y = at.y;
    a.client.send('deed', { deed: 'haircut', item: 'hair:curls' });
    await waitFor(() => b.heard.length === 2, 'in the chair');
    expect(b.heard[1]?.what).toEqual({ deed: 'haircut', item: 'hair:curls' });
  });

  it('shows a pocket emptied at the Mint Hall’s door to those on the street, but not by someone knocked down', async () => {
    const a = await arrive('Ana');
    const b = await arrive('Bo');
    a.me.x = VAULT_DOOR.x;
    a.me.y = VAULT_DOOR.y;
    b.me.x = VAULT_DOOR.x + 2;
    b.me.y = VAULT_DOOR.y + 1;
    await waitFor(() => b.client.state.players.has(a.client.sessionId), 'Bo sees Ana');
    a.client.send('deed', { deed: 'vault' });
    await waitFor(() => b.heard.length === 1, 'shown on the street');
    await sleep(Math.max(DEED_TUNING.gapMs, DOOR_TUNING.gapMs) + 50);
    a.me.down = true;
    a.client.send('deed', { deed: 'vault' });
    await sleep(200);
    expect(b.heard).toHaveLength(1);
  });
});
