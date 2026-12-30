// Turns recorded shapes into triangles for the graphics card: what was painted later wins over what it was painted on,
// faint paint is mixed into the surface under it, and the sides the city view never shows are finished like those it does.
import { lit, mix, shade } from '../game/palette.js';
import type { Finish, Material } from '../game/solid.js';
import { MATERIALS, alongWay, packColor, packHouse, packMaterial, packTraits, packWall, packWay, type Layer, type MeshWriter } from './mesh.js';
import { addSprig } from './plants.js';
import { normalOf, type Block, type Patch, type Rod, type Shape, type Sticker } from './solidPen.js';
import type { V3 } from './types.js';
import { sheetUnder } from './wallShader.js';

/** Where a drawing is set down in the world, in tiles, and how far it is turned about its own origin, in radians. */
export interface Placing {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn?: number;
  /**
   * The traits of a surface in a colour (see `packTraits`). Left out, it is taken for a building: lit windows stay lit
   * after dark and window glass mirrors the sky.
   */
  readonly traits?: (color: number) => number;
}

// How far each coat of paint is drawn toward the eye over the one under it, in tiles, and the most that may add up to.
const COAT = 0.003;
const MOST_LIFT = 0.08;
const STICKER_COAT = 0.0014;
const MOST_STICKER_LIFT = 0.3;
// Two surfaces count as one when they look the same way and lie this close.
const SAME_WAY = 0.994;
const SAME_PLANE = 0.035;
// Neighbours that share less than this much of the smaller one's length lie beside each other.
const LAP = 0.1;
// Shapes smaller than this, in tiles, are left out from far off.
const FINE = 0.12;
// How many surfaces are laid before the caller gets a turn.
const AT_ONCE = 600;
// How far walls reach below the ground, so that a kerb or a slope never shows a gap under them.
const ROOTS = 0.12;

const plain = packTraits(0);
const glowing = packTraits(1);
const halo = packTraits(1, 1);
const glassy = packTraits(0, 0, 0, 0.55);

const metal = packTraits(0, 0, 0, 0.22);
// How much of the sky a window with a room behind it mirrors.
const PANE_SHINE = 0.5;

function traitsFor({ made, lit: on = false, glimpse }: Finish, way = 0): number {
  if (made === 'paint') return plain;
  if (made === 'glow') return glowing;
  if (made === 'glass') return glassy;
  if (made === 'metal') return metal;
  if (made === 'room' || made === 'shop') return packMaterial(made, on === 'some' ? 0.5 : on ? 1 : 0, PANE_SHINE, glimpse ?? (made === 'shop' ? 'goods' : 'home'));
  return packMaterial(made, 0, made === 'curtain' ? PANE_SHINE : 0, way);
}

// What shows through faint paint laid over it.
const isCovering = (made: Material | undefined): made is Material => made !== undefined && made in MATERIALS && made !== 'room' && made !== 'shop' && made !== 'curtain';

// Window glass is the bluish paint on a wall, as long as the piece is no bigger than a pane.
const PANE = { most: 1.3 } as const;
const isGlass = (c: number): boolean => (c & 255) > ((c >> 16) & 255) + 10 && ((c >> 8) & 255) > ((c >> 16) & 255) && (c & 255) - ((c >> 16) & 255) < 90;

// The first coat under everything painted on a spot.
const baseOf = (me: Laid): Laid => (me.over === null ? me : baseOf(me.over));

const isLight = (c: number): boolean => ((c >> 16) & 255) > 244 && ((c >> 8) & 255) > 165 && ((c >> 16) & 255) - (c & 255) > 80;

/** A flat shape with its place over the ones it was painted on. */
export interface Laid {
  readonly patch: Patch;
  readonly order: number;
  readonly n: V3;
  readonly d: number;
  readonly lo: V3;
  readonly hi: V3;
  lift: number;
  color: number;
  alpha: number;
  /** The wall whose material shows through it, where it is faint paint. */
  on: Laid | null;
  /** What it was painted on. */
  over: Laid | null;
}

