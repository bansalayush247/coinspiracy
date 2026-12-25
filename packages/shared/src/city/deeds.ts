// Deeds: what a guardian does at a counter or a marked spot that everyone in the room watches them act out, such as
// paying for a coffee, sleeping, cooking or lighting a candle. A deed is only for show: what it buys, heals or pays is
// decided elsewhere, so the most a cheating client can do is mime.
import { z } from 'zod';
import { ItemIdSchema, categoryOf, shopOf, type ItemId } from '../economy/catalog.js';
import type { Vec2 } from '../map.js';
import { doorBySeed, shopIn, spotAt, toLocal, type Furniture, type RoomLayout, type SpotKind } from './interior.js';
import { layoutFor } from './roomGen.js';
import raw from './tuning/deeds.json' with { type: 'json' };
import { atVault } from './vault.js';

/** What can be made in the kitchen at home. */
export const DISHES = ['tea', 'toast', 'soup'] as const;
/** A dish from the kitchen at home. */
export type Dish = (typeof DISHES)[number];

/** Deeds that are the same whoever does them; `done` ends one that lasts while a window is open, such as reading. */
export const PLAIN_DEEDS = ['nap', 'patchUp', 'candle', 'diya', 'breathe', 'bell', 'read', 'notice', 'dress', 'watch', 'play', 'trade', 'chat', 'save', 'spend', 'vault', 'collect', 'withdraw', 'done'] as const;
/** A deed with nothing more to say about it. */
export type PlainDeed = (typeof PLAIN_DEEDS)[number];

/** A deed as sent: buying an item, having it cut in at a barber's chair, cooking a dish, or a plain one. */
export const DeedSchema = z.discriminatedUnion('deed', [
  z.strictObject({ deed: z.literal('buy'), item: ItemIdSchema }),
  z.strictObject({ deed: z.literal('haircut'), item: ItemIdSchema }),
  z.strictObject({ deed: z.literal('cook'), dish: z.enum(DISHES) }),
  z.strictObject({ deed: z.enum(PLAIN_DEEDS) }),
]);
/** Something a guardian does that others nearby see them do. */
export type Deed = z.infer<typeof DeedSchema>;

/** Someone's deed, sent to whoever can see them, with how far through it already is for newcomers. */
export const DeedLineSchema = z.strictObject({
  from: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  what: DeedSchema,
  elapsedMs: z.number().int().min(0).max(3_600_000).optional(),
});
/** Someone's deed, as others are told of it. */
export type DeedLine = z.infer<typeof DeedLineSchema>;

/** The script each deed is acted out by, as its beats in order. */
export const SCRIPTS = {
  eat: ['pay', 'serve', 'take', 'enjoy'],
  wear: ['pay', 'serve', 'don', 'show'],
  gear: ['pay', 'serve', 'take', 'show'],
  order: ['pay', 'nod'],
  trim: ['pay', 'cape', 'cut', 'show'],
  chair: ['sit', 'cape', 'cut', 'show', 'rise'],
  nap: ['climb', 'sleep', 'wake', 'rise'],
  patchUp: ['pulse', 'wrap', 'show'],
  tea: ['boil', 'swirl', 'pour', 'sip'],
  toast: ['fry', 'flip', 'spread', 'bite'],
  soup: ['simmer', 'stir', 'ladle', 'slurp'],
  candle: ['strike', 'light', 'bow'],
  diya: ['pour', 'light', 'bow'],
  breathe: ['sit', 'in', 'hold', 'out', 'rise'],
  bell: ['pull', 'ring'],
  read: ['reach', 'open', 'reading', 'close'],
  notice: ['lean', 'reading', 'back'],
  dress: ['open', 'choosing', 'shut'],
  watch: ['point', 'watching', 'off'],
  play: ['coin', 'playing', 'off'],
  trade: ['type', 'trading', 'off'],
  chat: ['wave', 'chatting', 'bye'],
  save: ['reach', 'stream', 'lock'],
  spend: ['reach', 'stream', 'lock'],
  vault: ['open', 'stream', 'shut'],
  collect: ['open', 'stream', 'shut'],
  withdraw: ['open', 'stream', 'shut'],
} as const satisfies Readonly<Record<string, readonly string[]>>;
/** A script a deed is acted out by. */
export type ScriptId = keyof typeof SCRIPTS;

/** The beat a script stays in, over and over, until whatever it waits for is done: a book read, a wardrobe closed. */
export const HELD_BEATS: Readonly<Partial<Record<ScriptId, string>>> = Object.freeze({
  read: 'reading',
  notice: 'reading',
  dress: 'choosing',
  watch: 'watching',
  play: 'playing',
  trade: 'trading',
  chat: 'chatting',
});

