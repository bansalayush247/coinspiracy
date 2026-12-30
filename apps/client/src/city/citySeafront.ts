import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CITY_MAP, FERRY_TUNING, ROAD_COLS } from '@byzantine-council/shared/city';

const START = 40;
const END = CITY_MAP.width - 4;
const ferry = FERRY_TUNING.stops.city.at;
const FERRY_X = ferry.x;
export const FERRY_LANDING = { left: ferry.x - 2.05, top: ferry.y - 1.38, width: 3.68, height: 1.92 };
const outerRows = Array.from({ length: END - START }, (_, i) => CITY_MAP.rows.findLastIndex((row) => row[i + START] === '='));
const outerRow = (c: number): number => outerRows[Math.max(0, Math.min(outerRows.length - 1, c - START))] ?? 100;
const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

// The deck's outer edge at a tile boundary: the lower of the two columns meeting there, so a line between boundaries never cuts a deck tile.
const cornerEdge = (x: number): number => Math.max(outerRow(x - 1), outerRow(x)) + 1;

// Straight lines between the deck's outer corners turn the tile staircase into ramps instead of square notches.
function cornerLine(x: number): number {
  const c = Math.floor(x);
  const a = cornerEdge(c);
  return a + (cornerEdge(c + 1) - a) * (x - c);
}

const SHORE_SOFTEN = 1.5;

function shoreline(x: number): number {
  // A short cosine-weighted average rounds the ramps' knees into one continuous curve.
  let weighted = 0;
  let total = 0;
  for (let k = -12; k <= 12; k++) {
    const offset = (k / 12) * SHORE_SOFTEN;
    const w = 0.5 + 0.5 * Math.cos((offset / SHORE_SOFTEN) * Math.PI);
    weighted += cornerLine(x + offset) * w;
    total += w;
  }
  const endDistance = Math.min(x - START, END - x);
  const bank = outerRow(Math.floor(x)) + 1;
  // Quarter-ellipse wrap around Saltmarket's western headland (START, 96): tapers into a smooth rounded cape without a corner beak.
  const baseEdge = bank + (weighted / total - bank) * smooth(endDistance / 1.4);
  const capeEdge = (() => {
    if (x >= START + 2.4) return baseEdge;
    if (x <= START + 0.02) return 95.62;
    const u = Math.max(0, Math.min(1, (x - START) / 2.4));
    const round = 95.62 + 0.62 * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
    return Math.max(round, baseEdge) * (1 - smooth((u - 0.6) / 0.4)) + baseEdge * smooth((u - 0.6) / 0.4);
  })();
  // A straight berth gives the ferry a clear landing at the centre of the promenade.
  const berth = outerRow(Math.floor(FERRY_X)) + 1;
  const distance = Math.abs(x - FERRY_X);
  const blend = smooth((distance - 0.65) / 2.5);
  return berth + (capeEdge - berth) * blend;
}

export function seafrontSandWidth(x: number): number {
  const pocket = (center: number, extent: number): number => Math.exp(-(((x - center) / extent) ** 2));
  const sand = 1.35 * Math.max(pocket(52, 8.2), 0.85 * pocket(87, 7), 0.9 * pocket(109, 9.5), 0.72 * pocket(42.5, 4));
  return sand * smooth((Math.abs(x - FERRY_X) - 2) / 4) * smooth((END - x) / 3);
}

/**
 * Curved western headland of Saltmarket where the beach wraps seamlessly down the channel edge
 * from the west quay (c = 40, r = 89.6) around the rounded sandy cape into (40, 95.62).
 */
export const WEST_HEADLAND_EDGE: readonly Vec2[] = (() => {
  const knots: readonly Vec2[] = [
    { x: START, y: 89.4 },
    { x: START - 0.2, y: 91.2 },
    { x: START - 0.28, y: 93.1 },
    { x: START - 0.22, y: 94.6 },
    { x: START - 0.08, y: 95.3 },
    { x: START, y: shoreline(START) },
  ];
  const pts: Vec2[] = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    if (!a || !b) continue;
    const p0 = knots[Math.max(0, i - 1)] ?? a;
    const p3 = knots[Math.min(knots.length - 1, i + 2)] ?? b;
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      const t2 = t * t;
      const t3 = t2 * t;
      pts.push({
        x: 0.5 * (2 * a.x + (-p0.x + b.x) * t + (2 * p0.x - 5 * a.x + 4 * b.x - p3.x) * t2 + (-p0.x + 3 * a.x - 3 * b.x + p3.x) * t3),
        y: 0.5 * (2 * a.y + (-p0.y + b.y) * t + (2 * p0.y - 5 * a.y + 4 * b.y - p3.y) * t2 + (-p0.y + 3 * a.y - 3 * b.y + p3.y) * t3),
      });
    }
  }
  pts.push({ x: START, y: shoreline(START) });
  return pts;
})();