const least = (pts: readonly V3[], k: 0 | 1 | 2): number => pts.reduce((m, p) => Math.min(m, p[k]), Infinity);
const most = (pts: readonly V3[], k: 0 | 1 | 2): number => pts.reduce((m, p) => Math.max(m, p[k]), -Infinity);

// Whether one outline lies over the other; plates set edge to edge, which only touch or lap by a sliver, do not.
function overlaps(a: Laid, b: Laid): boolean {
  for (const k of [0, 1, 2] as const) {
    const least = Math.min(a.hi[k] - a.lo[k], b.hi[k] - b.lo[k]);
    const slack = least < 0.03 ? -0.02 : Math.max(0.002, least * LAP);
    if (a.lo[k] > b.hi[k] - slack || a.hi[k] < b.lo[k] + slack) return false;
  }
  return true;
}

// Whether outline `a` lies wholly inside outline `b`, both seen along the axis they look along most.
function inside(a: Laid, b: Laid): boolean {
  const [nx, ny, nz] = b.n.map(Math.abs) as [number, number, number];
  const [u, v] = nz >= nx && nz >= ny ? ([0, 1] as const) : nx >= ny ? ([1, 2] as const) : ([0, 2] as const);
  const { pts } = a.patch;
  const [mu, mv] = [pts.reduce((s, p) => s + p[u], 0) / pts.length, pts.reduce((s, p) => s + p[v], 0) / pts.length];
  const ring = b.patch.pts;
  return pts.every((p) => {
    const [x, y] = [p[u] + (mu - p[u]) * 0.02, p[v] + (mv - p[v]) * 0.02];
    let within = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [c, d] = [ring[i], ring[j]];
      if (c === undefined || d === undefined) continue;
      if (c[v] > y !== d[v] > y && x < ((d[u] - c[u]) * (y - c[v])) / (d[v] - c[v]) + c[u]) within = !within;
    }
    return within;
  });
}

// Surfaces are kept by place, so that each is only compared with those it can touch: the ones square to an axis on shelves
// this far apart and by the squares of a tile they cover there, the slanting ones by the tiles they lie over.
const SHELF = 0.07;
const SLANTING = 0;

// The squares a surface covers, looked at along one axis, on a shelf of its own.
function squares({ lo, hi }: Laid, axis: 0 | 1 | 2, shelf: number): number[] {
  const [u, v] = axis === 0 ? ([1, 2] as const) : axis === 1 ? ([0, 2] as const) : ([0, 1] as const);
  const keys: number[] = [];
  for (let j = Math.floor(lo[v]); j <= Math.floor(hi[v]); j++) for (let i = Math.floor(lo[u]); i <= Math.floor(hi[u]); i++) keys.push((shelf * 1024 + j + 512) * 1024 + i + 512);
  return keys;
}

/** Gives every flat shape its place over the ones it was painted on, and its colour once faint paint is mixed in. */
export function* layPaint(patches: readonly Patch[]): Generator<undefined, Laid[]> {
  const laid: Laid[] = [];
  const shelves = new Map<number, Laid[]>();
  for (const patch of patches) {
    const n = normalOf(patch.pts);
    const [first] = patch.pts;
    if (first === undefined || (n[0] === 0 && n[1] === 0 && n[2] === 0)) continue;
    const axis = ([0, 1, 2] as const).find((k) => Math.abs(n[k]) > 0.9999);
    const shelf = axis === undefined ? SLANTING : Math.round(first[axis] / SHELF) + (axis + 1) * 1e6;
    const me: Laid = {
      patch,
      order: laid.length,
      n,
      d: n[0] * first[0] + n[1] * first[1] + n[2] * first[2],
      lo: [least(patch.pts, 0), least(patch.pts, 1), least(patch.pts, 2)],
      hi: [most(patch.pts, 0), most(patch.pts, 1), most(patch.pts, 2)],
      lift: 0,
      color: patch.color,
      alpha: patch.alpha,
      on: null,
      over: null,
    };
    let top: Laid | null = null;
    const tiles = squares(me, 2, SLANTING);
    const own = axis === undefined ? tiles : squares(me, axis, shelf);
    for (const key of axis === undefined ? tiles : [...tiles, ...squares(me, axis, shelf - 1), ...own, ...squares(me, axis, shelf + 1)]) {
      for (const under of shelves.get(key) ?? []) {
        if (!overlaps(me, under)) continue;
        if (Math.abs(n[0] * under.n[0] + n[1] * under.n[1] + n[2] * under.n[2]) < SAME_WAY) continue;
        const gap = patch.pts.reduce((m, p) => Math.max(m, Math.abs(under.n[0] * p[0] + under.n[1] * p[1] + under.n[2] * p[2] - under.d)), 0);
        if (gap > SAME_PLANE) continue;
        me.lift = Math.min(MOST_LIFT, Math.max(me.lift, under.lift + COAT + gap));
        if (top === null || under.order > top.order) top = under;
      }
    }
    me.over = top;
    if (me.alpha < 0.97 && top !== null && top.alpha >= 0.97 && inside(me, top)) {
      me.color = mix(top.color, me.color, me.alpha);
      me.alpha = 1;
      me.on = top.on ?? top;
    }
    for (const key of own) {
      const mates = shelves.get(key);
      if (mates === undefined) shelves.set(key, [me]);
      else mates.push(me);
    }
    laid.push(me);
    if (laid.length % AT_ONCE === 0) yield;
  }
  return laid;
}

