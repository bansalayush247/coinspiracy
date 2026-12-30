// The ground around a moving car. Its shape and one plain picture cover the whole city; better pictures are painted a
// few at a time as the car comes near, the sharpest under its bonnet. Every spot shows the best picture that is ready, so
// nothing is ever missing.
import { CITY_HEIGHT, CITY_WIDTH, tipPartAt } from '@byzantine-council/shared/city';
import { boardsRunSouth } from '../city/deckArt.js';
import { dockFloorAt } from '../city/docksGround.js';
import { parkGround, seaLayer } from '../city/cityArt.js';
import { isShallowsBeach } from '../city/cityBeach.js';
import { inlandSandOpacity, isSeafrontDeck } from '../city/citySeafront.js';
import type { Ctx } from '../game/groundPaint.js';
import { dryQuarters, isDeck, isMole, isRoadBridge, isStreet, isWet, tileAt } from './groundLevels.js';
import { GroundPainter } from './groundPicture.js';
import { GROUND_GRADES, distance, wanted, type Grade, type Square } from './groundReach.js';
import { groundMesh } from './groundShape.js';
import { GROUND_KINDS, type DriveWorld, type GpuMesh, type GpuPicture, type GroundPatch, type MeshData } from './types.js';

export { groundHeight } from './groundLevels.js';

/** What holds the ground's shapes and pictures on the graphics card: the car view's renderer. */
export interface GroundHost {
  mesh(data: MeshData): GpuMesh;
  /** Takes a copy of the canvas, which is painted over right after. */
  picture(canvas: HTMLCanvasElement): GpuPicture;
  free(x: GpuMesh | GpuPicture): void;
}

// Tiles a side of a chunk, which only ever shows the plain picture, and of the pieces it is cut into near the car.
const CHUNK = 16;

// Milliseconds a frame may spend here on average: with all well, with blurred ground close ahead, and before the view opens.
const BUDGET = { steady: 2, behind: 5, opening: 14 } as const;
// Ground closer ahead than this many tiles has to be at its best before the view opens.
const AT_HAND = { wide: 12, sharp: 4 } as const;

/** Some ground with a shape of its own, the picture painted for it alone, and what it shows at the moment. */
interface Piece extends Square {
  readonly parts: readonly Piece[];
  mesh: GpuMesh | null | undefined;
  picture: GpuPicture | null;
  patch: { -readonly [K in keyof GroundPatch]: GroundPatch[K] } | null;
}
interface Easel {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: Ctx;
}

function easel(side: number): Easel {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  return { canvas, ctx };
}

function kindAt(c: number, r: number): number {
  if (isWet(c, r)) return GROUND_KINDS.water;
  if (isDeck(c, r)) return isMole(c, r) ? GROUND_KINDS.concrete : isRoadBridge(c, r) ? GROUND_KINDS.asphalt : boardsRunSouth(c, r) ? GROUND_KINDS.crossPlanks : GROUND_KINDS.planks;
  if (isShallowsBeach(c, r) || isSeafrontDeck(c, r)) return GROUND_KINDS.sand;
  if (isStreet(c, r)) return GROUND_KINDS.asphalt;
  if (dockFloorAt(c, r)) return GROUND_KINDS.concrete;
  // Where sand drifts in from the beach its grain goes first: fine specks look right on turf, blades on sand do not.
  if ([[0, 0], [1, 0], [0, 1], [1, 1]].some(([dx = 0, dy = 0]) => inlandSandOpacity(c + dx, r + dy) > 0.4)) return GROUND_KINDS.sand;
  const tip = tipPartAt(c, r);
  if (tip !== null) return tip === 'gate' ? GROUND_KINDS.concrete : tip === 'moor' ? GROUND_KINDS.grass : GROUND_KINDS.dirt;
  return parkGround(tileAt(c, r), c, r) ? GROUND_KINDS.grass : GROUND_KINDS.paving;
}

