// The parts the city's homes, shops and offices are put together from: walls of some material, windows with rooms behind
// them, balconies, roofs and what stands on them. In 3D every part is a real shape on all four sides; seen from above the
// same calls paint the two sides the city view shows, with less small detail, since it draws them again every frame.
import type Phaser from 'phaser';
import { P, fan } from '../game/isoShapes.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { solidOf, type BoxSide, type Finish, type Glimpse, type Material, type Spot } from '../game/solid.js';

export type G = Phaser.GameObjects.Graphics;

/** A piece of ground a volume stands on, in tiles. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A wall's way to look. */
export type SideName = 'south' | 'east' | 'north' | 'west';

/** A coat for a wall: its colour and what it is made of. */
export interface Coat {
  readonly color: number;
  readonly made: Material;
}

/** Art pixels one tile along a wall is worth, for things that must look round on it. */
export const ROUND = 39;

const PAINT: Finish = { made: 'paint' };
const GLOW: Finish = { made: 'glow' };
/** Paint for painted parts, and for parts that shine after dark. */
export const FINISH = { paint: PAINT, glow: GLOW, metal: { made: 'metal' } as Finish, glass: { made: 'glass' } as Finish } as const;

const LAMP = 0xffd27a;
const DARK_GLASS = 0x5f8a98;
const GLINT = 0xf3f6df;

// How the light of the city falls on each side, to match its boxes.
const tone = (side: SideName, c: number): number => (side === 'south' ? lit(c, 0.05) : side === 'east' ? shade(c, 0.36) : side === 'north' ? shade(c, 0.2) : lit(c, 0.09));
const OPPOSITE: Readonly<Record<SideName, SideName>> = { south: 'north', north: 'south', east: 'west', west: 'east' };
const ENDS: Readonly<Record<SideName, readonly [SideName, SideName]>> = { south: ['west', 'east'], north: ['west', 'east'], east: ['north', 'south'], west: ['north', 'south'] };

/** Whether a drawing is being kept in 3D, seen from every side and up close. */
export const inRound = (g: G): boolean => solidOf(g) !== null;

/** An outline by where its corners stand, in a colour already lit. */
export function sheet(g: G, color: number, pts: readonly Spot[], finish: Finish = PAINT, alpha = 1): void {
  const solid = solidOf(g);
  if (solid !== null) solid.sheet(color, pts, alpha, finish);
  else fan(g, color, pts.map(([x, y, z]) => P(x, y, z)), alpha);
}

/** An upright box of some coat over a rectangle; `hidden` are sides nobody can see. */
export function mass(g: G, r: Rect, z0: number, z1: number, { color, made }: Coat, top = lit(color, 0.3), hidden: readonly BoxSide[] = []): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.slab([r.x0, r.y0, z0], [r.x1, r.y1, z1], color, top, { made }, hidden);
    return;
  }
  if (!hidden.includes('south')) fan(g, tone('south', color), [P(r.x0, r.y1, z0), P(r.x1, r.y1, z0), P(r.x1, r.y1, z1), P(r.x0, r.y1, z1)]);
  if (!hidden.includes('east')) fan(g, tone('east', color), [P(r.x1, r.y1, z0), P(r.x1, r.y0, z0), P(r.x1, r.y0, z1), P(r.x1, r.y1, z1)]);
  if (!hidden.includes('top')) fan(g, top, [P(r.x0, r.y0, z1), P(r.x1, r.y0, z1), P(r.x1, r.y1, z1), P(r.x0, r.y1, z1)]);
}

/** The same rectangle, larger by `by` tiles all round, or smaller for a negative one. */
export const grown = ({ x0, y0, x1, y1 }: Rect, by: number): Rect => ({ x0: x0 - by, y0: y0 - by, x1: x1 + by, y1: y1 + by });

/** One wall of a volume. Places along it run east on a south or north wall and south on an east or west one. */
export class Wall {
  readonly a: number;
  readonly b: number;
  readonly round: boolean;

  constructor(readonly g: G, readonly r: Rect, readonly side: SideName, readonly coat: Coat) {
    const flat = side === 'south' || side === 'north';
    [this.a, this.b] = flat ? [r.x0, r.x1] : [r.y0, r.y1];
    this.round = inRound(g);
  }

  get mid(): number {
    return (this.a + this.b) / 2;
  }

  get long(): number {
    return this.b - this.a;
  }

  /** Where a place on the wall stands, `out` tiles before it. */
  spot(u: number, z: number, out = 0): Spot {
    const { r, side } = this;
    return side === 'south' ? [u, r.y1 + out, z] : side === 'north' ? [u, r.y0 - out, z] : side === 'east' ? [r.x1 + out, u, z] : [r.x0 - out, u, z];
  }

  /** Paint on the wall: an outline of places along it and heights. */
  poly(pts: readonly (readonly [number, number])[], color: number, out = 0.008, finish: Finish = PAINT, alpha = 1): void {
    sheet(this.g, finish.made === 'glow' ? color : tone(this.side, color), pts.map(([u, z]) => this.spot(u, z, out)), finish, alpha);
  }

  quad(u0: number, u1: number, z0: number, z1: number, color: number, out = 0.008, finish: Finish = PAINT, alpha = 1): void {
    this.poly([[u0, z0], [u1, z0], [u1, z1], [u0, z1]], color, out, finish, alpha);
  }

  /** A box standing out from the wall, between two distances from it. */
  box(u0: number, u1: number, z0: number, z1: number, out: number, coat: Coat | number, { from = 0, top, hidden = [] }: { readonly from?: number; readonly top?: number; readonly hidden?: readonly ('ends' | 'top' | 'under')[] } = {}): void {
    const c = typeof coat === 'number' ? { color: coat, made: 'paint' as const } : coat;
    const [p, q] = [this.spot(u0, z0, from), this.spot(u1, z1, out)];
    const gone: BoxSide[] = from <= 0 ? [OPPOSITE[this.side]] : [];
    if (hidden.includes('ends')) gone.push(...ENDS[this.side]);
    if (hidden.includes('top')) gone.push('top');
    if (hidden.includes('under')) gone.push('under');
    mass(this.g, { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) }, z0, z1, c, top, gone);
  }

  /** A tuft of leaves or a flower before the wall. */
  tuft(u: number, z: number, out: number, radius: number, color: number, finish: Finish = PAINT): void {
    tuft(this.g, this.spot(u, z, out), radius, finish.made === 'glow' ? color : tone(this.side === 'east' ? 'north' : this.side, color), finish);
  }
}

/** A round tuft facing the viewer, its radius in tiles. */
export function tuft(g: G, at: Spot, radius: number, color: number, finish: Finish = PAINT): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.tuft(at, radius, color, finish);
    return;
  }
  const p = P(...at);
  g.fillStyle(color, 1);
  g.fillCircle(p.x, p.y, radius * ROUND * ART_SCALE);
}