// Cuts an outline that may bend inwards into triangles, as triples of point numbers.
function cutUp(pts: readonly V3[], n: V3): number[] {
  const [ax, ay, az] = n.map(Math.abs) as [number, number, number];
  const [u, v] = az >= ax && az >= ay ? ([0, 1] as const) : ax >= ay ? ([1, 2] as const) : ([0, 2] as const);
  const flat = pts.map((p) => [p[u], p[v]] as const);
  const area = flat.reduce((s, p, i) => {
    const q = flat[(i + 1) % flat.length] ?? p;
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const turn = area >= 0 ? 1 : -1;
  const left = flat.map((_, i) => i);
  const out: number[] = [];
  const side = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]): number => turn * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let tries = 0; left.length > 3 && tries < left.length; tries++) {
    const i = tries;
    const [pi, ci, ni] = [left[(i + left.length - 1) % left.length] ?? 0, left[i] ?? 0, left[(i + 1) % left.length] ?? 0];
    const [p, c, q] = [flat[pi], flat[ci], flat[ni]];
    if (p === undefined || c === undefined || q === undefined) break;
    if (side(p, c, q) < -1e-12) continue;
    const blocked = left.some((k) => {
      const r = flat[k];
      return k !== pi && k !== ci && k !== ni && r !== undefined && side(p, c, r) > 1e-12 && side(c, q, r) > 1e-12 && side(q, p, r) > 1e-12;
    });
    if (blocked) continue;
    out.push(pi, ci, ni);
    left.splice(i, 1);
    tries = -1;
  }
  for (let i = 1; i < left.length - 1; i++) out.push(left[0] ?? 0, left[i] ?? 0, left[i + 1] ?? 0);
  return out;
}

/** Adds recorded shapes to a mesh, set down where `placing` says. */
export function buildSolid(out: MeshWriter, shapes: readonly Shape[], placing: Placing): void {
  const steps = solidSteps(out, shapes, placing);
  while (steps.next().done !== true);
}

/** The same a little at a time, for big buildings: each `next()` does some of it. */
export function* solidSteps(out: MeshWriter, shapes: readonly Shape[], { x, y, z, turn = 0, traits }: Placing): Generator<undefined, void> {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const put = (p: V3): V3 => [x + p[0] * c - p[1] * s, y + p[0] * s + p[1] * c, z + p[2]];
  const laid = yield* layPaint(shapes.filter((shape): shape is Patch => shape.kind === 'patch'));
  yield;
  const house = houseOf(put([0, 0, 0]), laid);
  for (const [i, me] of laid.entries()) {
    addPatch(out, me, put, traits, house);
    if (i % (AT_ONCE * 3) === AT_ONCE * 3 - 1) yield;
  }
  if (traits === undefined) addDrips(out, laid, put);
  yield;
  const coats = new Map<string, number>();
  for (const shape of shapes) {
    if (shape.kind === 'rod') addRod(out, shape, put, traits);
    if (shape.kind !== 'sticker') continue;
    if (shape.grows !== undefined && traits === undefined) {
      addSprig(out, { at: put(shape.at), radius: Math.hypot(...(shape.pts[0] ?? [0, 0])), color: shape.color, flower: shape.grows === 'flower' });
      continue;
    }
    const key = shape.at.map((v) => Math.round(v * 20)).join();
    const coat = (coats.get(key) ?? 0) + 1;
    coats.set(key, coat);
    addSticker(out, shape, put(shape.at), Math.min(MOST_STICKER_LIFT, 0.004 + coat * STICKER_COAT), traits);
  }
}

