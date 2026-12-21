// Finds what the street view stands up on open ground, for the shared city/data/props.json both sides walk round.
import { tileAt, type CitadelMap, type Vec2 } from '@byzantine-council/shared';
import { CHUNK, CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_SPAWNS, CITY_WALKABLE, CITY_WIDTH, FERRY_TUNING, LOOSE_CARGO, PROP_KINDS, PropGrid, propBounds, type CityProp, type PropKind } from '@byzantine-council/shared/city';
import { SPOT_STEP, canStand, reachableSpots } from '@byzantine-council/shared/pathfinding';
import { drawLooseCargo } from '../city/containerArt.js';
import { drawShoreRocks } from '../city/gullmoorGround.js';
import { quayFixtures } from '../city/quayArt.js';
import { terminalParts } from '../city/terminalArt.js';
import { CITY_PIER, drawDepartureBoard, drawPierKit } from '../ferry/ferryDock.js';
import { quality } from '../game/quality.js';
import { buildingShapes, facingSouth } from './cityMesh.js';
import { SolidPen, type Shape } from './solidPen.js';

type G = Parameters<Parameters<SolidPen['draw']>[0]>[0];

/** What counts as standing in the way, in tiles. */
export const STANDING = {
  /** A piece counts when it comes lower than this over the ground: an awning or a parasol's canopy is overhead. */
  waist: 0.5,
  /** A group of pieces counts only when something of it rises higher than this: kerbs, steps and mats are walked over. */
  step: 0.12,
  /** Pieces closer than this belong to one thing. */
  join: 0.01,
  /** A thing counts only when it is at least this wide one way or the other. */
  reach: 0.04,
  /** And at least this deep the other way: a flat pane or board standing edge-on, such as glazing, has no footprint. */
  thin: 0.01,
  /** Nor where it only hugs a wall or a building, coming out less than this from it: a hedge at the foot of a front. */
  hug: 0.1,
  /** A thing no wider than this, and no more than `roundSquare` times as wide as it is deep, is kept round; others as boxes. */
  roundMost: 0.7,
  roundSquare: 1.6,
  /** Paint fainter than this is a shadow or a glow, not something solid. */
  faint: 0.5,
  /** Positions are kept to this many decimals, always rounded outwards. */
  places: 3,
} as const;

interface Piece {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly low: number;
  readonly high: number;
}

// A drawn shape's outline on the ground and how high it goes; a sticker turns to face the viewer, so it is as deep as wide.
function pieceOf(shape: Shape, dx: number, dy: number): Piece | null {
  if (shape.alpha < STANDING.faint || (shape.kind === 'sticker' && shape.halo)) return null;
  if (shape.kind === 'sticker') {
    const half = Math.max(...shape.pts.map(([u]) => Math.abs(u)));
    const vs = shape.pts.map(([, v]) => shape.at[2] + v);
    return { x0: shape.at[0] + dx - half, y0: shape.at[1] + dy - half, x1: shape.at[0] + dx + half, y1: shape.at[1] + dy + half, low: Math.min(...vs), high: Math.max(...vs) };
  }
  const pts = shape.kind === 'rod' ? [shape.a, shape.b] : shape.pts;
  const pad = shape.kind === 'rod' ? shape.width / 2 : 0;
  const xs = pts.map((p) => p[0] + dx);
  const ys = pts.map((p) => p[1] + dy);
  const zs = pts.map((p) => p[2]);
  return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad, low: Math.min(...zs), high: Math.max(...zs) };
}

const touching = (a: Piece, b: Piece): boolean => a.x0 <= b.x1 + STANDING.join && b.x0 <= a.x1 + STANDING.join && a.y0 <= b.y1 + STANDING.join && b.y0 <= a.y1 + STANDING.join;
const open = (c: number, r: number): boolean => CITY_WALKABLE.includes(tileAt(CITY_MAP, c, r)) || tileAt(CITY_MAP, c, r) === 'L';

