// Trees and palms for the car view: the same ones the city draws, from the same seeds and colours, but grown all the way
// round so they turn and overlap as the car goes by.
import { lit, mix, shade } from '../game/palette.js';
import { ART_SCALE, TALL, TILE_W } from '../game/iso.js';
import { rng } from '../game/groundPaint.js';
import { palmRand } from '../beach/beachArt.js';
import type { StreetTree } from '../city/cityArt.js';
import { packColor, packTraits, type Layer, type MeshWriter } from './mesh.js';
import { addLimb, addShade } from './roundShapes.js';
import type { V3 } from './types.js';

// Tiles one art pixel takes across the view.
const ART = ART_SCALE / ((TILE_W / 2) * Math.SQRT2);
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const still = packTraits(0);
const leafy = packTraits(0, 0, 0.35);
const airy = packTraits(0, 0, 0.6);

// A disc that faces the viewer, its middle `u`, `v` from the point it stands at; `wavy` gives it a leafy edge.
function addDisc(out: MeshWriter, [x, y, z]: V3, u: number, v: number, r: number, toward: number, color: number, n: number, layer: Layer, wavy = 0, turn = 0): void {
  const paint = packColor(color);
  const first = out.size;
  out.vertex(x, y, z, u, v, toward, paint, leafy);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + turn;
    const reach = r * (1 + (i % 2 === 0 ? wavy : -wavy));
    out.vertex(x, y, z, u + Math.cos(a) * reach, v + Math.sin(a) * reach, toward, paint, leafy);
  }
  for (let i = 0; i < n; i++) out.triangle(first, first + 1 + i, first + 1 + ((i + 1) % n), layer);
}

/** Adds a street tree standing at `x`, `y`, `z`. */
export function addTree(out: MeshWriter, { kind, leaf, clusters, flecks, bloom }: StreetTree, x: number, y: number, z: number, seed: number): void {
  addShade(out, x + 0.16, y, z + 0.006, kind === 'poplar' ? 0.44 : 0.66, kind === 'poplar' ? 0.4 : 0.6, 0.34);
  const up = (art: number): number => z + art / TALL;
  if (kind === 'pine') {
    addLimb(out, [x, y, z - 0.05], [x, y, up(26)], 0.075, 0.05, 0x5a3a2c);
    for (let i = 0; i < 4; i++) addSkirt(out, x, y, up(17 + i * 15), up(45 + i * 15), (27 - i * 5) * ART, leaf, seed + i);
    return;
  }
  addLimb(out, [x, y, z - 0.05], [x, y, up(12)], 0.1, 0.062, 0x6a4636, 7);
  addLimb(out, [x, y, up(12)], [x, y, up(kind === 'poplar' ? 44 : 42)], 0.062, 0.035, 0x6a4636);
  if (kind === 'broad') {
    for (const [from, to, reach, way] of [[23, 40, 0.18, 2.3], [26, 43, 0.2, 5.2], [25, 44, 0.16, 0.4]] as const) {
      addLimb(out, [x, y, up(from)], [x + Math.cos(way + seed) * reach, y + Math.sin(way + seed) * reach, up(to)], 0.036, 0.022, 0x5a3a2c, 5);
    }
  }
  // Each cluster keeps its height and its distance from the trunk, but they are spread all the way round it.
  const middles = clusters.map((b, i): V3 => {
    const way = i * GOLDEN + seed;
    const reach = (Math.abs(b.x) * 0.9 + (kind === 'poplar' ? 1 : 5)) * ART;
    return [x + Math.cos(way) * reach, y + Math.sin(way) * reach, up(-b.y)];
  });
  const petals = bloom === null || bloom.fruit ? null : bloom.color;
  clusters.forEach((b, i) => {
    const at = middles[i];
    if (at === undefined) return;
    const r = b.r * ART * 1.06;
    const low = Math.max(0, Math.min(1, (58 + b.y) / 22)) * 0.22;
    const tone = (color: number, k: number): number => shade(petals === null ? color : mix(color, petals, k), low);
    const turn = seed + i * 1.3;
    addDisc(out, at, 1.6 * ART, -2.6 * ART, r, 0, tone(leaf.dark, 0.12), 18, 'solid', 0.05, turn);
    addDisc(out, at, 0, 0, r * 0.9, 0.003, tone(leaf.mid, 0.3), 18, 'solid', 0.06, turn + 0.2);
    addDisc(out, at, -r * 0.24, r * 0.3, r * 0.58, 0.006, tone(mix(leaf.mid, leaf.light, 0.75), 0.45), 14, 'solid', 0.08, turn + 0.5);
    addDisc(out, at, -r * 0.34, r * 0.44, r * 0.28, 0.009, tone(lit(leaf.light, 0.16), 0.5), 10, 'fine', 0.1, turn + 0.9);
  });
  for (const { on, dx, dy, r, color, alpha } of flecks) {
    const at = middles[on];
    if (at !== undefined) addDisc(out, at, dx * ART, -dy * ART, r * ART, 0.012, mix(leaf.mid, color, alpha), 6, 'fine');
  }
  if (bloom === null) return;
  const size = (bloom.fruit ? 2.2 : 1.7) * ART;
  for (const { on, dx, dy } of bloom.spots) {
    const at = middles[on];
    if (at === undefined) continue;
    addDisc(out, at, (dx + 0.5) * ART, -(dy + 0.5) * ART, size * 1.18, 0.014, bloom.fruit ? 0xd9781c : shade(bloom.color, 0.12), 7, 'fine');
    addDisc(out, at, dx * ART, -dy * ART, size, 0.016, bloom.color, 7, 'fine');
  }
}

