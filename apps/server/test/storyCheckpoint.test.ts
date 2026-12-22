import type { ColyseusTestServer } from '@colyseus/testing';
import type WebSocket from 'ws';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  CITY_MAP,
  DANI_SPOT,
  DUMP_REWARD_SATS,
  DUMP_START,
  GATE_SPOT,
  HEAPS,
  MISSION_MESSAGES,
  MISSION_ROOM,
  MissionResultSchema,
  MissionState,
  STORY_ACTS,
  canDig,
  checkpointSteps,
  type ActId,
  type MissionResult,
} from '@byzantine-council/shared/city';
import { canStand } from '@byzantine-council/shared/pathfinding';
import { STORY_CHECKPOINT_MS, withCheckpoint, type StoryCheckpoint } from '@byzantine-council/shared/progression';
import type { MissionRoom } from '../src/city/MissionRoom.js';
import { MemoryProfileStore } from '../src/profile/store.js';
import { COOKIE_NAME, readCookie, verifyCookie, type SessionKeys } from '../src/profile/session.js';
import { ORIGIN, freshIp, sdk, sleep, startServer, waitFor } from './helpers.js';

const PORT = 3933;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const keys: SessionKeys = { current: Buffer.from('c'.repeat(32)), previous: null, secure: false };
let colyseus: ColyseusTestServer;

const store = new MemoryProfileStore();

beforeAll(async () => {
  ({ colyseus } = await startServer(PORT, { maxSeatsPerIp: 64, reconnectSeconds: 5, profiles: { store, keys } }));
});
afterEach(async () => {
  await colyseus.cleanup();
});
afterAll(async () => {
  await colyseus.shutdown();
});

async function guest(): Promise<string> {
  const res = await fetch(`${BASE}/api/session`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-real-ip': freshIp() }, body: '{}' });
  const value = /bc_guest=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? '';
  return `${COOKIE_NAME}=${value}`;
}

async function profile(cookie: string): Promise<{ balance: number; progress: { checkpoint?: unknown } }> {
  const res = await fetch(`${BASE}/api/profile`, { headers: { origin: ORIGIN, 'x-real-ip': freshIp(), cookie } });
  return (await res.json()) as { balance: number; progress: { checkpoint?: unknown } };
}

function idOf(cookie: string): string {
  const id = verifyCookie(keys, readCookie(cookie) ?? '', Date.now())?.id ?? null;
  if (id === null) throw new Error('no profile');
  return id;
}

async function saved(cookie: string): Promise<StoryCheckpoint | undefined> {
  const read: { checkpoint?: StoryCheckpoint } = {};
  await store.change(idOf(cookie), null, Date.now(), (data) => {
    if (data.progress.storyCheckpoint !== undefined) read.checkpoint = data.progress.storyCheckpoint;
    return null;
  });
  return read.checkpoint;
}

async function plant(cookie: string, checkpoint: StoryCheckpoint): Promise<void> {
  await store.change(idOf(cookie), null, Date.now(), (data) => ({ data: { ...data, progress: withCheckpoint(data.progress, checkpoint) }, result: null }));
}

async function savedWhen(cookie: string, test: (c: StoryCheckpoint | undefined) => boolean, label: string): Promise<StoryCheckpoint | undefined> {
  const end = Date.now() + 4000;
  for (;;) {
    const c = await saved(cookie);
    if (test(c)) return c;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await sleep(20);
  }
}

async function begin(cookie: string | null, act: ActId = 'dump', resume?: boolean) {
  const options = { nickname: 'Rook', act, ...(resume === undefined ? {} : { resume }) };
  const client = await sdk(PORT, cookie === null ? {} : { cookie }).create<MissionState>(MISSION_ROOM, options, MissionState);
  await waitFor(() => client.state.players.has(client.sessionId), 'joined');
  const room = colyseus.getRoomById<MissionRoom>(client.roomId);
  room.quietNight();
  const results: MissionResult[] = [];
  client.onMessage(MISSION_MESSAGES.RESULT, (m: unknown) => results.push(MissionResultSchema.parse(m)));
  client.onMessage(MISSION_MESSAGES.CAUGHT, () => undefined);
  client.onMessage(MISSION_MESSAGES.DUNCAN, () => undefined);
  return { client, room, results };
}

type MissionClient = Awaited<ReturnType<typeof begin>>['client'];

async function joinCrew(roomId: string, cookie: string, nickname: string): Promise<MissionClient> {
  const client = await sdk(PORT, { cookie }).joinById<MissionState>(roomId, { nickname }, MissionState);
  await waitFor(() => client.state.players.has(client.sessionId), 'joined the crew');
  client.onMessage(MISSION_MESSAGES.RESULT, () => undefined);
  return client;
}

async function say(client: MissionClient, node: string, choice?: string): Promise<void> {
  await waitFor(() => client.state.node === node, `scene ${node}`, 8000);
  if (choice !== undefined) {
    client.send('choose', { node, choice });
    return;
  }
  await sleep(350);
  client.send('advance', { node });
}

async function readThrough(clients: readonly MissionClient[], node: string): Promise<void> {
  for (const c of clients) await waitFor(() => c.state.node === node, `scene ${node}`, 8000);
  await sleep(350);
  for (const c of clients) c.send('advance', { node });
}

async function toTheDig(client: MissionClient, room: MissionRoom): Promise<void> {
  await say(client, 'pell', 'promise');
  await say(client, 'pellPromise');
  await say(client, 'pellEnd');
  await waitFor(() => client.state.step === 'toDani', 'off to Dani');
  room.teleport(DANI_SPOT.x, DANI_SPOT.y);
  await say(client, 'dani', 'straight');
  await say(client, 'daniStraight');
  await say(client, 'reveal', 'calm');
  await say(client, 'daniCalm');
  await say(client, 'hook');
  await waitFor(() => client.state.step === 'toTip', 'off to the tip');
  room.teleport(GATE_SPOT.x, GATE_SPOT.y);
  await say(client, 'mags', 'pay');
  await say(client, 'magsPay');
  await say(client, 'magsWinter');
  await say(client, 'magsRules');
  await waitFor(() => client.state.step === 'dig', 'digging');
}

const digSpot = (heap: number) => {
  const h = HEAPS[heap];
  if (h === undefined) throw new Error('heap');
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const p = { x: h.tile[0] + dc + 0.5, y: h.tile[1] + dr + 0.5 };
    if (canStand(CITY_MAP, p) && canDig(p, h)) return p;
  }
  throw new Error('no spot');
};