/** The walls of a volume that can be seen: all four in 3D, the south and east ones from above. */
export function wallsOf(g: G, r: Rect, coat: Coat): readonly Wall[] {
  const sides: readonly SideName[] = inRound(g) ? ['north', 'west', 'east', 'south'] : ['east', 'south'];
  return sides.map((side) => new Wall(g, r, side, coat));
}

/** Whether a wall is one of the two that carry a building's front door and sign: the south one and, in 3D, its copy to the north. */
export const isFront = ({ side }: Wall): boolean => side === 'south' || side === 'north';

// ---------- Windows ----------

export type WindowKind = 'sash' | 'cross' | 'casement' | 'plain' | 'grid';

export interface WindowLook {
  readonly kind: WindowKind;
  readonly trim: number;
  /** The colour of the panes as seen by day from above. */
  readonly glass?: number;
  readonly shutters?: number;
  /** Curtains, blinds or nothing; picked for each window when left out. */
  readonly cloth?: 'curtains' | 'blind' | 'none';
  readonly cloths?: readonly number[];
  /** What is over it: a plain lintel, a ledge, a small gable or a round arch. */
  readonly head?: 'lintel' | 'ledge' | 'gable' | 'arch' | 'keystone' | 'none';
  /** A box of flowers under it, for this share of the windows. */
  readonly flowers?: number;
  /** The share of rooms with a lamp on. */
  readonly lamps?: number;
  /** What kind of room is behind it: a home unless said otherwise. */
  readonly glimpse?: Glimpse;
}

const CLOTHS = [0xf4ead6, 0xd98a6a, 0x7fa6a0, 0xe0b864, 0xb8889a] as const;
const FLOWERS = [0xf2708a, 0xffd36e, 0xf6f0e4, 0xe0525a, 0xc88ae0] as const;
const LEAF = 0x5d875d;
const POT = 0x8a5a3c;