// A number of its own for whatever is being built, by where it stands, so that no two show the same stretch of a material.
const HOUSES = 97;
const houseOf = ([x, y]: V3, [first]: readonly Laid[]): number => Math.abs(Math.round((x + (first?.lo[0] ?? 0)) * 37 + (y + (first?.lo[1] ?? 0)) * 101)) % HOUSES;

// Rain leaves runs of dirt under a window's sill: how far down the wall at most, how much past the window, and the dirt.
const DRIPS = { long: 0.62, least: 0.12, past: 0.03, under: 0.02, color: 0x39322b, alpha: 0.5 } as const;
// Windows this near below one another share a sill, so only the lowest drips.
const SAME_WINDOW = 0.12;

const along = ({ n }: Laid): 0 | 1 => (Math.abs(n[0]) > Math.abs(n[1]) ? 1 : 0);

function addDrips(out: MeshWriter, laid: readonly Laid[], put: (p: V3) => V3): void {
  const upright = laid.filter(({ n }) => Math.abs(n[2]) < 0.05);
  const windows = upright.filter(({ patch }) => patch.finish?.made === 'room');
  if (windows.length === 0) return;
  const walls = upright.filter(({ patch, alpha }) => alpha >= 0.97 && patch.body && isCovering(patch.finish?.made));
  const traits = packMaterial('drips');
  const paint = packColor(DRIPS.color, DRIPS.alpha);
  for (const w of windows) {
    const [u, v] = [along(w), along(w) === 0 ? 1 : 0] as const;
    const faces = (other: Laid): boolean => along(other) === u && Math.abs(other.lo[v] - w.lo[v]) < SAME_WINDOW && other.n[v] * w.n[v] > 0;
    const middle = (w.lo[u] + w.hi[u]) / 2;
    if (windows.some((o) => o !== w && faces(o) && o.lo[u] < middle && o.hi[u] > middle && o.hi[2] < w.lo[2] + 0.01 && o.hi[2] > w.lo[2] - SAME_WINDOW)) continue;
    const head = w.lo[2] - DRIPS.under;
    const wall = walls.find((o) => faces(o) && o.lo[u] < w.lo[u] && o.hi[u] > w.hi[u] && o.lo[2] < head - DRIPS.least && o.hi[2] > head);
    if (wall === undefined) continue;
    const [from, to, foot] = [w.lo[u] - DRIPS.past, w.hi[u] + DRIPS.past, Math.max(wall.lo[2], head - DRIPS.long)];
    const first = out.size;
    for (const [across, down] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const place = from + (to - from) * across;
      const face = wall.patch.pts[0]?.[v] ?? wall.lo[v];
      const [x, y, z] = put(u === 0 ? [place, face, head + (foot - head) * down] : [face, place, head + (foot - head) * down]);
      out.vertex(x, y, z, across, down, wall.lift + COAT / 2, paint, traits);
    }
    out.triangle(first, first + 1, first + 2, 'clear');
    out.triangle(first, first + 2, first + 3, 'clear');
  }
}