// Cuts a square of the city into pieces of these sizes, each inside the last.
function cut(c0: number, r0: number, [size = CHUNK, ...finer]: readonly number[]): Piece {
  const next = finer[0];
  const parts: Piece[] = [];
  if (next !== undefined) for (let r = r0; r < r0 + size; r += next) for (let c = c0; c < c0 + size; c += next) parts.push(cut(c, r, finer));
  return { c0, r0, size, parts, mesh: undefined, picture: null, patch: null };
}

/** The city's ground for the view out of a car, streamed to the graphics card as the car moves. */
export class DriveGround {
  /** What never changes: the size of the map, what lies on each tile, and the sea's colours. */
  readonly world: DriveWorld;
  readonly #host: GroundHost;
  readonly #grades: (typeof GROUND_GRADES)['high'];
  readonly #chunks: readonly Piece[];
  readonly #wide: readonly Piece[];
  readonly #sharp: readonly Piece[];
  readonly #easels: ReadonlyMap<Grade, Easel>;
  readonly #painter: GroundPainter;
  readonly #out: GroundPatch[] = [];
  #whole: GpuPicture | null = null;
  #ready = false;
  #behind = true;
  #credit = 0;

  constructor(host: GroundHost, quality: 'high' | 'low') {
    this.#host = host;
    this.#painter = new GroundPainter(quality === 'low');
    this.#grades = GROUND_GRADES[quality];
    const { wide, sharp } = this.#grades;
    this.#easels = new Map([wide, sharp].map((grade) => [grade, easel(grade.size * grade.px)]));
    const chunks: Piece[] = [];
    for (let r = 0; r < CITY_HEIGHT; r += CHUNK) for (let c = 0; c < CITY_WIDTH; c += CHUNK) chunks.push(cut(c, r, [CHUNK, wide.size, sharp.size]));
    this.#chunks = chunks;
    this.#wide = chunks.flatMap((piece) => piece.parts);
    this.#sharp = this.#wide.flatMap((piece) => piece.parts);
    const kinds = new Uint8Array(CITY_WIDTH * CITY_HEIGHT);
    for (let r = 0; r < CITY_HEIGHT; r++) for (let c = 0; c < CITY_WIDTH; c++) kinds[r * CITY_WIDTH + c] = kindAt(c, r);
    const coast = Uint16Array.from(kinds, (_, tile) => dryQuarters(tile % CITY_WIDTH, Math.floor(tile / CITY_WIDTH)));
    this.world = { width: CITY_WIDTH, height: CITY_HEIGHT, kinds, coast, sea: seaLayer() };
  }

  /** Whether the whole city has its shape and the ground just ahead is sharp, so the view may open. */
  get ready(): boolean {
    return this.#ready;
  }