const scale = 10 ** STANDING.places;
const down = (v: number): number => Math.floor(v * scale) / scale;
const up = (v: number): number => Math.ceil(v * scale) / scale;

function footprint(kind: PropKind, p: Piece): CityProp {
  const [w, h] = [p.x1 - p.x0, p.y1 - p.y0];
  const wide = Math.max(w, h);
  if (wide <= STANDING.roundMost && wide <= STANDING.roundSquare * Math.max(Math.min(w, h), 1e-9)) {
    const [x, y] = [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2];
    return { kind, shape: 'round', x: Number(x.toFixed(STANDING.places)), y: Number(y.toFixed(STANDING.places)), r: up(wide / 2) };
  }
  return { kind, shape: 'box', x0: down(p.x0), y0: down(p.y0), x1: up(p.x1), y1: up(p.y1) };
}

// Whether part of an open tile only hugs the tile's side against a blocked neighbour.
function hugs(part: Piece, c: number, r: number): boolean {
  return (
    (!open(c - 1, r) && part.x1 - c < STANDING.hug) ||
    (!open(c + 1, r) && c + 1 - part.x0 < STANDING.hug) ||
    (!open(c, r - 1) && part.y1 - r < STANDING.hug) ||
    (!open(c, r + 1) && r + 1 - part.y0 < STANDING.hug)
  );
}

// The parts of a piece over open tiles that stand out in them: what lies over a wall or a building is already in the way.
function overOpenGround(p: Piece): Piece[] {
  const out: Piece[] = [];
  for (let r = Math.floor(p.y0); r <= Math.floor(p.y1); r++) {
    for (let c = Math.floor(p.x0); c <= Math.floor(p.x1); c++) {
      if (!open(c, r)) continue;
      const part = { ...p, x0: Math.max(p.x0, c), y0: Math.max(p.y0, r), x1: Math.min(p.x1, c + 1), y1: Math.min(p.y1, r + 1) };
      if (part.x1 >= part.x0 && part.y1 >= part.y0 && !hugs(part, c, r)) out.push(part);
    }
  }
  return out;
}

// The things one drawing stands up on open ground: its low pieces over open tiles, gathered into touching groups.
function thingsIn(kind: PropKind, shapes: readonly Shape[], dx = 0, dy = 0): CityProp[] {
  const pieces = shapes.map((s) => pieceOf(s, dx, dy)).filter((p): p is Piece => p !== null && p.low < STANDING.waist).flatMap(overOpenGround);
  const groups: Piece[] = [];
  for (const piece of pieces) {
    let merged = piece;
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (g === undefined || !touching(g, merged)) continue;
      merged = { x0: Math.min(g.x0, merged.x0), y0: Math.min(g.y0, merged.y0), x1: Math.max(g.x1, merged.x1), y1: Math.max(g.y1, merged.y1), low: Math.min(g.low, merged.low), high: Math.max(g.high, merged.high) };
      groups.splice(i, 1);
      i = groups.length;
    }
    groups.push(merged);
  }
  return groups.filter((g) => g.high > STANDING.step && Math.max(g.x1 - g.x0, g.y1 - g.y0) >= STANDING.reach && Math.min(g.x1 - g.x0, g.y1 - g.y0) >= STANDING.thin).map((g) => footprint(kind, g));
}

const drawn = (art: (g: G) => void): Shape[] => new SolidPen().draw(art).shapes;

// Low things a walker could step over at a pinch, which give way where they would otherwise wall a spot in.
const GIVE_WAY: ReadonlySet<PropKind> = new Set(['rocks']);