// One layer of a pine: a ragged cone, lit from the west, its hem dipping between the points.
function addSkirt(out: MeshWriter, x: number, y: number, low: number, high: number, r: number, leaf: StreetTree['leaf'], seed: number): void {
  const n = 12;
  const first = out.size;
  const rand = rng(seed * 37 + 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const west = -Math.cos(a) * 0.75 + Math.sin(a) * 0.35;
    const color = west > 0 ? mix(leaf.mid, leaf.light, west * 0.8) : mix(leaf.mid, leaf.dark, -west);
    const reach = r * (i % 2 === 0 ? 1.05 : 0.86) * (0.95 + rand() * 0.1);
    out.vertex(x + Math.cos(a) * reach, y + Math.sin(a) * reach, low + (i % 2 === 0 ? -0.03 : 0.03), 0, 0, 0, packColor(shade(color, 0.12)), leafy);
    out.vertex(x, y, high, 0, 0, 0, packColor(color), leafy);
  }
  const under = out.size;
  out.vertex(x, y, low + 0.06, 0, 0, 0, packColor(shade(leaf.dark, 0.35)), still);
  for (let i = 0; i < n; i++) {
    const [k, next] = [first + i * 2, first + ((i + 1) % n) * 2];
    out.triangle(k, next, k + 1);
    out.triangle(k, next, under);
  }
}

