// The Reef Docks' own layout on top of the city grid: the fenced container terminal and its quay, the stacks in the
// yards, the fishermen's co-op and the café. The map is built from it and every client draws from it, so what looks
// solid is solid.
import type { Box } from '../isletMap.js';

const box = (c0: number, r0: number, cols = 1, rows = 1): Box => Object.freeze({ c0, r0, c1: c0 + cols - 1, r1: r0 + rows - 1 });

/** The ground the docks lay out by hand, as inclusive tile bounds: from the north road down to the shore. */
export const DOCK_GROUND: Box = box(2, 30, 44, 54);

/** The fenced container terminal. Only its land is closed off; the sea cuts its western corner. */
export const TERMINAL: Box = box(10, 33, 7, 8);
/** The quay apron in front of the first warehouse: one row built out over the old water's edge, closed like the terminal. */
export const APRON: Box = box(11, 40, 11, 1);
/** The fishermen's co-op yard, laid with granite setts. */
export const COOP: Box = box(22, 49, 7, 12);
/** The water the container ship lies in, alongside the apron with her bow to the sea. */
export const BERTH: Box = box(7, 41, 13, 3);

/** The co-op's three timber jetties, north to south. */
export const JETTIES: readonly Box[] = Object.freeze([box(6, 48, 16, 2), box(6, 58, 16, 2), box(6, 68, 16, 2)]);
/** The two concrete moles that carry the harbour roads out over the water. */
export const MOLES: readonly Box[] = Object.freeze([box(12, 46, 10, 2), box(10, 62, 12, 2)]);
/** The stone walk along the breakwater, out to the lighthouse. */
export const SEA_WALL: Box = box(2, 76, 9, 2);
/** The rock the lighthouse stands on. */
export const LIGHT_ROCK: Box = box(2, 72, 5, 4);

/** One stack of shipping containers lying west to east, and how many high it stands. */
export interface ContainerStack {
  readonly box: Box;
  readonly tiers: 1 | 2 | 3;
}

const stack = (c0: number, r0: number, cols: 2 | 3, tiers: 1 | 2 | 3 = 1): ContainerStack => Object.freeze({ box: box(c0, r0, cols), tiers });

/** Every stack of containers in the open yards, with lanes to walk between them. */
export const CONTAINER_STACKS: readonly ContainerStack[] = Object.freeze([
  stack(25, 33, 2, 2), stack(27, 33, 2), stack(25, 35, 3), stack(27, 37, 2, 2), stack(25, 39, 2), stack(26, 41, 3), stack(25, 43, 2),
  stack(34, 33, 3, 3), stack(37, 33, 3, 2), stack(41, 33, 2, 2), stack(43, 33, 2, 3),
  stack(34, 35, 2, 2), stack(37, 35, 3), stack(41, 35, 3, 2),
  stack(34, 37, 3), stack(37, 37, 2, 2), stack(41, 37, 2), stack(43, 37, 2),
  stack(33, 39, 3), stack(37, 39, 3), stack(42, 39, 3),
  stack(41, 41, 3), stack(41, 43, 2),
  stack(26, 65, 3, 2), stack(27, 67, 2), stack(26, 69, 3),
  stack(41, 65, 2, 2), stack(43, 65, 2), stack(41, 67, 3), stack(41, 69, 2), stack(43, 69, 2, 2), stack(42, 71, 3),
  stack(11, 75, 3), stack(14, 75, 2),
]);

/** What fills the single tiles between the stacks. */
export const LOOSE_KINDS = ['drums', 'pallets', 'crates', 'reel'] as const;
/** A kind of loose cargo. */
export type LooseKind = (typeof LOOSE_KINDS)[number];

/** One tile of loose cargo. */
export interface LooseCargo {
  readonly kind: LooseKind;
  readonly c: number;
  readonly r: number;
}

const loose = (kind: LooseKind, c: number, r: number): LooseCargo => Object.freeze({ kind, c, r });

