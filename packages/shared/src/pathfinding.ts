// Tile pathfinding for practice bots: A* over walkable tiles with clearance for the player's square
// footprint, round what stands on the ground too, then string-pulled into straight segments. Bounded and deterministic.
import { isWalkableTile, type CitadelMap, type Solids, type Vec2 } from './map.js';
import { PLAYER_RADIUS, PLAYER_SPEED, TICK_SECONDS } from './movement.js';
import { err, ok, type Result } from './result.js';

// Largest grid a search allocates for.
export const MAX_PATH_TILES = 65_536;
// Largest footprint half-width a search accepts; a tile centre must fit the footprint.
export const MAX_PATH_RADIUS = 0.4;
// Extra room a smoothed segment keeps from walls, so axis-by-axis steps and waypoint corner cuts stay clear.
export const PATH_CLEARANCE = 0.14;
// Spacing of footprint samples along a segment.
export const SEGMENT_STEP = 0.05;
// Largest goal radius findPathNear accepts.
export const MAX_NEAR_RANGE = 8;
/** Largest extra share a `PathOptions.weight` answer adds to a step; bigger answers count as this. */
export const MAX_TILE_WEIGHT = 100;

// Checked half-width never reaches half a tile, so one-tile corridors stay passable on their centre line.
const MAX_SEGMENT_HALF = 0.44;
const STRAIGHT = 10;
const DIAGONAL = 14;
const SAME_POINT = 1e-9;
// How much rounding may add to a shortcut's time on weighted ground, in tiles, and it still counts as no longer.
const COST_SLACK = 1e-9;
// Where on a tile a path may stand when something stands on its centre, nearest first, in a fixed order.
const SPOT_TRIES: readonly (readonly [number, number])[] = [[0, 0], ...[0.1, 0.18, 0.25].flatMap((d) => [[0, -d], [d, 0], [0, d], [-d, 0]] as const), ...[[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u = 0, v = 0]) => [u * 0.15, v * 0.15] as const)];
// N, E, S, W, then the diagonals; fixed so results never depend on anything else.
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

export interface PathOptions {
  // Extra blocked tiles on top of the map, e.g. closed doors; called with integer tile coordinates.
  readonly blocked?: (col: number, row: number) => boolean;
  // Half-width of the walker's square footprint, in tiles.
  readonly radius?: number;
  // Most tiles the search may expand before giving up.
  readonly maxExpansions?: number;
  // String-pull the tile path into straight segments.
  readonly smooth?: boolean;
  /**
   * How much longer than its length the stretch of a walk on a tile counts, as a share of it: 0 for none, up to
   * MAX_TILE_WEIGHT. The search goes round such ground where a short enough way round exists but never treats it as
   * closed, and smoothing never adds to the time spent on it. Called with integer tile coordinates, at most once a tile
   * a search; an answer that is not a positive number counts as 0.
   */
  readonly weight?: (col: number, row: number) => number;
}

export type PathError = 'invalidInput' | 'startBlocked' | 'goalBlocked' | 'noPath' | 'searchLimit';
export type PathResult = Result<Vec2[], PathError>;

interface Settings {
  readonly radius: number;
  // Half-width used for segment checks: footprint, clearance and the sampling allowance.
  readonly segmentHalf: number;
  readonly maxExpansions: number;
  readonly smooth: boolean;
}

function validMap(map: CitadelMap): boolean {
  const { width, height } = map;
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width > 0 &&
    height > 0 &&
    width * height <= MAX_PATH_TILES &&
    map.rows.length === height
  );
}