/** A number from 0 to 1 that only depends on what it is asked about. */
export function dice(...of: readonly number[]): number {
  let h = 2166136261;
  for (const n of of) h = Math.imul(h ^ (Math.round(n * 64) + 0x9e37), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The outline of an opening under a round arch. */
export function arched(u0: number, u1: number, z0: number, spring: number, rise: number): readonly (readonly [number, number])[] {
  const [mid, half] = [(u0 + u1) / 2, (u1 - u0) / 2];
  return [[u0, z0], [u1, z0], ...Array.from({ length: 9 }, (_, i): readonly [number, number] => {
    const a = (i / 8) * Math.PI;
    return [mid + Math.cos(a) * half, spring + Math.sin(a) * rise];
  })];
}

/**
 * A window let into a wall: the room behind its panes, its bars, and the frame, sill and head that stand out round it.
 * `seed` and where it is decide what hangs in it and whether somebody is in. `floor` is the height its room's floor is at.
 */
export function windowAt(w: Wall, mid: number, wide: number, sill: number, head: number, look: WindowLook, seed: number, floor = sill - 12): void {
  const { trim, kind, glass = DARK_GLASS } = look;
  const [a, b] = [mid - wide / 2, mid + wide / 2];
  const own = dice(seed, mid, sill, w.side.length);
  const on = own < (look.lamps ?? 0.36);
  const arch = look.head === 'arch' ? wide * ROUND * 0.44 : 0;
  const top = head - arch;
  const shape = arch > 0 ? arched(a, b, sill, top, arch) : ([[a, sill], [b, sill], [b, head], [a, head]] as const);
  if (w.round) {
    w.poly(shape, mix(glass, 0xffffff, 0.3), 0.006, { made: 'room', left: mid - 0.5, floor: floor / ROUND, cell: Math.floor(dice(seed, mid, sill, 5) * 200), lit: on, ...(look.glimpse === undefined ? {} : { glimpse: look.glimpse }) });
  } else {
    w.quad(a - 0.035, b + 0.035, sill - 1.2, top + (arch > 0 ? 0 : 1.6), trim);
    if (arch > 0) w.poly(arched(a - 0.035, b + 0.035, top, top, arch + 1.6), trim);
    w.poly(shape, on ? LAMP : mix(glass, 0x34505e, own * 0.35), 0.01, on ? GLOW : PAINT);
    if (!on) w.poly([[a, top - (top - sill) * 0.5], [b, top - (top - sill) * 0.24], [b, top - (top - sill) * 0.08], [a, top - (top - sill) * 0.34]], GLINT, 0.011, PAINT, 0.3);
  }
  cloth(w, a, b, sill, top, look, seed, on);
  const bar = w.round ? 0.012 : 0.013;
  const up = (u: number): void => { w.quad(u - bar, u + bar, sill, top, trim, 0.014); };
  const over = (z: number, thick = 1.1): void => { w.quad(a, b, z - thick / 2, z + thick / 2, trim, 0.015); };
  const tall = top - sill;
  if (kind === 'sash' || kind === 'cross') over(sill + tall * (kind === 'sash' ? 0.5 : 0.66), kind === 'sash' ? 1.5 : 1.1);
  if (kind === 'cross' || kind === 'casement') up(mid);
  if (kind === 'grid') {
    const n = Math.max(2, Math.round(wide / 0.2));
    for (let i = 1; i < n; i++) up(a + (wide * i) / n);
    over(sill + tall / 2);
  }
  if (w.round && kind === 'sash') {
    w.quad(mid - 0.007, mid + 0.007, sill + tall * 0.5, top, trim, 0.0145);
  }
  if (w.round) {
    const deep = 0.034;
    for (const [u0, u1] of [[a - 0.04, a], [b, b + 0.04]] as const) w.box(u0, u1, sill, top, deep, trim, { hidden: ['top', 'under'] });
    if (arch > 0) {
      const [out, inn] = [arched(a - 0.045, b + 0.045, top, top, arch + 1.8).slice(2), arched(a, b, top, top, arch).slice(2)];
      for (let i = 0; i < 8; i++) {
        const [p, q, m, n] = [out[i], out[i + 1], inn[i + 1], inn[i]];
        if (p === undefined || q === undefined || m === undefined || n === undefined) continue;
        w.poly([p, q, m, n], trim, deep);
        sheet(w.g, shade(trim, 0.34), [w.spot(n[0], n[1], 0), w.spot(m[0], m[1], 0), w.spot(m[0], m[1], deep), w.spot(n[0], n[1], deep)]);
        sheet(w.g, lit(trim, 0.12), [w.spot(p[0], p[1], 0), w.spot(q[0], q[1], 0), w.spot(q[0], q[1], deep), w.spot(p[0], p[1], deep)]);
      }
    } else w.box(a - 0.04, b + 0.04, head, head + 1.7, deep, trim);
    w.box(a - 0.06, b + 0.06, sill - 2, sill, 0.07, shade(trim, 0.06));
  } else w.quad(a - 0.055, b + 0.055, sill - 2.8, sill - 0.6, shade(trim, 0.2), 0.02);
  crown(w, a, b, head, look);
  if (look.shutters !== undefined) for (const [u0, u1] of [[a - 0.05 - wide * 0.46, a - 0.05], [b + 0.05, b + 0.05 + wide * 0.46]] as const) shutter(w, u0, u1, sill - 0.5, top, look.shutters);
  if (look.flowers !== undefined && dice(seed, mid, sill, 9) < look.flowers) flowerBox(w, a, b, sill - 2.4, seed);
}

// A pair of curtains drawn to the sides, or a blind let some of the way down.
function cloth(w: Wall, a: number, b: number, sill: number, top: number, look: WindowLook, seed: number, on: boolean): void {
  const roll = dice(seed, a, top, 3);
  const kind = look.cloth ?? (roll < 0.42 ? 'curtains' : roll < 0.66 ? 'blind' : 'none');
  if (kind === 'none') return;
  const cloths = look.cloths ?? CLOTHS;
  const color = cloths[Math.floor(dice(seed, a, 4) * cloths.length)] ?? 0xf4ead6;
  const finish = on ? GLOW : PAINT;
  const paint = on ? mix(color, LAMP, 0.45) : shade(color, 0.12);
  const wide = b - a;
  if (kind === 'blind') {
    const low = top - (top - sill) * (0.22 + 0.4 * dice(seed, a, sill, 6));
    w.quad(a, b, low, top, paint, 0.011, finish);
    if (w.round) for (let z = low + 2; z < top - 1; z += 2.4) w.quad(a, b, z, z + 0.5, shade(paint, 0.16), 0.012, finish);
    return;
  }
  const full = wide * (0.17 + 0.12 * roll);
  for (const s of [1, -1] as const) {
    const edge = s === 1 ? a : b;
    const waist = sill + (top - sill) * 0.34;
    w.poly([[edge, sill], [edge + s * full * 0.75, sill], [edge + s * full * 0.55, waist], [edge + s * full * 1.5, top], [edge, top]], paint, 0.011, finish);
    if (w.round) w.poly([[edge + s * full * 0.36, sill], [edge + s * full * 0.48, sill], [edge + s * full * 0.66, top], [edge + s * full * 0.5, top]], shade(paint, 0.16), 0.0115, finish);
  }
}

function crown(w: Wall, a: number, b: number, head: number, { head: what = 'none', trim }: WindowLook): void {
  const mid = (a + b) / 2;
  if (what === 'lintel') w.box(a - 0.09, b + 0.09, head + 1.7, head + 5, 0.028, mix(trim, 0xd8cdbb, 0.5));
  if (what === 'ledge' || what === 'keystone') {
    w.quad(a - 0.07, b + 0.07, head + 1.7, head + 4, trim, 0.02);
    w.box(a - 0.1, b + 0.1, head + 4, head + 5.6, 0.085, trim);
  }
  if (what === 'keystone') w.poly([[mid - 0.035, head], [mid + 0.035, head], [mid + 0.055, head + 5.6], [mid - 0.055, head + 5.6]], lit(trim, 0.2), w.round ? 0.092 : 0.03);
  if (what === 'gable') {
    const [z, rise, out] = [head + 1.7, (b - a) * ROUND * 0.24, 0.09];
    w.poly([[a - 0.1, z], [b + 0.1, z], [mid, z + rise]], trim, out);
    for (const u of [a - 0.1, b + 0.1]) sheet(w.g, lit(trim, 0.16), [w.spot(u, z, 0), w.spot(u, z, out), w.spot(mid, z + rise, out), w.spot(mid, z + rise, 0)]);
  }
}

function shutter(w: Wall, u0: number, u1: number, z0: number, z1: number, color: number): void {
  if (!w.round) {
    w.quad(u0, u1, z0, z1, color, 0.02);
    w.quad(u0 + 0.02, u1 - 0.02, (z0 + z1) / 2 - 0.8, (z0 + z1) / 2 + 0.8, shade(color, 0.3), 0.022);
    return;
  }
  w.box(u0, u1, z0, z1, 0.026, color);
  for (let z = z0 + 2; z < z1 - 2; z += 2.2) w.quad(u0 + 0.016, u1 - 0.016, z, z + 0.8, shade(color, 0.28), 0.0275);
}

/** A trough of flowers on the wall under a window, from `a` to `b`. */
export function flowerBox(w: Wall, a: number, b: number, z: number, seed: number, out = 0.15): void {
  w.box(a - 0.02, b + 0.02, z - 4.2, z, out, POT, { top: 0x4a3628 });
  const n = Math.max(3, Math.round((b - a) / (w.round ? 0.06 : 0.12)));
  for (let i = 0; i < n; i++) {
    const u = a + ((i + 0.5) * (b - a)) / n;
    const bloom = FLOWERS[Math.floor(dice(seed, a) * 3 + (i % 2))] ?? 0xf2708a;
    w.tuft(u, z + 0.6 + (i % 3) * 0.7, out * 0.6, 0.042, shade(LEAF, (i % 3) * 0.1));
    if (i % 2 === 0) w.tuft(u + 0.015, z + 2.4 + (i % 4) * 0.5, out * 0.75, 0.03, bloom);
  }
}

/** Evenly spaced windows along a wall between `a` and `b`, one for every `every` tiles, without those `skip` names. */
export function windowRow(w: Wall, { a = w.a, b = w.b, every, wide, sill, head, look, seed, floor, skip = () => false }: {
  readonly a?: number; readonly b?: number; readonly every: number; readonly wide: number; readonly sill: number; readonly head: number;
  readonly look: WindowLook; readonly seed: number; readonly floor?: number; readonly skip?: (u: number) => boolean;
}): readonly number[] {
  const n = Math.max(1, Math.round((b - a) / every));
  const places = Array.from({ length: n }, (_, i) => a + ((i + 0.5) * (b - a)) / n).filter((u) => !skip(u));
  for (const u of places) windowAt(w, u, wide, sill, head, look, seed, floor);
  return places;
}

// ---------- Along the walls ----------

/** A band standing out round a volume: a footing, a string course or the mouldings of a cornice. */
export function band(g: G, r: Rect, z0: number, z1: number, out: number, color: number, made: Material = 'paint'): void {
  const e = grown(r, out);
  const top = lit(color, 0.24);
  if (inRound(g)) {
    mass(g, e, z0, z1, { color, made }, top);
    return;
  }
  // From above only the rim of its top shows; the rest lies inside the building.
  mass(g, e, z0, z1, { color, made }, top, ['top']);
  sheet(g, top, [[e.x0, r.y1, z1], [e.x1, r.y1, z1], [e.x1, e.y1, z1], [e.x0, e.y1, z1]]);
  sheet(g, top, [[r.x1, e.y0, z1], [e.x1, e.y0, z1], [e.x1, e.y1, z1], [r.x1, e.y1, z1]]);
}

/** A cornice in steps, widest on top. */
export function cornice(g: G, r: Rect, z: number, color: number, size = 1): void {
  if (inRound(g)) {
    band(g, r, z - 5.5 * size, z - 3.4 * size, 0.03 * size, shade(color, 0.08));
    band(g, r, z - 3.4 * size, z - 1.6 * size, 0.065 * size, color);
  }
  band(g, r, z - 1.6 * size, z, 0.105 * size, lit(color, 0.06));
}

/** Blocks or brackets under a cornice, `every` tiles. */
export function brackets(w: Wall, z0: number, z1: number, out: number, every: number, color: number): void {
  const n = Math.max(2, Math.round(w.long / (w.round ? every : every * 2)));
  for (let i = 0; i < n; i++) {
    const u = w.a + ((i + 0.5) * w.long) / n;
    if (w.round) w.box(u - 0.028, u + 0.028, z0, z1, out, color, { hidden: ['top'] });
    else w.quad(u - 0.03, u + 0.03, z0, z1, shade(color, 0.14), 0.012);
  }
}

/** Dressed stones up the ends of a wall, long and short by turns. */
export function quoins(w: Wall, z0: number, z1: number, color: number, high = 6): void {
  for (let z = z0, i = 0; z < z1 - 1; z += high, i++) {
    const long = (i % 2 === 0) === (w.side === 'south' || w.side === 'north') ? 0.2 : 0.12;
    const top = Math.min(z + high - 0.7, z1);
    for (const [u0, u1] of [[w.a - 0.018, w.a + long], [w.b - long, w.b + 0.018]] as const) {
      if (w.round) w.box(u0, u1, z, top, 0.018, color, { hidden: ['ends'] });
      else w.quad(u0, u1, z, top, color, 0.012);
    }
  }
}

/** A flat pillar on a wall, with a foot and a head. */
export function pilaster(w: Wall, u: number, wide: number, z0: number, z1: number, out: number, color: number): void {
  w.box(u - wide / 2, u + wide / 2, z0, z1, out, color);
  w.box(u - wide / 2 - 0.03, u + wide / 2 + 0.03, z0, z0 + 4, out + 0.025, shade(color, 0.06));
  w.box(u - wide / 2 - 0.035, u + wide / 2 + 0.035, z1 - 3.4, z1, out + 0.03, lit(color, 0.08));
}

/** A rainwater pipe with its hopper and clips. */
export function downpipe(w: Wall, u: number, high: number, color = 0x4a4f57, foot = 0): void {
  if (!w.round) {
    w.quad(u - 0.022, u + 0.022, foot, high, color, 0.02);
    return;
  }
  w.box(u - 0.02, u + 0.02, foot, high - 5, 0.055, color, { from: 0.015 });
  w.box(u - 0.045, u + 0.045, high - 5.5, high, 0.08, shade(color, 0.1));
  for (let z = foot + 10; z < high - 10; z += 26) w.box(u - 0.032, u + 0.032, z, z + 1.2, 0.06, shade(color, 0.2));
}

export type RailKind = 'iron' | 'timber' | 'glass' | 'solid' | 'stone';

/** A rail round a ledge: along its front and, if `ends`, back to the wall. Heights in art pixels. */
export function railing(w: Wall, a: number, b: number, z: number, out: number, kind: RailKind, color: number, ends = true, high = 13): void {
  const thin = 0.022;
  if (kind === 'solid') {
    w.box(a, b, z, z + high, out, color, { from: out - 0.045 });
    if (ends) for (const u of [a, b - 0.045]) w.box(u, u + 0.045, z, z + high, out - 0.045, color);
    return;
  }
  if (kind === 'glass') {
    w.quad(a, b, z + 0.6, z + high - 1, 0xa9d0d4, out, FINISH.glass, 0.45);
    if (ends && w.round) for (const u of [a, b]) sheet(w.g, 0x9dc4ca, [w.spot(u, z + 0.6, 0), w.spot(u, z + 0.6, out), w.spot(u, z + high - 1, out), w.spot(u, z + high - 1, 0)], FINISH.glass, 0.4);
  } else {
    const every = kind === 'iron' ? 0.085 : kind === 'timber' ? 0.12 : 0.13;
    const half = kind === 'iron' ? 0.007 : kind === 'timber' ? 0.02 : 0.032;
    const bars = (u0: number, u1: number, put: (u: number) => void): void => {
      const n = Math.max(1, Math.round((u1 - u0) / (w.round ? every : every * 1.9)));
      for (let i = 0; i <= n; i++) put(u0 + ((u1 - u0) * i) / n);
    };
    bars(a + half, b - half, (u) => { w.quad(u - half, u + half, z, z + high - 1, color, out - 0.01); });
    if (ends && w.round) bars(0.03, out - 0.04, (d) => {
      for (const u of [a + 0.01, b - 0.01]) sheet(w.g, shade(color, 0.12), [w.spot(u, z, d - half), w.spot(u, z, d + half), w.spot(u, z + high - 1, d + half), w.spot(u, z + high - 1, d - half)]);
    });
  }
  const rail = kind === 'stone' ? 0.07 : 0.036;
  w.box(a - 0.01, b + 0.01, z + high - 1.5, z + high, out + 0.006, color, { from: out - rail });
  if (ends && w.round) for (const u of [a - 0.01, b - rail + 0.01]) w.box(u, u + rail, z + high - 1.5, z + high, out - rail, color, { from: 0.001 });
  if (kind === 'stone' || kind === 'iron') w.box(a, b, z, z + (kind === 'stone' ? 2 : 0.9), out, color, { from: out - thin });
}

/** A balcony: its floor on brackets, its shadow on the wall, a rail, and perhaps a glass door, plants, a chair or washing. */
export function balcony(w: Wall, a: number, b: number, z: number, out: number, { rail, color, floor, seed, door = true, trim = 0xe9e2d2, high = 25 }: {
  readonly rail: RailKind; readonly color: number; readonly floor: number; readonly seed: number; readonly door?: boolean; readonly trim?: number; readonly high?: number;
}): void {
  w.quad(a, b, z - 8, z - 3, shade(w.coat.color, 0.2), 0.004, { made: w.coat.made });
  if (door) {
    const mid = (a + b) / 2;
    const half = Math.min(0.3, (b - a) * 0.3);
    windowAt(w, mid, half * 2, z + 1, z + high, { kind: 'casement', trim, head: 'none' }, seed, z);
  }
  const life = dice(seed, a, z);
  if (w.round || life < 0.5) {
    const pot = b - 0.14;
    w.box(pot - 0.05, pot + 0.05, z, z + 4.4, out * 0.55 + 0.05, 0xa8603e, { from: out * 0.55 - 0.05 });
    w.tuft(pot, z + 8, out * 0.55, 0.085, 0x5f8f5a);
    if (w.round) {
      w.tuft(pot - 0.04, z + 10.5, out * 0.55, 0.06, 0x79a768);
      w.tuft(pot + 0.04, z + 6.4, out * 0.6, 0.05, 0x4d7a50);
    }
  }
  w.box(a, b, z - 3, z, out, floor);
  if (w.round) for (const u of [a + 0.07, b - 0.07]) w.box(u - 0.022, u + 0.022, z - 7, z - 3, out * 0.62, shade(floor, 0.12), { hidden: ['top'] });
  railing(w, a, b, z, out, rail, color);
  if (life > 0.62 && b - a > 0.8) washing(w, a + 0.06, b - 0.34, z + 12.5, out + 0.016, seed, 8);
}

const LAUNDRY = [0xf4efe2, 0xd9685a, 0x6f9fc0, 0xe8c06a, 0x8fb08a, 0xf2b8c0] as const;

/** Washing hung along a line. */
export function washing(w: Wall, a: number, b: number, z: number, out: number, seed: number, drop = 11): void {
  const n = Math.max(2, Math.floor((b - a) / 0.2));
  if (w.round) w.box(a, b, z - 0.3, z + 0.3, out + 0.004, 0x3a3440, { from: out - 0.004 });
  for (let i = 0; i < n; i++) {
    const roll = dice(seed, i, a, 21);
    if (roll < 0.14) continue;
    const [u, wide] = [a + ((i + 0.12) * (b - a)) / n, ((b - a) / n) * (0.6 + roll * 0.25)];
    const long = drop * (0.55 + 0.45 * dice(seed, i, 22));
    const color = LAUNDRY[Math.floor(dice(seed, i, 23) * LAUNDRY.length)] ?? 0xf4efe2;
    const neck = long > drop * 0.75 && wide > 0.12;
    w.quad(u, u + wide, z - long, z, color, out);
    if (neck) for (const e of [u - 0.03, u + wide - 0.005]) w.quad(e, e + 0.035, z - long * 0.42, z - 0.6, shade(color, 0.08), out);
  }
}

/** An iron stair zigzagging down between landings on a wall, floors `rise` apart. */
export function fireEscape(w: Wall, a: number, b: number, z0: number, floors: number, rise: number, color = 0x3d3a44): void {
  const out = 0.34;
  for (let i = 0; i < floors; i++) {
    const z = z0 + i * rise;
    w.box(a, b, z - 1.2, z, out, color);
    railing(w, a, b, z, out, 'iron', color, true, 11);
    if (i === 0) continue;
    const [from, to] = i % 2 === 0 ? [a + 0.12, b - 0.2] : [b - 0.12, a + 0.2];
    const low = z - rise;
    for (const d of [out - 0.06, out - 0.24]) w.poly([[from, low], [from + Math.sign(to - from) * 0.05, low], [to + Math.sign(to - from) * 0.05, z], [to, z]], color, d);
    const steps = w.round ? 8 : 4;
    for (let s = 1; s < steps; s++) {
      const u = from + ((to - from) * s) / steps;
      sheet(w.g, lit(color, 0.1), [w.spot(u - 0.04, low + (rise * s) / steps, out - 0.24), w.spot(u + 0.04, low + (rise * s) / steps, out - 0.24), w.spot(u + 0.04, low + (rise * s) / steps, out - 0.06), w.spot(u - 0.04, low + (rise * s) / steps, out - 0.06)]);
    }
  }
  const foot = z0 - 1;
  for (const u of [a + 0.08, a + 0.2]) w.quad(u - 0.008, u + 0.008, foot - 16, foot, color, out - 0.03);
  for (let z = foot - 14; z < foot; z += 3.4) w.quad(a + 0.08, a + 0.2, z, z + 0.7, color, out - 0.03);
}

/** Canvas stretched out over a window or a door, striped along its length. */
export function awning(w: Wall, a: number, b: number, top: number, low: number, out: number, one: number, two: number, scallops = true, every = 0.2): void {
  const n = Math.max(2, Math.round((b - a) / (w.round ? every : every * 1.3)));
  const wide = (b - a) / n;
  const light = (c: number, t: number): number => (w.side === 'east' ? shade(c, 0.12 + t) : w.side === 'north' ? shade(c, 0.1 + t) : t === 0 ? lit(c, 0.06) : shade(c, t));
  for (let i = 0; i < n; i++) {
    const [l, r] = [a + i * wide, a + (i + 1) * wide];
    const c = i % 2 === 0 ? one : two;
    sheet(w.g, light(c, 0), [w.spot(l, top, 0.004), w.spot(r, top, 0.004), w.spot(r, low, out), w.spot(l, low, out)]);
    if (scallops) sheet(w.g, light(c, 0.12), [w.spot(l, low, out), w.spot(r, low, out), w.spot(r, low - 2.6, out), w.spot((l + r) / 2, low - 4.4, out), w.spot(l, low - 2.6, out)]);
    else sheet(w.g, light(c, 0.12), [w.spot(l, low, out), w.spot(r, low, out), w.spot(r, low - 2.4, out), w.spot(l, low - 2.4, out)]);
  }
  for (const u of [a, b]) sheet(w.g, shade(one, 0.28), [w.spot(u, top, 0.004), w.spot(u, low, out), w.spot(u, low - 2.2, out), w.spot(u, low - 1, 0.004)]);
}

/** A lantern on a bracket beside a door, lit after dark. */
export function wallLamp(w: Wall, u: number, z: number, iron = 0x2f2b36): void {
  w.box(u - 0.015, u + 0.015, z + 3, z + 4.2, 0.11, iron);
  w.box(u - 0.032, u + 0.032, z - 3.2, z + 2.6, 0.125, { color: 0xffe0a0, made: 'glow' }, { from: 0.065 });
  w.box(u - 0.042, u + 0.042, z + 2.6, z + 3.6, 0.135, iron, { from: 0.055 });
}

// ---------- Roofs ----------

/** How a roof is covered. */
export type Cover = Coat;

const slopeTone = (side: SideName, c: number): number => (side === 'south' ? lit(c, 0.12) : side === 'east' ? shade(c, 0.1) : side === 'north' ? shade(c, 0.22) : lit(c, 0.05));

/** One plane of roof from its eave up to its ridge, with the board along its eave. */
export function slope(g: G, side: SideName, pts: readonly Spot[], cover: Cover): void {
  sheet(g, slopeTone(side, cover.color), pts, { made: cover.made });
}

/** A roof with four slopes over a rectangle, meeting in a ridge or, if `lid` is given, stopping that far up at a flat top. */
export function hipRoof(g: G, r: Rect, z: number, rise: number, cover: Cover, eaves = 0.14, trim = 0xe9e2d2): void {
  const e = grown(r, eaves);
  const [w, d] = [e.x1 - e.x0, e.y1 - e.y0];
  const [rx, ry] = w >= d ? [(w - d) / 2, 0] : [0, (d - w) / 2];
  const [cx, cy] = [(e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2];
  const top = z + rise;
  mass(g, e, z - 2, z, { color: trim, made: 'paint' }, shade(cover.color, 0.2));
  const ridge = { nw: [cx - rx, cy - ry, top], ne: [cx + rx, cy - ry, top], se: [cx + rx, cy + ry, top], sw: [cx - rx, cy + ry, top] } as const;
  slope(g, 'north', [[e.x0, e.y0, z], [e.x1, e.y0, z], ridge.ne, ridge.nw], cover);
  slope(g, 'west', [[e.x0, e.y0, z], [e.x0, e.y1, z], ridge.sw, ridge.nw], cover);
  slope(g, 'east', [[e.x1, e.y0, z], [e.x1, e.y1, z], ridge.se, ridge.ne], cover);
  slope(g, 'south', [[e.x0, e.y1, z], [e.x1, e.y1, z], ridge.se, ridge.sw], cover);
  if (rx > 0.05) mass(g, { x0: cx - rx, x1: cx + rx, y0: cy - 0.035, y1: cy + 0.035 }, top - 1, top + 1.2, { color: shade(cover.color, 0.16), made: 'paint' });
  if (ry > 0.05) mass(g, { x0: cx - 0.035, x1: cx + 0.035, y0: cy - ry, y1: cy + ry }, top - 1, top + 1.2, { color: shade(cover.color, 0.16), made: 'paint' });
}

/** A roof with two slopes, its ridge running `along` x or y, and the gable walls under its ends. */
export function gableRoof(g: G, r: Rect, z: number, rise: number, along: 'x' | 'y', cover: Cover, wall: Coat, eaves = 0.13, trim = 0xf1ead9): void {
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const half = along === 'x' ? cy - r.y0 : cx - r.x0;
  const dip = (eaves * rise) / half;
  const [low, top] = [z - dip, z + rise];
  const e = grown(r, eaves);
  const raise = 1.6;
  if (along === 'x') {
    slope(g, 'north', [[e.x0, e.y0, low], [e.x1, e.y0, low], [e.x1, cy, top], [e.x0, cy, top]], cover);
    for (const [side, x, o] of [['west', r.x0, -1], ['east', r.x1, 1]] as const) {
      if (side === 'west' && !inRound(g)) continue;
      const w = new Wall(g, r, side, wall);
      w.poly([[r.y0, z], [r.y1, z], [cy, top]], wall.color, 0, { made: wall.made });
      rake(g, side, [x + o * eaves, e.y0, low], [x + o * eaves, cy, top], [x + o * eaves, e.y1, low], trim, raise);
    }
    slope(g, 'south', [[e.x0, e.y1, low], [e.x1, e.y1, low], [e.x1, cy, top], [e.x0, cy, top]], cover);
    mass(g, { x0: e.x0, x1: e.x1, y0: cy - 0.04, y1: cy + 0.04 }, top - 1.4, top + 1, { color: shade(cover.color, 0.2), made: 'paint' });
    gutter(g, e, low, 'south', trim);
    if (inRound(g)) gutter(g, e, low, 'north', trim);
  } else {
    slope(g, 'west', [[e.x0, e.y0, low], [e.x0, e.y1, low], [cx, e.y1, top], [cx, e.y0, top]], cover);
    for (const [side, y, o] of [['north', r.y0, -1], ['south', r.y1, 1]] as const) {
      if (side === 'north' && !inRound(g)) continue;
      const w = new Wall(g, r, side, wall);
      w.poly([[r.x0, z], [r.x1, z], [cx, top]], wall.color, 0, { made: wall.made });
      rake(g, side, [e.x0, y + o * eaves, low], [cx, y + o * eaves, top], [e.x1, y + o * eaves, low], trim, raise);
    }
    slope(g, 'east', [[e.x1, e.y0, low], [e.x1, e.y1, low], [cx, e.y1, top], [cx, e.y0, top]], cover);
    mass(g, { x0: cx - 0.04, x1: cx + 0.04, y0: e.y0, y1: e.y1 }, top - 1.4, top + 1, { color: shade(cover.color, 0.2), made: 'paint' });
    gutter(g, e, low, 'east', trim);
    if (inRound(g)) gutter(g, e, low, 'west', trim);
  }
}

// The boards up the slanting edges of a gable.
function rake(g: G, side: SideName, a: Spot, top: Spot, b: Spot, trim: number, raise: number): void {
  for (const [p, q] of [[a, top], [top, b]] as const) sheet(g, tone(side, trim), [[p[0], p[1], p[2] - 2.6], [q[0], q[1], q[2] - 2.6], [q[0], q[1], q[2] + raise - 1], [p[0], p[1], p[2] + raise - 1]]);
}

function gutter(g: G, e: Rect, z: number, side: SideName, trim: number): void {
  new Wall(g, e, side, { color: trim, made: 'paint' }).box(side === 'south' || side === 'north' ? e.x0 : e.y0, side === 'south' || side === 'north' ? e.x1 : e.y1, z - 2, z + 0.4, 0.03, shade(trim, 0.08));
}

/** A steep roof with windows in it and a flat top: returns the rectangle and height of that top. */
export function mansard(g: G, r: Rect, z: number, rise: number, cover: Cover, inset = 0.34): { readonly top: Rect; readonly z: number } {
  const t = grown(r, -inset);
  const up = z + rise;
  slope(g, 'north', [[r.x0, r.y0, z], [r.x1, r.y0, z], [t.x1, t.y0, up], [t.x0, t.y0, up]], cover);
  slope(g, 'west', [[r.x0, r.y0, z], [r.x0, r.y1, z], [t.x0, t.y1, up], [t.x0, t.y0, up]], cover);
  slope(g, 'east', [[r.x1, r.y0, z], [r.x1, r.y1, z], [t.x1, t.y1, up], [t.x1, t.y0, up]], cover);
  slope(g, 'south', [[r.x0, r.y1, z], [r.x1, r.y1, z], [t.x1, t.y1, up], [t.x0, t.y1, up]], cover);
  mass(g, grown(t, 0.03), up - 0.6, up + 1.8, { color: shade(cover.color, 0.24), made: 'paint' }, lit(cover.color, 0.12));
  return { top: t, z: up + 1.8 };
}

/** A window standing up out of a sloping roof, under a little roof of its own; `back` is how far it runs back, in tiles. */
export function dormer(w: Wall, u: number, z: number, out: number, back: number, look: WindowLook, cover: Cover, seed: number, wide = 0.3, high = 17): void {
  const [a, b] = [u - wide / 2 - 0.07, u + wide / 2 + 0.07];
  const front = w.spot(a, z, out);
  const behind = w.spot(b, z, out - back);
  const r: Rect = { x0: Math.min(front[0], behind[0]), x1: Math.max(front[0], behind[0]), y0: Math.min(front[1], behind[1]), y1: Math.max(front[1], behind[1]) };
  const cheek: Coat = { color: look.trim, made: 'paint' };
  mass(w.g, r, z, z + high, cheek, undefined, ['top', 'under', OPPOSITE[w.side]]);
  const f = new Wall(w.g, r, w.side, cheek);
  windowAt(f, u, wide, z + 3.5, z + high - 1.5, { ...look, head: 'none', cloth: 'none' }, seed, z - 4);
  const flat = w.side === 'south' || w.side === 'north';
  gableRoof(w.g, r, z + high, 6.5, flat ? 'y' : 'x', cover, cheek, 0.05, look.trim);
}

/** A flat roof behind a parapet: its wall all round with a coping, and the roof's own floor. */
export function parapet(g: G, r: Rect, z: number, high: number, coat: Coat, coping: number, floor: number): void {
  const t = 0.09;
  sheet(g, floor, [[r.x0, r.y0, z + 0.4], [r.x1, r.y0, z + 0.4], [r.x1, r.y1, z + 0.4], [r.x0, r.y1, z + 0.4]], { made: 'paint' });
  const runs: readonly (readonly [Rect, readonly BoxSide[]])[] = [
    [{ x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y0 + t }, ['top', 'under']],
    [{ x0: r.x0, x1: r.x0 + t, y0: r.y0 + t, y1: r.y1 - t }, ['top', 'under', 'north', 'south']],
    [{ x0: r.x1 - t, x1: r.x1, y0: r.y0 + t, y1: r.y1 - t }, ['top', 'under', 'north', 'south']],
    [{ x0: r.x0, x1: r.x1, y0: r.y1 - t, y1: r.y1 }, ['top', 'under']],
  ];
  for (const [run, hidden] of runs) {
    mass(g, run, z, z + high, coat, undefined, hidden);
    mass(g, grown(run, 0.028), z + high, z + high + 2, { color: coping, made: 'paint' }, lit(coping, 0.2));
  }
}

/** A chimney stack with its pots. */
export function chimney(g: G, x: number, y: number, z0: number, z1: number, coat: Coat, pots = 2, wide = 0.2): void {
  const r: Rect = { x0: x - wide / 2, x1: x + wide / 2, y0: y - 0.11, y1: y + 0.11 };
  mass(g, r, z0, z1, coat);
  mass(g, grown(r, 0.03), z1 - 2.6, z1, { color: shade(coat.color, 0.1), made: 'paint' });
  for (let i = 0; i < pots; i++) {
    const px = x + (pots === 1 ? 0 : (i / (pots - 1) - 0.5) * wide * 0.6);
    mass(g, { x0: px - 0.03, x1: px + 0.03, y0: y - 0.03, y1: y + 0.03 }, z1, z1 + 5, { color: 0xb8694a, made: 'paint' }, 0x3a2a2c);
  }
}

// ---------- What stands on roofs ----------

/** An air conditioner with its fan. */
export function airUnit(g: G, x: number, y: number, z: number, size = 0.42): void {
  mass(g, { x0: x, x1: x + size, y0: y, y1: y + size * 0.8 }, z, z + 10, { color: 0xb9bec4, made: 'metal' }, 0xd2d7db);
  const [cx, cy, r] = [x + size / 2, y + size * 0.4, size * 0.3];
  const ring = (k: number, color: number, up: number): void => {
    sheet(g, color, Array.from({ length: 10 }, (_, i): Spot => [cx + Math.cos((i / 10) * Math.PI * 2) * r * k, cy + Math.sin((i / 10) * Math.PI * 2) * r * k, z + 10 + up]));
  };
  ring(1, 0x596068, 0.3);
  ring(0.3, 0x9aa1a8, 0.5);
  if (!inRound(g)) return;
  const front = new Wall(g, { x0: x, x1: x + size, y0: y, y1: y + size * 0.8 }, 'south', { color: 0xb9bec4, made: 'paint' });
  for (let k = 2; k < 9; k += 1.6) front.quad(x + 0.04, x + size - 0.04, z + k, z + k + 0.6, 0x7d858d);
}

/** A timber water tank on legs under a pointed lid. */
export function waterTank(g: G, x: number, y: number, z: number, color = 0x9a6540): void {
  const r = 0.27;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) mass(g, { x0: x + dx * r * 0.66 - 0.022, x1: x + dx * r * 0.66 + 0.022, y0: y + dy * r * 0.66 - 0.022, y1: y + dy * r * 0.66 + 0.022 }, z, z + 10, { color: 0x4b4650, made: 'paint' });
  round(g, x, y, z + 10, 19, r, r * 0.94, color, true);
  round(g, x, y, z + 29, 8, r * 1.08, 0, 0x6a5e62, false);
}

/** A round body standing up: a tank, a turret or a cone. */
export function round(g: G, x: number, y: number, z0: number, high: number, foot: number, head: number, color: number, hoops = false): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.drum(x, y, z0, high, foot, head, color, head > 0.01 ? lit(color, 0.22) : null);
    if (hoops) for (const k of [0.2, 0.55, 0.88]) solid.drum(x, y, z0 + high * k, 1, foot * 1.02, foot * 1.02, 0x4b4650, null);
    return;
  }
  // Seen from above: strips round the half that faces the viewer.
  const n = 8;
  for (let i = 0; i < n; i++) {
    const [p, q] = [-Math.PI / 4 + (i / n) * Math.PI, -Math.PI / 4 + ((i + 1) / n) * Math.PI];
    const k = (i + 0.5) / n;
    const c = k < 0.5 ? shade(color, 0.34 * (1 - k * 2) + 0.04) : lit(color, 0.12 * (k - 0.5) * 2);
    fan(g, c, [P(x + Math.cos(p) * foot, y + Math.sin(p) * foot, z0), P(x + Math.cos(q) * foot, y + Math.sin(q) * foot, z0), P(x + Math.cos(q) * head, y + Math.sin(q) * head, z0 + high), P(x + Math.cos(p) * head, y + Math.sin(p) * head, z0 + high)]);
  }
  if (head > 0.01) fan(g, lit(color, 0.22), Array.from({ length: 14 }, (_, i) => P(x + Math.cos((i / 14) * Math.PI * 2) * head, y + Math.sin((i / 14) * Math.PI * 2) * head, z0 + high)));
}