const SCRIPT_IDS = Object.keys(SCRIPTS) as ScriptId[];
const BeatsSchema = z.strictObject(
  Object.fromEntries(SCRIPT_IDS.map((id) => [id, z.strictObject(Object.fromEntries(SCRIPTS[id].map((beat) => [beat, z.int().min(100).max(8_000)])))])),
);
/** The shape of `tuning/deeds.json`: the shortest gap between one guardian's deeds, and how long each beat of each script lasts. */
export const DeedTuningSchema = z.strictObject({ gapMs: z.int().min(0).max(10_000), beats: BeatsSchema });

const tuned = DeedTuningSchema.parse(raw);
/** The deeds' tuning, checked once at load. */
export const DEED_TUNING: { readonly gapMs: number; readonly beats: Readonly<Record<ScriptId, Readonly<Record<string, number>>>> } = Object.freeze({
  gapMs: tuned.gapMs,
  beats: tuned.beats as Record<ScriptId, Record<string, number>>,
});

const HAIRDRESSING: ReadonlySet<string | null> = new Set(['hair', 'dye', 'beard']);
/** Whether an item is a haircut, a hair colour or a beard trim: work done on the guardian rather than handed to them. */
export const isHairdressing = (item: ItemId): boolean => HAIRDRESSING.has(categoryOf(item));

/** How a deed is acted out; `chairs` is whether the shop has a barber's chair to go to after paying. */
export function scriptOf(deed: Deed, chairs: boolean): ScriptId | null {
  switch (deed.deed) {
    case 'buy': {
      const category = categoryOf(deed.item);
      if (category === 'food') return 'eat';
      if (category === 'gear') return 'gear';
      return isHairdressing(deed.item) ? (chairs ? 'order' : 'trim') : 'wear';
    }
    case 'haircut':
      return 'chair';
    case 'cook':
      return deed.dish;
    case 'done':
      return null;
    default:
      return deed.deed;
  }
}

/** How long `deed` plays before ending on its own, in ms; null while it waits in a held beat (`read`, `watch`, ...). */
export function deedDurationMs(deed: Deed, chairs: boolean): number | null {
  const script = scriptOf(deed, chairs);
  if (script === null || HELD_BEATS[script] !== undefined) return null;
  const beats = DEED_TUNING.beats[script];
  let total = 0;
  for (const beat of SCRIPTS[script]) total += beats[beat] ?? 0;
  return total;
}

// How near a barber's chair a guardian must be to have their hair cut in it, in tiles from its middle: a step or two
// more than the tile in front, as they may still be on their way to it when word of it comes.
const CHAIR_REACH = 2.2;

/** A barber's chair in a room and the clear tile in front of it, both as room-local points. */
export interface BarberSeat {
  readonly chair: Furniture;
  readonly stand: Vec2;
}

/** Every barber's chair in a room, with the tile kept clear in front of each; empty in any other room. */
export function barberSeats(layout: RoomLayout): readonly BarberSeat[] {
  return layout.furniture.flatMap((chair) => (chair.piece === 'barberChair' ? [{ chair, stand: { x: chair.c + 0.5, y: chair.r + 1.5 } }] : []));
}

// The spot each plain deed is done at; `done` can be anywhere.
const DEED_SPOTS: Readonly<Record<Exclude<PlainDeed, 'done'>, SpotKind>> = {
  nap: 'bed',
  patchUp: 'reception',
  candle: 'candles',
  diya: 'diya',
  breathe: 'cushion',
  bell: 'bell',
  read: 'books',
  notice: 'board',
  dress: 'wardrobe',
  watch: 'tv',
  play: 'arcade',
  trade: 'trade',
  chat: 'friend',
  save: 'keys',
  spend: 'keys',
  vault: 'counter',
  collect: 'counter',
  withdraw: 'counter',
};
const AT_THE_MINT: ReadonlySet<PlainDeed> = new Set(['vault', 'collect', 'withdraw']);

/** Whether a guardian at this point, inside the building with this seed (0 on the street), is where this deed is done. */
export function deedFits(deed: Deed, world: Vec2, inside: number): boolean {
  if (deed.deed === 'done') return true;
  if (AT_THE_MINT.has(deed.deed as PlainDeed) && inside === 0) return atVault(world);
  const door = doorBySeed(inside);
  if (door === null) return false;
  const layout = layoutFor(door.room, inside);
  if (deed.deed === 'haircut') {
    const at = toLocal(world);
    return isHairdressing(deed.item) && shopIn(door.room, inside) === shopOf(deed.item) && barberSeats(layout).some(({ chair }) => Math.hypot(at.x - chair.c - 0.5, at.y - chair.r - 0.5) <= CHAIR_REACH);
  }
  const spot = spotAt(world, layout)?.kind;
  if (deed.deed === 'buy') return spot === 'counter' && shopIn(door.room, inside) === shopOf(deed.item);
  if (deed.deed === 'cook') return spot === 'kitchen';
  return spot === DEED_SPOTS[deed.deed] && (!AT_THE_MINT.has(deed.deed) || door.room === 'mintHall');
}
