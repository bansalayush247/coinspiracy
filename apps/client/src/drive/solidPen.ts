// Keeps what the city's art draws as solid shapes. The art projects every point it draws, so most points can be taken
// back to where they stand in the world. What was drawn free-hand on the screen lies on the wall behind it if there is
// one, and otherwise becomes a flat piece that turns to face whoever looks at it.
import type Phaser from 'phaser';
import { ART_SCALE, TALL, TILE_H, TILE_W } from '../game/iso.js';
import { lit, shade } from '../game/palette.js';
import { madeNow, withWorldPoints, type BoxSide, type Finish, type Material, type ScreenPt, type SolidShapes, type Spot } from '../game/solid.js';
import type { V3 } from './types.js';

/** Which way a flat side of something upright looks. */
export type Side = 'south' | 'east' | 'north' | 'west' | 'top' | 'under';

/** An upright box the art drew, in tiles. */
export interface Block {
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  readonly x1: number;
  readonly y1: number;
  readonly z1: number;
}

/** A flat outline standing in the world. */
export interface Patch {
  readonly kind: 'patch';
  readonly pts: readonly V3[];
  readonly color: number;
  readonly alpha: number;
  /** The block it is a side of, or is painted on, and which side that is. */
  readonly block: Block | null;
  readonly side: Side | null;
  /** True for something's own surface, false for what is painted over it. */
  readonly body: boolean;
  /** True when its outline may bend inwards. */
  readonly bent: boolean;
  /** What it is made of; left out, its colour tells. */
  readonly finish?: Finish;
  /** What the thing it belongs to is made of, for a piece whose colour does not tell it is a lamp or a window. */
  readonly stuff?: Material;
  /** For a side of something round, how far round that lies, as a share of a turn, and how far it is all the way, in tiles. */
  readonly round?: Round;
}

/** Where a side of something round lies. */
export interface Round {
  readonly share: number;
  readonly girth: number;
}

/** A flat piece standing at a point and turning to face the viewer; its outline is in tiles to the right and up. */
export interface Sticker {
  readonly kind: 'sticker';
  readonly at: V3;
  readonly pts: readonly (readonly [number, number])[];
  readonly color: number;
  readonly alpha: number;
  readonly bent: boolean;
  /** A soft glow round a lamp, only seen after dark. */
  readonly halo: boolean;
  readonly finish?: Finish;
  /** What it stands for, where it is a tuft of something that grows. */
  readonly grows?: 'leaf' | 'flower';
}

/** A straight bar between two points, `width` tiles thick. */
export interface Rod {
  readonly kind: 'rod';
  readonly a: V3;
  readonly b: V3;
  readonly width: number;
  readonly color: number;
  readonly alpha: number;
}

/** One drawn shape. */
export type Shape = Patch | Sticker | Rod;

/** Screen pixels a tile takes across the view, and a height of one tile. */
const ACROSS = (TILE_W / 2) * Math.SQRT2;
const RISE = TALL * ART_SCALE;
const LINE = (ACROSS + RISE) / 2;
// How far from a wall, in tiles, something still counts as painted on it, and how far off it is then laid.
const WALL_REACH = 0.075;
const WALL_SINK = 0.013;
const WALL_GAP = 0.004;
const LOOK_BACK = 60;
// How many corners a tuft has.
const TUFT = 7;
// A flower was drawn at most so many shapes after the leaves it grows among, and so near them, in tiles.
const FLOWERS_AFTER = 24;
const FLOWERS_WITHIN = 0.4;
const PAINT: Finish = { made: 'paint' };
// How far up a surface looks from where it counts as level.
const LEVEL_FROM = 0.95;
// What the top and the underside of something made of this show: a coping over masonry, more of the same where that is laid
// all through, and plain paint for the rest.
const LEVELS: Readonly<Partial<Record<Material, Material>>> = {
  metal: 'metal', brick: 'stone', ashlar: 'stone', stone: 'stone', concrete: 'concrete', stucco: 'stucco', planks: 'planks', wood: 'wood',
  steel: 'steel', ribbed: 'steel', rust: 'rust', earth: 'earth', seams: 'seams',
};
// Free-hand drawing within this many pixels of the last point belongs to it; farther off it goes with a point this near.
const OWN_REACH = 60;
const KNOWN_REACH = 26;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The way a flat outline looks, as a unit vector; zero for one without an area. */
export function normalOf(pts: readonly V3[]): V3 {
  let [x, y, z] = [0, 0, 0];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length] ?? a;
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  });
  const l = Math.hypot(x, y, z);
  return l < 1e-9 ? [0, 0, 0] : [x / l, y / l, z / l];
}