/** Continuous distance from `(x, y)` to Saltmarket's south seafront and western headland beach curve. */
export function seafrontBeachDistance(x: number, y: number): number {
  let best = 99;
  const shoreY = seafrontShoreY(x);
  if (shoreY !== undefined) {
    // Only the sea off this shore counts: the same columns also meet the sea at the city's far north edge.
    if (y > shoreY - 10) best = Math.min(best, Math.max(0, y - shoreY));
  }
  if (x <= START + 3 && y >= 88 && y <= 100) {
    for (let i = 0; i < WEST_HEADLAND_EDGE.length - 1; i++) {
      const a = WEST_HEADLAND_EDGE[i];
      const b = WEST_HEADLAND_EDGE[i + 1];
      if (!a || !b) continue;
      const sx = b.x - a.x;
      const sy = b.y - a.y;
      const l2 = sx * sx + sy * sy || 1;
      const u = Math.max(0, Math.min(1, ((x - a.x) * sx + (y - a.y) * sy) / l2));
      const d = Math.hypot(x - (a.x + u * sx), y - (a.y + u * sy));
      if (d < best) best = d;
    }
  }
  return best;
}

export interface SeafrontColumn {
  readonly c: number;
  readonly deck: number;
  readonly edge: readonly Vec2[];
  readonly inner: readonly Vec2[];
  readonly bridge: boolean;
}

const columns: readonly SeafrontColumn[] = outerRows.map((deck, i) => {
  const c = START + i;
  const edge = Array.from({ length: 5 }, (_, j) => ({ x: c + j / 4, y: shoreline(c + j / 4) }));
  const bridge = tileAt(CITY_MAP, c, deck - 2) === '~';
  return { c, deck, edge, inner: edge.map(({ x, y }) => ({ x, y: y - 2 })), bridge };
});

export function seafrontColumn(c: number): SeafrontColumn | undefined {
  return columns[c - START];
}

export function isSeafrontDeck(c: number, r: number): boolean {
  const deck = seafrontColumn(c)?.deck;
  return deck !== undefined && (r === deck || r === deck - 1);
}

/** What would be behind the original landward planks, where the curved deck exposes the ground. */
export function seafrontBank(c: number, r: number): string | undefined {
  const col = seafrontColumn(c);
  return col !== undefined && r === col.deck - 1 ? tileAt(CITY_MAP, c, r - 1) : undefined;
}

/** True on a road column tile just before the beach promenade, where a clean stone kerb ends the asphalt. */
export function seafrontRoadCurbRow(c: number): number | undefined {
  if (!ROAD_COLS.some((rc) => c === rc || c === rc + 1)) return undefined;
  const col = seafrontColumn(c);
  if (col === undefined) return undefined;
  // Find the last ':' tile above deck.
  for (let r = col.deck; r >= col.deck - 4; r--) {
    if (tileAt(CITY_MAP, c, r) === ':') return r + 1;
  }
  return undefined;
}

export function inlandSandAt(c: number, r: number, tile: string): boolean {
  if (tile !== '.' && tile !== ',' && tile !== 'T') return false;
  const col = seafrontColumn(c);
  return col !== undefined && r >= col.deck - 6 && r < col.deck;
}

function shoreHeight(col: SeafrontColumn, x: number): number {
  const sample = (x - col.c) * 4;
  const i = Math.floor(sample);
  const a = col.edge[i]?.y ?? col.deck + 1;
  const b = col.edge[i + 1]?.y ?? a;
  return a + (b - a) * (sample - i);
}

