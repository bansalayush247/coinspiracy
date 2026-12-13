// Small solids for Gullmoor's scrap: boxes that can lie at any angle, drums, tyres, rods and faceted mounds. All measured
// in tiles, heights too, and shaded by which way each face looks, like the city's buildings.
import type Phaser from 'phaser';
import { ART_SCALE, TALL, TILE_W } from '../game/iso.js';
import { P } from '../game/isoShapes.js';
import { lit, shade } from '../game/palette.js';
import { solidOf } from '../game/solid.js';

export { TALL };

export type G = Phaser.GameObjects.Graphics;

/** A point on the screen, in world pixels. */
export interface Pt {
  readonly x: number;
  readonly y: number;
}

/** A point or direction in tiles: east, south and up. */
export type V3 = readonly [number, number, number];

/** Screen pixels a flat circle one tile in radius reaches to either side. */
export const ROUND = (TILE_W / 2) * Math.SQRT2;

// Towards the viewer, for telling which faces show.
const EYE: V3 = [0.612, 0.612, 0.5];

/** A point in tiles, its height included, on the screen. */
export const at = (x: number, y: number, z = 0): Pt => P(x, y, z * TALL);

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const spot = (p: V3): Pt => at(p[0], p[1], p[2]);

/** `color` as a face looking along `n` takes the light: bright on top, plain to the south, violet shade to the east. */
export function toned(color: number, n: V3): number {
  const k = 0.3 * n[2] + 0.05 * n[1] - 0.38 * n[0];
  return k >= 0 ? lit(color, k) : shade(color, -k);
}

/** Fills a convex outline. */
export function fill(g: G, color: number, pts: readonly Pt[], alpha = 1): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.face(color, pts, alpha);
    return;
  }
  const [a] = pts;
  if (a === undefined) return;
  g.fillStyle(color, alpha);
  for (let i = 1; i < pts.length - 1; i++) {
    const b = pts[i];
    const c = pts[i + 1];
    if (b !== undefined && c !== undefined) g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
}

/** A straight bar between two points in tiles, `width` art pixels thick. */
export function rod(g: G, a: V3, b: V3, width: number, color: number, alpha = 1): void {
  const p = spot(a);
  const q = spot(b);
  g.lineStyle(width * ART_SCALE, color, alpha);
  g.lineBetween(p.x, p.y, q.x, q.y);
}

/** One visible face of a slab, to draw on: across and up run 0 to 1 over it, and colours take its light. */
export interface FaceBrush {
  readonly side: 'top' | 'south' | 'east' | 'north' | 'west' | 'under';
  readonly put: (u: number, v: number) => Pt;
  readonly quad: (u0: number, v0: number, u1: number, v1: number, color: number, alpha?: number) => void;
  readonly disc: (u: number, v: number, ru: number, rv: number, color: number) => void;
}

/** A box resting at `at` (the middle of its underside), turned by `yaw` on the ground and tipped by `pitch` and `roll`. */
export interface Slab {
  readonly at: V3;
  readonly size: V3;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly roll?: number;
}