/** `color` as a surface looking along `n` takes the light: as drawn to the south, violet to the east, a little of each behind. */
export function faceTone(color: number, n: V3): number {
  const k = (n[2] > 0 ? 0.3 : 0.5) * n[2] + (n[1] > 0 ? 0.05 : 0.22) * n[1] - (n[0] > 0 ? 0.38 : 0.1) * n[0];
  return k >= 0 ? lit(color, k) : shade(color, -k);
}

const bright = (c: number): number => (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
const isShadow = (color: number, alpha: number): boolean => alpha < 0.5 && bright(color) < 0.36;
// A lamp's light is faint and warm; of any other colour it is a faint bright circle, where foam and puddles lie flat.
const isGlow = (color: number, alpha: number, round: boolean): boolean => alpha <= 0.42 && ((((color >> 16) & 255) > 200 && ((color >> 16) & 255) - (color & 255) > 40) || (round && alpha <= 0.25 && bright(color) > 0.5));

interface Seen {
  readonly sx: number;
  readonly sy: number;
  readonly raw: V3;
  readonly at: V3;
}

interface Wall {
  readonly block: Block;
  readonly side: 'south' | 'east';
}

/** Where free-hand points land: on a flat surface in the world, or on a sticker. */
type Surface =
  | { readonly n: V3; readonly wall: Wall | null; readonly put: (p: ScreenPt) => V3 }
  | { readonly n: null; readonly at: V3; readonly off: (p: ScreenPt) => readonly [number, number] };

const placeKey = (x: number, y: number): number => x * 7919.17 + y;
const cellKey = (x: number, y: number): number => x * 65_536 + y;

/**
 * Stands in for a Phaser graphics object and records what is drawn as shapes in the world, in the order it was drawn.
 * With `lying`, what is drawn free-hand lies on the ground, for marks painted on the street.
 */
export class SolidPen implements SolidShapes {
  readonly shapes: Shape[] = [];
  readonly blocks: Block[] = [];
  readonly #byPoint = new Map<ScreenPt, Seen>();
  readonly #byPlace = new Map<number, Seen>();
  readonly #nearby = new Map<number, Seen[]>();
  #last: Seen = { sx: 0, sy: 0, raw: [0, 0, 0], at: [0, 0, 0] };
  #before: Seen | null = null;
  readonly #recent: Seen[] = [];
  #fill = { color: 0, alpha: 1 };
  #line = { width: 1, color: 0, alpha: 1 };
  #paths: { pts: ScreenPt[]; closed: boolean }[] = [];
  #zoom = 1;
  #foot: V3 = [0, 0, 0];
  #shift = { x: 0, y: 0 };
  readonly #saved: { zoom: number; foot: V3; shift: { x: number; y: number } }[] = [];

  constructor(private readonly lying = false) {}

  /** How it presents itself to the art helpers that know whole shapes. */
  get solid(): SolidShapes {
    return this;
  }

  /** Runs one of the art's drawings into this pen. */
  draw(art: (g: Phaser.GameObjects.Graphics) => void): this {
    this.#byPoint.clear();
    this.#byPlace.clear();
    this.#nearby.clear();
    this.#recent.length = 0;
    this.#before = null;
    this.#last = { sx: 0, sy: 0, raw: [0, 0, 0], at: [0, 0, 0] };
    withWorldPoints(this.#see, () => {
      art(this as unknown as Phaser.GameObjects.Graphics);
    });
    return this;
  }

  // ---------- Whole shapes ----------

  box(x0: number, y0: number, x1: number, y1: number, z0: number, height: number, color: number, top: number): void {
    const a = this.#place([Math.min(x0, x1), Math.min(y0, y1), z0 / TALL]);
    const b = this.#place([Math.max(x0, x1), Math.max(y0, y1), (z0 + height) / TALL]);
    const block: Block = { x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2] };
    this.blocks.push(block);
    for (const side of ['north', 'west', 'south', 'east', 'top'] as const) this.#side(block, side, side === 'top' ? top : faceTone(color, SIDES[side]));
    if (block.z0 > 0.2) this.#side(block, 'under', faceTone(color, SIDES.under));
  }

  drum(x: number, y: number, z0: number, height: number, foot: number, head: number, color: number, top: number | null): void {
    const n = Math.max(8, Math.min(30, Math.round(9 + Math.max(foot, head) * 14)));
    const slope = (foot - head) / (height / TALL || 1);
    const at = (i: number, r: number, z: number): V3 => {
      const a = (i / n) * Math.PI * 2;
      return this.#place([x + Math.cos(a) * r, y + Math.sin(a) * r, z / TALL]);
    };
    const girth = 2 * n * foot * Math.sin(Math.PI / n) * this.#zoom;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const pts = head < 1e-4 ? [at(i, foot, z0), at(i + 1, foot, z0), at(i, 0, z0 + height)] : [at(i, foot, z0), at(i + 1, foot, z0), at(i + 1, head, z0 + height), at(i, head, z0 + height)];
      this.#push(pts, faceTone(color, unit([Math.cos(a), Math.sin(a), slope])), 1, { body: true, round: { share: (i + 0.5) / n, girth } });
    }
    if (top !== null && head > 1e-4) this.#push(Array.from({ length: n }, (_, i) => at(i, head, z0 + height)), top, 1, { body: true });
  }

  sheet(color: number, pts: readonly Spot[], alpha: number, finish: Finish): void {
    this.shapes.push({ kind: 'patch', pts: pts.map(([x, y, z]) => this.#place([x, y, z / TALL])), color, alpha, block: null, side: null, body: false, bent: pts.length > 4, finish });
  }

  slab(from: Spot, to: Spot, color: number, top: number, finish: Finish, hidden: readonly BoxSide[]): void {
    const a = this.#place([from[0], from[1], from[2] / TALL]);
    const b = this.#place([to[0], to[1], to[2] / TALL]);
    const block: Block = { x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2] };
    for (const side of ['north', 'west', 'south', 'east', 'top', 'under'] as const) {
      if (hidden.includes(side) || (side === 'under' && block.z0 < 0.2)) continue;
      const flat = side === 'top' || side === 'under';
      this.#side(block, side, side === 'top' ? top : faceTone(color, SIDES[side]), !flat ? finish : finish.made in LEVELS ? { made: LEVELS[finish.made] ?? 'paint' } : PAINT);
    }
  }

  tuft([x, y, z]: Spot, radius: number, color: number, finish: Finish): void {
    const pts = Array.from({ length: TUFT }, (_, i) => [Math.cos((i / TUFT) * Math.PI * 2 + 0.3) * radius, Math.sin((i / TUFT) * Math.PI * 2 + 0.3) * radius] as const);
    const at = this.#place([x, y, z / TALL]);
    const grows = finish.made === 'paint' ? this.#growing(at, color) : null;
    this.shapes.push({ kind: 'sticker', at, pts, color, alpha: 1, bent: false, halo: false, finish, ...(grows === null ? {} : { grows }) });
  }

  // Green tufts are leaves, and any other colour right beside some is a flower; the rest are knobs, fish and the like.
  #growing(at: V3, color: number): 'leaf' | 'flower' | null {
    if (isGreen(color)) return 'leaf';
    const beside = this.shapes.slice(-FLOWERS_AFTER).some((shape) => shape.kind === 'sticker' && shape.grows !== undefined && Math.hypot(...sub(shape.at, at)) < FLOWERS_WITHIN);
    return beside ? 'flower' : null;
  }

  face(color: number, pts: readonly ScreenPt[], alpha: number): void {
    this.#polygon(pts, color, alpha, false);
  }

  // ---------- The calls of a graphics object ----------

  clear(): this {
    this.shapes.length = 0;
    this.blocks.length = 0;
    return this;
  }
  fillStyle(color: number, alpha = 1): this {
    this.#fill = { color, alpha };
    return this;
  }
  lineStyle(width: number, color: number, alpha = 1): this {
    this.#line = { width, color, alpha };
    return this;
  }
  save(): this {
    this.#saved.push({ zoom: this.#zoom, foot: this.#foot, shift: this.#shift });
    return this;
  }
  restore(): this {
    const was = this.#saved.pop();
    if (was !== undefined) [this.#zoom, this.#foot, this.#shift] = [was.zoom, was.foot, was.shift];
    return this;
  }
  translateCanvas(x: number, y: number): this {
    this.#shift = { x, y };
    return this;
  }
  /** Together with the shift before it, this grows the drawing around the one point on the ground that stays put. */
  scaleCanvas(k: number): this {
    if (k === 1) return this;
    this.#foot = onGround({ x: this.#shift.x / (1 - k), y: this.#shift.y / (1 - k) }, 0);
    this.#zoom = k;
    return this;
  }
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): this {
    return this.#outline([{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }]);
  }
  fillRect(x: number, y: number, w: number, h: number): this {
    return this.#outline([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]);
  }
  fillRoundedRect(x: number, y: number, w: number, h: number): this {
    return this.fillRect(x, y, w, h);
  }
  fillPoints(pts: readonly ScreenPt[]): this {
    this.#polygon(pts, this.#fill.color, this.#fill.alpha, true);
    return this;
  }
  fillCircle(x: number, y: number, r: number): this {
    return this.fillEllipse(x, y, r * 2, r * 2);
  }
  fillEllipse(x: number, y: number, w: number, h: number): this {
    const { color, alpha } = this.#fill;
    if (alpha < 0.02) return this;
    if (isGlow(color, alpha, w === h) && w >= 28) {
      const on = this.#find({ x, y }) ?? this.#anchor({ x, y });
      const off = this.#offset(on);
      this.shapes.push({ kind: 'sticker', at: on.at, pts: ringOf(x, y, w, h, 20).map(off), color, alpha, bent: false, halo: true });
      return this;
    }
    const around = this.#roundAt(x, y, w, h, color, alpha);
    this.#lay(around, ringOf(x, y, w, h, Math.max(6, Math.min(26, Math.round(5 + Math.sqrt(Math.max(w, h)) * 1.5)))), color, alpha, false);
    return this;
  }
  strokeCircle(x: number, y: number, r: number): this {
    return this.strokeEllipse(x, y, r * 2, r * 2);
  }
  strokeEllipse(x: number, y: number, w: number, h: number): this {
    const { color, alpha, width } = this.#line;
    const around = this.#roundAt(x, y, w, h, color, 1);
    const n = Math.max(8, Math.min(22, Math.round(6 + Math.sqrt(Math.max(w, h)) * 1.3)));
    const [outer, inner] = [ringOf(x, y, w + width, h + width, n), ringOf(x, y, Math.max(0, w - width), Math.max(0, h - width), n)];
    outer.forEach((p, i) => {
      const j = (i + 1) % n;
      this.#lay(around, [p, outer[j] ?? p, inner[j] ?? p, inner[i] ?? p], color, alpha, false);
    });
    return this;
  }
  strokeRect(x: number, y: number, w: number, h: number): this {
    this.beginPath().moveTo(x, y).lineTo(x + w, y).lineTo(x + w, y + h).lineTo(x, y + h);
    return this.closePath().strokePath();
  }
  strokePoints(pts: readonly ScreenPt[], closeShape = false): this {
    pts.forEach((p, i) => {
      const q = pts[i + 1] ?? (closeShape ? pts[0] : undefined);
      if (q !== undefined) this.lineBetween(p.x, p.y, q.x, q.y);
    });
    return this;
  }
  lineBetween(x0: number, y0: number, x1: number, y1: number): this {
    const { color, alpha, width } = this.#line;
    if (alpha < 0.02) return this;
    const [p, q] = [{ x: x0, y: y0 }, { x: x1, y: y1 }];
    const [a, b] = [this.#find(p) ?? this.#beside(p), this.#find(q) ?? this.#beside(q)];
    if (a !== undefined && b !== undefined) {
      if (Math.hypot(...sub(a.at, b.at)) < 1e-4) return this;
      const [wa, wb] = [this.#wallAt(a), this.#wallAt(b)];
      if (wa !== null && wb !== null && wa.side === wb.side && wa.block === wb.block) this.#ribbon(a.at, b.at, SIDES[wa.side], wa, width, color, alpha);
      else {
        const n = this.#planeWith(a.at, b.at);
        if (n !== null) this.#ribbon(a.at, b.at, n, null, width, color, alpha);
        else this.shapes.push({ kind: 'rod', a: a.at, b: b.at, width: (width / LINE) * this.#zoom, color, alpha });
      }
      return this;
    }
    const known = a ?? b;
    if (known !== undefined) {
      const wall = this.#wallAt(known);
      const put = wall === null ? this.#upright(known) : this.#onWall(known, wall);
      const [from, to] = [a?.at ?? put(p), b?.at ?? put(q)];
      if (wall === null) this.shapes.push({ kind: 'rod', a: from, b: to, width: (width / LINE) * this.#zoom, color, alpha });
      else this.#ribbon(from, to, SIDES[wall.side], wall, width, color, alpha);
      return this;
    }
    const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    this.#stripe(this.#surface(this.#anchor(middle), middle), p, q, width, color, alpha);
    return this;
  }
  beginPath(): this {
    this.#paths = [];
    return this;
  }
  moveTo(x: number, y: number): this {
    this.#paths.push({ pts: [{ x, y }], closed: false });
    return this;
  }
  lineTo(x: number, y: number): this {
    const path = this.#paths.at(-1);
    if (path === undefined) return this.moveTo(x, y);
    path.pts.push({ x, y });
    return this;
  }
  arc(x: number, y: number, r: number, from: number, to: number, backwards = false): this {
    let sweep = to - from;
    if (backwards && sweep > 0) sweep -= Math.PI * 2;
    if (!backwards && sweep < 0) sweep += Math.PI * 2;
    const steps = Math.max(3, Math.ceil(Math.abs(sweep) / 0.35));
    for (let i = 0; i <= steps; i++) {
      const a = from + (sweep * i) / steps;
      this.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    return this;
  }
  closePath(): this {
    const path = this.#paths.at(-1);
    if (path !== undefined) path.closed = true;
    return this;
  }
  fillPath(): this {
    for (const { pts } of this.#paths) this.#polygon(pts, this.#fill.color, this.#fill.alpha, true);
    return this;
  }
  strokePath(): this {
    for (const { pts, closed } of this.#paths) this.strokePoints(pts, closed);
    return this;
  }

  // ---------- From the screen back to the world ----------

  readonly #see = (p: ScreenPt, x: number, y: number, z: number): void => {
    const raw: V3 = [x, y, z / TALL];
    const seen: Seen = { sx: p.x, sy: p.y, raw, at: this.#place(raw) };
    this.#byPoint.set(p, seen);
    this.#byPlace.set(placeKey(p.x, p.y), seen);
    const cell = cellKey(Math.floor(p.x / KNOWN_REACH), Math.floor(p.y / KNOWN_REACH));
    const mates = this.#nearby.get(cell);
    if (mates === undefined) this.#nearby.set(cell, [seen]);
    else mates.push(seen);
    this.#before = this.#last;
    this.#last = seen;
    this.#recent.push(seen);
    if (this.#recent.length > 6) this.#recent.shift();
  };

  #place([x, y, z]: V3): V3 {
    const [k, f] = [this.#zoom, this.#foot];
    return k === 1 ? [x, y, z] : [f[0] + (x - f[0]) * k, f[1] + (y - f[1]) * k, f[2] + (z - f[2]) * k];
  }

  #find(p: ScreenPt): Seen | undefined {
    const known = this.#byPoint.get(p) ?? this.#byPlace.get(placeKey(p.x, p.y));
    return known !== undefined && known.sx === p.x && known.sy === p.y ? known : undefined;
  }

  // The known point something drawn free-hand around `p` belongs to: the last one, unless it was drawn right by another.
  #anchor(p: ScreenPt): Seen {
    if (Math.hypot(this.#last.sx - p.x, this.#last.sy - p.y) < OWN_REACH) return this.#last;
    const [cx, cy] = [Math.floor(p.x / KNOWN_REACH), Math.floor(p.y / KNOWN_REACH)];
    let best = this.#last;
    let near = KNOWN_REACH;
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        for (const s of this.#nearby.get(cellKey(x, y)) ?? []) {
          const d = Math.hypot(s.sx - p.x, s.sy - p.y);
          if (d < near) [best, near] = [s, d];
        }
      }
    }
    return best;
  }

  // The known point a line's end was nudged away from, such as the lit edge drawn beside a pole.
  #beside(p: ScreenPt): Seen | undefined {
    let best: Seen | undefined;
    let near = 5;
    for (const s of this.#recent) {
      const d = Math.hypot(s.sx - p.x, s.sy - p.y);
      if (d < near) [best, near] = [s, d];
    }
    return best;
  }

  #wallAt({ raw: [x, y, z] }: Seen): Wall | null {
    if (this.#zoom !== 1) return null;
    for (let i = this.blocks.length - 1; i >= Math.max(0, this.blocks.length - LOOK_BACK); i--) {
      const b = this.blocks[i];
      if (b === undefined || z < b.z0 - 0.03 || z > b.z1 + 0.03 || b.z1 - b.z0 < 0.15) continue;
      const [south, east] = [y - b.y1, x - b.x1];
      if (south > -WALL_SINK && south < WALL_REACH && x > b.x0 - 0.05 && x < b.x1 + 0.05 && b.x1 - b.x0 > 0.3) return { block: b, side: 'south' };
      if (east > -WALL_SINK && east < WALL_REACH && y > b.y0 - 0.05 && y < b.y1 + 0.05 && b.y1 - b.y0 > 0.3) return { block: b, side: 'east' };
    }
    return null;
  }

  // Free-hand points round a known one on a wall; a string of them hung between two known points follows the wall.
  #onWall(from: Seen, { side }: Wall): (p: ScreenPt) => V3 {
    const { sx, sy, at } = from;
    const start = this.#before;
    const out = side === 'south' ? 1 : 0;
    const span = start !== null && from === this.#last && Math.abs(start.raw[out] - from.raw[out]) < 0.02 ? start : null;
    return (p) => {
      if (span !== null && Math.abs(span.sx - sx) > 20) {
        const t = (p.x - span.sx) / (sx - span.sx);
        const drop = p.y - (span.sy + (sy - span.sy) * t);
        if (t > -0.08 && t < 1.08 && Math.abs(drop) < 50) return [span.at[0] + (at[0] - span.at[0]) * t, span.at[1] + (at[1] - span.at[1]) * t, span.at[2] + (at[2] - span.at[2]) * t - drop / RISE];
      }
      const u = (p.x - sx) / ACROSS;
      return side === 'south' ? [at[0] + u, at[1], at[2] - (p.y - sy) / RISE] : [at[0], at[1] - u, at[2] - (p.y - sy) / RISE];
    };
  }

  // Free-hand points round a known one with nothing behind them: a plane square to the way the city is looked at.
  #upright({ sx, sy, raw }: Seen): (p: ScreenPt) => V3 {
    return (p) => this.#place([raw[0] + (p.x - sx) / TILE_W, raw[1] - (p.x - sx) / TILE_W, raw[2] - (p.y - sy) / RISE]);
  }

  #offset({ sx, sy }: Seen): (p: ScreenPt) => readonly [number, number] {
    const k = this.#zoom;
    return (p) => [((p.x - sx) / ACROSS) * k, ((sy - p.y) / RISE) * k];
  }

  #surface(from: Seen, near: ScreenPt): Surface {
    if (this.lying) return this.#flat(from);
    const wall = this.#wallAt(from);
    if (wall !== null && Math.hypot(near.x - from.sx, near.y - from.sy) < 400) return { n: SIDES[wall.side], wall, put: this.#onWall(from, wall) };
    return { n: null, at: from.at, off: this.#offset(from) };
  }

  #flat(from: Seen): Surface {
    return { n: SIDES.top, wall: null, put: (p) => this.#place(onGround(p, from.raw[2])) };
  }

  // Where something round lies: on the wall or the surface its middle is on, flat on the ground, or on a sticker.
  #roundAt(x: number, y: number, w: number, h: number, color: number, alpha: number): Surface {
    const middle = this.#find({ x, y });
    const from = middle ?? this.#anchor({ x, y });
    const flat = this.#flat(from);
    if (this.lying || (isShadow(color, alpha) || (alpha < 0.65 && w > 12 && h / w > 0.3 && h / w < 0.62)) && Math.abs(y - from.sy) < 16) return flat;
    if (middle === undefined) return this.#surface(from, { x, y });
    const wall = this.#wallAt(middle);
    if (wall === null) {
      if (w >= 12 && h / w > 0.4 && h / w < 0.62) return flat;
      const n = this.#planeWith(middle.at, middle.at);
      if (n === null) return { n: null, at: middle.at, off: this.#offset(middle) };
      const u = Math.abs(n[2]) > 0.99 ? ([1, 0, 0] as const) : unit(cross([0, 0, 1], n));
      const v = cross(n, u);
      const k = this.#zoom / ACROSS;
      return { n, wall: null, put: (p) => [0, 1, 2].map((i) => (middle.at[i] ?? 0) + ((u[i] ?? 0) * (p.x - x) - (v[i] ?? 0) * (p.y - y)) * k) as unknown as V3 };
    }
    const { at } = middle;
    const put = (p: ScreenPt): V3 => (wall.side === 'south' ? [at[0] + (p.x - x) / LINE, at[1], at[2] - (p.y - y) / LINE] : [at[0], at[1] - (p.x - x) / LINE, at[2] - (p.y - y) / LINE]);
    return { n: SIDES[wall.side], wall, put };
  }

  // The way the newest surface holding both points looks, or null if they lie on none.
  #planeWith(a: V3, b: V3): V3 | null {
    for (let i = this.shapes.length - 1, left = LOOK_BACK; i >= 0 && left > 0; i--) {
      const s = this.shapes[i];
      if (s?.kind !== 'patch') continue;
      left--;
      const [p] = s.pts;
      if (p === undefined) continue;
      const n = normalOf(s.pts);
      if (n[0] === 0 && n[1] === 0 && n[2] === 0) continue;
      if (Math.abs(dot(n, sub(a, p))) > 0.008 || Math.abs(dot(n, sub(b, p))) > 0.008) continue;
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      if (mid.every((v, k) => v > Math.min(...s.pts.map((q) => q[k] ?? 0)) - 0.03 && v < Math.max(...s.pts.map((q) => q[k] ?? 0)) + 0.03)) return n;
    }
    return null;
  }

  // ---------- Recording ----------

  #outline(pts: readonly ScreenPt[]): this {
    this.#polygon(pts, this.#fill.color, this.#fill.alpha, false);
    return this;
  }

  #polygon(pts: readonly ScreenPt[], color: number, alpha: number, bent: boolean): void {
    if (alpha < 0.02 || pts.length < 3) return;
    const found = pts.map((p) => this.#find(p));
    const known = found.find((s) => s !== undefined);
    if (known === undefined) {
      const y = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
      const x = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
      const from = this.#anchor({ x, y });
      if (isShadow(color, alpha) && y > from.sy - 16) this.#push(pts.map((p) => this.#place(onGround(p, from.raw[2]))), color, alpha, { bent });
      else this.#lay(this.#surface(from, { x, y }), pts, color, alpha, bent);
      return;
    }
    const wall = found.includes(undefined) ? this.#wallAt(known) : null;
    const put = wall === null ? this.#upright(known) : this.#onWall(known, wall);
    this.#push(pts.map((p, i) => found[i]?.at ?? put(p)), color, alpha, { bent });
  }

  #lay(on: Surface, pts: readonly ScreenPt[], color: number, alpha: number, bent: boolean): void {
    if (on.n === null) this.shapes.push({ kind: 'sticker', at: on.at, pts: pts.map(on.off), color, alpha, bent, halo: false });
    else this.#push(pts.map(on.put), color, alpha, { bent });
  }

  #stripe(on: Surface, p: ScreenPt, q: ScreenPt, width: number, color: number, alpha: number): void {
    if (on.n !== null) {
      this.#ribbon(on.put(p), on.put(q), on.n, on.wall, width, color, alpha);
      return;
    }
    const [[ax, ay], [bx, by]] = [on.off(p), on.off(q)];
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-5) return;
    const k = ((width / LINE) * this.#zoom) / 2 / l;
    const [nx, ny] = [-(by - ay) * k, (bx - ax) * k];
    this.shapes.push({ kind: 'sticker', at: on.at, pts: [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]], color, alpha, bent: false, halo: false });
  }

  #ribbon(a: V3, b: V3, n: V3, wall: Wall | null, width: number, color: number, alpha: number): void {
    const d = sub(b, a);
    if (Math.hypot(...d) < 1e-5) return;
    const w = unit(cross(n, d));
    const k = ((width / LINE) * this.#zoom) / 2;
    const by = (p: V3, s: number): V3 => [p[0] + w[0] * s, p[1] + w[1] * s, p[2] + w[2] * s];
    this.#push([by(a, k), by(b, k), by(b, -k), by(a, -k)], color, alpha, { block: wall?.block, side: wall?.side });
  }

  #side(block: Block, side: Side, color: number, finish?: Finish): void {
    const { x0, y0, x1, y1, z0, z1 } = block;
    const pts: Readonly<Record<Side, readonly V3[]>> = {
      south: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
      east: [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]],
      north: [[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]],
      west: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]],
      top: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      under: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]],
    };
    this.shapes.push({ kind: 'patch', pts: pts[side], color, alpha: 1, block, side, body: true, bent: false, ...(finish === undefined ? ofStuff(side === 'top' || side === 'under') : { finish }) });
  }

  // Keeps an outline, laid flat against the wall it was painted on so that nothing floats in front of it.
  #push(pts: readonly V3[], color: number, alpha: number, { body = false, bent = false, block, side, round }: { body?: boolean; bent?: boolean; block?: Block | undefined; side?: Side | undefined; round?: Round }): void {
    const clean = pts.filter((p, i) => Math.hypot(...sub(p, pts[(i + pts.length - 1) % pts.length] ?? p)) > 1e-6 || pts.length === 1);
    if (clean.length < 3) return;
    const wall = body ? null : block !== undefined && (side === 'south' || side === 'east') ? { block, side } : this.#paintedOn(clean);
    const axis = wall?.side === 'south' || wall?.side === 'north' ? 1 : 0;
    const flush = wall === null ? 0 : frontOf(wall.block, wall.side) + (wall.side === 'south' || wall.side === 'east' ? WALL_GAP : -WALL_GAP);
    const laid = wall === null ? clean : clean.map((p): V3 => (axis === 1 ? [p[0], flush, p[2]] : [flush, p[1], p[2]]));
    this.shapes.push({ kind: 'patch', pts: laid, color, alpha, block: wall?.block ?? null, side: wall?.side ?? null, body, bent, ...(round === undefined ? {} : { round }), ...ofStuff(Math.abs(normalOf(clean)[2]) > LEVEL_FROM) });
  }

  // The wall an upright outline was painted on: one looking south or east if there is any, as the city view only shows
  // those, and otherwise one that looks the other way.
  #paintedOn(pts: readonly V3[]): { readonly block: Block; readonly side: WallSide } | null {
    const [first] = pts;
    if (first === undefined) return null;
    const axis = pts.every((p) => Math.abs(p[1] - first[1]) < 1e-4) ? 1 : pts.every((p) => Math.abs(p[0] - first[0]) < 1e-4) ? 0 : null;
    if (axis === null) return null;
    const mean = (k: 0 | 1 | 2): number => pts.reduce((sum, p) => sum + p[k], 0) / pts.length;
    const [along, up] = [mean(axis === 1 ? 0 : 1), mean(2)];
    for (const side of axis === 1 ? (['south', 'north'] as const) : (['east', 'west'] as const)) {
      const out = side === 'south' || side === 'east' ? 1 : -1;
      let best: Block | null = null;
      let gap = Infinity;
      for (let i = this.blocks.length - 1; i >= Math.max(0, this.blocks.length - LOOK_BACK); i--) {
        const b = this.blocks[i];
        if (b === undefined) continue;
        const off = (first[axis] - frontOf(b, side)) * out;
        if (off < (out > 0 ? -WALL_SINK : 0) || off > WALL_REACH || Math.abs(off) >= gap) continue;
        const [lo, hi] = axis === 1 ? [b.x0, b.x1] : [b.y0, b.y1];
        if (along < lo - 0.06 || along > hi + 0.06 || up < b.z0 - 0.06 || up > b.z1 + 0.06) continue;
        [best, gap] = [b, Math.abs(off)];
      }
      if (best !== null) return { block: best, side };
    }
    return null;
  }
}

