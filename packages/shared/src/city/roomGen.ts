// Rooms made up from a building's seed, so no two rooms look alike: a size, finishes and furniture picked by
// the recipes in tuning/interiors.json, placed along the walls and around the floor, and checked like a hand-made
// layout (a clear way in, every floor tile reachable). The server and every client make the same room from the seed.
import { INTERIOR_TUNING, doorColumn, isGenerated, layoutProblems, shopTradeOf, shrineOf, type Furniture, type GeneratedRoom, type Piece, type RoomKind, type RoomLayout, type RoomSpot, type SpotKind } from './interior.js';

type Rand = () => number;

// Mulberry32: small, fast and the same on every engine.
function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rand: Rand, lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));
const choose = <T>(rand: Rand, list: readonly T[]): T => {
  const item = list[Math.floor(rand() * list.length)];
  if (item === undefined) throw new Error('nothing to choose from');
  return item;
};
function shuffled<T>(rand: Rand, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const TALL: ReadonlySet<Piece> = new Set(['shelf', 'bookcase', 'wardrobe', 'kitchen', 'mirror', 'rack', 'boardRack', 'tv', 'cabinet', 'bell']);

// A room being furnished: which tiles are taken, by furniture or kept clear on purpose.
class Plan {
  readonly #taken = new Set<string>();
  readonly furniture: Furniture[] = [];
  readonly spots: RoomSpot[] = [];

  constructor(
    readonly w: number,
    readonly d: number,
    readonly rand: Rand,
    readonly seed: number,
  ) {
    const door = doorColumn({ w } as RoomLayout);
    // Inside the door, where guardians arrive side by side, and the first step on into the room.
    for (const r of [d - 2, d - 3]) for (const c of [door - 1, door, door + 1]) this.keepClear(c, r);
    this.keepClear(door, d - 4);
  }

  keepClear(c: number, r: number): void {
    this.#taken.add(`${String(c)},${String(r)}`);
  }

  fits(c: number, r: number, w: number, d: number): boolean {
    if (c < 1 || r < 1 || c + w > this.w - 1 || r + d > this.d - 1) return false;
    for (let y = r; y < r + d; y++) for (let x = c; x < c + w; x++) if (this.#taken.has(`${String(x)},${String(y)}`)) return false;
    return true;
  }

  put(piece: Piece, c: number, r: number, w: number, d: number): boolean {
    if (!this.fits(c, r, w, d)) return false;
    for (let y = r; y < r + d; y++) for (let x = c; x < c + w; x++) this.keepClear(x, y);
    this.furniture.push({ piece, c, r, w, d });
    return true;
  }

  rug(c: number, r: number, w: number, d: number): void {
    if (c >= 1 && r >= 1 && c + w <= this.w - 1 && r + d <= this.d - 1) this.furniture.push({ piece: 'rug', c, r, w, d });
  }

  // Against the back, west or east wall, long side along it; tall pieces keep off the east wall, where only their backs
  // would show. With a spot, the tile in front of the piece is kept clear for using it.
  alongWall(piece: Piece, long: number, spot?: SpotKind): boolean {
    const spots: [number, number, number, number][] = [];
    for (let c = 1; c + long <= this.w - 1; c++) spots.push([c, 1, long, 1]);
    for (let r = 1; r + long <= this.d - 1; r++) {
      spots.push([1, r, 1, long]);
      if (!TALL.has(piece)) spots.push([this.w - 2, r, 1, long]);
    }
    return shuffled(this.rand, spots).some(([c, r, w, d]) => {
      if (spot === undefined) return this.put(piece, c, r, w, d);
      const [fc, fr] = r === 1 && d === 1 ? [c, 2] : c === 1 ? [2, r] : [c - 1, r];
      if (!this.fits(fc, fr, 1, 1) || !this.put(piece, c, r, w, d)) return false;
      this.keepClear(fc, fr);
      this.spots.push({ kind: spot, c: fc, r: fr });
      return true;
    });
  }

  // Out on the floor, a step away from the walls where the room allows.
  onFloor(piece: Piece, w: number, d: number): boolean {
    const spots: [number, number][] = [];
    for (let r = 2; r + d <= this.d - 2; r++) for (let c = 2; c + w <= this.w - 2; c++) spots.push([c, r]);
    return shuffled(this.rand, spots).some(([c, r]) => this.put(piece, c, r, w, d));
  }

  // A corner first, then anywhere along a wall.
  inCorner(piece: Piece): boolean {
    const corners: [number, number][] = [[1, 1], [this.w - 2, 1], [1, this.d - 2], [this.w - 2, this.d - 2]];
    if (shuffled(this.rand, corners).some(([c, r]) => this.put(piece, c, r, 1, 1))) return true;
    return this.alongWall(piece, 1);
  }
}

// One piece the recipe asks for, placed its own way; false if the room has no place left for it.
function place(plan: Plan, piece: Piece): boolean {
  const { rand } = plan;
  switch (piece) {
    case 'wardrobe':
      return plan.alongWall(piece, 2, 'wardrobe');
    case 'noticeBoard':
      return plan.alongWall(piece, 2, 'board');
    case 'cabinet':
      return plan.alongWall(piece, 1, 'arcade');
    case 'candles':
      return plan.alongWall(piece, 1, 'candles');
    case 'bell':
      return plan.alongWall(piece, 1, 'bell');
    case 'cushion':
      return plan.alongWall(piece, 1, 'cushion');
    case 'pool':
      return plan.onFloor(piece, 2, 2);
    case 'rangoli':
      return plan.onFloor(piece, 2, 2);
    case 'sanctum': {
      const c = Math.floor(plan.w / 2) - 1;
      const sides = [c - 1, c + 3].slice(0, shrineOf(plan.seed)?.sides.length ?? 0);
      if (!plan.fits(c + 1, 2, 1, 1) || !plan.fits(c, 1, 3, 1) || sides.some((x) => !plan.fits(x, 1, 1, 1))) return false;
      plan.put(piece, c, 1, 3, 1);
      for (const x of sides) plan.put('sideShrine', x, 1, 1, 1);
      for (let r = 2; r <= 3; r++) for (let x = Math.min(c, ...sides); x <= Math.max(c + 2, ...sides); x++) plan.keepClear(x, r);
      plan.spots.push({ kind: 'diya', c: c + 1, r: 2 });
      return true;
    }
    case 'bench':
      return plan.onFloor(piece, 2, 1) || plan.alongWall(piece, 2);
    case 'desk':
      return plan.onFloor(piece, 2, 1) || plan.alongWall(piece, 2);
    case 'column':
      return plan.onFloor(piece, 1, 1);
    case 'rack':
    case 'boardRack':
      return plan.alongWall(piece, 2);
    case 'shelf':
      return plan.alongWall(piece, between(rand, 2, 3));
    case 'kitchen':
      return plan.alongWall(piece, Math.min(between(rand, 3, 4), plan.w - 3), 'kitchen');
    case 'bookcase':
      return plan.alongWall(piece, 1, 'books');
    case 'keyDesk':
      return plan.alongWall(piece, 1, 'keys');
    case 'mirror':
      return plan.alongWall(piece, 1);
    case 'displayCase':
      return plan.onFloor(piece, between(rand, 2, 3), 1) || plan.alongWall(piece, 2);
    case 'hatStand':
      return plan.onFloor(piece, 1, 1) || plan.inCorner(piece);
    case 'plant':
    case 'lamp':
      return plan.inCorner(piece);
    case 'barberChair':
      return shuffled(rand, Array.from({ length: plan.w - 2 }, (_, i) => i + 1)).some((c) => {
        if (!plan.fits(c, 1, 1, 3)) return false;
        plan.put('mirror', c, 1, 1, 1);
        plan.put('barberChair', c, 2, 1, 1);
        plan.keepClear(c, 3);
        return true;
      });
    case 'table': {
      if (!plan.onFloor('table', 1, 1)) return false;
      const table = plan.furniture[plan.furniture.length - 1];
      if (table === undefined) return false;
      const sides = shuffled(rand, [-1, 1]);
      let chairs = 0;
      for (const side of sides) if (chairs < between(rand, 1, 2) && plan.put('chair', table.c + side, table.r, 1, 1)) chairs++;
      return chairs > 0;
    }
    case 'bed': {
      const c = choose(rand, [1, plan.w - 3]);
      if (!plan.fits(c, 1, 2, 3)) return false;
      plan.put('bed', c, 1, 2, 2);
      plan.spots.push({ kind: 'bed', c, r: 3 });
      plan.keepClear(c, 3);
      return true;
    }
    case 'tv': {
      const rows = shuffled(rand, Array.from({ length: plan.d - 3 }, (_, i) => i + 1));
      for (const r of rows) {
        if (plan.fits(1, r, 1, 2) && plan.fits(plan.w - 2, r, 1, 2) && plan.fits(2, r, 1, 1)) {
          plan.put('tv', 1, r, 1, 2);
          plan.put('sofa', plan.w - 2, r, 1, 2);
          plan.keepClear(2, r);
          plan.spots.push({ kind: 'tv', c: 2, r });
          return true;
        }
      }
      return plan.alongWall('tv', 2, 'tv') && plan.alongWall('sofa', 2);
    }
    default:
      return plan.alongWall(piece, 1);
  }
}

// The friend's place, out on the floor away from the walls, with a clear tile in front of them for talking.
function host(plan: Plan): boolean {
  const tiles: [number, number][] = [];
  for (let r = 1; r + 1 <= plan.d - 3; r++) for (let c = 2; c + 1 <= plan.w - 2; c++) tiles.push([c, r]);
  return shuffled(plan.rand, tiles).some(([c, r]) => {
    if (!plan.fits(c, r, 1, 1) || !plan.fits(c, r + 1, 1, 1)) return false;
    plan.put('host', c, r, 1, 1);
    plan.keepClear(c, r + 1);
    plan.spots.push({ kind: 'friend', c, r: r + 1 });
    return true;
  });
}

// A serving counter across the room with whoever keeps it behind, a clear place in front of it to be served, and a mat there.
function counter(plan: Plan): boolean {
  const { rand, w, d } = plan;
  const long = Math.min(between(rand, 2, 3), w - 4);
  const r = d >= 8 ? between(rand, 2, 3) : 2;
  const c = between(rand, 1, w - 1 - long);
  if (!plan.put('counter', c, r, long, 1)) return false;
  const spot = { kind: 'counter' as const, c: c + Math.floor(long / 2), r: r + 1 };
  if (!plan.put('keeper', spot.c, r - 1, 1, 1)) return false;
  plan.keepClear(spot.c, spot.r);
  plan.spots.push(spot);
  plan.rug(c, r + 1, long, 1);
  return true;
}

function furnish(plan: Plan, pieces: readonly { readonly piece: Piece; readonly min: number; readonly max: number }[]): boolean {
  for (const want of pieces) {
    const n = between(plan.rand, want.min, want.max);
    for (let i = 0; i < n; i++) if (!place(plan, want.piece) && i < want.min) return false;
  }
  return true;
}

// One attempt at a room from its recipe; null when the furniture would not all fit.
function attempt(room: GeneratedRoom, seed: number, rand: Rand): RoomLayout | null {
  const tuning = INTERIOR_TUNING.recipes;
  const recipe = room === 'shop' ? { ...tuning.shop, ...tuning.shop.trades[shopTradeOf(seed)], counter: true } : tuning[room];
  const w = between(rand, recipe.w[0], recipe.w[1]);
  const d = between(rand, recipe.d[0], recipe.d[1]);
  const plan = new Plan(w, d, rand, seed);
  if (recipe.counter === true && !counter(plan)) return null;
  if (room === 'friendHome' && !host(plan)) return null;
  if (!furnish(plan, recipe.pieces)) return null;
  const table = plan.furniture.find((f) => f.piece === 'table');
  if ((room === 'flat' || room === 'friendHome') && table !== undefined) plan.rug(table.c - 1, table.r - 1, 3, 3);
  return { w, d, floor: choose(rand, recipe.floors), wall: choose(rand, recipe.walls), furniture: plan.furniture, spots: plan.spots };
}

const ATTEMPTS = 80;
const SALT: Readonly<Record<GeneratedRoom, number>> = { shop: 0x5eed5, flat: 0xf1a7, cityHall: 0xc17a1, chapel: 0xc4a9e, arcade: 0xa4cade, fishMarket: 0xf15b, office: 0x0ff1ce, temple: 0x7e3b1e, mandir: 0x3a4d1, friendHome: 0xf41e4d };

/** A room furnished from its building's seed by its recipe, the same every time; a hand-made layout if none comes out right. */
export function generateLayout(room: GeneratedRoom, seed: number): RoomLayout {
  const rand = seeded(seed ^ SALT[room]);
  for (let i = 0; i < ATTEMPTS; i++) {
    const layout = attempt(room, seed, rand);
    if (layout !== null && layoutProblems(room, layout).length === 0) return Object.freeze(layout);
  }
  return handMade(room, seed);
}

function handMade(room: RoomKind, seed: number): RoomLayout {
  const list = INTERIOR_TUNING.layouts[room];
  const layout = list[Math.abs(Math.trunc(seed)) % list.length];
  if (layout === undefined) throw new Error(`no ${room} layouts`);
  return layout;
}

const MADE = new Map<string, RoomLayout>();
const MADE_CAP = 512;

/** The room inside the building with this seed: made up from its recipe, or hand-made for the Mint Hall and hospital. */
export function layoutFor(room: RoomKind, seed: number): RoomLayout {
  if (!isGenerated(room)) return handMade(room, seed);
  const key = `${room}:${String(seed)}`;
  let layout = MADE.get(key);
  if (layout === undefined) {
    if (MADE.size >= MADE_CAP) MADE.clear();
    layout = generateLayout(room, seed);
    MADE.set(key, layout);
  }
  return layout;
}
