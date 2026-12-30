// Which tree, palm or flower bed stands on which tile, by the name of its picture, for the city from above and for the
// street view, so that an oak is an oak in both.
import { tileAt } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_WIDTH } from '@byzantine-council/shared/city';
import { cityTreeKind, hasFlowerBed, streetTree } from './cityArt.js';

const PINK = 0xf7a8c0;
const WHITE = 0xfff2f4;
const CORAL = 0xff7f6a;

const FAMILIES = {
  pine: ['pine-0', 'pine-1', 'pine-2'],
  poplar: ['poplar-0', 'poplar-1', 'poplar-2'],
  broad: ['broad-0-0', 'broad-1-1', 'broad-2-0', 'broad-0-1', 'broad-1-0', 'broad-2-1'],
  pink: ['pink-0', 'pink-1'],
  white: ['white-0'],
  fruit: ['citrus-0'],
  palm: ['palm-0', 'palm-1', 'palm-2', 'palm-3'],
  rock: ['rock-0', 'rock-1'],
  coral: ['umbrella-coral'],
  teal: ['umbrella-teal'],
} as const satisfies Record<string, readonly [string, ...string[]]>;

const BEDS = ['bed-lavender', 'bed-tulips', 'bed-daisies', 'bed-roses', 'bed-marigolds', 'bed-hydrangeas', 'bed-poppies', 'bed-pansies'] as const;

/** A tree or palm by the name of its picture. */
export type TreeName = (typeof FAMILIES)['pine' | 'poplar' | 'broad' | 'pink' | 'white' | 'fruit' | 'palm'][number];
/** A flower bed by the name of its picture. */
export type BedName = (typeof BEDS)[number];
type Name = (typeof FAMILIES)[keyof typeof FAMILIES][number];

function familyAt(c: number, r: number): keyof typeof FAMILIES {
  const kind = cityTreeKind(c, r);
  if (kind === 'palm' || kind === 'rock') return kind;
  if (kind !== 'street' && kind !== 'park') return kind === CORAL ? 'coral' : 'teal';
  const { kind: tree, bloom } = streetTree(c * 31 + r * 17);
  if (tree !== 'broad' || bloom === null) return tree;
  return bloom.color === PINK ? 'pink' : bloom.color === WHITE ? 'white' : 'fruit';
}

// Deals pictures out over the map: every tile takes the one of its choices whose nearest twin stands farthest away.
function deal<T extends string>(choices: (c: number, r: number) => readonly [T, ...T[]] | null): ReadonlyMap<number, T> {
  const dealt = new Map<number, T>();
  const stands = new Map<string, { readonly c: number; readonly r: number }[]>();
  for (let i = 0; i < CITY_WIDTH * CITY_HEIGHT; i++) {
    const [c, r] = [i % CITY_WIDTH, Math.floor(i / CITY_WIDTH)];
    const names = choices(c, r);
    if (names === null) continue;
    const twinAway = (name: string): number => Math.min(...(stands.get(name) ?? []).map((t) => Math.hypot(t.c - c, t.r - r)));
    const name = names.reduce((best, other) => (twinAway(other) > twinAway(best) ? other : best));
    stands.set(name, [...(stands.get(name) ?? []), { c, r }]);
    dealt.set(i, name);
  }
  return dealt;
}

const GREENERY = deal<Name>((c, r) => (tileAt(CITY_MAP, c, r) === 'T' ? FAMILIES[familyAt(c, r)] : null));
const PLANTED = deal<BedName>((c, r) => (hasFlowerBed(c, r) ? BEDS : null));

/** The names of the pictures that make up what grows or stands on a scenery tile, from the ground up. */
export function greeneryAt(c: number, r: number): readonly string[] {
  const name = GREENERY.get(r * CITY_WIDTH + c);
  if (name === undefined) return [];
  return cityTreeKind(c, r) === 'street' ? ['pit', name] : [name];
}

/** The tree or palm that grows on a scenery tile; null where there is none. */
export function treeAt(c: number, r: number): TreeName | null {
  const name = GREENERY.get(r * CITY_WIDTH + c);
  return name === undefined || name === 'rock-0' || name === 'rock-1' || name === 'umbrella-coral' || name === 'umbrella-teal' ? null : name;
}

/** How many tiles a tree has on each side before a wall. */
export interface Room {
  readonly west: number;
  readonly east: number;
  readonly north: number;
  readonly south: number;
}

/** The room round a trunk at a place outside every building. */
export function roomAt(x: number, y: number): Room {
  const room = { west: Infinity, east: Infinity, north: Infinity, south: Infinity };
  for (const { box } of CITY_BUILDINGS) {
    const [west, east] = [x - box.c1 - 1, box.c0 - x];
    const [north, south] = [y - box.r1 - 1, box.r0 - y];
    const widest = Math.max(west, east, north, south);
    // Round a corner it is enough to keep clear of one of the two walls, the one farther off.
    const side = widest === west ? 'west' : widest === east ? 'east' : widest === north ? 'north' : 'south';
    room[side] = Math.min(room[side], widest);
  }
  return room;
}

/** The name of the picture of the flower bed on a grass tile; null where there is none. */
export const flowerBedAt = (c: number, r: number): BedName | null => PLANTED.get(r * CITY_WIDTH + c) ?? null;