/** Continuous shoreline Y at any x across Saltmarket's south seafront. */
export function seafrontShoreY(x: number): number | undefined {
  const col = seafrontColumn(Math.floor(x));
  return col === undefined ? undefined : shoreHeight(col, x);
}

export function inlandSandOpacity(x: number, y: number): number {
  const cx = x >= START - 1 && x < START && y >= 89.5 && y <= 98 ? START : Math.floor(x);
  const col = seafrontColumn(cx);
  if (col === undefined) return 0;
  const inner = shoreHeight(col, Math.max(START, x)) - 2;
  const width = 2.1 + 0.62 * Math.cos(x * 0.22) + 0.24 * Math.sin(x * 0.69);
  const westReach = x < START + 4 ? 1 - smooth((90 - y) / 2) * (1 - smooth((x - START) / 2)) : 1;
  const eastFade = smooth((END - x) / 1.8);
  return 0.99 * Math.max(westReach * eastFade * smooth((y - inner + width) / 1.15), smooth((y - inner + 0.32) / 0.24));
}

export function wetSandAt(x: number, y: number): number {
  const cx = x >= START - 1 && x < START && y >= 89.2 && y <= 98 ? START : Math.floor(x);
  const col = seafrontColumn(cx);
  if (col === undefined) return 0;
  let distance = shoreHeight(col, Math.max(START, x)) - y;
  if (x <= START + 2 && y >= 89.4 && y <= 97) {
    let westMin = 9;
    for (let i = 0; i < WEST_HEADLAND_EDGE.length - 1; i++) {
      const a = WEST_HEADLAND_EDGE[i];
      const b = WEST_HEADLAND_EDGE[i + 1];
      if (!a || !b) continue;
      const sx = b.x - a.x;
      const sy = b.y - a.y;
      const l2 = sx * sx + sy * sy || 1;
      const u = Math.max(0, Math.min(1, ((x - a.x) * sx + (y - a.y) * sy) / l2));
      const px = a.x + u * sx;
      const py = a.y + u * sy;
      if (x >= px - 0.08) westMin = Math.min(westMin, Math.hypot(x - px, y - py));
    }
    distance = Math.min(distance, westMin);
  }
  const width = 1.05 + 0.2 * Math.sin(x * 0.49) + 0.1 * Math.sin(x * 1.13);
  // Damp sand fades over about a tile, so the swash layers on top grade into it instead of sitting on a band.
  return 0.62 * smooth(1 - distance / width) ** 1.4;
}

export function seafrontBetween(first: number, last: number): readonly SeafrontColumn[] {
  return columns.slice(Math.max(0, first - START), Math.max(0, last + 1 - START));
}

/** The whole Saltmarket shoreline, west headland first, as one open polyline with the sea on its south side. */
export function seafrontShorePoints(): Vec2[] {
  const pts: Vec2[] = [...WEST_HEADLAND_EDGE.slice(0, -1)];
  for (const { edge } of seafrontBetween(0, CITY_MAP.width)) {
    for (const p of edge) {
      const tail = pts.at(-1);
      if (tail === undefined || Math.hypot(p.x - tail.x, p.y - tail.y) > 0.05) pts.push(p);
    }
  }
  return pts;
}

/** True where no bridge railing or lantern belongs: along the promenade beach and around the ferry's landing. */
export const isCityBridgeRailExcluded = (c: number, r: number): boolean =>
  (isSeafrontDeck(c, r) && seafrontColumn(c)?.bridge !== true) ||
  (c + 0.5 >= FERRY_LANDING.left - 0.5 &&
    c + 0.5 <= FERRY_LANDING.left + FERRY_LANDING.width + 0.5 &&
    r + 0.5 >= FERRY_LANDING.top - 0.5 &&
    r + 0.5 <= FERRY_LANDING.top + FERRY_LANDING.height + 0.5);

/** True where no surf belongs on the seafront: under bridges, at the ferry berth and along the west quay. */
export function seafrontSurfSkip(x: number, y: number): boolean {
  if (seafrontColumn(Math.floor(x))?.bridge === true) return true;
  if (x >= FERRY_LANDING.left - 0.25 && x <= FERRY_LANDING.left + FERRY_LANDING.width + 0.25 && y >= FERRY_LANDING.top - 0.25) return true;
  return x < 40.05 && y < 89.8;
}