const isGreen = (color: number): boolean => ((color >> 8) & 255) > ((color >> 16) & 255) && ((color >> 8) & 255) >= (color & 255);

const ofStuff = (level: boolean): { readonly stuff?: Material } => {
  const made = madeNow();
  const stuff = made !== null && level ? LEVELS[made] : made ?? undefined;
  return stuff === undefined ? {} : { stuff };
};

type WallSide = 'south' | 'east' | 'north' | 'west';

// Where the wall of a block that looks to one side stands.
const frontOf = (b: Block, side: WallSide): number => (side === 'south' ? b.y1 : side === 'north' ? b.y0 : side === 'east' ? b.x1 : b.x0);

const SIDES: Readonly<Record<Side, V3>> = { south: [0, 1, 0], east: [1, 0, 0], north: [0, -1, 0], west: [-1, 0, 0], top: [0, 0, 1], under: [0, 0, -1] };

// The point at height `z` (in tiles) seen at a place on the screen.
function onGround({ x, y }: ScreenPt, z: number): V3 {
  const [a, b] = [x / (TILE_W / 2), (y + z * RISE) / (TILE_H / 2)];
  return [(a + b) / 2, (b - a) / 2, z];
}

function ringOf(x: number, y: number, w: number, h: number, n: number): ScreenPt[] {
  return Array.from({ length: n }, (_, i) => ({ x: x + (Math.cos((i / n) * Math.PI * 2) * w) / 2, y: y + (Math.sin((i / n) * Math.PI * 2) * h) / 2 }));
}
