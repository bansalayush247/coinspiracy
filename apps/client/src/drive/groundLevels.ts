// How high the ground lies, from the shared map alone: streets and decks at nought, everything else a kerb higher, and
// sand that slopes down into the sea.
import { tileAt as tileOf, type Vec2 } from '@byzantine-council/shared';
import { CITY_MAP, dockDeckAt } from '@byzantine-council/shared/city';
import { SHALLOWS_BEACHES, isShallowsBeach } from '../city/cityBeach.js';
import { coastWater } from '../city/cityCoast.js';
import { FERRY_LANDING, WEST_HEADLAND_EDGE, isSeafrontDeck, seafrontColumn, seafrontShorePoints, seafrontShoreY } from '../city/citySeafront.js';
import { bridgeKindAt } from '../game/bridgeKind.js';
import { KERB_RISE, SEA_LEVEL } from './types.js';

/** Cells a side that a tile with sloping ground is cut into. */
export const SLOPE_CELLS = 4;

const WIDTH = CITY_MAP.width;
// Tiles the sand takes to rise from the water's edge to level ground, and how near a deck it evens out to meet the boards.
const BEACH_WIDTH = 1.5;
const DECK_REACH = 0.9;
// The sand under the ferry's landing stays this far below its boards.
const UNDER_LANDING = -0.06;
// Saltmarket's shore runs between these columns; above this row its west side is a quay, below it a beach.
const WEST = WEST_HEADLAND_EDGE[0]?.x ?? 40;
const EAST = 123.999;
const HEADLAND_ROW = 90;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
const outside = (v: number, lo: number, hi: number): number => Math.max(lo - v, 0, v - hi);

/** What the shared map has on a tile. */
export const tileAt = (c: number, r: number): string => tileOf(CITY_MAP, c, r);

/** Whether a tile is sea, river or the void round the map. */
export const isWet = (c: number, r: number): boolean => coastWater(tileAt(c, r));

/** Whether a tile is part of a street on dry land. */
export const isStreet = (c: number, r: number): boolean => tileAt(c, r) === ':';

/** Whether a deck carries a street over the water on stone arches, rather than people on boards. */
export const isRoadBridge = (c: number, r: number): boolean => bridgeKindAt(CITY_MAP, c, r) === 'road';

/** Whether a deck of the docks is solid stone or concrete down to the sea bed: the two moles and the breakwater. */
export const isMole = (c: number, r: number): boolean => ['mole', 'wall'].includes(dockDeckAt(c, r) ?? '');

/** Whether a tile touches the ferry's landing, which closes its own edges. */
export const atLanding = (c: number, r: number): boolean =>
  c + 1 >= FERRY_LANDING.left && c <= FERRY_LANDING.left + FERRY_LANDING.width && r + 1 >= FERRY_LANDING.top && r <= FERRY_LANDING.top + FERRY_LANDING.height;

/** Whether a tile is a bridge, a pier or a jetty. The seafront's boards do not count: they lie buried in sand, except over the river. */
export const isDeck = (c: number, r: number): boolean => tileAt(c, r) === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true);

/** The level a tile lies at before any sand slopes: null for water. */
export function levelAt(c: number, r: number): number | null {
  if (isWet(c, r)) return null;
  return isStreet(c, r) || isDeck(c, r) ? 0 : KERB_RISE;
}

/** Whether a point lies on the ferry's timber landing. */
export const onLanding = (x: number, y: number): boolean => landingDistance(x, y) === 0;
const landingDistance = (x: number, y: number): number => Math.hypot(outside(x, FERRY_LANDING.left, FERRY_LANDING.left + FERRY_LANDING.width), outside(y, FERRY_LANDING.top, FERRY_LANDING.top + FERRY_LANDING.height));

// How far a point is from the nearest deck, up to `DECK_REACH`.
function deckDistance(x: number, y: number): number {
  let best = Math.min(DECK_REACH, landingDistance(x, y));
  for (let r = Math.floor(y) - 1; r <= Math.floor(y) + 1; r++) {
    for (let c = Math.floor(x) - 1; c <= Math.floor(x) + 1; c++) if (isDeck(c, r)) best = Math.min(best, Math.hypot(outside(x, c, c + 1), outside(y, r, r + 1)));
  }
  return best;
}

interface Span {
  readonly a: Vec2;
  readonly b: Vec2;
  /** Set where the beach only begins: the headland's slope grows out of the quay instead of starting all at once. */
  readonly grows: boolean;
}

/** A beach: whether a point is on its sand, and the spans of its waterline under every tile they can matter to. */
interface Beach {
  readonly holds: (x: number, y: number) => boolean;
  readonly edge: ReadonlyMap<number, readonly Span[]>;
}

const SPAN_REACH = Math.ceil(BEACH_WIDTH) + 1;

// Files a waterline by tile. Where a deck covers it there is no edge, so the sand runs on under the boards.
function waterline(line: readonly Vec2[], closed: boolean, grows: (a: Vec2) => boolean): Map<number, Span[]> {
  const edge = new Map<number, Span[]>();
  line.forEach((a, i) => {
    const b = line[i + 1] ?? (closed ? line[0] : undefined);
    if (b === undefined || deckDistance((a.x + b.x) / 2, (a.y + b.y) / 2) < 0.04) return;
    const span = { a, b, grows: grows(a) };
    for (let r = Math.floor(Math.min(a.y, b.y)) - SPAN_REACH; r <= Math.max(a.y, b.y) + SPAN_REACH; r++) {
      for (let c = Math.floor(Math.min(a.x, b.x)) - SPAN_REACH; c <= Math.max(a.x, b.x) + SPAN_REACH; c++) {
        const near = edge.get(r * WIDTH + c);
        if (near === undefined) edge.set(r * WIDTH + c, [span]);
        else near.push(span);
      }
    }
  });
  return edge;
}

