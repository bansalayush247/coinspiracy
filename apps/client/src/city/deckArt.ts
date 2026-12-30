// The city's piers and bridges underfoot: boards, asphalt and stone laid as shapes over the painted ground, which is only
// half the screen's resolution, so every plank and kerb stays sharp however close the camera comes.
import { tileAt } from '@byzantine-council/shared';
import { CHUNK, CITY_MAP, dockDeckAt } from '@byzantine-council/shared/city';
import { P } from '../game/isoShapes.js';
import { bridgeKindAt } from '../game/bridgeKind.js';
import { rng } from '../game/groundPaint.js';
import { lit, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { CITY_SAND, isShallowsBeach } from './cityBeach.js';
import { coastWater } from './cityCoast.js';
import { isSeafrontDeck, seafrontBetween } from './citySeafront.js';
import { fill, type G } from './scrapShapes.js';

/** A stretch of ground in tiles. */
export interface Plot {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

// Boards to a tile, and the dark gap between two of them.
const BOARDS = 5;
const GAP = 0.013;
const CEDAR = [0xb98555, 0xc3905e, 0xad784b, 0xc99868, 0xb58150] as const;
const SHADOW = 0x3f2a20;
const NAIL = 0x4a372e;

const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const land = (t: string): boolean => !coastWater(t) && t !== '=';

/** Fills a rectangle on the ground. */
export function pave(g: G, { x0, y0, x1, y1 }: Plot, color: number, alpha = 1): void {
  fill(g, color, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], alpha);
}

/** Lays boards over a rectangle, running across the way people walk it; `along` is that way. */
export function layBoards(g: G, plot: Plot, along: 'x' | 'y', seed: number): void {
  const { x0, y0, x1, y1 } = plot;
  const fine = quality.current !== 'low';
  const rand = rng(seed);
  const length = along === 'x' ? x1 - x0 : y1 - y0;
  const boards = Math.max(1, Math.round(length * BOARDS));
  const step = length / boards;
  pave(g, plot, SHADOW);
  const strip = (a: number, b: number, from: number, to: number, color: number, alpha = 1): void => {
    pave(g, along === 'x' ? { x0: x0 + a, x1: x0 + b, y0: from, y1: to } : { y0: y0 + a, y1: y0 + b, x0: from, x1: to }, color, alpha);
  };
  const [near, far] = along === 'x' ? [y0, y1] : [x0, x1];
  for (let i = 0; i < boards; i++) {
    const base = CEDAR[Math.floor(rand() * CEDAR.length)] ?? 0xb98555;
    const wear = rand();
    const color = wear > 0.5 ? lit(base, (wear - 0.5) * 0.24) : shade(base, (0.5 - wear) * 0.26);
    const [a, b] = [i * step + GAP, (i + 1) * step - GAP];
    strip(a, b, near, far, color);
    if (!fine) continue;
    strip(b - 0.022, b, near, far, shade(color, 0.22), 0.8);
    if (rand() < 0.4) {
      const grain = a + (b - a) * (0.35 + rand() * 0.3);
      strip(grain, grain + 0.008, near + rand() * 0.3, far - rand() * 0.3, shade(color, 0.26), 0.6);
    }
    if (i % 2 === 0) for (const end of [near + 0.09, far - 0.09]) strip((a + b) / 2 - 0.013, (a + b) / 2 + 0.013, end - 0.013, end + 0.013, NAIL, 0.75);
  }
}

// A heavy beam along one side of a deck, or a sleeper where it meets the land.
function beam(g: G, plot: Plot, color = 0x8a5b3b): void {
  pave(g, plot, shade(color, 0.3));
  const { x0, y0, x1, y1 } = plot;
  pave(g, { x0: x0 + 0.012, y0: y0 + 0.012, x1: x1 - 0.012, y1: y1 - 0.012 }, color);
  pave(g, x1 - x0 > y1 - y0 ? { x0, x1, y0: y0 + 0.012, y1: y0 + 0.03 } : { y0, y1, x0: x0 + 0.012, x1: x0 + 0.03 }, lit(color, 0.22));
}

const NEXT = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

// The strip of a tile along the side it shares with a neighbour.
const edgeOf = (c: number, r: number, dc: number, dr: number, width: number): Plot => ({
  x0: dc > 0 ? c + 1 - width : c,
  x1: dc < 0 ? c + width : c + 1,
  y0: dr > 0 ? r + 1 - width : r,
  y1: dr < 0 ? r + width : r + 1,
});

// Sand blown in over the first boards from a beach, thinning as it goes.
function drift(g: G, c: number, r: number, dc: number, dr: number): void {
  for (const [from, to, alpha] of [[0, 0.1, 0.85], [0.1, 0.2, 0.62], [0.2, 0.3, 0.4], [0.3, 0.4, 0.22], [0.4, 0.5, 0.1]] as const) {
    const near = edgeOf(c, r, dc, dr, to);
    pave(g, dc > 0 ? { ...near, x1: c + 1 - from } : dc < 0 ? { ...near, x0: c + from } : dr > 0 ? { ...near, y1: r + 1 - from } : { ...near, y0: r + from }, CITY_SAND, alpha);
  }
}

// Whether people walk a deck tile west to east rather than north to south.
function walkedEastWest(c: number, r: number): boolean {
  const run = (dc: number, dr: number): number => {
    let n = 0;
    while (n < 8 && !coastWater(at(c + dc * (n + 1), r + dr * (n + 1)))) n++;
    return n;
  };
  return run(1, 0) + run(-1, 0) >= run(0, 1) + run(0, -1);
}

function timberTile(g: G, c: number, r: number): void {
  layBoards(g, { x0: c, y0: r, x1: c + 1, y1: r + 1 }, walkedEastWest(c, r) ? 'x' : 'y', c * 811 + r * 977);
  for (const [dc, dr] of NEXT) {
    const t = at(c + dc, r + dr);
    if (coastWater(t)) beam(g, edgeOf(c, r, dc, dr, 0.085));
    else if (land(t)) {
      beam(g, edgeOf(c, r, dc, dr, 0.11), 0x7c5035);
      if (isShallowsBeach(c + dc, r + dr)) drift(g, c, r, dc, dr);
    }
  }
}

// A road bridge: the street's asphalt carried over the water between kerbs of dressed stone.
function roadTile(g: G, c: number, r: number): void {
  const rand = rng(c * 7919 + r * 104729);
  pave(g, { x0: c, y0: r, x1: c + 1, y1: r + 1 }, rand() > 0.5 ? lit(0x4f4c54, 0.03) : 0x4f4c54);
  if (quality.current !== 'low') {
    for (let i = 0; i < 10; i++) {
      const [x, y] = [c + rand() * 0.96, r + rand() * 0.96];
      pave(g, { x0: x, y0: y, x1: x + 0.03, y1: y + 0.02 }, rand() > 0.5 ? 0x2e2b33 : 0x8a868e, 0.3);
    }
  }
  for (const [dc, dr] of NEXT) {
    const t = at(c + dc, r + dr);
    if (t === '=') continue;
    const water = coastWater(t);
    const kerb = edgeOf(c, r, dc, dr, water ? 0.17 : 0.14);
    pave(g, kerb, water ? 0xcfc4b1 : 0xb6ab9a);
    for (const k of [0.25, 0.5, 0.75]) pave(g, dr !== 0 ? { ...kerb, x0: c + k - 0.008, x1: c + k + 0.008 } : { ...kerb, y0: r + k - 0.008, y1: r + k + 0.008 }, 0x7d7263, 0.7);
  }
  if (at(c, r + 1) === '=' && c % 2 === 0) pave(g, { x0: c + 0.1, x1: c + 0.7, y0: r + 0.95, y1: r + 1.05 }, 0xffcf6a, 0.92);
}

// Where the seafront promenade crosses the river, on boards cut to the shore's curve.
function seafrontTimber(g: G, cx: number, cy: number): boolean {
  let any = false;
  for (const { c, edge, inner, bridge } of seafrontBetween(cx * CHUNK, (cx + 1) * CHUNK - 1)) {
    if (!bridge || Math.floor((inner[0]?.y ?? -1) / CHUNK) !== cy) continue;
    any = true;
    const rand = rng(c * 811);
    for (let i = 0; i < edge.length - 1; i++) {
      const [a, b, d, e] = [inner[i], inner[i + 1], edge[i + 1], edge[i]];
      if (a === undefined || b === undefined || d === undefined || e === undefined) continue;
      const tone = CEDAR[Math.floor(rand() * CEDAR.length)] ?? 0xb98555;
      const slip = (p: typeof a, dx: number): ReturnType<typeof P> => P(p.x + dx, p.y);
      fill(g, SHADOW, [P(a.x, a.y), P(b.x, b.y), P(d.x, d.y), P(e.x, e.y)]);
      fill(g, tone, [slip(a, GAP), slip(b, -GAP), slip(d, -GAP), slip(e, GAP)]);
      fill(g, lit(tone, 0.2), [slip(a, GAP), slip(a, GAP + 0.02), slip(e, GAP + 0.02), slip(e, GAP)], 0.8);
      for (const line of [[a, b, 0.09], [e, d, -0.09]] as const) fill(g, 0x8a5b3b, [P(line[0].x, line[0].y), P(line[1].x, line[1].y), P(line[1].x, line[1].y + line[2]), P(line[0].x, line[0].y + line[2])]);
    }
  }
  return any;
}

/** Whether the boards of a timber deck run north to south, across the way people walk it. */
export const boardsRunSouth = (c: number, r: number): boolean => dockDeckAt(c, r) === 'jetty' || walkedEastWest(c, r);

/** Whether a tile is a pier or bridge drawn here: not the beach promenade, and not the docks, which lay their own. */
const ownDeck = (c: number, r: number): boolean => at(c, r) === '=' && dockDeckAt(c, r) === null && !isSeafrontDeck(c, r);

/** Lays the piers and bridges of one chunk; false if it has none. */
export function drawDecks(g: G, cx: number, cy: number): boolean {
  let any = seafrontTimber(g, cx, cy);
  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
      if (!ownDeck(c, r)) continue;
      any = true;
      if (bridgeKindAt(CITY_MAP, c, r) === 'road') roadTile(g, c, r);
      else timberTile(g, c, r);
    }
  }
  return any;
}