function settings(map: CitadelMap, options: PathOptions): Settings | null {
  const radius = options.radius ?? PLAYER_RADIUS;
  if (!Number.isFinite(radius) || radius < 0 || radius > MAX_PATH_RADIUS) return null;
  const tiles = map.width * map.height;
  const maxExpansions = options.maxExpansions ?? tiles;
  if (!Number.isSafeInteger(maxExpansions) || maxExpansions < 1) return null;
  return {
    radius,
    segmentHalf: Math.min(radius + PATH_CLEARANCE, MAX_SEGMENT_HALF) + SEGMENT_STEP / 2,
    maxExpansions: Math.min(maxExpansions, tiles),
    smooth: options.smooth ?? true,
  };
}

function standingFor(map: CitadelMap, set: Settings): Standing | null {
  return map.solids === undefined ? null : { solids: map.solids, radius: set.radius };
}

function finitePoint(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}

function insideGrid(map: CitadelMap, p: Vec2): boolean {
  return finitePoint(p) && p.x >= 0 && p.y >= 0 && p.x < map.width && p.y < map.height;
}

function center(col: number, row: number): Vec2 {
  return { x: col + 0.5, y: row + 0.5 };
}

function octile(dc: number, dr: number): number {
  const a = Math.abs(dc);
  const b = Math.abs(dr);
  return STRAIGHT * Math.max(a, b) + (DIAGONAL - STRAIGHT) * Math.min(a, b);
}

// Walkable tiles per map (1 open, 2 blocked), worked out once: maps are frozen, so the object is a safe key.
const WALKABLE = new WeakMap<CitadelMap, Uint8Array>();

function walkable(map: CitadelMap): Uint8Array {
  let cells = WALKABLE.get(map);
  if (cells === undefined) {
    cells = new Uint8Array(map.width * map.height);
    for (let row = 0; row < map.height; row++) {
      for (let col = 0; col < map.width; col++) cells[row * map.width + col] = isWalkableTile(map, col, row) ? 1 : 2;
    }
    WALKABLE.set(map, cells);
  }
  return cells;
}

// What stands on the ground for a walker of a given half-width, or nothing: sight lines look past it.
interface Standing {
  readonly solids: Solids;
  readonly radius: number;
}

// Where on each tile a path stands, worked out when first asked: 0 unknown, 1 found (x, y in `at`), 2 nowhere.
interface Spots {
  readonly seen: Uint8Array;
  readonly at: Float64Array;
}

// Spots per map and walker half-width, kept between searches that add no predicate of their own.
const SPOTS = new WeakMap<CitadelMap, Map<number, Spots>>();

function newSpots(map: CitadelMap): Spots {
  return { seen: new Uint8Array(map.width * map.height), at: new Float64Array(map.width * map.height * 2) };
}

function sharedSpots(map: CitadelMap, radius: number): Spots {
  const byRadius = SPOTS.get(map) ?? new Map<number, Spots>();
  SPOTS.set(map, byRadius);
  const found = byRadius.get(radius) ?? newSpots(map);
  byRadius.set(radius, found);
  return found;
}

// Per-search view of the map: walkability plus the extra predicate, each extra-predicate tile asked at most once.
class Grid {
  readonly width: number;
  readonly height: number;
  readonly #walk: Uint8Array;
  // Extra-predicate answers: 0 unknown, 1 open, 2 blocked; only kept when there is a predicate.
  readonly #known: Uint8Array | null;
  // Weight answers per tile, NaN until asked; only kept when there is a weight.
  readonly #weights: Float64Array | null;
  #spots: Spots | null = null;

  constructor(
    readonly map: CitadelMap,
    readonly blocked: ((col: number, row: number) => boolean) | undefined,
    // Tile index exempt from the extra predicate (the walker's own tile), or -1.
    readonly exempt = -1,
    readonly standing: Standing | null = null,
    readonly weigh?: (col: number, row: number) => number,
  ) {
    this.width = map.width;
    this.height = map.height;
    this.#walk = walkable(map);
    this.#known = blocked === undefined ? null : new Uint8Array(map.width * map.height);
    this.#weights = weigh === undefined ? null : new Float64Array(map.width * map.height).fill(Number.NaN);
  }