// Which way a wall faces, and how far its courses are moved along: none at all for a flat one, so that whatever is painted
// over a wall lines up with it, while the sides of something round each take over where the one before left off.
function wayOf({ patch: { pts, round }, n }: Pick<Laid, 'patch' | 'n'>, made: Material | undefined, put: (p: V3) => V3): { readonly way: number; readonly moved: number } {
  const [from, to] = [put([0, 0, 0]), put(n)];
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  const [a, b] = pts;
  if (round === undefined || made === undefined || a === undefined || b === undefined) return { way: packWall(x, y), moved: 0 };
  const way = packWay(x, y);
  const [ax, ay] = alongWay(way);
  const foot = put([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]]);
  // The courses round it come out in whole pieces, so that they meet where they began.
  const { tiles: [wide = 1], laid: [pieces = 0] } = sheetUnder(made);
  const piece = pieces > 0 ? wide / pieces : 0;
  const girth = piece > 0 ? Math.max(1, Math.round(round.girth / piece)) * piece : round.girth;
  return { way, moved: round.share * girth - (foot[0] * ax + foot[1] * ay) };
}

function addPatch(out: MeshWriter, me: Laid, put: (p: V3) => V3, traitsOf: Placing['traits'], house: number): void {
  const { patch, n, lo, hi, lift, color, alpha, on } = me;
  const upright = Math.abs(n[2]) < 0.5;
  // What lies on the ground itself has to win over it.
  const low = !upright && hi[2] < 0.03 ? 0.008 : 0;
  const lamp = !patch.body && upright && isLight(color) && hi[0] - lo[0] < 2.5 && hi[1] - lo[1] < 2.5;
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const { finish } = patch;
  // On something bluish itself, blue paint says nothing about glass.
  const base = baseOf(me);
  const telling = patch.stuff === undefined || (base !== me && !isGlass(base.patch.color));
  const pane = !patch.body && upright && size > 0.1 && size < PANE.most && isGlass(color) && telling;
  const under = on?.patch.finish?.made ?? on?.patch.stuff;
  const stuff = isCovering(under) ? under : alpha < 0.97 ? undefined : patch.stuff;
  const own = traitsOf?.(color);
  const seen: Finish = finish ?? { made: lamp ? 'glow' : pane ? 'glass' : stuff ?? 'paint' };
  const { way, moved } = wayOf(on ?? { patch, n }, seen.made, put);
  const traits = own ?? traitsFor(seen, way);
  const paint = packColor(color, alpha);
  const { left = 0, floor = 0, cell = 0 } = finish ?? {};
  const inRoom = seen.made === 'room' || seen.made === 'shop';
  const made = own === undefined && isCovering(seen.made);
  const side = Math.abs(n[0]) > Math.abs(n[1]) ? 1 : 0;
  const top = put([0, 0, hi[2]])[2];
  const first = out.size;
  for (const p of patch.pts) {
    const [px, py, pz] = put(patch.body && upright && p[2] < 1e-3 ? [p[0], p[1], p[2] - ROOTS] : p);
    out.vertex(px, py, pz + low, inRoom ? p[side] - left + cell : made ? packHouse(house, moved) : 0, inRoom ? p[2] - floor : made ? top : 0, lift + low, paint, traits);
  }
  const layer: Layer = alpha < 0.97 ? 'clear' : size < FINE ? 'fine' : 'solid';
  if (patch.bent && patch.pts.length > 3) {
    const cut = cutUp(patch.pts, n);
    for (let i = 0; i < cut.length; i += 3) out.triangle(first + (cut[i] ?? 0), first + (cut[i + 1] ?? 0), first + (cut[i + 2] ?? 0), layer);
  } else for (let i = 1; i < patch.pts.length - 1; i++) out.triangle(first, first + i, first + i + 1, layer);
}