function headlandX(y: number): number {
  for (let i = 1; i < WEST_HEADLAND_EDGE.length; i++) {
    const [a, b] = [WEST_HEADLAND_EDGE[i - 1], WEST_HEADLAND_EDGE[i]];
    if (a !== undefined && b !== undefined && y >= a.y && y <= b.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1);
  }
  return WEST;
}

const beaches: readonly Beach[] = [
  ...SHALLOWS_BEACHES.map(({ box, shore }): Beach => ({
    edge: waterline(shore, true, () => false),
    holds: (x, y) => {
      if (x < box.c0 - 1 || x > box.c1 + 2 || y < box.r0 - 1 || y > box.r1 + 2) return false;
      let inside = false;
      shore.forEach((a, i) => {
        const b = shore[(i + 1) % shore.length] ?? a;
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      });
      return inside;
    },
  })),
  {
    edge: waterline(seafrontShorePoints(), false, (a) => a.x <= WEST && a.y < 95.6),
    holds: (x, y) => (x < WEST ? y >= HEADLAND_ROW && y < 95.62 && x > headlandX(y) : y > 80 && y < (seafrontShoreY(Math.min(x, EAST)) ?? -1)),
  },
];

// How far inland of the water's edge a point of a beach lies; nought at the edge and beyond it.
function inland(x: number, y: number): number {
  let deepest = 0;
  for (const { holds, edge } of beaches) {
    if (!holds(x, y)) continue;
    let nearest = SPAN_REACH;
    for (const { a, b, grows } of edge.get(Math.floor(y) * WIDTH + Math.floor(x)) ?? []) {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const u = clamp01(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1));
      const late = grows ? SPAN_REACH * (1 - smooth((y - HEADLAND_ROW) / 1.2)) : 0;
      nearest = Math.min(nearest, late + Math.hypot(x - a.x - u * dx, y - a.y - u * dy));
    }
    deepest = Math.max(deepest, nearest);
  }
  return deepest;
}

/** The height of the sand at a point of a beach, as if nothing but sand lay there: sea level from the water's edge out. */
export function sandHeight(x: number, y: number): number {
  const d = inland(x, y);
  if (d <= 0) return SEA_LEVEL;
  // Nearly flat where the waves run up, steepest halfway, level again at the top.
  const u = clamp01(d / BEACH_WIDTH);
  const h = SEA_LEVEL + (KERB_RISE - SEA_LEVEL) * (0.2 * u + 0.8 * smooth(u));
  const meet = smooth(1 - deckDistance(x, y) / DECK_REACH) * smooth(d / 0.35);
  return h * (1 - meet) + (onLanding(x, y) ? UNDER_LANDING * meet : 0);
}

// Tiles whose ground slopes: the beaches and the ring of water their sand runs out into.
const sloping = new Uint8Array(WIDTH * CITY_MAP.height);
function markSloping(c: number, r: number): void {
  if (isStreet(c, r) || isDeck(c, r)) return;
  const flat = isWet(c, r) ? SEA_LEVEL : KERB_RISE;
  for (let j = 0; j <= SLOPE_CELLS; j++) {
    for (let i = 0; i <= SLOPE_CELLS; i++) {
      if (Math.abs(sandHeight(c + i / SLOPE_CELLS, r + j / SLOPE_CELLS) - flat) < 0.001) continue;
      sloping[r * WIDTH + c] = 1;
      return;
    }
  }
}
for (const { box } of SHALLOWS_BEACHES) {
  for (let r = box.r0 - 1; r <= box.r1 + 1; r++) for (let c = box.c0 - 1; c <= box.c1 + 1; c++) if (isShallowsBeach(c, r) || isWet(c, r)) markSloping(c, r);
}
for (let c = WEST - 1; c <= EAST; c++) {
  const deck = seafrontColumn(Math.max(WEST, c))?.deck ?? 0;
  // West of the shore only the headland's strip is sand, and the river keeps its banks.
  if (seafrontColumn(c)?.bridge !== true) for (let r = c < WEST ? HEADLAND_ROW : deck - 4; r <= deck + 2; r++) markSloping(c, r);
}

/** Whether a tile's ground slopes, so it is drawn in `SLOPE_CELLS` by `SLOPE_CELLS` cells. */
export const slopesAt = (c: number, r: number): boolean => c >= 0 && c < WIDTH && sloping[r * WIDTH + c] === 1;

/** Which quarters of a tile are dry, as 16 bits row by row: all or none of them, except where a beach runs out into the sea. */
export function dryQuarters(c: number, r: number): number {
  if (isDeck(c, r)) return 0;
  if (!slopesAt(c, r)) return isWet(c, r) ? 0 : 0xffff;
  let bits = 0;
  for (let k = 0; k < 16; k++) if (sandHeight(c + ((k % 4) + 0.5) / 4, r + (Math.floor(k / 4) + 0.5) / 4) > SEA_LEVEL + 0.003) bits |= 1 << k;
  return bits;
}

/** How high the ground lies at a point of the map, in tiles: what cars, people and props stand on. Water counts as sea level. */
export function groundHeight(x: number, y: number): number {
  if (onLanding(x, y)) return 0;
  const [c, r] = [Math.floor(x), Math.floor(y)];
  return slopesAt(c, r) ? sandHeight(x, y) : levelAt(c, r) ?? SEA_LEVEL;
}
