// What stands where on the explorer islands, and which of it is solid. Data only, so the art, the walking and the tests
// all read the same layout.
import { TILE_H, TILE_W } from '../game/iso.js';
import { ISLAND_JETTY, ISLAND_WALLS, PREVIEW_ISLAND, walkableOnIsland, type PreviewIslandId } from './islandObjectives.js';

/** A position in world tiles. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** The kinds of things that stand on and around an island. */
export type IslandPropKind =
  | 'palm' | 'tree' | 'pine' | 'cypress' | 'lamp' | 'rock' | 'boulder' | 'crates' | 'flowers' | 'starfish' | 'buoy' | 'rowboat'
  | 'stack' | 'coral' | 'lighthouse' | 'kiosk' | 'fountain' | 'quill' | 'statue' | 'bell' | 'telescope' | 'semaphore' | 'umbrella'
  | 'hut' | 'gate' | 'coins' | 'table' | 'beacon' | 'chair' | 'banner' | 'relay' | 'coralFan';

/** One prop: what it is, where it stands in world tiles, and its colours, seed and size where it has them. */
export interface IslandProp extends Spot {
  readonly kind: IslandPropKind;
  readonly color?: number;
  readonly accent?: number;
  readonly seed?: number;
  readonly size?: number;
  /** A gate's width in tiles. */
  readonly width?: number;
  /** A gate's height in art units. */
  readonly height?: number;
  /** Whether a gate carries the Lightning bolt. */
  readonly bolt?: boolean;
}

/** A solid circle in world tiles; its radius already leaves room for the guardian. */
export interface Solid extends Spot {
  readonly r: number;
}

const { center: CENTER, drawRadius: DRAW_RADIUS } = PREVIEW_ISLAND;
/** Half the width of a gate's pier, in tiles. */
export const GATE_PIER = 0.18;
const PIER_SOLID = 0.4;
const SIGN_POST = { reach: 0.42, solid: 0.28 };
/** The reef's lagoon: its middle in tiles, and the half width and height of its deep water on screen, in pixels. */
export const REEF_LAGOON = { x: 20, y: 18.2, halfWidth: 505, halfHeight: 175 };
const STONES = { north: 13.3, south: 23.1, gap: 0.89, reach: 0.4 };
const SEA_KINDS: ReadonlySet<IslandPropKind> = new Set(['buoy', 'rowboat', 'stack', 'coral', 'hut']);

// How close a guardian may come to the middle of each kind; kinds left out are flat or have a footprint of their own.
const SOLID_RADIUS: Readonly<Partial<Record<IslandPropKind, number>>> = {
  palm: 0.36, tree: 0.42, pine: 0.4, cypress: 0.4, lamp: 0.26, rock: 0.5, boulder: 0.55, crates: 0.62, lighthouse: 0.8, kiosk: 0.95,
  fountain: 1, quill: 0.62, statue: 0.64, bell: 0.9, telescope: 0.45, semaphore: 0.28, umbrella: 0.3, coins: 0.46, beacon: 0.34,
  chair: 0.66, banner: 0.28, relay: 0.78, coralFan: 0.4,
};

/** How far out the shore reaches at angle `a`, as a share of the island's radius: gentle bays and points. */
export function coastScale(a: number): number {
  return 1 + 0.02 * Math.sin(3 * a + 0.7) + 0.012 * Math.sin(7 * a + 2.1) + 0.007 * Math.sin(13 * a + 0.4);
}

/** The world point at angle `a` on the island, `k` times its radius out. */
export function islandSpot(a: number, k: number): { x: number; y: number } {
  return { x: CENTER.x + Math.cos(a) * DRAW_RADIUS.x * k, y: CENTER.y + Math.sin(a) * DRAW_RADIUS.y * k };
}

// A spot on the beach ring at an angle in degrees, following the coast's wobble.
const ring = (deg: number, k = 0.965): Spot => {
  const a = (deg * Math.PI) / 180;
  return islandSpot(a, k * coastScale(a));
};

const at = (kind: IslandPropKind, spot: Spot, extra: Omit<IslandProp, 'kind' | 'x' | 'y'> = {}): IslandProp => ({ kind, x: spot.x, y: spot.y, ...extra });
const palms = (degrees: readonly number[], salt: number): IslandProp[] => degrees.map((d, i) => at('palm', ring(d), { seed: salt + i * 7 }));