/** Draws a box lying at any angle; `onFace` adds detail to each face that shows. */
export function slab(g: G, { at: base, size, yaw = 0, pitch = 0, roll = 0 }: Slab, color: number, onFace?: (face: FaceBrush) => void): void {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  const turn = ([x, y, z]: V3): V3 => {
    const [y1, z1] = [y * cr - z * sr, y * sr + z * cr];
    const [x2, z2] = [x * cp + z1 * sp, -x * sp + z1 * cp];
    return [x2 * cy - y1 * sy, x2 * sy + y1 * cy, z2];
  };
  const [ex, ey, ez] = [turn([size[0], 0, 0]), turn([0, size[1], 0]), turn([0, 0, size[2]])];
  const mid: V3 = [base[0], base[1], base[2] + size[2] / 2];
  const corner = (x: number, y: number, z: number): V3 => add(add(add(mid, ex, x / 2), ey, y / 2), ez, z / 2);
  const faces = [
    ['under', turn([0, 0, -1]), corner(-1, -1, -1), ex, ey, 1],
    ['north', turn([0, -1, 0]), corner(1, -1, -1), ex, ez, -1],
    ['west', turn([-1, 0, 0]), corner(-1, -1, -1), ey, ez, 1],
    ['south', turn([0, 1, 0]), corner(-1, 1, -1), ex, ez, 1],
    ['east', turn([1, 0, 0]), corner(1, 1, -1), ey, ez, -1],
    ['top', turn([0, 0, 1]), corner(-1, 1, 1), ex, ey, 1],
  ] as const;
  for (const [side, n, origin, across, up, dir] of faces) {
    if (solidOf(g) === null && dot(n, EYE) <= 0.002) continue;
    const rise = side === 'top' ? -1 : 1;
    const put = (u: number, v: number): Pt => spot(add(add(origin, across, u * dir), up, v * rise));
    const quad = (u0: number, v0: number, u1: number, v1: number, c: number, alpha = 1): void => {
      fill(g, toned(c, n), [put(u0, v0), put(u1, v0), put(u1, v1), put(u0, v1)], alpha);
    };
    quad(0, 0, 1, 1, color);
    onFace?.({
      side,
      put,
      quad,
      disc: (u, v, ru, rv, c) => {
        fill(g, toned(c, n), Array.from({ length: 14 }, (_, i) => put(u + Math.cos((i / 14) * Math.PI * 2) * ru, v + Math.sin((i / 14) * Math.PI * 2) * rv)));
      },
    });
  }
}

/** An upright drum standing at `x`, `y` and height `z`, narrowing to `topRadius` if one is given. */
export function drum(g: G, x: number, y: number, z: number, radius: number, height: number, color: number, lid = color, topRadius = radius): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.drum(x, y, z * TALL, height * TALL, radius, topRadius, color, lit(lid, 0.3));
    return;
  }
  const edge = (a: number, h: number): Pt => {
    const c = at(x, y, h);
    const r = h > z ? topRadius : radius;
    return { x: c.x + Math.cos(a) * r * ROUND, y: c.y + (Math.sin(a) * r * ROUND) / 2 };
  };
  const steps = radius > 0.45 ? 16 : 7;
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI - (i / steps) * Math.PI;
    const a1 = Math.PI - ((i + 1) / steps) * Math.PI;
    const a = (a0 + a1) / 2;
    const [c, s] = [Math.cos(a) * Math.SQRT1_2, Math.sin(a) * Math.SQRT1_2];
    fill(g, toned(color, [c + s, s - c, 0]), [edge(a0, z), edge(a1, z), edge(a1, z + height), edge(a0, z + height)]);
  }
  const top = at(x, y, z + height);
  g.fillStyle(lit(lid, 0.3), 1);
  g.fillEllipse(top.x, top.y, topRadius * ROUND * 2, topRadius * ROUND);
  g.lineStyle(1 * ART_SCALE, shade(lid, 0.2), 0.8);
  g.strokeEllipse(top.x, top.y, topRadius * ROUND * 2, topRadius * ROUND);
}

/** A tyre whose middle is at `c`, lying flat or tipped up by `lean` towards the heading `yaw`. */
export function tyre(g: G, c: V3, radius: number, lean = 0, yaw = 0, color = 0x33333a): void {
  const thick = radius * 0.62;
  const across: V3 = [-Math.sin(yaw), Math.cos(yaw), 0];
  const up: V3 = [Math.cos(yaw) * Math.cos(lean), Math.sin(yaw) * Math.cos(lean), Math.sin(lean)];
  const axle: V3 = [across[1] * up[2] - across[2] * up[1], across[2] * up[0] - across[0] * up[2], across[0] * up[1] - across[1] * up[0]];
  const out = dot(axle, EYE) >= 0 ? 1 : -1;
  const ring = (r: number, k: number): Pt[] => Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    return spot(add(add(add(c, across, Math.cos(a) * r), up, Math.sin(a) * r), axle, k * out));
  });
  for (let i = 0; i <= 4; i++) fill(g, shade(color, 0.3 - i * 0.04), ring(radius, (i / 4 - 0.5) * thick));
  if (solidOf(g) !== null) {
    // The tread between its two walls, which the flat drawing never needs.
    const [near, far] = [ring(radius, thick / 2), ring(radius, -thick / 2)];
    near.forEach((p, i) => {
      const [q, r, s] = [near[(i + 1) % near.length], far[(i + 1) % far.length], far[i]];
      if (q !== undefined && r !== undefined && s !== undefined) fill(g, shade(color, i % 2 === 0 ? 0.26 : 0.34), [p, q, r, s]);
    });
  }
  const n: V3 = [axle[0] * out, axle[1] * out, axle[2] * out];
  fill(g, toned(lit(color, 0.16), n), ring(radius * 0.94, thick / 2));
  fill(g, toned(color, n), ring(radius * 0.74, thick / 2));
  fill(g, 0x17161b, ring(radius * 0.52, thick / 2));
  fill(g, 0x26252c, ring(radius * 0.44, 0));
}