/** Panels leaning to the south sun. */
export function solarPanels(g: G, x0: number, y0: number, z: number, n: number, rows = 1): void {
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const [a, b, n0, s0] = [x0 + i * 0.42, x0 + i * 0.42 + 0.38, y0 + j * 0.6, y0 + j * 0.6 + 0.4];
    sheet(g, 0x31486a, [[a, s0, z + 2], [b, s0, z + 2], [b, n0, z + 12], [a, n0, z + 12]], FINISH.glass);
    sheet(g, 0x5a6672, [[a, n0, z], [b, n0, z], [b, n0, z + 12], [a, n0, z + 12]]);
    for (const k of [0.33, 0.66]) sheet(g, 0x8fa6bc, [[a + 0.38 * k - 0.006, s0, z + 2.2], [a + 0.38 * k + 0.006, s0, z + 2.2], [a + 0.38 * k + 0.006, n0, z + 12.2], [a + 0.38 * k - 0.006, n0, z + 12.2]]);
  }
}

/** A vent pipe with a cowl. */
export function vent(g: G, x: number, y: number, z: number, high = 10): void {
  mass(g, { x0: x - 0.035, x1: x + 0.035, y0: y - 0.035, y1: y + 0.035 }, z, z + high, { color: 0x8f949c, made: 'metal' });
  mass(g, { x0: x - 0.06, x1: x + 0.06, y0: y - 0.06, y1: y + 0.06 }, z + high, z + high + 2.6, { color: 0x6f747c, made: 'paint' });
}