const TREES = [[8.2, 18.0, 1.05], [10.6, 26.2, 0.85], [31.8, 23.8, 1.05], [31.0, 14.4, 0.9], [8.8, 13.4, 0.72], [24.8, 10.6, 0.8], [14.8, 10.6, 0.78], [29.2, 26.4, 0.9], [33.2, 22.0, 1.0], [6.8, 20.2, 0.7]] as const;
const LAMPS = [[16.6, 26.4], [23.4, 26.4], [13.8, 22.0], [26.2, 22.0], [8.8, 21.8], [31.2, 21.8], [15.2, 11.8], [24.8, 11.8]] as const;

// The trees and path lamps every island shares, in its own leaf, blossom and lamp colours.
const greenery = (kind: 'tree' | 'pine', leaf: number, bloom: number, glow: number): IslandProp[] => [
  ...TREES.map(([x, y, size]) => at(kind, { x, y }, { size, color: leaf, accent: bloom })),
  ...LAMPS.map(([x, y]) => at('lamp', { x, y }, { color: glow })),
];

// The harbour every island shares: crates at the jetty's foot, a rowboat tied alongside, and buoys marking the channel.
const harbour = (accent: number): IslandProp[] => [
  at('crates', { x: 17.9, y: 30.9 }, { color: accent }),
  at('rowboat', { x: 18.6, y: 34.6 }),
  at('buoy', ring(62, 1.2), { color: 0xe0574b }),
  at('buoy', ring(118, 1.22), { color: 0x4fae72 }),
];

/** The middle of the council's circle of chairs. */
export const COUNCIL_CIRCLE: Spot = { x: 20, y: 18 };
const chairs = (): IslandProp[] =>
  Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2;
    return at('chair', { x: COUNCIL_CIRCLE.x + Math.cos(a) * 6.1, y: COUNCIL_CIRCLE.y + Math.sin(a) * 6.1 }, { color: i % 3 === 0 ? 0xffd27a : 0xa983ff });
  });