  get weighted(): boolean {
    return this.#weights !== null;
  }

  // The extra share a step onto a tile counts for; 0 off the grid or without a weight.
  weight(col: number, row: number): number {
    const weights = this.#weights;
    if (weights === null || this.weigh === undefined || col < 0 || row < 0 || col >= this.width || row >= this.height) return 0;
    const i = this.index(col, row);
    const known = weights[i] ?? 0;
    if (!Number.isNaN(known)) return known;
    const asked = this.weigh(col, row);
    const w = asked > 0 ? Math.min(asked, MAX_TILE_WEIGHT) : 0;
    weights[i] = w;
    return w;
  }

  // What the straight line from `a` to `b` adds to its length on weighted ground: each tile's stretch times its weight.
  extra(a: Vec2, b: Vec2): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length <= SAME_POINT) return 0;
    let col = Math.floor(a.x);
    let row = Math.floor(a.y);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const spanX = dx === 0 ? Number.POSITIVE_INFINITY : 1 / Math.abs(dx);
    const spanY = dy === 0 ? Number.POSITIVE_INFINITY : 1 / Math.abs(dy);
    let nextX = dx === 0 ? Number.POSITIVE_INFINITY : (dx > 0 ? col + 1 - a.x : a.x - col) * spanX;
    let nextY = dy === 0 ? Number.POSITIVE_INFINITY : (dy > 0 ? row + 1 - a.y : a.y - row) * spanY;
    let t = 0;
    let total = 0;
    while (t < 1) {
      const end = Math.min(nextX, nextY, 1);
      total += (end - t) * this.weight(col, row);
      t = end;
      if (nextX <= nextY) {
        col += stepX;
        nextX += spanX;
      } else {
        row += stepY;
        nextY += spanY;
      }
    }
    return total * length;
  }

  index(col: number, row: number): number {
    return row * this.width + col;
  }

  open(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return false;
    const i = this.index(col, row);
    if (this.#walk[i] !== 1) return false;
    const known = this.#known;
    if (known === null || this.blocked === undefined || i === this.exempt) return true;
    const seen = known[i] ?? 0;
    if (seen !== 0) return seen === 1;
    const free = !this.blocked(col, row);
    known[i] = free ? 1 : 2;
    return free;
  }

  // A tile a path may step on: open, with room for the walker somewhere on it among what stands there.
  node(col: number, row: number): boolean {
    return this.open(col, row) && this.spot(col, row) !== null;
  }

  // Where on a tile a path stands: its centre, else the first clear SPOT_TRIES offset; null if none, but never on the walker's own tile.
  spot(col: number, row: number): Vec2 | null {
    const standing = this.standing;
    const middle = center(col, row);
    if (standing === null) return middle;
    this.#spots ??= this.blocked === undefined ? sharedSpots(this.map, standing.radius) : newSpots(this.map);
    const { seen: spots, at } = this.#spots;
    const i = this.index(col, row);
    const seen = spots[i] ?? 0;
    if (seen === 1) return { x: at[i * 2] ?? middle.x, y: at[i * 2 + 1] ?? middle.y };
    if (seen === 2) return i === this.exempt ? middle : null;
    const r = standing.radius;
    const bare = !standing.solids.near(col - r, row - r, col + 1 + r, row + 1 + r);
    const found = bare ? middle : (SPOT_TRIES.map(([dx, dy]) => ({ x: middle.x + dx, y: middle.y + dy })).find((p) => this.clear(p, r)) ?? null);
    spots[i] = found === null ? 2 : 1;
    if (found !== null) at.set([found.x, found.y], i * 2);
    return found ?? (i === this.exempt ? middle : null);
  }

  // Nothing standing on the ground is in the way of a footprint of half-width `half` at (x, y).
  #standingClear(x: number, y: number, half: number): boolean {
    return this.standing === null || !this.standing.solids.blocks({ x, y }, half);
  }

  // A walker can go straight from where a path stands on one tile to where it stands on a neighbour, clear all the way.
  passes(col: number, row: number, nc: number, nr: number): boolean {
    const standing = this.standing;
    if (standing === null) return true;
    const { solids, radius } = standing;
    const a = this.spot(col, row) ?? center(col, row);
    const b = this.spot(nc, nr) ?? center(nc, nr);
    const middles = a.x === col + 0.5 && a.y === row + 0.5 && b.x === nc + 0.5 && b.y === nr + 0.5;
    if (middles && !solids.near(Math.min(a.x, b.x) - radius, Math.min(a.y, b.y) - radius, Math.max(a.x, b.x) + radius, Math.max(a.y, b.y) + radius)) return true;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / SEGMENT_STEP);
    for (let s = 1; s < steps; s++) if (!this.clear({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps }, radius)) return false;
    return true;
  }

  #box(minCol: number, maxCol: number, minRow: number, maxRow: number): boolean {
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (!this.open(col, row)) return false;
      }
    }
    return true;
  }

  // Square footprint of half-width `half` at `pos` overlaps only open tiles, and nothing standing on them.
  clear(pos: Vec2, half: number): boolean {
    return this.#box(Math.floor(pos.x - half), Math.floor(pos.x + half), Math.floor(pos.y - half), Math.floor(pos.y + half)) && this.#standingClear(pos.x, pos.y, half);
  }

  // Samples a ray until the footprint leaves the map or hits a blocked tile, re-testing only when the covered tiles
  // change. Sample s sits at a + d·(s / steps), or a + d·s when `perStep`; returns the last clear sample (first - 1
  // if none is clear).
  clearRun(ax: number, ay: number, dx: number, dy: number, steps: number, half: number, first: number, perStep: boolean): number {
    let c0 = Number.NaN;
    let c1 = Number.NaN;
    let r0 = Number.NaN;
    let r1 = Number.NaN;
    for (let s = first; s <= steps; s++) {
      const t = perStep ? s : s / steps;
      const x = ax + dx * t;
      const y = ay + dy * t;
      if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return s - 1;
      const n0 = Math.floor(x - half);
      const n1 = Math.floor(x + half);
      const m0 = Math.floor(y - half);
      const m1 = Math.floor(y + half);
      if (!this.#standingClear(x, y, half)) return s - 1;
      if (n0 === c0 && n1 === c1 && m0 === r0 && m1 === r1) continue;
      c0 = n0;
      c1 = n1;
      r0 = m0;
      r1 = m1;
      if (!this.#box(n0, n1, m0, m1)) return s - 1;
    }
    return steps;
  }

  // Every sample is at most half a step from any point of the segment; segmentHalf already allows for that.
  clearSegment(a: Vec2, b: Vec2, half: number): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SEGMENT_STEP));
    return this.clearRun(a.x, a.y, dx, dy, steps, half, 0, false) === steps;
  }
}

