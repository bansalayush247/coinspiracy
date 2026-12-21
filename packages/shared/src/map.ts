import type { RoomId } from './constants.js';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Things standing on a map's open ground, finer than its tiles: café tables, posts, planters, bollards. */
export interface Solids {
  /**
   * Whether someone at `pos` whose wall margin is `margin` (a square footprint's half-width) runs into one; how near
   * they may come is the solids' own business. With `from`, those they already overlap standing there are let
   * through, so nobody put down on one is ever stuck in it.
   */
  blocks(pos: Vec2, margin: number, from?: Vec2): boolean;
  /** Whether anything stands at all in the tiles a box from (x0, y0) to (x1, y1) touches: a cheap first look. */
  near(x0: number, y0: number, x1: number, y1: number): boolean;
}

// Tile grid; tile (col, row) covers [col, col + 1) x [row, row + 1) in world units.
export interface CitadelMap {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
  /** What stands on its open ground between the tiles' own walls; none when left out. */
  readonly solids?: Solids;
}

// Only floor and bridge/dock planks are walkable; everything else blocks.
// Floor and bridges, plus the open city's road, park grass and dirt.
export const WALKABLE_TILES = new Set(['.', '=', ':', ',', 'd']);

// Legend: # void/edge, . floor, = bridge or dock, B building, P pillar, K table,
// L lamp, T tree, C crates, G gate post, S task station, ~ water.
const ROWS = [
  '################################',
  '#............BBBBBBBBB..BBB#####',
  '#.BBBBBBB....BBBBBBBBB..BBB#####',
  '#.BBBBBBB....BBBBBBBBB..BBB#####',
  '#.BBBBBBB....BBBBBBBBB..BBB#####',
  '#.BBBBBBB....BBBBBBBBB..S..#####',
  '#.BBBBBBB....BBBBBBBBB.....#####',
  '#.BBBBBBB..........S.......#####',
  '#.BBBBBBB..................#####',
  '#..........................#####',
  '#.........L........L.......#####',
  '#.........................T#####',
  '#..........................#####',
  '#..........................#####',
  '#.........................T#####',
  '#P......P..................#####',
  '#..........................#####',
  '#..........................#####',
  '#...KK.....................#####',
  '#...KK....L........L.......=====',
  '#...........~~.............=====',
  '#...........~~.............=====',
  '#...........~~...........CS#####',
  '#P......P...~~........T....#####',
  '#...........==.............#####',
  '#...........~~.............#####',
  '#.G..G.S....~~.T...........#####',
  '################################',
] as const;

function buildMap(rows: readonly string[]): CitadelMap {
  const width = rows[0]?.length ?? 0;
  if (width === 0 || rows.some((r) => r.length !== width)) {
    throw new Error('citadel map rows must be non-empty and equal length');
  }
  return Object.freeze({ width, height: rows.length, rows: Object.freeze([...rows]) });
}

export const CITADEL_MAP: CitadelMap = buildMap(ROWS);

// Areas used for "which room am I in" (quick chat, tasks); first match wins.
export type RoomRegions = Readonly<Record<RoomId, Rect>>;

export const ROOM_REGIONS: RoomRegions = Object.freeze({
  vault: { x: 1, y: 1, w: 9, h: 9 },
  ledgerArchive: { x: 12, y: 1, w: 11, h: 8 },
  watchtower: { x: 23, y: 1, w: 4, h: 7 },
  signingHall: { x: 1, y: 14, w: 9, h: 10 },
  depositGate: { x: 1, y: 24, w: 9, h: 3 },
  gatewayDock: { x: 22, y: 17, w: 10, h: 6 },
  plaza: { x: 10, y: 9, w: 10, h: 11 },
});

// Nine spawn points on a ring around the plaza seal, one per seat.
export const SPAWN_POINTS: readonly Vec2[] = Object.freeze(
  Array.from({ length: 9 }, (_, i) => {
    const angle = (i * 2 * Math.PI) / 9 - Math.PI / 2;
    return Object.freeze({ x: 15 + 2.2 * Math.cos(angle), y: 15 + 2.2 * Math.sin(angle) });
  }),
);

// Out-of-bounds reads as void so nothing can leave the island.
export function tileAt(map: CitadelMap, col: number, row: number): string {
  if (!Number.isInteger(col) || !Number.isInteger(row)) return '#';
  return map.rows[row]?.[col] ?? '#';
}

export function isWalkableTile(map: CitadelMap, col: number, row: number): boolean {
  return WALKABLE_TILES.has(tileAt(map, col, row));
}

/** Half-width in tiles of a lamp post: a thin pole in the middle of its tile, not a whole tile of wall. */
export const POST_HALF = 0.12;

/** Whether a square footprint at `pos` overlaps a wall of the map's tiles or anything standing on its ground. */
export function isBlocked(map: CitadelMap, pos: Vec2, radius: number): boolean {
  return tilesBlock(map, pos, radius) || (map.solids?.blocks(pos, radius) ?? false);
}

/** The same for walking on from `from`: things the footprint already overlaps there do not hold it. */
export function blockedFrom(map: CitadelMap, from: Vec2, radius: number): (pos: Vec2) => boolean {
  const solids = map.solids;
  return solids === undefined ? (pos) => tilesBlock(map, pos, radius) : (pos) => tilesBlock(map, pos, radius) || solids.blocks(pos, radius, from);
}

/** Square footprint test against the tiles alone: blocked if any overlapped tile is not walkable; a lamp tile only blocks at its post. */
export function tilesBlock(map: CitadelMap, pos: Vec2, radius: number): boolean {
  const minCol = Math.floor(pos.x - radius);
  const maxCol = Math.floor(pos.x + radius);
  const minRow = Math.floor(pos.y - radius);
  const maxRow = Math.floor(pos.y + radius);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const tile = tileAt(map, col, row);
      if (tile === 'L') {
        if (Math.abs(pos.x - col - 0.5) < radius + POST_HALF && Math.abs(pos.y - row - 0.5) < radius + POST_HALF) return true;
        continue;
      }
      if (!WALKABLE_TILES.has(tile)) return true;
    }
  }
  return false;
}

function inRect(pos: Vec2, r: Rect): boolean {
  return pos.x >= r.x && pos.x < r.x + r.w && pos.y >= r.y && pos.y < r.y + r.h;
}

// Regions default to the Citadel's; other arenas pass their own.
export function roomAt(pos: Vec2, regions: RoomRegions = ROOM_REGIONS): RoomId | null {
  for (const [id, rect] of Object.entries(regions) as [RoomId, Rect][]) {
    if (inRect(pos, rect)) return id;
  }
  return null;
}