/** A skylight: a low glass ridge. */
export function skylight(g: G, r: Rect, z: number): void {
  mass(g, r, z, z + 2, { color: 0xd5d8d8, made: 'paint' });
  const cy = (r.y0 + r.y1) / 2;
  sheet(g, 0x7fb0ba, [[r.x0, r.y0, z + 2], [r.x1, r.y0, z + 2], [r.x1, cy, z + 8], [r.x0, cy, z + 8]], FINISH.glass);
  sheet(g, 0x7fb0ba, [[r.x1, r.y0, z + 2], [r.x1, r.y1, z + 2], [r.x1, cy, z + 8]], FINISH.glass);
  sheet(g, 0xa6cdd2, [[r.x0, r.y1, z + 2], [r.x1, r.y1, z + 2], [r.x1, cy, z + 8], [r.x0, cy, z + 8]], FINISH.glass);
}

/** A bed of shrubs in a planter. */
export function planter(g: G, r: Rect, z: number, seed: number, box = 0xb79a78): void {
  mass(g, r, z, z + 5, { color: box, made: 'paint' }, 0x5a4636);
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const n = Math.max(2, Math.round(Math.max(w, d) / (inRound(g) ? 0.16 : 0.26)));
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const [x, y] = w >= d ? [r.x0 + w * k, (r.y0 + r.y1) / 2] : [(r.x0 + r.x1) / 2, r.y0 + d * k];
    const roll = dice(seed, i, 31);
    tuft(g, [x, y, z + 7 + roll * 3], 0.1 + roll * 0.035, mix(0x4f7d4f, 0x8aad62, roll));
    if (roll > 0.66) tuft(g, [x + 0.04, y + 0.05, z + 10 + roll * 2], 0.035, FLOWERS[i % FLOWERS.length] ?? 0xf2708a);
  }
}