// How a mound rises from rim to top: each ring's share of the radius and the height, and how flat its facets lie.
const PROFILES = {
  heap: [[1, 0, 0.62], [0.62, 0.64, 0.82], [0.24, 0.96, 0.97]],
  boulder: [[1, 0, 0.3], [0.9, 0.52, 0.5], [0.56, 0.9, 0.93]],
} as const;

/** A faceted heap, or a blunter boulder: draws it and returns the height of its surface at an offset from its middle. */
export function mound(g: G, x: number, y: number, radius: number, height: number, color: number, rand: () => number, sides = 11, z = 0, profile: keyof typeof PROFILES = 'heap'): (dx: number, dy: number) => number {
  const RINGS = PROFILES[profile];
  const reach = Array.from({ length: sides }, () => 0.84 + rand() * 0.3);
  const lift = Array.from({ length: sides }, () => 0.9 + rand() * 0.2);
  const turn = rand() * Math.PI;
  const point = (ring: number, i: number): V3 => {
    const [k, h] = RINGS[ring] ?? RINGS[0];
    const j = i % sides;
    const a = turn + (j / sides) * Math.PI * 2;
    const r = radius * k * (reach[j] ?? 1);
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z + height * h * (lift[j] ?? 1)];
  };
  const wedges = Array.from({ length: sides }, (_, i) => ({ i, a: turn + ((i + 0.5) / sides) * Math.PI * 2 })).sort((p, q) => Math.cos(p.a) + Math.sin(p.a) - Math.cos(q.a) - Math.sin(q.a));
  for (let ring = 0; ring < 3; ring++) {
    const flat = RINGS[ring]?.[2] ?? 1;
    const steep = Math.sqrt(1 - flat * flat);
    for (const { i, a } of wedges) {
      const n: V3 = [Math.cos(a) * steep, Math.sin(a) * steep, flat];
      if (solidOf(g) === null && dot(n, EYE) < -0.1) continue;
      const tint = rand() * 0.1 - 0.05;
      const tone = tint > 0 ? lit(color, tint) : shade(color, -tint);
      const far = ring === 2 ? [[x, y, z + height * 1.02] as V3] : [point(ring + 1, i + 1), point(ring + 1, i)];
      fill(g, toned(tone, n), [point(ring, i), point(ring, i + 1), ...far].map(spot));
    }
  }
  return (dx, dy) => {
    const d = Math.hypot(dx, dy) / radius;
    const [rim, waist, crown] = RINGS;
    if (d >= rim[0]) return z;
    if (d >= waist[0]) return z + (height * waist[1] * (rim[0] - d)) / (rim[0] - waist[0]);
    if (d >= crown[0]) return z + height * (waist[1] + ((crown[1] - waist[1]) * (waist[0] - d)) / (waist[0] - crown[0]));
    return z + height * (crown[1] + (1.02 - crown[1]) * (1 - d / crown[0]));
  };
}

/** A soft shadow on the ground beside something standing at `x`, `y`, thrown east. */
export function groundShadow(g: G, x: number, y: number, rx: number, ry = rx, alpha = 0.22): void {
  const p = at(x, y);
  g.fillStyle(0x24183c, alpha);
  g.fillEllipse(p.x + rx * 10 * ART_SCALE, p.y + 2 * ART_SCALE, rx * ROUND * 2, ry * ROUND);
}