// Spots someone could walk to with nothing standing in the city, and still stand on with `props`, but no longer reach.
function walledIn(props: readonly CityProp[], before: Uint8Array): Vec2[] {
  const map: CitadelMap = { width: CITY_MAP.width, height: CITY_MAP.height, rows: CITY_MAP.rows, solids: new PropGrid(props, CITY_WIDTH, CITY_HEIGHT) };
  const after = reachableSpots(map, CITY_SPAWNS[0] ?? { x: 0, y: 0 });
  const n = Math.round(CITY_WIDTH / SPOT_STEP);
  const out: Vec2[] = [];
  for (let i = 0; i < before.length; i++) {
    if (before[i] !== 1 || after[i] === 1) continue;
    const spot = { x: (i % n) * SPOT_STEP, y: Math.floor(i / n) * SPOT_STEP };
    if (canStand(map, spot)) out.push(spot);
  }
  return out;
}

const gap = (p: CityProp, at: Vec2): number => {
  const [x0, y0, x1, y1] = propBounds(p);
  return Math.hypot(Math.max(x0 - at.x, 0, at.x - x1), Math.max(y0 - at.y, 0, at.y - y1));
};

// Lets the nearest low thing give way, one at a time, until no spot is walled in; throws if something taller does it.
function noneWalledIn(props: CityProp[]): CityProp[] {
  const before = reachableSpots({ width: CITY_MAP.width, height: CITY_MAP.height, rows: CITY_MAP.rows }, CITY_SPAWNS[0] ?? { x: 0, y: 0 });
  for (let spots = walledIn(props, before); spots.length > 0; spots = walledIn(props, before)) {
    const [spot] = spots;
    if (spot === undefined) break;
    const nearest = props.filter((p) => GIVE_WAY.has(p.kind)).sort((a, b) => gap(a, spot) - gap(b, spot))[0];
    if (nearest === undefined || gap(nearest, spot) > 1) throw new Error(`something walls in ${JSON.stringify(spot)}`);
    props = props.filter((p) => p !== nearest);
  }
  return props;
}

const order = (a: CityProp, b: CityProp): number => {
  const [ax, ay] = a.shape === 'round' ? [a.x, a.y] : [a.x0, a.y0];
  const [bx, by] = b.shape === 'round' ? [b.x, b.y] : [b.x0, b.y0];
  return PROP_KINDS.indexOf(a.kind) - PROP_KINDS.indexOf(b.kind) || ay - by || ax - bx;
};

/**
 * Everything the city's drawings stand up on open ground, each as a round or a box footprint, in a fixed order. Drawn
 * at high quality, which draws the most; things that move (cranes, forklifts, cars) and what lies underfoot are left out,
 * and so is any flower bed or rock that would wall a walker in.
 */
export function standingProps(): CityProp[] {
  const was = quality.current;
  quality.current = 'high';
  try {
    const out: CityProp[] = [];
    for (const b of CITY_BUILDINGS) if (b.kind !== 'gatehouse') out.push(...thingsIn('building', buildingShapes(b)));
    // Flower beds are left out: low clumps on park grass that walkers step between, and the spawn park is full of them.
    for (const { draw } of quayFixtures()) out.push(...thingsIn('quay', drawn(draw)));
    for (const cargo of LOOSE_CARGO) out.push(...thingsIn('cargo', drawn((g) => { drawLooseCargo(g, cargo); })));
    for (const { draw } of terminalParts()) out.push(...thingsIn('terminal', drawn(draw)));
    out.push(...thingsIn('pier', drawn((g) => { drawPierKit(g, CITY_PIER); })));
    const { sign } = FERRY_TUNING.stops.city;
    out.push(...thingsIn('pier', drawn(drawDepartureBoard).map(facingSouth), sign.x, sign.y));
    for (let cy = 0; cy < CITY_HEIGHT / CHUNK; cy++) for (let cx = 0; cx < CITY_WIDTH / CHUNK; cx++) out.push(...thingsIn('rocks', drawn((g) => { drawShoreRocks(g, cx, cy); })));
    return noneWalledIn(out.sort(order));
  } finally {
    quality.current = was;
  }
}