function addSticker(out: MeshWriter, { pts, color, alpha, bent, halo: soft, finish }: Sticker, [x, y, z]: V3, toward: number, traitsOf: Placing['traits']): void {
  const first = out.size;
  if (soft) {
    const [mu, mv] = [pts.reduce((sum, p) => sum + p[0], 0) / pts.length, pts.reduce((sum, p) => sum + p[1], 0) / pts.length];
    out.vertex(x, y, z, mu, mv, toward, packColor(color, Math.min(1, alpha * 2.2)), halo);
    for (const [u, v] of pts) out.vertex(x, y, z, u, v, toward, packColor(color, 0), halo);
    pts.forEach((_, i) => {
      out.triangle(first, first + 1 + i, first + 1 + ((i + 1) % pts.length), 'clear');
    });
    return;
  }
  const paint = packColor(color, alpha);
  const traits = traitsOf?.(color) ?? (finish !== undefined ? traitsFor(finish) : isLight(color) && alpha > 0.6 ? glowing : plain);
  for (const [u, v] of pts) out.vertex(x, y, z, u, v, toward, paint, traits);
  const size = Math.max(...pts.map((p) => p[0]), ...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[0]), ...pts.map((p) => p[1]));
  const layer: Layer = alpha < 0.97 ? 'clear' : size < FINE ? 'fine' : 'solid';
  if (bent && pts.length > 3) {
    const cut = cutUp(pts.map(([u, v]): V3 => [u, v, 0]), [0, 0, 1]);
    for (let i = 0; i < cut.length; i += 3) out.triangle(first + (cut[i] ?? 0), first + (cut[i + 1] ?? 0), first + (cut[i + 2] ?? 0), layer);
  } else for (let i = 1; i < pts.length - 1; i++) out.triangle(first, first + i, first + i + 1, layer);
}

// An upright bar is two strips that turn with the viewer, lit on the left like the rest of the city; any other is four-sided.
function addRod(out: MeshWriter, { a, b, width, color, alpha }: Rod, put: (p: V3) => V3, traitsOf: Placing['traits']): void {
  const [p, q] = [put(a), put(b)];
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
  const long = Math.hypot(...d);
  if (long < 1e-4) return;
  const layer: Layer = alpha < 0.97 ? 'clear' : width < 0.016 || long < FINE ? 'fine' : 'solid';
  const traits = traitsOf?.(color) ?? (isLight(color) ? glowing : plain);
  const half = width / 2;
  if (Math.abs(d[2]) > long * 0.96) {
    const [left, right] = [packColor(lit(color, 0.1), alpha), packColor(shade(color, 0.16), alpha)];
    const strip = (from: number, to: number, paint: number): void => {
      const first = out.size;
      for (const [end, side] of [[p, from], [p, to], [q, to], [q, from]] as const) out.vertex(end[0], end[1], end[2], side, 0, 0.002, paint, traits);
      out.triangle(first, first + 1, first + 2, layer);
      out.triangle(first, first + 2, first + 3, layer);
    };
    strip(-half, half * 0.2, left);
    strip(half * 0.2, half, right);
    return;
  }
  const flat = Math.hypot(d[0], d[1]) || 1;
  const across: V3 = [(-d[1] / flat) * half, (d[0] / flat) * half, 0];
  const rise: V3 = [((-d[0] * d[2]) / (flat * long)) * half, ((-d[1] * d[2]) / (flat * long)) * half, (flat / long) * half];
  const edge = (end: readonly number[], i: number): V3 => {
    const [u, v] = [[1, 0], [0, 1], [-1, 0], [0, -1]][i] ?? [1, 0];
    return [0, 1, 2].map((k) => (end[k] ?? 0) + (across[k] ?? 0) * (u ?? 0) + (rise[k] ?? 0) * (v ?? 0)) as unknown as V3;
  };
  const tones = [lit(color, 0.1), lit(color, 0.04), shade(color, 0.2), shade(color, 0.2)].map((paint) => packColor(paint, alpha));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const first = out.size;
    for (const v of [edge(p, i), edge(p, j), edge(q, j), edge(q, i)]) out.vertex(v[0], v[1], v[2], 0, 0, 0.002, tones[i] ?? 0, traits);
    out.triangle(first, first + 1, first + 2, layer);
    out.triangle(first, first + 2, first + 3, layer);
  }
}

// ---------- The far sides ----------

interface Bounds {
  readonly lo: V3;
  readonly hi: V3;
}

const boundsOf = (shape: Shape): Bounds => {
  const pts = shape.kind === 'patch' ? shape.pts : shape.kind === 'rod' ? [shape.a, shape.b] : [shape.at];
  return { lo: [least(pts, 0), least(pts, 1), least(pts, 2)], hi: [most(pts, 0), most(pts, 1), most(pts, 2)] };
};

