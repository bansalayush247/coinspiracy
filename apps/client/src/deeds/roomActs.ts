// Every deed done inside a building, set up in the room it is done in: which piece of furniture it is done at, where the
// guardian goes for it, and the act itself.
import { toDenominations, type CitadelMap, type Vec2 } from '@byzantine-council/shared';
import { getItem, priceOf, type CatalogItem } from '@byzantine-council/shared/economy';
import { MINT_HALL, barberSeats, roomMap, spotAt, toLocal, toWorld, type Deed, type Furniture, type Piece, type RoomKind, type RoomLayout, type RoomSpot, type Dish } from '@byzantine-council/shared/city';
import { findPath } from '@byzantine-council/shared/pathfinding';
import { buildingFront } from '../city/cityArt.js';
import { TOPS, quiltOf, stoveOf, type OnPiece, type PieceState, type Vessel } from '../city/interiorArt.js';
import type { Lifted } from '../city/roomPictures.js';
import { VAULT_MOUTH } from '../city/vaultGateArt.js';
import { poseOf as headingPose } from '../game/facing.js';
import type { Wear } from '../game/guardianArt.js';
import { TILE_H } from '../game/iso.js';
import type { Act } from './act.js';
import type { Clock } from './clock.js';
import type { ActorPose } from './pose.js';
import { napAct, soupAct, teaAct, toastAct, type Stove } from './homeActs.js';
import { streetVaultAct, vaultAct, walletAct } from './moneyActs.js';
import type { Npc } from './npc.js';
import type { Place, Turn } from './poses.js';
import { bellAct, breatheAct, candleAct, diyaAct, patchUpAct } from './quietActs.js';
import { chairAct, eatAct, gearAct, orderAct, trimAct, wearAct, type Counter, type Purchase } from './shopActs.js';
import type { Cutout, Spot3, Stage } from './stage.js';
import { chatAct, dressAct, noticeAct, playAct, readAct, tradeAct, watchAct } from './windowActs.js';

/** A room as a deed sees it. */
export interface RoomSet {
  readonly layout: RoomLayout;
  readonly kind: RoomKind;
  readonly seed: number;
  readonly keeper: Npc | null;
  readonly friend: Npc | null;
  readonly counter: Counter | null;
  /** How many of the altar's three front candles have been lit since the guardian came in. */
  lit: number;
  /** How many lamps guardians have left burning at the shrine since then. */
  readonly lamps: number;
  /** Leaves a lamp burning at a place in the room. */
  leaveLamp(at: Spot3, depth: number): void;
  pieceAt(spot: RoomSpot): Furniture | null;
  facing(f: Furniture): Turn;
  on(f: Furniture, along: number, out: number, z: number): Spot3;
  depth(f: Furniture): number;
  redraw(f: Furniture, state: PieceState): void;
  /** The picture of something taken up off a piece, or null when it has to be drawn. */
  lifted(f: Furniture, what: Lifted): Cutout | null;
}

/** A deed set up and ready to play: the act, and the depth the guardian is drawn at while they sit or lie in furniture. */
export interface Staged {
  readonly act: Act;
  readonly seatDepth: number;
}

const STANDING = Object.freeze({ dx: 0, dy: 0, lift: 0 });

// What each dish is made in.
const COOKED_IN: Readonly<Record<Dish, Vessel>> = Object.freeze({ tea: 'kettle', toast: 'pan', soup: 'pot' });

/** The notes that went over the counter and the change that came back, as the buyer knows them. */
export interface BoughtWith {
  readonly paid: readonly number[];
  readonly change: readonly number[];
}

/** What the one who does a deed adds to it: what they paid with, and what to do the moment it takes effect. */
export interface DeedExtras {
  readonly reveal?: (() => void) | undefined;
  readonly bought?: BoughtWith | undefined;
}

/** Whether a look has this item in its place. */
export const wears = (wear: Wear, item: CatalogItem): boolean => item.category !== 'food' && item.category !== 'gear' && (wear[item.category] ?? '') === item.id;

/** A purchase as it is acted out; someone else's is shown paid with the fewest notes that make the price. */
export function purchaseOf(deed: Extract<Deed, { item: unknown }>, stage: Stage, extras: DeedExtras): Purchase | null {
  const item = getItem(deed.item);
  if (item === undefined) return null;
  return {
    item,
    paid: extras.bought?.paid ?? toDenominations(priceOf(item.id) ?? 0),
    change: extras.bought?.change ?? [],
    worn: () => wears(stage.figure.wearing, item),
    reveal: () => {
      extras.reveal?.();
    },
  };
}