/** Pallets, drums, crates and cable reels standing about the yards. */
export const LOOSE_CARGO: readonly LooseCargo[] = Object.freeze([
  loose('pallets', 28, 35), loose('drums', 25, 37), loose('crates', 28, 39), loose('reel', 28, 43),
  loose('drums', 44, 35), loose('pallets', 44, 41), loose('crates', 44, 43), loose('reel', 36, 35),
  loose('crates', 25, 67), loose('drums', 25, 71), loose('pallets', 28, 71), loose('pallets', 44, 67), loose('reel', 41, 71),
]);

/** The big things standing on the docks' ground, each filling its own tiles. */
export const DOCK_GEAR_KINDS = ['nets', 'pots', 'fish', 'dinghy', 'davit', 'tubs', 'floats', 'buoys', 'anchor', 'forklift', 'yacht'] as const;
/** A kind of dock gear. */
export type DockGearKind = (typeof DOCK_GEAR_KINDS)[number];

/** One piece of dock gear and the tiles it fills; nobody walks through it. */
export interface DockGear {
  readonly kind: DockGearKind;
  readonly box: Box;
}

const gear = (kind: DockGearKind, c0: number, r0: number, cols = 1, rows = 1): DockGear => Object.freeze({ kind, box: box(c0, r0, cols, rows) });

/** The co-op's nets, pots and boats, what stands along the quays, and the yachts laid up by the shore road. */
export const DOCK_GEAR: readonly DockGear[] = Object.freeze([
  gear('nets', 23, 50, 1, 3),
  gear('davit', 22, 54),
  gear('pots', 27, 55, 2),
  gear('dinghy', 22, 56, 2),
  gear('fish', 26, 57, 2),
  gear('tubs', 25, 60, 2),
  gear('floats', 28, 60),
  gear('forklift', 23, 44),
  gear('anchor', 23, 65),
  gear('buoys', 22, 72, 2),
  gear('yacht', 13, 81, 3, 2),
  gear('yacht', 34, 81, 3, 2),
  gear('dinghy', 39, 82, 2),
  gear('pots', 42, 81, 2),
]);

/** The dockers' café on the co-op yard. Its number picks its trade and follows every other building's. */
export const DOCK_CAFE = Object.freeze({ box: box(25, 50, 4, 3), height: 78, seed: 104 });

/** One boat's berth: where its middle lies, in tiles. */
export interface Mooring {
  readonly x: number;
  readonly y: number;
  /** Which way the bow points. */
  readonly heading: 'e' | 'w';
}

const moored = (x: number, y: number, heading: 'e' | 'w'): Mooring => Object.freeze({ x, y, heading });

/** Where the co-op's six boats lie, in the order the story names them, each alongside a jetty in water nobody walks on. */
export const MOORINGS: readonly Mooring[] = Object.freeze([
  moored(9.5, 47.42, 'w'), moored(17.5, 50.6, 'w'), moored(8.6, 57.42, 'w'), moored(16.5, 60.6, 'e'), moored(8.6, 67.42, 'w'), moored(16.5, 70.6, 'w'),
]);

const inside = (b: Box, c: number, r: number): boolean => c >= b.c0 && c <= b.c1 && r >= b.r0 && r <= b.r1;

/** Whether a tile lies on the ground the docks lay out by hand, its streets and water included. */
export const onDocks = (c: number, r: number): boolean => inside(DOCK_GROUND, c, r);
/** Whether a tile lies in the co-op's yard. */
export const inCoop = (c: number, r: number): boolean => inside(COOP, c, r);
/** What a pier tile of the docks is built of; null for land, water and the rest of the city's piers. */
export function dockDeckAt(c: number, r: number): 'jetty' | 'mole' | 'wall' | null {
  if (JETTIES.some((b) => inside(b, c, r))) return 'jetty';
  if (MOLES.some((b) => inside(b, c, r))) return 'mole';
  return inside(SEA_WALL, c, r) ? 'wall' : null;
}
/** Whether a tile lies behind the terminal's fence, its apron included. */
export const inTerminal = (c: number, r: number): boolean => inside(TERMINAL, c, r) || inside(APRON, c, r);