interface OpenEntry {
  readonly f: number;
  readonly h: number;
  readonly seq: number;
  readonly tile: number;
}

// Min-heap of open tiles by f, then h, then insertion order, so ties resolve the same way every time.
class OpenHeap {
  readonly #items: OpenEntry[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(entry: OpenEntry): void {
    const items = this.#items;
    items.push(entry);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const p = items[parent];
      if (p === undefined || !before(entry, p)) break;
      items[i] = p;
      i = parent;
    }
    items[i] = entry;
  }

  pop(): OpenEntry | undefined {
    const items = this.#items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) return top;
    let i = 0;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let best = i;
      let bestItem = last;
      const l = items[left];
      const r = items[right];
      if (l !== undefined && before(l, bestItem)) {
        best = left;
        bestItem = l;
      }
      if (r !== undefined && before(r, bestItem)) {
        best = right;
        bestItem = r;
      }
      if (best === i) break;
      items[i] = bestItem;
      i = best;
    }
    items[i] = last;
    return top;
  }
}

function before(a: OpenEntry, b: OpenEntry): boolean {
  if (a.f !== b.f) return a.f < b.f;
  if (a.h !== b.h) return a.h < b.h;
  return a.seq < b.seq;
}

// Search buffers reused across calls of one map size; a tile's cost and parent count only when its stamp is this
// search's generation, so nothing is cleared between searches. Searches never nest, so one set per size is enough.
interface Scratch {
  gen: number;
  readonly stamp: Uint32Array;
  readonly closed: Uint32Array;
  readonly cost: Int32Array;
  readonly parent: Int32Array;
}
const SCRATCH = new Map<number, Scratch>();