/** Posts and slats over a roof terrace, with something to sit on under them. */
export function pergola(g: G, r: Rect, z: number, color: number): void {
  const post = (x: number, y: number): void => { mass(g, { x0: x - 0.03, x1: x + 0.03, y0: y - 0.03, y1: y + 0.03 }, z, z + 26, { color, made: 'paint' }); };
  post(r.x0, r.y0);
  post(r.x1, r.y0);
  mass(g, { x0: r.x0 + 0.2, x1: r.x1 - 0.2, y0: r.y0 + 0.16, y1: r.y0 + 0.42 }, z, z + 6, { color: 0xc8a878, made: 'paint' }, 0xefe2c8);
  post(r.x0, r.y1);
  post(r.x1, r.y1);
  for (const y of [r.y0, r.y1]) mass(g, { x0: r.x0 - 0.1, x1: r.x1 + 0.1, y0: y - 0.025, y1: y + 0.025 }, z + 26, z + 28.4, { color, made: 'paint' });
  const n = Math.max(3, Math.round((r.x1 - r.x0) / (inRound(g) ? 0.16 : 0.3)));
  for (let i = 0; i <= n; i++) {
    const x = r.x0 + ((r.x1 - r.x0) * i) / n;
    mass(g, { x0: x - 0.018, x1: x + 0.018, y0: r.y0 - 0.1, y1: r.y1 + 0.1 }, z + 28.4, z + 30.2, { color: lit(color, 0.08), made: 'paint' });
  }
}