/** Adds a palm standing at `x`, `y`, `z`: a leaning ringed trunk, coconuts and two tiers of feathered fronds. */
export function addPalm(out: MeshWriter, x: number, y: number, z: number, seed: number): void {
  const lean = (palmRand(seed, 1) - 0.32) * 20 * ART;
  const way = palmRand(seed, 3) * Math.PI * 2;
  const height = (104 + palmRand(seed, 2) * 18) / TALL;
  const at = (t: number): V3 => [x + Math.cos(way) * lean * t * t, y + Math.sin(way) * lean * t * t, z + height * t];
  addShade(out, x + 0.5, y + 0.06, z + 0.006, 0.85, 0.7, 0.24);
  const segs = 11;
  for (let i = 0; i < segs; i++) {
    const [t0, t1] = [i / segs, (i + 1) / segs];
    const wide = (t: number): number => (5.8 - 2.6 * t + (t === 0 ? 1.8 : 0)) * ART;
    addLimb(out, at(t0), at(t1), wide(t0) * (i === 0 ? 1 : 0.94), wide(t1) * 1.06, i % 2 === 0 ? 0x9a6d4e : 0x875b40, 7);
  }
  const top = at(1);
  for (let i = 0; i < 3; i++) {
    const a = way + i * 2.1;
    const [cx, cy] = [top[0] + Math.cos(a) * 0.085, top[1] + Math.sin(a) * 0.085];
    addDisc(out, [cx, cy, top[2] - 0.13], 0, 0, 3.7 * ART, 0.002, 0x4b2f23, 10, 'fine');
    addDisc(out, [cx, cy, top[2] - 0.13], -0.8 * ART, 0.8 * ART, 2.7 * ART, 0.004, 0x7c4e36, 10, 'fine');
  }
  for (let i = 0; i < 4; i++) addFrond(out, top, (i / 4) * Math.PI * 2 + 0.38 + palmRand(seed, i + 30) * 0.28, (40 + palmRand(seed, i + 40) * 10) * ART, 9 / TALL, 27 / TALL, true);
  for (let i = 0; i < 6; i++) addFrond(out, top, (i / 6) * Math.PI * 2 + palmRand(seed, i + 10) * 0.25, (46 + palmRand(seed, i + 20) * 14) * ART, (15 + palmRand(seed, i + 50) * 5) / TALL, 20 / TALL, false);
}

// One frond arching out from the crown, its leaflets hanging down both sides.
function addFrond(out: MeshWriter, [x, y, z]: V3, way: number, long: number, lift: number, drop: number, old: boolean): void {
  const [c, s] = [Math.cos(way), Math.sin(way)];
  const sunny = !old && -c * 0.8 + s * 0.4 > -0.1;
  const dark = old ? 0x356930 : 0x457d39;
  const mid = old ? 0x49843b : sunny ? 0x6ca945 : 0x57923f;
  const tip = old ? 0x5d9a44 : sunny ? 0x99d15e : 0x7cb84f;
  const spine = (t: number): V3 => {
    const u = 1 - t;
    const run = 2 * u * t * long * 0.52 + t * t * long;
    return [x + c * run, y + s * run, z + 2 * u * t * lift - t * t * drop];
  };
  const leaflets = 11;
  for (let k = 0; k < leaflets; k++) {
    const t = (k + 0.6) / (leaflets + 0.4);
    const [a, b] = [spine(Math.max(0, t - 0.07)), spine(Math.min(1, t + 0.06))];
    const wide = (7 + 13 * Math.sin(t * Math.PI)) * ART;
    const hang = (4 + 8 * t) / TALL;
    for (const side of [1, -1]) {
      const color = side * (c * 0.5 + s) > 0 ? (t > 0.65 ? tip : mid) : t > 0.65 ? mid : dark;
      const first = out.size;
      const end: V3 = [b[0] - s * side * wide * 0.85 + c * wide * 0.35, b[1] + c * side * wide * 0.85 + s * wide * 0.35, b[2] - hang];
      out.vertex(a[0], a[1], a[2], 0, 0, 0, packColor(shade(color, 0.1)), airy);
      out.vertex(b[0], b[1], b[2], 0, 0, 0, packColor(color), airy);
      out.vertex(end[0], end[1], end[2], 0, 0, 0, packColor(lit(color, 0.08)), airy);
      out.triangle(first, first + 1, first + 2);
    }
  }
  for (let k = 0; k < 5; k++) {
    const [a, b] = [spine(k / 5), spine((k + 1) / 5)];
    const first = out.size;
    const w = 0.012;
    for (const [p, d] of [[a, -w], [a, w], [b, w], [b, -w]] as const) out.vertex(p[0] - s * d, p[1] + c * d, p[2] + 0.004, 0, 0, 0.004, packColor(old ? 0x4b7034 : 0x8ab653), airy);
    out.triangle(first, first + 1, first + 2, 'fine');
    out.triangle(first, first + 2, first + 3, 'fine');
  }
}