function scratch(size: number): Scratch {
  let s = SCRATCH.get(size);
  if (s === undefined) {
    s = { gen: 0, stamp: new Uint32Array(size), closed: new Uint32Array(size), cost: new Int32Array(size), parent: new Int32Array(size) };
    SCRATCH.set(size, s);
  }
  if (s.gen === 0xffffffff) {
    s.stamp.fill(0);
    s.closed.fill(0);
    s.gen = 0;
  }
  s.gen += 1;
  return s;
}

// A* from `start` to any tile `isGoal` accepts; returns tile indexes from start to goal.
function search(
  grid: Grid,
  start: number,
  isGoal: (tile: number) => boolean,
  heuristic: (col: number, row: number) => number,
  maxExpansions: number,
): Result<number[], PathError> {
  const { gen, stamp, closed, cost, parent } = scratch(grid.width * grid.height);
  const heap = new OpenHeap();
  const weighted = grid.weighted;
  let seq = 0;
  let expanded = 0;
  const startCol = start % grid.width;
  const startRow = Math.floor(start / grid.width);
  const h0 = heuristic(startCol, startRow);
  stamp[start] = gen;
  cost[start] = 0;
  parent[start] = -1;
  heap.push({ f: h0, h: h0, seq: seq++, tile: start });

  for (let entry = heap.pop(); entry !== undefined; entry = heap.pop()) {
    const tile = entry.tile;
    if (closed[tile] === gen) continue;
    if (isGoal(tile)) return ok(trace(parent, tile));
    if (expanded >= maxExpansions) return err('searchLimit');
    expanded += 1;
    closed[tile] = gen;
    const col = tile % grid.width;
    const row = Math.floor(tile / grid.width);
    const g = cost[tile] ?? 0;
    const here = weighted ? grid.weight(col, row) : 0;
    for (const [dc, dr] of DIRECTIONS) {
      const nc = col + dc;
      const nr = row + dr;
      if (!grid.node(nc, nr)) continue;
      const diagonal = dc !== 0 && dr !== 0;
      // No corner cutting: a diagonal step sweeps the footprint across both side tiles.
      if (diagonal && (!grid.open(col + dc, row) || !grid.open(col, row + dr))) continue;
      if (!grid.passes(col, row, nc, nr)) continue;
      const next = grid.index(nc, nr);
      if (closed[next] === gen) continue;
      const step = diagonal ? DIAGONAL : STRAIGHT;
      // Half a step lies on each tile; weights only ever add, so the octile heuristic stays admissible and consistent.
      const g2 = g + (weighted ? step + Math.round((step * (here + grid.weight(nc, nr))) / 2) : step);
      const known = stamp[next] === gen ? (cost[next] ?? -1) : -1;
      if (known !== -1 && known <= g2) continue;
      stamp[next] = gen;
      cost[next] = g2;
      parent[next] = tile;
      const h = heuristic(nc, nr);
      heap.push({ f: g2 + h, h, seq: seq++, tile: next });
    }
  }
  return err('noPath');
}

function trace(parent: Int32Array, goal: number): number[] {
  const tiles = [goal];
  for (let at = parent[goal] ?? -1; at !== -1; at = parent[at] ?? -1) tiles.push(at);
  return tiles.reverse();
}