/** Sets up a deed in a room; null for one that room has nothing for. */
export function roomAct(deed: Deed, stage: Stage, c: Clock, set: RoomSet, extras: DeedExtras): Staged | null {
  if (deed.deed === 'buy' || deed.deed === 'haircut') {
    const buy = purchaseOf(deed, stage, extras);
    return buy === null ? null : purchaseAct(deed, stage, c, set, buy);
  }
  const spot = spotAt(stage.home, set.layout);
  const piece = spot === null ? null : set.pieceAt(spot);
  if (piece === null) return null;
  const place: Place = { toward: set.facing(piece), seat: STANDING };
  const done = (): void => {
    extras.reveal?.();
  };
  // Onto a piece of furniture rather than up to it: where the guardian ends up on it, from where they stand.
  const seated = (along: number, up: number, out: number, z: number): Place => {
    const at = set.on(piece, along, out, up);
    return { ...place, seat: { dx: at.x - stage.home.x, dy: at.y - stage.home.y, lift: z } };
  };
  const standing = (act: Act): Staged => ({ act, seatDepth: stage.depth });
  switch (deed.deed) {
    case 'nap': {
      const corner = toWorld({ x: piece.c, y: piece.r });
      const seatDepth = set.depth(piece) + 0.5;
      const at = { dx: corner.x + 0.57 - stage.home.x, dy: corner.y + 1.86 - stage.home.y, lift: TOPS.bed + 1 };
      return { act: napAct(stage, c, { ...place, seat: at }, { f: piece, corner, quilt: quiltOf(piece, set.seed), depth: seatDepth }, done), seatDepth };
    }
    case 'cook': {
      const vessel = COOKED_IN[deed.dish];
      const { rings, side, rest } = stoveOf(piece, set.layout);
      const at = (p: OnPiece): Spot3 => set.on(piece, p.along, p.out, TOPS.hob);
      const stove: Stove = { ring: at(rings[vessel]), side: at(side), rest: at(rest), depth: set.depth(piece), lifted: (what) => set.lifted(piece, what) };
      const act = deed.dish === 'tea' ? teaAct(stage, c, place, stove, done) : deed.dish === 'toast' ? toastAct(stage, c, place, stove, done) : soupAct(stage, c, place, stove, done);
      // What is cooked with leaves the furniture's own picture in the moment the act shows it in the same place.
      set.redraw(piece, { taken: vessel });
      return standing({ ...act, end: () => {
        set.redraw(piece, {});
      } });
    }
    case 'patchUp':
      return standing(patchUpAct(stage, c, place, set.keeper, done));
    case 'candle':
      return standing(candleAct(stage, c, place, set, piece, done));
    case 'diya':
      return standing(diyaAct(stage, c, place, set, piece, done));
    case 'breathe': {
      const seatDepth = Math.max(set.depth(piece), stage.depth - 40) + 0.5;
      return { act: breatheAct(stage, c, seated(0.5, 0, 0.54, TOPS.cushion), seatDepth, done), seatDepth };
    }
    case 'bell':
      return standing(bellAct(stage, c, place, set, piece, done));
    case 'read':
      return standing(readAct(stage, c, place, set, piece));
    case 'notice':
      return standing(noticeAct(stage, c, place, set, piece));
    case 'dress':
      return standing(dressAct(stage, c, place, set, piece));
    case 'watch':
      return standing(watchAct(stage, c, place, set, piece));
    case 'play':
      return standing(playAct(stage, c, place, set, piece));
    case 'trade':
      return standing(tradeAct(stage, c, place, set, piece));
    case 'chat':
      return standing(chatAct(stage, c, place, set.friend));
    case 'save':
    case 'spend':
      return standing(walletAct(stage, c, place, set, piece, done));
    case 'vault':
    case 'collect':
    case 'withdraw': {
      const door = find(set, 'vaultDoor');
      return door === null ? null : standing(vaultAct(stage, c, place, set, door, set.keeper, done));
    }
    case 'done':
      return null;
  }
}

const find = (set: RoomSet, piece: Piece): Furniture | null => set.layout.furniture.find((f) => f.piece === piece) ?? null;

// The open gate is drawn over the hall it is set in, and under anyone on the pavement before it.
const GATE_DEPTH = buildingFront(MINT_HALL.box) * (TILE_H / 2) + 0.45;

/** Sets up a deed done out on the street: a pocket emptied at the vault's gate. */
export function outdoorAct(deed: Deed, stage: Stage, c: Clock, extras: DeedExtras): Staged | null {
  if (deed.deed !== 'vault') return null;
  const toward = headingPose(Math.atan2(VAULT_MOUTH.y - stage.home.y, VAULT_MOUTH.x - stage.home.x));
  return { act: streetVaultAct(stage, c, { toward, seat: STANDING }, GATE_DEPTH, () => {
    extras.reveal?.();
  }), seatDepth: stage.depth };
}