  /**
   * The ground as seen from a car, every piece with the best picture that is ready. Call it once a frame, and before the
   * view opens until it is `ready`: each call also paints a little more. The list is the same one every time.
   */
  patches(x: number, y: number, heading: number): readonly GroundPatch[] {
    const budget = this.#ready ? (this.#behind ? BUDGET.behind : BUDGET.steady) : BUDGET.opening;
    // Work that overran is paid back by the frames after it, so a slow device never gets two long ones in a row.
    this.#credit = this.#ready ? Math.min(budget, this.#credit + budget) : budget;
    while (this.#credit > 0) {
      const start = performance.now();
      if (!this.#work(x, y, heading)) break;
      this.#credit -= Math.max(0.05, performance.now() - start);
    }
    this.#out.length = 0;
    for (const chunk of this.#chunks) this.#show(chunk, null);
    return this.#out;
  }

  /** Gives everything back to the graphics card. */
  destroy(): void {
    for (const piece of [...this.#chunks, ...this.#wide, ...this.#sharp]) {
      if (piece.mesh != null) this.#host.free(piece.mesh);
      if (piece.picture !== null) this.#host.free(piece.picture);
      piece.mesh = undefined;
      piece.picture = null;
      piece.patch = null;
    }
    if (this.#whole !== null) this.#host.free(this.#whole);
    this.#whole = null;
    this.#ready = false;
    this.#out.length = 0;
  }

  // Lists a piece whole, or in parts wherever some of it has a better picture than the rest.
  #show(piece: Piece, under: Piece | null): void {
    if (piece.mesh === null) return;
    const best = piece.picture !== null ? piece : under;
    if (piece.parts.some(painted)) {
      for (const part of piece.parts) this.#show(part, best);
      return;
    }
    const mesh = this.#shape(piece);
    const picture = best?.picture ?? this.#whole;
    if (mesh === null || picture === null) return;
    const patch = (piece.patch ??= { mesh, picture, x0: 0, y0: 0, size: 0 });
    patch.picture = picture;
    patch.x0 = best?.c0 ?? 0;
    patch.y0 = best?.r0 ?? 0;
    patch.size = best?.size ?? CITY_WIDTH;
    this.#out.push(patch);
  }

  #shape(piece: Piece): GpuMesh | null {
    if (piece.mesh === undefined) {
      const data = groundMesh(piece.c0, piece.r0, piece.size);
      piece.mesh = data === null ? null : this.#host.mesh(data);
    }
    return piece.mesh;
  }

  // Does the most useful small piece of work that is left; false when there is none.
  #work(x: number, y: number, heading: number): boolean {
    if (this.#whole === null) {
      const { canvas, ctx } = easel(CITY_WIDTH * this.#grades.whole);
      ctx.scale(this.#grades.whole, this.#grades.whole);
      this.#painter.whole(ctx);
      this.#whole = this.#host.picture(canvas);
      return true;
    }
    const bare = this.#chunks.find((piece) => piece.mesh === undefined);
    if (bare !== undefined) {
      this.#shape(bare);
      return true;
    }
    const { wide, sharp } = this.#grades;
    const nextWide = nextPiece(this.#wide, wide, x, y, heading);
    const nextSharp = nextPiece(this.#sharp, sharp, x, y, heading);
    this.#behind = (nextWide?.away ?? Infinity) <= AT_HAND.wide || (nextSharp?.away ?? Infinity) <= AT_HAND.sharp;
    this.#ready ||= !this.#behind;
    // Sharp ground under the bonnet matters most, then no ground that is plainly blurred, then the rest.
    if (nextSharp !== null && (nextSharp.away <= AT_HAND.sharp || nextSharp.away <= (nextWide?.away ?? Infinity))) return this.#paint(nextSharp.piece, sharp, x, y, heading);
    return nextWide !== null && this.#paint(nextWide.piece, wide, x, y, heading);
  }

  #paint(piece: Piece, grade: Grade, x: number, y: number, heading: number): boolean {
    const held = (grade === this.#grades.wide ? this.#wide : this.#sharp).filter((other) => other.picture !== null);
    if (held.length >= grade.keep) {
      // More are kept than can be wanted at once, so one is always spare: the furthest, as it is the last to come back.
      const spare = held.filter((other) => !wanted(other, grade, x, y, heading));
      const last = spare.reduce<Piece | null>((a, b) => (a === null || distance(b, x, y) > distance(a, x, y) ? b : a), null);
      if (last === null || last.picture === null) return false;
      this.#host.free(last.picture);
      last.picture = null;
    }
    const tools = this.#easels.get(grade);
    if (tools === undefined) return false;
    tools.ctx.setTransform(grade.px, 0, 0, grade.px, -piece.c0 * grade.px, -piece.r0 * grade.px);
    this.#painter.paint(tools.ctx, piece.c0, piece.r0, piece.size);
    piece.picture = this.#host.picture(tools.canvas);
    this.#shape(piece);
    return true;
  }
}

const painted = (piece: Piece): boolean => piece.picture !== null || piece.parts.some(painted);

// The closest piece that still wants a picture of its own, and how far off it is.
function nextPiece(pieces: readonly Piece[], grade: Grade, x: number, y: number, heading: number): { readonly piece: Piece; readonly away: number } | null {
  let best: { piece: Piece; away: number } | null = null;
  for (const piece of pieces) {
    if (piece.picture !== null || piece.mesh === null) continue;
    const away = distance(piece, x, y);
    if (away >= (best?.away ?? Infinity) || !wanted(piece, grade, x, y, heading)) continue;
    best = { piece, away };
  }
  return best;
}