// Greedy string pulling from the walker's real position; a waypoint is skipped only over a clear segment that adds no time on weighted ground.
function pull(grid: Grid, from: Vec2, points: readonly Vec2[], half: number): Vec2[] {
  const out: Vec2[] = [];
  const weighted = grid.weighted;
  let anchor = from;
  let i = 0;
  while (i < points.length) {
    const first = points[i];
    if (first === undefined) break;
    if (Math.hypot(first.x - anchor.x, first.y - anchor.y) <= SAME_POINT) {
      i += 1;
      continue;
    }
    let j = i;
    if (grid.clearSegment(anchor, first, half)) {
      let along = weighted ? grid.extra(anchor, first) : 0;
      for (let k = i + 1; k < points.length; k++) {
        const candidate = points[k];
        if (candidate === undefined || !grid.clearSegment(anchor, candidate, half)) break;
        if (weighted) {
          along += grid.extra(points[k - 1] ?? anchor, candidate);
          if (grid.extra(anchor, candidate) > along + COST_SLACK) break;
        }
        j = k;
      }
    }
    // A step to the next tile's spot is always safe, even when the margin check is too strict for it.
    const chosen = points[j] ?? first;
    out.push(chosen);
    anchor = chosen;
    i = j + 1;
  }
  return out;
}

function raw(from: Vec2, points: readonly Vec2[]): Vec2[] {
  return points.filter((p, i) => i > 0 || Math.hypot(p.x - from.x, p.y - from.y) > SAME_POINT);
}

function startTile(map: CitadelMap, from: Vec2): { col: number; row: number } | null {
  const col = Math.floor(from.x);
  const row = Math.floor(from.y);
  return isWalkableTile(map, col, row) ? { col, row } : null;
}

// Waypoints from `from` to the point `to`; empty when already there.
export function findPath(map: CitadelMap, from: Vec2, to: Vec2, options: PathOptions = {}): PathResult {
  const set = validMap(map) ? settings(map, options) : null;
  if (set === null || !insideGrid(map, from) || !insideGrid(map, to)) return err('invalidInput');
  const start = startTile(map, from);
  if (start === null) return err('startBlocked');
  const grid = new Grid(map, options.blocked, start.row * map.width + start.col, standingFor(map, set), options.weight);
  if (!grid.clear(to, set.radius)) return err('goalBlocked');
  const goalCol = Math.floor(to.x);
  const goalRow = Math.floor(to.y);
  const goal = grid.index(goalCol, goalRow);
  const found = search(
    grid,
    grid.index(start.col, start.row),
    (tile) => tile === goal,
    (col, row) => octile(goalCol - col, goalRow - row),
    set.maxExpansions,
  );
  if (!found.ok) return found;
  const points = found.value.map((tile) => grid.spot(tile % map.width, Math.floor(tile / map.width)) ?? center(tile % map.width, Math.floor(tile / map.width)));
  // The goal point replaces the goal tile's centre when they coincide.
  const last = points[points.length - 1];
  if (last !== undefined && Math.hypot(last.x - to.x, last.y - to.y) <= SAME_POINT) points.pop();
  points.push({ x: to.x, y: to.y });
  return ok(set.smooth ? pull(grid, from, points, set.segmentHalf) : raw(from, points));
}