// A walk along these points, the first being the post it starts from, as poses a share of the way; `arrived` is how they stand at its end.
function walkOf(keeper: Npc, points: readonly Vec2[], arrived: Turn): (there: number) => Partial<ActorPose> {
  const home = points[0] ?? keeper.home;
  const legs = points.slice(1).map((p, i) => Math.hypot(p.x - (points[i]?.x ?? 0), p.y - (points[i]?.y ?? 0)));
  const total = legs.reduce((a, b) => a + b, 0);
  return (there) => {
    let left = total * Math.max(0, Math.min(1, there));
    for (const [i, leg] of legs.entries()) {
      const a = points[i] ?? home;
      const b = points[i + 1] ?? home;
      if (left > leg && i < legs.length - 1) {
        left -= leg;
        continue;
      }
      const k = leg === 0 ? 1 : Math.min(1, left / leg);
      const heading = headingPose(Math.atan2(b.y - a.y, b.x - a.x));
      const at = { dx: a.x + (b.x - a.x) * k - home.x, dy: a.y + (b.y - a.y) * k - home.y };
      if (there <= 0) return { ...at, facing: keeper.facing, back: false };
      return there >= 1 ? { ...at, ...arrived } : { ...at, facing: heading.facing, back: heading.back, lift: Math.abs(Math.sin(left * 5)) * 1.6 };
    }
    return {};
  };
}

// The way round to a barber's chair from behind the counter.
function round(set: RoomSet, keeper: Npc, chair: Furniture): (there: number) => Partial<ActorPose> {
  const open: CitadelMap = roomMap({ ...set.layout, furniture: set.layout.furniture.filter((f) => f.piece !== 'keeper') });
  const home = toLocal(keeper.home);
  const sides: readonly Vec2[] = [{ x: chair.c - 0.35, y: chair.r + 0.75 }, { x: chair.c + 1.35, y: chair.r + 0.75 }, { x: chair.c - 0.4, y: chair.r + 1.4 }, { x: chair.c + 1.4, y: chair.r + 1.4 }];
  for (const side of sides) {
    const way = findPath(open, home, side);
    if (way.ok) return walkOf(keeper, [home, ...way.value], { facing: chair.c + 0.5 > side.x ? 1 : -1, back: true });
  }
  return () => ({});
}

/** Sets up buying something at a room's counter, or having it cut in at a barber's chair; null where that can't be done. */
export function purchaseAct(deed: Extract<Deed, { item: unknown }>, stage: Stage, c: Clock, set: RoomSet, buy: Purchase): Staged | null {
  const { counter } = set;
  if (deed.deed === 'haircut') {
    const at = toLocal(stage.home);
    const seats = barberSeats(set.layout);
    const seat = seats.reduce<(typeof seats)[number] | null>((best, s) => (best === null || Math.hypot(s.stand.x - at.x, s.stand.y - at.y) < Math.hypot(best.stand.x - at.x, best.stand.y - at.y) ? s : best), null);
    if (seat === null) return null;
    const middle = toWorld({ x: seat.chair.c + 0.5, y: seat.chair.r + 0.48 });
    const place: Place = { toward: { facing: 1, back: true }, seat: { dx: middle.x - stage.home.x, dy: middle.y - stage.home.y, lift: TOPS.barberSeat } };
    const depth = set.depth(seat.chair) + 0.5;
    const walk = set.keeper === null ? (): Partial<ActorPose> => ({}) : round(set, set.keeper, seat.chair);
    return { act: chairAct(stage, c, place, set.keeper, buy, walk, depth), seatDepth: depth };
  }
  if (counter === null) return null;
  const place: Place = { toward: { facing: 1, back: true }, seat: STANDING };
  return { act: counterAct(stage, c, place, counter, buy, barberSide(set)), seatDepth: stage.depth };
}

// Which side of the screen the nearest barber's chair is on from the counter.
function barberSide(set: RoomSet): 1 | -1 {
  const [seat] = barberSeats(set.layout);
  const spot = set.layout.spots.find((s) => s.kind === 'counter');
  if (seat === undefined || spot === undefined) return 1;
  return seat.chair.c - seat.chair.r > spot.c - spot.r ? 1 : -1;
}

/** Buying something over a counter, in a building or at a stall. */
export function counterAct(stage: Stage, c: Clock, place: Place, counter: Counter, buy: Purchase, chairSide: 1 | -1 = 1): Act {
  switch (c.script) {
    case 'eat':
      return eatAct(stage, c, place, counter, buy);
    case 'gear':
      return gearAct(stage, c, place, counter, buy);
    case 'order':
      return orderAct(stage, c, place, counter, buy, chairSide);
    case 'trim': {
      const { keeper, round: way } = counter;
      return trimAct(stage, c, place, counter, buy, keeper === null || way === undefined ? null : walkOf(keeper, [keeper.home, ...way], { facing: 1, back: false }));
    }
    default:
      return wearAct(stage, c, place, counter, buy);
  }
}