// The building wall something is fixed to or stands right in front of: the biggest one looking south (axis 1) or east (0).
function hostOf({ lo, hi }: Bounds, mains: readonly Block[], axis: 0 | 1): Block | null {
  const along = axis === 1 ? 0 : 1;
  let best: Block | null = null;
  let size = 0;
  for (const b of mains) {
    const [front, from, to] = axis === 1 ? [b.y1, b.x0, b.x1] : [b.x1, b.y0, b.y1];
    if (lo[axis] < front - 0.45 || hi[axis] < front + 0.02 || hi[axis] > front + 1.1) continue;
    if (lo[along] < from - 0.35 || hi[along] > to + 0.35 || lo[2] > b.z1 || hi[2] > b.z1 + 1 || hi[2] < 0.06) continue;
    const area = (to - from) * (b.z1 - b.z0);
    if (area > size) [best, size] = [b, area];
  }
  return best;
}

function flipped(shape: Shape, axis: 0 | 1, about: number): Shape {
  const turn = (p: V3): V3 => (axis === 1 ? [p[0], about - p[1], p[2]] : [about - p[0], p[1], p[2]]);
  const tone = (color: number): number => (isLight(color) ? color : axis === 1 ? shade(color, 0.15) : lit(color, 0.14));
  if (shape.kind === 'sticker') return { ...shape, at: turn(shape.at), color: tone(shape.color) };
  if (shape.kind === 'rod') return { ...shape, a: turn(shape.a), b: turn(shape.b), color: tone(shape.color) };
  return { ...shape, pts: shape.pts.map(turn), color: tone(shape.color), block: null, side: null };
}

/**
 * The same shapes with the far sides finished: whatever is painted on a south or east wall, or with `standing` also what
 * stands right in front of one, is repeated on the wall opposite, which the city view never shows and so was never drawn.
 */
export function withFarSides(shapes: readonly Shape[], blocks: readonly Block[], standing = true): Shape[] {
  if (!standing) return [...shapes, ...shapes.flatMap((shape) => (shape.kind !== 'patch' || shape.body || shape.block === null ? [] : shape.side === 'south' ? [flipped(shape, 1, shape.block.y0 + shape.block.y1)] : shape.side === 'east' ? [flipped(shape, 0, shape.block.x0 + shape.block.x1)] : []))];
  const mains = blocks.filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) > 0.9 && b.z1 - b.z0 > 0.5);
  const fixed = new Map<Block, readonly [Block | null, Block | null]>();
  for (const b of blocks) {
    if ((b.x1 - b.x0) * (b.y1 - b.y0) > 2.5) continue;
    const bounds: Bounds = { lo: [b.x0, b.y0, b.z0], hi: [b.x1, b.y1, b.z1] };
    const others = mains.filter((m) => m !== b);
    fixed.set(b, [hostOf(bounds, others, 1), hostOf(bounds, others, 0)]);
  }
  const extra: Shape[] = [];
  for (const shape of shapes) {
    const on = shape.kind === 'patch' ? shape.block : null;
    let [south, east] = (on === null ? undefined : fixed.get(on)) ?? [null, null];
    if (on !== null && south === null && east === null && shape.kind === 'patch') {
      if (shape.body) continue;
      if (shape.side === 'south') south = on;
      if (shape.side === 'east') east = on;
    } else if (on === null && !(shape.kind === 'patch' && shape.body && shape.pts.length > 4)) {
      const bounds = boundsOf(shape);
      [south, east] = [hostOf(bounds, mains, 1), hostOf(bounds, mains, 0)];
    }
    const north = south === null ? null : flipped(shape, 1, south.y0 + south.y1);
    if (north !== null) extra.push(north);
    if (east !== null) extra.push(flipped(shape, 0, east.x0 + east.x1));
    if (north !== null && east !== null && on !== null && fixed.has(on)) extra.push(flipped(north, 0, east.x0 + east.x1));
  }
  return [...shapes, ...extra];
}