const PROPS: Readonly<Record<PreviewIslandId, readonly IslandProp[]>> = {
  mint: [
    ...greenery('tree', 0x4f9f62, 0xffd27a, 0xffd27a),
    ...palms([12, 40, 140, 165, 200, 255, 290, 346], 3),
    at('lighthouse', ring(318, 0.955), { color: 0x5fd3b0 }),
    at('kiosk', { x: 13, y: 28.8 }, { color: 0x3fbf98 }),
    at('gate', { x: 20, y: 29.2 }, { color: 0xf3d9b1 }),
    at('gate', { x: 10.2, y: 20.5 }, { color: 0xf3d9b1, width: 3.2, height: 78 }),
    ...([[28.2, 19.2, 64], [29.5, 20.4, 52], [27.9, 21.3, 42], [29.0, 21.8, 36]] as const).map(([x, y, size]) => at('coins', { x, y }, { size, color: 0xffd27a })),
    at('fountain', { x: 26.4, y: 27.6 }, { color: 0xffd27a }),
    at('flowers', { x: 22.6, y: 29.8 }, { color: 0xffd27a }),
    at('flowers', { x: 16.2, y: 25 }, { color: 0xff9ab8 }),
    at('starfish', ring(55, 0.975), { color: 0xff8a5c }),
    at('starfish', ring(125, 0.975), { color: 0xffb35c }),
    at('boulder', ring(8, 0.985), { size: 34, color: 0x8a8296 }),
    at('rock', ring(178, 0.99), { size: 26, color: 0x7f7890 }),
    ...harbour(0x5fd3b0),
  ],
  signing: [
    ...greenery('tree', 0x8a9c3f, 0xff8a5c, 0xffe0a0),
    ...palms([25, 150, 195, 245, 300, 340], 41),
    at('table', { x: 17.2, y: 20.1 }),
    ...[14.6, 18.2, 21.8, 25.4].map((x) => at('beacon', { x, y: 19.6 }, { color: x === 25.4 ? 0xff8a9a : 0xffe0a0 })),
    ...[9.6, 30.4].map((x) => at('gate', { x, y: 20.5 }, { color: 0xeccb92, accent: 0xc9606a, width: 2.8 })),
    at('kiosk', { x: 13, y: 28.8 }, { color: 0xd8473f }),
    at('quill', { x: 26.4, y: 27.6 }, { color: 0xd8473f }),
    at('flowers', { x: 16.4, y: 25.2 }, { color: 0xff5a6e }),
    at('flowers', { x: 23, y: 29.9 }, { color: 0xffd27a }),
    at('flowers', { x: 27.6, y: 29.6 }, { color: 0xff5a6e }),
    at('stack', ring(38, 1.24), { size: 1 }),
    at('starfish', ring(112, 0.975), { color: 0xff8a5c }),
    at('rock', ring(172, 0.99), { size: 28, color: 0x8c7a70 }),
    ...harbour(0xd8473f),
  ],
  council: [
    ...greenery('tree', 0x5d8f5c, 0xe3c4ff, 0xffd27a),
    ...[20, 45, 135, 160, 205, 235, 305, 335].map((d, i) => at('cypress', ring(d), { size: 0.9 + (i % 3) * 0.12 })),
    ...chairs(),
    ...([[9.6, 15.6, 0x5fd3b0], [30.4, 15.6, 0xff8a9a], [20, 10, 0xffd27a]] as const).map(([x, y, color]) => at('banner', { x, y }, { color })),
    at('statue', { x: 13, y: 28.8 }, { color: 0xe6deec }),
    at('statue', { x: 24.8, y: 29.4 }, { color: 0xe6deec }),
    at('gate', { x: 20, y: 26.8 }, { color: 0xcdbfd8, accent: 0x8f6bd0 }),
    at('bell', { x: 28.4, y: 29.2 }, { color: 0xffd27a }),
    at('flowers', { x: 13.4, y: 26.2 }, { color: 0xd2b2ff }),
    at('flowers', { x: 26.6, y: 26.4 }, { color: 0xffd27a }),
    at('rock', ring(100, 0.99), { size: 24, color: 0x8a7a9a }),
    ...harbour(0xa983ff),
  ],
  watchtower: [
    ...greenery('pine', 0x3f6f63, 0xffffff, 0xff8b68),
    ...[25, 120, 150, 200, 300, 340].map((d, i) => at('pine', ring(d), { size: 0.85 + (i % 3) * 0.12, color: 0x365e68 })),
    ...[52, 138, 178, 6, 232, 318].map((d, i) => at('boulder', ring(d, 0.975), { size: 30 + (i % 3) * 8, color: 0x6c7d8c })),
    at('relay', { x: 10.2, y: 21.4 }, { color: 0x5fd3b0 }),
    at('relay', { x: 29.8, y: 21.4 }, { color: 0xff8a9a }),
    ...([[13.4, 13.6], [27.5, 13.8], [14.2, 25.4], [26.4, 25.0], [9.2, 16.6], [31.2, 17.8]] as const).map(([x, y]) => at('rock', { x, y }, { size: 44, color: 0x8593a0 })),
    at('stack', ring(30, 1.24), { size: 1.1 }),
    at('stack', ring(158, 1.22), { size: 0.85 }),
    at('lighthouse', ring(212, 0.955), { color: 0xff8b68 }),
    at('telescope', { x: 13, y: 28.8 }),
    at('semaphore', { x: 26, y: 28.2 }, { color: 0xff8b68 }),
    ...harbour(0xff8b68),
  ],
  reef: [
    ...greenery('tree', 0x4ea35c, 0xff8fb0, 0xffe36a),
    ...palms([15, 40, 140, 165, 200, 235, 300, 335], 77),
    at('gate', { x: 20, y: 17.2 }, { color: 0x5f8fb5, accent: 0xffe36a, width: 4.2, height: 125, bolt: true }),
    ...([[11.8, 16.4, 0xff718b], [28.2, 17.6, 0xffb15c], [14.2, 22.8, 0xa983ff], [26.2, 23.0, 0x5fd3b0], [20.4, 24.8, 0xff718b]] as const).map(([x, y, color]) => at('coralFan', { x, y }, { color })),
    ...([[9.8, 24.6], [29.8, 24.4], [11.2, 13.2], [29.2, 13.4]] as const).map(([x, y]) => at('rock', { x, y }, { size: 36, color: 0x7c93a0 })),
    at('umbrella', { x: 13, y: 28.8 }, { color: 0xff718b }),
    at('umbrella', { x: 24.8, y: 29 }, { color: 0xffb15c }),
    ...[60, 112, 128, 48].map((d, i) => at('starfish', ring(d, 0.978), { color: i % 2 === 0 ? 0xff8a5c : 0xff718b })),
    at('hut', ring(128, 1.27)),
    ...[35, 118, 15, 150].map((d, i) => at('coral', ring(d, 1.1), { color: [0xff718b, 0xffb15c, 0xa983ff, 0x5fd3b0][i] ?? 0xff718b })),
    ...harbour(0xffe36a),
  ],
};

/** The props that stand on and around an island. */
export function islandProps(island: PreviewIslandId): readonly IslandProp[] {
  return PROPS[island];
}

/** Whether a prop stands in the water rather than on the island. */
export function inSea(prop: IslandProp): boolean {
  return SEA_KINDS.has(prop.kind);
}

/** The middles of a gate's two piers. */
export function gatePiers(gate: IslandProp): readonly [Spot, Spot] {
  const reach = (gate.width ?? 3) / 2 - GATE_PIER;
  return [{ x: gate.x - reach, y: gate.y }, { x: gate.x + reach, y: gate.y }];
}