/** A parasol, a table and two stools on a terrace. */
export function parasol(g: G, x: number, y: number, z: number, color: number): void {
  mass(g, { x0: x - 0.16, x1: x + 0.16, y0: y - 0.16, y1: y + 0.16 }, z + 7, z + 8.2, { color: 0xe8dcc4, made: 'paint' });
  mass(g, { x0: x - 0.012, x1: x + 0.012, y0: y - 0.012, y1: y + 0.012 }, z, z + 27, { color: 0xd9cdb4, made: 'paint' });
  for (const s of [-1, 1]) mass(g, { x0: x + s * 0.3 - 0.06, x1: x + s * 0.3 + 0.06, y0: y - 0.06, y1: y + 0.06 }, z, z + 5, { color: 0x9a6a48, made: 'paint' });
  const rim = (i: number): Spot => [x + Math.cos((i / 8) * Math.PI * 2) * 0.46, y + Math.sin((i / 8) * Math.PI * 2) * 0.46, z + 22];
  for (const i of [4, 5, 3, 6, 2, 7, 1, 0]) sheet(g, i % 2 === 0 ? shade(color, i > 5 || i < 2 ? 0.14 : 0) : lit(0xf7efdc, 0.04), [rim(i), rim(i + 1), [x, y, z + 29]]);
}

/** A mast with bars across it. */
export function aerial(g: G, x: number, y: number, z: number, high: number): void {
  const thin = 0.012;
  mass(g, { x0: x - thin, x1: x + thin, y0: y - thin, y1: y + thin }, z, z + high, { color: 0x8a9098, made: 'metal' });
  for (const [k, half] of [[0.96, 0.1], [0.84, 0.14], [0.72, 0.18]] as const) mass(g, { x0: x - half, x1: x + half, y0: y - 0.008, y1: y + 0.008 }, z + high * k, z + high * k + 0.8, { color: 0x9aa1a8, made: 'metal' });
}

/** A hut over the stairs to the roof, with its door to the south. */
export function stairHut(g: G, r: Rect, z: number, coat: Coat, roof: number): void {
  mass(g, r, z, z + 22, coat);
  mass(g, grown(r, 0.05), z + 22, z + 24, { color: roof, made: 'paint' });
  const w = new Wall(g, r, 'south', coat);
  w.quad(w.mid - 0.13, w.mid + 0.13, z, z + 17, 0x5a4a44, 0.01);
  w.quad(w.mid - 0.1, w.mid + 0.1, z, z + 15.5, 0x7a5a48, 0.014);
}