// Waypoints from `from` to the nearest open tile whose centre is within `range` of `target`
// (e.g. a station, which itself blocks); empty when `from` is already within range.
export function findPathNear(
  map: CitadelMap,
  from: Vec2,
  target: Vec2,
  range: number,
  options: PathOptions = {},
): PathResult {
  const set = validMap(map) ? settings(map, options) : null;
  if (set === null || !insideGrid(map, from) || !finitePoint(target)) return err('invalidInput');
  if (!Number.isFinite(range) || range <= 0 || range > MAX_NEAR_RANGE) return err('invalidInput');
  const start = startTile(map, from);
  if (start === null) return err('startBlocked');
  if (Math.hypot(from.x - target.x, from.y - target.y) <= range) return ok([]);
  const grid = new Grid(map, options.blocked, start.row * map.width + start.col, standingFor(map, set), options.weight);
  const targetCol = Math.floor(target.x);
  const targetRow = Math.floor(target.y);
  const goals = new Set<number>();
  let spread = 0;
  for (let row = Math.floor(target.y - range); row <= Math.floor(target.y + range); row++) {
    for (let col = Math.floor(target.x - range); col <= Math.floor(target.x + range); col++) {
      const c = center(col, row);
      if (Math.hypot(c.x - target.x, c.y - target.y) > range || !grid.node(col, row)) continue;
      goals.add(grid.index(col, row));
      spread = Math.max(spread, octile(col - targetCol, row - targetRow));
    }
  }
  if (goals.size === 0) return err('goalBlocked');
  const found = search(
    grid,
    grid.index(start.col, start.row),
    (tile) => goals.has(tile),
    // Admissible and consistent: every goal lies within `spread` of the target tile.
    (col, row) => Math.max(0, octile(targetCol - col, targetRow - row) - spread),
    set.maxExpansions,
  );
  if (!found.ok) return found;
  const points = found.value.map((tile) => grid.spot(tile % map.width, Math.floor(tile / map.width)) ?? center(tile % map.width, Math.floor(tile / map.width)));
  return ok(set.smooth ? pull(grid, from, points, set.segmentHalf) : raw(from, points));
}

// The walker's footprint fits at `pos` (walkable, clear of what stands on the ground, not extra-blocked).
export function canStand(map: CitadelMap, pos: Vec2, options: PathOptions = {}): boolean {
  const set = validMap(map) ? settings(map, options) : null;
  if (set === null || !insideGrid(map, pos)) return false;
  return new Grid(map, options.blocked, -1, standingFor(map, set)).clear(pos, set.radius);
}

/**
 * Every tile whose centre a walker starting at `from` can reach by the moves `findPath` takes, as 1 in a tile-indexed
 * array (row * width + col); all 0 when `from` is not on open ground. For checking that nothing seals a place off.
 */
export function reachableTiles(map: CitadelMap, from: Vec2, options: PathOptions = {}): Uint8Array {
  const set = validMap(map) ? settings(map, options) : null;
  const out = new Uint8Array(Math.max(0, map.width * map.height));
  if (set === null || !insideGrid(map, from)) return out;
  const start = startTile(map, from);
  if (start === null) return out;
  const grid = new Grid(map, options.blocked, start.row * map.width + start.col, standingFor(map, set));
  const queue = [grid.index(start.col, start.row)];
  out[queue[0] ?? 0] = 1;
  for (let k = 0; k < queue.length; k++) {
    const tile = queue[k] ?? 0;
    const col = tile % map.width;
    const row = Math.floor(tile / map.width);
    for (const [dc, dr] of DIRECTIONS) {
      const [nc, nr] = [col + dc, row + dr];
      if (!grid.node(nc, nr) || out[grid.index(nc, nr)] === 1) continue;
      if (dc !== 0 && dr !== 0 && (!grid.open(col + dc, row) || !grid.open(col, row + dr))) continue;
      if (!grid.passes(col, row, nc, nr)) continue;
      out[grid.index(nc, nr)] = 1;
      queue.push(grid.index(nc, nr));
    }
  }
  return out;
}

/** Spacing of the points `reachableSpots` tries, in tiles: finer than the narrowest gap a walker can squeeze through. */
export const SPOT_STEP = 0.1;

/**
 * Every point on a grid `SPOT_STEP` apart (point i at x = (i % n) * SPOT_STEP, y = floor(i / n) * SPOT_STEP, with n =
 * width / SPOT_STEP) that a walker starting at `from` can reach by small straight steps, its footprint clear of walls
 * and of what stands on the ground the whole way: 1 reached, 2 tried and blocked, 0 never reached. Finer than
 * `reachableTiles`, it finds every spot a player could walk to, for checking that nothing walls anyone in.
 */