async function dig(client: MissionClient, room: MissionRoom, heap: number): Promise<void> {
  const spot = digSpot(heap);
  room.teleport(spot.x, spot.y);
  await sleep(60);
  client.send('work', { spot: heap });
  await waitFor(() => client.state.spots[heap]?.done === true, `dug ${String(heap)}`);
}

async function finish(client: MissionClient, room: MissionRoom): Promise<void> {
  await dig(client, room, room.secretSpot);
  await waitFor(() => client.state.step === 'found', 'found it');
  await say(client, 'crushed', 'keep');
  await say(client, 'crushedKeep');
  await say(client, 'slip');
  await say(client, 'ask', 'demand');
  await say(client, 'askDemand');
  await say(client, 'ask', 'nice');
  await say(client, 'given');
  await say(client, 'selfie');
  await waitFor(() => client.state.step === 'done', 'the end');
}

const at = (act: ActId, step: string, change: Partial<StoryCheckpoint> = {}): StoryCheckpoint => ({
  act,
  step,
  marks: [],
  x: STORY_ACTS[act].start.x,
  y: STORY_ACTS[act].start.y,
  caught: 0,
  savedAt: Date.now(),
  ...change,
});

describe('carrying on a story night', () => {
  it('saves where the night got to, carries on there with the same marks and place, pays the finish once and forgets the checkpoint', async () => {
    const cookie = await guest();
    const first = await begin(cookie);
    await toTheDig(first.client, first.room);
    const marks = [...first.client.state.marks];
    const checkpoint = await savedWhen(cookie, (c) => c?.step === 'dig', 'the dig checkpoint');
    expect(checkpoint).toMatchObject({ act: 'dump', step: 'dig', marks, caught: 0 });
    expect(Math.hypot((checkpoint?.x ?? 0) - GATE_SPOT.x, (checkpoint?.y ?? 0) - GATE_SPOT.y)).toBeLessThan(4);
    await dig(first.client, first.room, HEAPS.findIndex((h, i) => i !== first.room.secretSpot && h.bySkip));
    await first.client.leave();
    expect((await profile(cookie)).progress.checkpoint).toEqual({ act: 'dump', step: 'dig' });

    const again = await begin(cookie, 'dump', true);
    await waitFor(() => again.client.state.step === 'dig', 'carried on at the dig');
    expect([...again.client.state.marks]).toEqual(marks);
    expect(again.client.state.node).toBe('');
    expect(again.client.state.spots.some((s) => s.done)).toBe(false);
    expect(again.client.state.npcs.get('dani')?.shown).toBe(false);
    const me = again.client.state.players.get(again.client.sessionId);
    expect(Math.hypot((me?.x ?? 0) - (checkpoint?.x ?? 0), (me?.y ?? 0) - (checkpoint?.y ?? 0))).toBeLessThan(0.01);
    await finish(again.client, again.room);
    await waitFor(() => again.results.length === 1, 'result');
    expect(again.results[0]).toEqual({ reason: 'paid', paid: DUMP_REWARD_SATS, honest: true });
    expect(await saved(cookie)).toBeUndefined();
    const after = await profile(cookie);
    expect(after.balance).toBe(500 + DUMP_REWARD_SATS);
    expect(after.progress.checkpoint ?? null).toBeNull();
    await again.client.leave();

    await plant(cookie, at('dump', 'dig', { marks, x: checkpoint?.x ?? 0, y: checkpoint?.y ?? 0 }));
    const replay = await begin(cookie, 'dump', true);
    await waitFor(() => replay.client.state.step === 'dig', 'a replay carried on at the dig');
    await finish(replay.client, replay.room);
    await waitFor(() => replay.results.length === 1, 'replay result');
    expect(replay.results[0]).toEqual({ reason: 'replay', paid: 0, honest: true });
    expect((await profile(cookie)).balance).toBe(500 + DUMP_REWARD_SATS);
    expect(await saved(cookie)).toBeUndefined();
    await replay.client.leave();

    const fresh = await begin(cookie, 'dump', true);
    await waitFor(() => fresh.client.state.node === 'pell', 'nothing left to carry on: Pell calls again');
    expect(fresh.client.state.step).toBe('call');
  }, 90_000);

  it('moves the checkpoint on at each early step, and stops once the work starts', async () => {
    const cookie = await guest();
    const { client, room } = await begin(cookie);
    await say(client, 'pell', 'promise');
    await say(client, 'pellPromise');
    await say(client, 'pellEnd');
    const toDani = await savedWhen(cookie, (c) => c?.step === 'toDani', 'the toDani checkpoint');
    expect(toDani?.marks).toEqual(['promisedPell']);
    room.teleport(DANI_SPOT.x, DANI_SPOT.y);
    await savedWhen(cookie, (c) => c?.step === 'dani', 'the dani checkpoint');
    await client.leave();
    const again = await begin(cookie, 'dump', true);
    await waitFor(() => again.client.state.node === 'dani', 'Dani’s scene plays again');
    expect(again.client.state.step).toBe('dani');
    expect([...again.client.state.marks]).toEqual(['promisedPell']);
  }, 30_000);

  it('starts again from the top when asked, clearing this act’s checkpoint and leaving another act’s alone', async () => {
    const cookie = await guest();
    const left = at('dump', 'toTip', { marks: ['promisedPell'] });
    await plant(cookie, left);
    const unasked = await begin(cookie, 'dump');
    await waitFor(() => unasked.client.state.node === 'pell', 'Pell calls');
    await sleep(100);
    expect(await saved(cookie)).toEqual(left);
    await unasked.client.leave();
    const fresh = await begin(cookie, 'dump', false);
    await waitFor(() => fresh.client.state.node === 'pell', 'Pell calls');
    expect([...fresh.client.state.marks]).toEqual([]);
    await savedWhen(cookie, (c) => c === undefined, 'the checkpoint cleared');
    await fresh.client.leave();

    const ransom = at('ransom', 'sign', { marks: ['clueRecording'] });
    await plant(cookie, ransom);
    const other = await begin(cookie, 'dump', true);
    await waitFor(() => other.client.state.node === 'pell', 'Pell calls');
    await sleep(100);
    expect(await saved(cookie)).toEqual(ransom);
    expect((await profile(cookie)).progress.checkpoint).toEqual({ act: 'ransom', step: 'sign' });
  }, 30_000);

  it('starts from the top when the checkpoint has expired or points at a step it cannot carry on from', async () => {
    const cookie = await guest();
    for (const bad of [at('dump', 'dig', { savedAt: Date.now() - STORY_CHECKPOINT_MS - 1000 }), at('dump', 'found'), at('dump', 'call'), at('dump', 'nowhere')]) {
      await plant(cookie, bad);
      const run = await begin(cookie, 'dump', true);
      await waitFor(() => run.client.state.node === 'pell', `Pell calls instead of ${bad.step}`);
      await savedWhen(cookie, (c) => c === undefined, 'the bad checkpoint cleared');
      await run.client.leave();
    }
    await plant(cookie, at('dump', 'dig', { savedAt: Date.now() - STORY_CHECKPOINT_MS - 1000 }));
    expect((await profile(cookie)).progress.checkpoint ?? null).toBeNull();
  }, 30_000);

  it('puts the crew back at the act’s start when the saved spot is somewhere nobody can stand', async () => {
    const cookie = await guest();
    await plant(cookie, at('dump', 'dig', { x: 0, y: 0 }));
    const { client } = await begin(cookie, 'dump', true);
    await waitFor(() => client.state.step === 'dig', 'carried on at the dig');
    const me = client.state.players.get(client.sessionId);
    expect(me?.x).toBe(DUMP_START.x);
    expect(me?.y).toBe(DUMP_START.y);
  }, 20_000);

  it('never carries on for a guest without a profile, and ignores resume for a friend joining by code', async () => {
    const guestRun = await begin(null, 'dump', true);
    await waitFor(() => guestRun.client.state.node === 'pell', 'Pell calls the guest');
    const leadCookie = await guest();
    const friendCookie = await guest();
    await plant(friendCookie, at('dump', 'dig'));
    const { client: lead, room } = await begin(leadCookie, 'dump', false);
    const friend = await joinCrew(lead.roomId, friendCookie, 'Ana');
    const crew = [lead, friend];
    for (const c of crew) await waitFor(() => c.state.node === 'pell', 'Pell calls the crew', 8000);
    for (const c of crew) c.send('choose', { node: 'pell', choice: 'promise' });
    await readThrough(crew, 'pellPromise');
    await readThrough(crew, 'pellEnd');
    await waitFor(() => lead.state.step === 'toDani', 'off to Dani');
    room.teleport(DANI_SPOT.x, DANI_SPOT.y, friend.sessionId);
    await savedWhen(leadCookie, (c) => c?.step === 'dani', 'the starter’s checkpoint');
    expect(await saved(friendCookie)).toEqual(expect.objectContaining({ act: 'dump', step: 'dig' }));
  }, 30_000);

  it('opens every act at each of its checkpoints', async () => {
    await Promise.all(
      Object.values(STORY_ACTS).map(async (act) => {
        const cookie = await guest();
        for (const step of checkpointSteps(act)) {
          await plant(cookie, at(act.id, step));
          const run = await begin(cookie, act.id, true);
          await waitFor(() => run.client.state.step === step, `${act.id} carried on at ${step}`, 8000);
          await run.client.leave();
        }
      }),
    );
  }, 60_000);

  it('holds a dropped player’s place and carries on the same night once they reconnect', async () => {
    const cookie = await guest();
    const { client, room } = await begin(cookie);
    await waitFor(() => client.state.node === 'pell', 'Pell calls');
    client.reconnection.minUptime = 0;
    const back = new Promise<void>((resolve) => {
      client.onReconnect(() => {
        resolve();
      });
    });
    (room.clients.find((c) => c.sessionId === client.sessionId)?.ref as WebSocket | undefined)?.terminate();
    await back;
    expect(room.state.players.size).toBe(1);
    expect(room.state.node).toBe('pell');
    client.send('choose', { node: 'pell', choice: 'promise' });
    await waitFor(() => client.state.node === 'pellPromise', 'the choice counts after the reconnect');
  }, 20_000);
});