function solidsOf(prop: IslandProp): Solid[] {
  if (prop.kind === 'gate') return gatePiers(prop).map((pier) => ({ ...pier, r: PIER_SOLID }));
  const r = SOLID_RADIUS[prop.kind];
  return r === undefined ? [] : [{ x: prop.x, y: prop.y, r }];
}

// The departures board's two posts; the board faces the camera, so they stand on a diagonal.
const SIGN_POSTS: readonly Solid[] = [-1, 1].map((side) => ({ x: ISLAND_JETTY.sign.x + side * SIGN_POST.reach, y: ISLAND_JETTY.sign.y - side * SIGN_POST.reach, r: SIGN_POST.solid }));

const solidMap = (island: PreviewIslandId): readonly Solid[] => [...PROPS[island].flatMap(solidsOf), ...SIGN_POSTS];
const SOLIDS: Readonly<Record<PreviewIslandId, readonly Solid[]>> = {
  mint: solidMap('mint'), signing: solidMap('signing'), council: solidMap('council'), watchtower: solidMap('watchtower'), reef: solidMap('reef'),
};

/** Everything round and solid on an island: trunks, lamps, gate piers, rocks and furniture. */
export function islandSolids(island: PreviewIslandId): readonly Solid[] {
  return SOLIDS[island];
}

/** True when a guardian may stand at a position: on the island or its jetty, clear of every wall, solid thing and deep water. */
export function clearOnIsland(point: Spot, island: PreviewIslandId): boolean {
  return walkableOnIsland(point, island) && !(island === 'reef' && inDeepLagoon(point)) && SOLIDS[island].every((s) => Math.hypot(point.x - s.x, point.y - s.y) >= s.r - 1e-6);
}

/** The stepping stones that cross the reef's lagoon from shore to shore, south to north. */
export function lagoonStones(): Spot[] {
  const stones: Spot[] = [];
  for (let y = STONES.south; y >= STONES.north; y -= STONES.gap) stones.push({ x: REEF_LAGOON.x, y });
  return stones;
}

// How far out from the lagoon's middle a point lies, where 1 is the edge of the deep water.
function lagoonReach(point: Spot): number {
  const x = (point.x - point.y - REEF_LAGOON.x + REEF_LAGOON.y) * (TILE_W / 2);
  const y = (point.x + point.y - REEF_LAGOON.x - REEF_LAGOON.y) * (TILE_H / 2);
  return Math.hypot(x / REEF_LAGOON.halfWidth, y / REEF_LAGOON.halfHeight);
}

/** True where the reef's lagoon is too deep to wade and no stepping stone crosses it. */
export function inDeepLagoon(point: Spot): boolean {
  return Math.abs(point.x - REEF_LAGOON.x) > STONES.reach && lagoonReach(point) < 1 - 1e-6;
}

// Moves a point that lies inside a solid thing or in deep water straight out to its edge.
function pushedOut(point: Spot, island: PreviewIslandId): Spot {
  let { x, y } = point;
  if (island === 'reef' && inDeepLagoon(point)) {
    const out = lagoonReach(point);
    x = REEF_LAGOON.x + (x - REEF_LAGOON.x) / out;
    y = REEF_LAGOON.y + (y - REEF_LAGOON.y) / out;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const s of SOLIDS[island]) {
      const dx = x - s.x;
      const dy = y - s.y;
      const d = Math.hypot(dx, dy);
      if (d >= s.r || d < 1e-9) continue;
      x = s.x + (dx / d) * s.r;
      y = s.y + (dy / d) * s.r;
    }
  }
  return { x, y };
}

/** Where a guardian at `from` ends up after a step: they slide along walls and around solid things, never through. */
export function stepOnIsland(from: Spot, step: Spot, island: PreviewIslandId): Spot {
  for (const [dx, dy] of [[step.x, step.y], [step.x, 0], [0, step.y]] as const) {
    if (dx === 0 && dy === 0) continue;
    const next = pushedOut({ x: from.x + dx, y: from.y + dy }, island);
    const moved = Math.hypot(next.x - from.x, next.y - from.y);
    if (moved <= Math.hypot(dx, dy) * 1.5 && clearOnIsland(next, island)) return next;
  }
  return from;
}

/** True for a position north or west of an island's main building, so what stands there is drawn before its walls. */
export function beyondBuilding(island: PreviewIslandId, point: Spot): boolean {
  const [main] = ISLAND_WALLS[island];
  return main !== undefined && (point.y <= main[1] || (point.x <= main[0] && point.y < main[3]));
}