export function reachableSpots(map: CitadelMap, from: Vec2, options: PathOptions = {}): Uint8Array {
  const set = validMap(map) ? settings(map, options) : null;
  const n = Math.round(map.width / SPOT_STEP);
  const rows = Math.round(map.height / SPOT_STEP);
  const seen = new Uint8Array(n * rows);
  if (set === null || !insideGrid(map, from)) return seen;
  const grid = new Grid(map, options.blocked, -1, standingFor(map, set));
  const first = Math.round(from.x / SPOT_STEP) + Math.round(from.y / SPOT_STEP) * n;
  if (!grid.clear({ x: (first % n) * SPOT_STEP, y: Math.floor(first / n) * SPOT_STEP }, set.radius)) return seen;
  const queue = [first];
  seen[first] = 1;
  for (let k = 0; k < queue.length; k++) {
    const at = queue[k] ?? 0;
    const [i, j] = [at % n, Math.floor(at / n)];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [ni, nj] = [i + di, j + dj];
      if (ni < 0 || nj < 0 || ni >= n || nj >= rows || seen[nj * n + ni] !== 0) continue;
      const free = grid.clear({ x: ni * SPOT_STEP, y: nj * SPOT_STEP }, set.radius);
      seen[nj * n + ni] = free ? 1 : 2;
      if (free) queue.push(nj * n + ni);
    }
  }
  return seen;
}

// A straight look from `a` to `b` keeps the footprint plus PATH_CLEARANCE off every blocked tile; what stands on the
// ground (a café table, a post) is seen past, so this is for sight lines rather than walks.
export function isClearSegment(map: CitadelMap, a: Vec2, b: Vec2, options: PathOptions = {}): boolean {
  const set = validMap(map) ? settings(map, options) : null;
  if (set === null || !insideGrid(map, a) || !insideGrid(map, b)) return false;
  return new Grid(map, options.blocked).clearSegment(a, b, set.segmentHalf);
}

/** How far each ray from `eye` (one per angle, radians) stays an `isClearSegment` walk, up to `max` tiles. */
export function clearReaches(map: CitadelMap, eye: Vec2, angles: readonly number[], max: number, options: PathOptions = {}): number[] {
  const set = validMap(map) ? settings(map, options) : null;
  if (set === null || !insideGrid(map, eye) || !Number.isFinite(max) || max <= 0) return angles.map(() => 0);
  const grid = new Grid(map, options.blocked);
  if (!grid.clear(eye, set.segmentHalf)) return angles.map(() => 0);
  const steps = Math.ceil(max / SEGMENT_STEP);
  return angles.map((angle) => {
    const last = grid.clearRun(eye.x, eye.y, (Math.cos(angle) * max) / steps, (Math.sin(angle) * max) / steps, steps, set.segmentHalf, 1, true);
    return last === steps ? max : (last * max) / steps;
  });
}

// One tick's move input straight at `target`, shortened on the last step so the walker stops on it.
export function steerInput(pos: Vec2, target: Vec2): Vec2 {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist <= SAME_POINT) return { x: 0, y: 0 };
  const factor = Math.min(1, dist / (PLAYER_SPEED * TICK_SECONDS));
  return { x: clampUnit((dx / dist) * factor), y: clampUnit((dy / dist) * factor) };
}

// Move payloads must stay within [-1, 1] even after rounding.
function clampUnit(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

// Path length in tiles from `from` through each waypoint.
export function pathLength(from: Vec2, path: readonly Vec2[]): number {
  let total = 0;
  let at = from;
  for (const p of path) {
    total += Math.hypot(p.x - at.x, p.y - at.y);
    at = p;
  }
  return total;
}
