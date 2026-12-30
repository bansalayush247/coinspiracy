// Trees and palms for the street view: the same kinds the city shows from above (tools/blender/greens.py), each grown from
// its own seed: a trunk in bark, boughs, and sprays of real leaves set round them at every angle.
import type { Room, TreeName } from '../city/planting.js';
import { rng } from '../game/groundPaint.js';
import { GOLDEN, ROOT, SWAY, THROUGH, TURN, UP, add, addBark, addCard, addFlake, addFoot, between, cellsOf, cross, crownGlow, from, oneOf, span, square, tinted, unit, way, type Cell, type CellName, type Clump, type Glow, type Growth } from './foliage.js';
import type { MeshWriter } from './mesh.js';
import { addFanPalm, addPalm } from './palms.js';
import type { V3 } from './types.js';

// The first of every tree's cards are kept however far off it is.
const RANK_FROM = 0.25;
// How much of the light a tile of leaves takes away.
const DENSE = { leafy: 3.4, narrow: 4.4, needles: 3.6 } as const;

/** How a leafy tree grows; the sizes are those of its picture in greens.py. */
interface Leafy {
  readonly high: number;
  /** Where the trunk forks and where the leaves begin. */
  readonly fork: number;
  readonly low: number;
  /** How wide its crown is, how far up it is widest and how full it is above and below that. */
  readonly wide: number;
  readonly widest: number;
  readonly full: number;
  readonly boughs: number;
  /** How large a bough's mass of leaves is and how flat. */
  readonly bough: number;
  readonly flat: number;
  readonly droop: number;
  readonly trunk: number;
  /** Whether the trunk runs on to the top. */
  readonly leader: boolean;
  readonly bark: CellName;
  readonly barkTint: V3;
  readonly sprays: number;
}

const LEAFY = {
  'broad-0-0': { high: 1.66, fork: 0.46, low: 0.62, wide: 0.72, widest: 0.4, full: 0.5, boughs: 14, bough: 0.26, flat: 0.68, droop: 0.12, trunk: 0.088, leader: false, bark: 'bark-broad', barkTint: [1, 0.98, 0.94], sprays: 9 },
  'broad-0-1': { high: 1.85, fork: 0.24, low: 0.5, wide: 0.42, widest: 0.36, full: 0.8, boughs: 12, bough: 0.21, flat: 0.8, droop: 0.12, trunk: 0.05, leader: false, bark: 'bark-broad', barkTint: [0.92, 0.94, 0.92], sprays: 11 },
  'broad-1-0': { high: 2, fork: 0.6, low: 0.66, wide: 0.44, widest: 0.34, full: 0.66, boughs: 14, bough: 0.21, flat: 0.8, droop: 0.3, trunk: 0.06, leader: true, bark: 'bark-broad', barkTint: [1.02, 1, 0.98], sprays: 9 },
  'broad-1-1': { high: 1.9, fork: 0.78, low: 0.92, wide: 0.56, widest: 0.5, full: 0.55, boughs: 11, bough: 0.24, flat: 0.68, droop: 0.15, trunk: 0.066, leader: false, bark: 'bark-broad', barkTint: [1.42, 1.38, 1.24], sprays: 11 },
  'broad-2-0': { high: 2, fork: 0.56, low: 0.86, wide: 0.64, widest: 0.62, full: 0.6, boughs: 12, bough: 0.23, flat: 0.58, droop: 0.4, trunk: 0.064, leader: false, bark: 'bark-broad', barkTint: [0.9, 0.86, 0.82], sprays: 11 },
  'broad-2-1': { high: 1.72, fork: 0.46, low: 0.6, wide: 0.52, widest: 0.46, full: 0.45, boughs: 14, bough: 0.2, flat: 0.85, droop: 0.06, trunk: 0.06, leader: false, bark: 'bark-broad', barkTint: [1, 0.92, 0.88], sprays: 9 },
  'poplar-1': { high: 2.25, fork: 0.7, low: 0.78, wide: 0.27, widest: 0.34, full: 0.8, boughs: 14, bough: 0.155, flat: 1.05, droop: 0.5, trunk: 0.045, leader: true, bark: 'bark-birch', barkTint: [1, 1, 1], sprays: 9 },
  'pink-0': { high: 1.42, fork: 0.42, low: 0.62, wide: 0.7, widest: 0.52, full: 0.6, boughs: 13, bough: 0.21, flat: 0.62, droop: 0.15, trunk: 0.064, leader: false, bark: 'bark-broad', barkTint: [0.86, 0.72, 0.7], sprays: 10 },
  'white-0': { high: 1.8, fork: 0.52, low: 0.62, wide: 0.36, widest: 0.32, full: 0.72, boughs: 13, bough: 0.185, flat: 0.95, droop: 0.02, trunk: 0.055, leader: true, bark: 'bark-broad', barkTint: [0.84, 0.76, 0.72], sprays: 10 },
  'citrus-0': { high: 1.3, fork: 0.44, low: 0.54, wide: 0.38, widest: 0.45, full: 0.45, boughs: 12, bough: 0.19, flat: 0.85, droop: 0.08, trunk: 0.055, leader: false, bark: 'bark-broad', barkTint: [1.05, 0.96, 0.86], sprays: 11 },
} as const satisfies Partial<Record<TreeName, Leafy>>;
type LeafyName = keyof typeof LEAFY;
const isLeafy = (name: TreeName): name is LeafyName => name in LEAFY;

// A spray of leaves, its middle at `at`.
interface Spray {
  readonly cells: readonly Cell[];
  readonly at: V3;
  readonly along: V3;
  readonly front: V3;
  readonly scale?: number;
  readonly fold?: number;
  readonly bend?: number;
  readonly tint: V3;
  readonly through?: number;
  readonly rank?: number;
  readonly glow: (at: V3) => Glow;
}

function addSpray({ out, rand }: Growth, { cells, at, along, front, scale = 1, fold = 0.5, bend = 0.12, tint, through = THROUGH.leaf, rank = from(RANK_FROM, 1, rand), glow }: Spray): void {
  const cell = oneOf(cells, rand);
  const size = scale * from(0.88, 1.14, rand);
  const up = unit(along);
  const card = { cell, foot: add(at, up, -cell.high * size * 0.52), along: up, front, scale: size, flip: rand() < 0.5, fold: fold * from(0.6, 1.3, rand), bend: bend * from(0.3, 1.6, rand), tint, sway: [SWAY.foot, SWAY.leaf], through, rank, glow } as const;
  if (cell.h <= 0.5) addFlake(out, card);
  else addCard(out, card);
}

// Whatever stands in a crown makes the bark in it darker, and the ground its foot.
const trunkGlow = (glow: (at: V3) => Glow, foot: number) => (at: V3): Glow => ({ facing: UP, light: (0.3 + 0.7 * glow(at).light) * (0.7 + 0.3 * Math.min(1, Math.max(0, (at[2] - foot) * 5))) });

// A trunk from the ground to `top`, flaring at its foot and thinning evenly on its way up.
function addTrunk({ out, foot, rand }: Growth, top: V3, thick: number, thin: number, bark: Cell, tint: V3, glow: (at: V3) => Glow, sides = 8): void {
  const sag = from(-0.4, 0.4, rand) * thick;
  const shares = [0, 0.03, 0.3, 0.65, 1];
  const points = shares.map((t): V3 => (t === 0 ? add(foot, UP, -ROOT) : add(between(foot, top, t), [1, -1, 0], sag * Math.sin(t * Math.PI))));
  const girths = shares.map((t) => (thick + (thin - thick) * t) * (1 + 0.75 * Math.max(0, 1 - t / 0.05) ** 2 + (t > 0 && t < 0.05 ? 0.16 : 0)));
  addBark(out, { bark, points, thick: girths, sides, tint, glow: trunkGlow(glow, foot[2]), gnarl: 0.09, turn: rand() * TURN });
}

function addLeafy(growth: Growth, name: LeafyName): void {
  const { out, foot, rand } = growth;
  const [x, y, z] = foot;
  const k: Leafy = LEAFY[name];
  const [bark = null] = cellsOf(k.bark);
  if (bark === null) return;
  const cells = cellsOf(name);
  const inBloom = name === 'pink-0' || name === 'white-0';
  const grown = from(0.95, 1.05, rand);
  const high = k.high * grown;
  const fork: V3 = [x + from(-0.05, 0.05, rand), y + from(-0.05, 0.05, rand), z + k.fork * grown];
  const peak = Math.log(0.5) / Math.log(k.widest);
  const turn = rand() * TURN;
  const boughs = span(k.boughs).map((i): Clump => {
    const up = (i + 0.5) / k.boughs;
    const t = Math.min(0.95, Math.max(0.04, up + from(-0.04, 0.04, rand)));
    const a = turn + i * GOLDEN + from(-0.3, 0.3, rand);
    const r = k.bough * from(0.8, 1.22, rand);
    const [lowest, crest] = [k.low * grown + r * k.flat * 0.55, high - r * k.flat];
    const reach = k.wide * Math.sin(Math.PI * t ** peak) ** k.full * from(0.66, 1.02, rand);
    return { middle: [fork[0] + reach * Math.cos(a), fork[1] + reach * Math.sin(a), z + lowest + (crest - lowest) * t], r, flat: k.flat };
  });
  const heart: V3 = [fork[0], fork[1], z + (k.low * grown + high) / 2];
  const glow = crownGlow(boughs, heart, DENSE.leafy);
  const barkLit = trunkGlow(glow, z);
  const crest = between(foot, fork, (high * 0.9) / (k.fork * grown));
  if (k.leader) addTrunk(growth, crest, k.trunk, k.trunk * 0.12, bark, k.barkTint, glow);
  else addTrunk(growth, fork, k.trunk, k.trunk * 0.82, bark, k.barkTint, glow);

  boughs.forEach((bough, i) => {
    const { middle, r } = bough;
    const start = k.leader ? between(fork, crest, Math.max(0, (i / k.boughs) * 0.86 - 0.1)) : between(foot, fork, from(0.88, 1, rand));
    const bend = add(between(start, middle, 0.5), UP, 0.05 * (1 - i / k.boughs) + from(-0.02, 0.03, rand));
    const thick = k.trunk * (k.leader ? 0.4 : 0.56);
    addBark(out, { bark, points: [start, bend, middle], thick: [thick, thick * 0.66, thick * 0.22], sides: 3, tint: k.barkTint, glow: barkLit, sway: SWAY.bough, turn: rand() * TURN });
    const outside = unit([middle[0] - heart[0], middle[1] - heart[1], 0]);
    const spin = rand() * TURN;
    for (const j of span(k.sprays)) {
      // Sprays ride on the top and the sides of their bough, so that limbs and sky show through from below.
      const rise = 1 - 1.35 * ((j + rand()) / k.sprays);
      const a = spin + j * GOLDEN;
      const flat = Math.sqrt(Math.max(0, 1 - rise * rise));
      const side: V3 = [flat * Math.cos(a), flat * Math.sin(a), rise];
      const at = add(middle, [side[0], side[1], side[2] * bough.flat], r * from(0.5, 0.95, rand));
      const growing = add(add(add([0, 0, 0.7 - k.droop * 1.7], outside, 0.45), side, 0.6), way(rand() * TURN), 0.5);
      // Every other one lies over the bough like a shingle; the rest stand out of it, so that its edge is one of leaves.
      const front = j % 2 === 1 ? add(cross(side, UP), way(rand() * TURN, from(-0.3, 0.3, rand)), 0.5) : add([side[0], side[1], side[2] * 0.6 + 0.1], way(rand() * TURN, from(-0.4, 0.6, rand)), 0.6);
      const face = unit(front);
      addSpray(growth, { cells, at, along: square(growing, face), front: face, tint: tinted(rand, inBloom ? 0.04 : 0.09), through: inBloom ? THROUGH.petal : THROUGH.leaf, glow });
    }
  });
}

// A weeping cherry: limbs that arch over, and long strings of blossom hanging almost to the ground.
function addWeeping(growth: Growth): void {
  const { out, foot, rand } = growth;
  const [x, y, z] = foot;
  const [bark = null] = cellsOf('bark-broad');
  if (bark === null) return;
  const tint: V3 = [0.86, 0.72, 0.7];
  const fork: V3 = [x + from(-0.05, 0.05, rand), y + from(-0.05, 0.05, rand), z + 0.86];
  const top: Clump = { middle: add(fork, UP, 0.42), r: 0.44, flat: 0.55 };
  const glow = crownGlow([top, { middle: add(fork, UP, 0.05), r: 0.6, flat: 0.8 }], add(fork, UP, 0.1), 1.7);
  addTrunk(growth, fork, 0.074, 0.055, bark, tint, glow);
  const limbs = 9;
  const turn = rand() * TURN;
  for (const i of span(limbs)) {
    const a = turn + i * GOLDEN;
    const reach = 0.28 + 0.36 * Math.sqrt((i + 0.5) / limbs);
    const crest = add(add(fork, way(a), reach * 0.62), UP, 0.6 - 0.4 * reach);
    const end = add(add(fork, way(a), reach), UP, 0.42 - 0.5 * reach);
    addBark(out, { bark, points: [fork, crest, end], thick: [0.026, 0.015, 0.006], sides: 3, tint, glow: trunkGlow(glow, z), sway: SWAY.bough });
  }
  const strings = cellsOf('strings');
  const count = 96;
  for (const i of span(count)) {
    const a = turn + i * GOLDEN + from(-0.2, 0.2, rand);
    const reach = 0.14 + 0.58 * Math.sqrt((i + 0.5) / count) * from(0.88, 1.08, rand);
    const crest = add(add(fork, way(a), reach * 0.86), UP, 0.64 - 0.5 * reach + from(-0.06, 0.06, rand));
    const cell = oneOf(strings, rand);
    const long = 0.42 + 0.78 * reach * from(0.45, 1.2, rand);
    const falls = unit(add([0, 0, -1], way(a), 0.22));
    const front = add(way(a), way(rand() * TURN), 0.7);
    addFlake(out, { cell, foot: crest, along: falls, front: unit(square(front, falls)), scale: long / cell.high, flip: rand() < 0.5, fold: 0.4, bend: 0.12, tint: tinted(rand, 0.05), sway: [SWAY.foot, SWAY.leaf * 1.5], through: THROUGH.petal, rank: from(RANK_FROM, 1, rand), glow });
  }
  const blossom = cellsOf('pink-0');
  const tufts = 46;
  for (const i of span(tufts)) {
    const a = turn + 1 + i * GOLDEN;
    const reach = 0.6 * Math.sqrt((i + 0.4) / tufts);
    const at = add(add(fork, way(a), reach), UP, 0.6 - 0.95 * reach * reach + from(-0.05, 0.05, rand));
    const face = unit(add(way(a, 0.6), way(rand() * TURN), 0.7));
    addSpray(growth, { cells: blossom, at, along: square(add(way(a), UP, 0.2), face), front: face, scale: 0.85, bend: 0.3, tint: tinted(rand, 0.05), through: THROUGH.petal, glow });
  }
}

/** A tall narrow tree, its branches held close and leaves all the way down. */
interface Column {
  readonly high: number;
  readonly wide: number;
  readonly bark: V3;
  readonly sprays: number;
  readonly scale: number;
}

const COLUMNS = {
  'poplar-0': { high: 2.3, wide: 0.33, bark: [1.05, 1.02, 0.95], sprays: 165, scale: 1 },
  'poplar-2': { high: 2.45, wide: 0.24, bark: [1, 0.9, 0.84], sprays: 165, scale: 1 },
} as const satisfies Partial<Record<TreeName, Column>>;

function addColumn(growth: Growth, name: keyof typeof COLUMNS): void {
  const { foot, rand } = growth;
  const [bark = null] = cellsOf('bark-broad');
  if (bark === null) return;
  const k: Column = COLUMNS[name];
  const high = k.high * from(0.95, 1.05, rand);
  const plume = (t: number): number => k.wide * Math.sin(Math.min(1, 0.1 + t * 0.93) * Math.PI) ** 0.6;
  const clumps = [0.24, 0.42, 0.6, 0.78].map((t): Clump => ({ middle: add(foot, UP, high * (0.08 + 0.92 * t)), r: plume(t) * 0.86, flat: 1.5 }));
  const glow = crownGlow(clumps, add(foot, UP, high * 0.5), DENSE.narrow);
  addTrunk(growth, add(foot, UP, high * 0.7), 0.055, 0.014, bark, k.bark, glow, 6);
  const turn = rand() * TURN;
  const cells = cellsOf(name);
  for (const i of span(k.sprays)) {
    const t = ((i + from(0.2, 0.8, rand)) / k.sprays) ** 0.92;
    const a = turn + i * GOLDEN;
    const r = plume(t) * from(0.5, 0.92, rand);
    const at = add(add(foot, UP, high * (0.13 + 0.8 * t)), way(a), r);
    const along = unit(add(add(UP, way(a), 0.3 * (1 - t)), way(rand() * TURN), 0.13));
    const front = add(i % 4 === 3 ? way(a + Math.PI / 2) : way(a, 0.15), way(rand() * TURN), 0.45);
    addSpray(growth, { cells, at, along, front: unit(square(front, along)), scale: k.scale * (1 - 0.35 * t * t), fold: 0.7, tint: tinted(rand, 0.08), through: name === 'poplar-2' ? THROUGH.needle : THROUGH.leaf, glow });
  }
}

/** A conifer: boughs all the way up a straight trunk, longest at the foot. */
interface Conifer {
  readonly high: number;
  readonly low: number;
  readonly boughs: number;
  readonly reach: number;
  readonly droop: number;
  /** How far down the two halves of a bough hang from its spine, in radians. */
  readonly hang: number;
}

const CONIFERS = {
  'pine-0': { high: 2.25, low: 0.26, boughs: 104, reach: 0.6, droop: 0.42, hang: 0.85 },
  'pine-2': { high: 2.25, low: 0.24, boughs: 104, reach: 0.52, droop: 0.1, hang: 0.6 },
} as const satisfies Partial<Record<TreeName, Conifer>>;

function addConifer(growth: Growth, name: keyof typeof CONIFERS): void {
  const { out, foot, rand } = growth;
  const [bark = null] = cellsOf('bark-pine');
  if (bark === null) return;
  const k: Conifer = CONIFERS[name];
  const cells = cellsOf(name);
  const high = k.high * from(0.94, 1.06, rand);
  const reachAt = (t: number): number => k.reach * (1 - t) ** 0.9 + 0.07;
  const clumps = [0.08, 0.3, 0.52, 0.74].map((t): Clump => ({ middle: add(foot, UP, k.low + (high - k.low) * t), r: reachAt(t) * 0.72, flat: 0.7 }));
  const glow = crownGlow(clumps, add(foot, UP, high * 0.42), DENSE.needles);
  addTrunk(growth, add(foot, UP, high * 0.94), 0.06, 0.008, bark, [0.94, 0.84, 0.78], glow, 6);
  const turn = rand() * TURN;
  for (const i of span(k.boughs)) {
    const t = (i + rand()) / k.boughs;
    const a = turn + i * GOLDEN + from(-0.25, 0.25, rand);
    const cell = oneOf(cells, rand);
    const long = reachAt(t) * from(0.8, 1.16, rand);
    // Half of them spread out flat; the others hang before the trunk like shingles, their fronts outward.
    const hanging = i % 2 === 1;
    const along = way(a, hanging ? -0.75 - k.droop * 0.5 + 0.5 * t + from(-0.15, 0.15, rand) : 0.2 + 0.4 * t - k.droop * 0.75 + from(-0.12, 0.12, rand));
    const front = unit(square(add(hanging ? way(a, 0.3) : UP, way(rand() * TURN), 0.22), along));
    addCard(out, { cell, foot: add(add(foot, way(a), hanging ? reachAt(t) * 0.24 : 0), UP, k.low + (high * 0.95 - k.low) * t), along, front, scale: (hanging ? long * 0.86 : long) / cell.high, flip: rand() < 0.5, fold: hanging ? 0.35 : k.hang, bend: hanging ? -0.12 : k.droop * 0.5, tint: tinted(rand, 0.1), sway: [0.02, SWAY.leaf * 0.7], through: THROUGH.needle, rank: from(RANK_FROM, 1, rand), glow });
  }
  for (const i of span(3)) {
    const front = way(turn + (i * Math.PI) / 3);
    addSpray(growth, { cells, at: add(foot, UP, high * 0.95), along: UP, front, scale: 0.26, fold: 0.2, bend: 0, tint: tinted(rand, 0.06, 0.02), through: THROUGH.needle, rank: 0, glow });
  }
}

// A pine of the coast: a long bare trunk, red toward the top, under flat clouds of needles.
function addStonePine(growth: Growth): void {
  const { out, foot, rand } = growth;
  const [bark = null] = cellsOf('bark-pine');
  if (bark === null) return;
  const lean = way(rand() * TURN);
  const at = (t: number): V3 => add(add(foot, UP, 1.55 * t), lean, 0.06 * Math.sin(t * 5));
  const turn = rand() * TURN;
  const top = at(1);
  const clouds = span(11).map((i): Clump => {
    const reach = (i > 7 ? 0.2 : 0.54) * from(0.75, 1.12, rand);
    return { middle: add(add(top, way(turn + i * GOLDEN), reach), UP, 0.08 + 0.36 * (i / 10) + from(-0.07, 0.06, rand)), r: from(0.23, 0.32, rand), flat: 0.46 };
  });
  const glow = crownGlow(clouds, add(top, UP, 0.1), DENSE.leafy);
  addBark(out, { bark, points: [add(foot, UP, -ROOT), add(foot, UP, 0.05), at(0.28), at(0.56)], thick: [0.14, 0.095, 0.082, 0.07], sides: 8, tint: [0.98, 0.9, 0.86], glow: trunkGlow(glow, foot[2]), gnarl: 0.08, turn: rand() * TURN });
  addBark(out, { bark, points: [at(0.55), at(0.78), top], thick: [0.07, 0.056, 0.042], sides: 7, tint: [1.16, 0.94, 0.8], glow: trunkGlow(glow, foot[2]) });
  const cells = cellsOf('pine-1');
  clouds.forEach(({ middle, r, flat }) => {
    const start = at(from(0.82, 1, rand));
    addBark(out, { bark, points: [start, add(between(start, middle, 0.5), UP, 0.03), add(middle, UP, -0.02)], thick: [0.026, 0.018, 0.009], sides: 3, tint: [1.12, 0.9, 0.78], glow: trunkGlow(glow, foot[2]), sway: SWAY.bough });
    const spin = rand() * TURN;
    const tufts = 12;
    for (const j of span(tufts)) {
      const a = spin + j * GOLDEN;
      const far = r * Math.sqrt((j + 0.3) / tufts);
      const spot = add(middle, [Math.cos(a) * far, Math.sin(a) * far, r * flat * (0.7 - (far / r) ** 2 * 0.75)]);
      const face = unit(add(way(a, j % 2 === 0 ? 0.9 : 0.15), way(rand() * TURN), 0.5));
      addSpray(growth, { cells, at: spot, along: square(add(UP, way(a), 0.5), face), front: face, tint: tinted(rand, 0.09), through: THROUGH.needle, glow });
    }
  });
}

// How much of the room beside a wall a crown fills as it likes before it grows flatter, and what stays clear, in tiles.
const FREE = 0.4;
const CLEAR = 0.05;

// Where a twig this far from the trunk ends up with this much room on either side: the farther out, the more it is pressed.
function hemmed(off: number, before: number, after: number): number {
  const room = off < 0 ? before : after;
  const free = room * FREE;
  const over = Math.abs(off) - free;
  if (over <= 0) return off;
  const left = room - free - CLEAR;
  return Math.sign(off) * (free + left * (1 - Math.exp(-over / left)));
}

/**
 * Grows the tree or palm called `name` in the city's pictures at `x`, `y`, `z`; the same seed always grows the same one.
 * Given the `room` it has there, it grows flat along the walls beside it.
 */
export function addTree(out: MeshWriter, name: TreeName, x: number, y: number, z: number, seed: number, room?: Room): void {
  const from = out.size;
  grow(out, name, x, y, z, seed);
  if (room === undefined) return;
  const { west, east, north, south } = room;
  out.press(from, (px, py) => [x + hemmed(px - x, west, east), y + hemmed(py - y, north, south)]);
}

function grow(out: MeshWriter, name: TreeName, x: number, y: number, z: number, seed: number): void {
  const growth: Growth = { out, foot: [x, y, z], rand: rng(seed * 7919 + 13) };
  if (isLeafy(name)) {
    addFoot(growth, LEAFY[name].trunk * 1.6);
    addLeafy(growth, name);
  } else if (name === 'pink-1') {
    addFoot(growth, 0.12);
    addWeeping(growth);
  } else if (name === 'poplar-0' || name === 'poplar-2') {
    addFoot(growth, 0.09);
    addColumn(growth, name);
  } else if (name === 'pine-0' || name === 'pine-2') {
    addFoot(growth, 0.1);
    addConifer(growth, name);
  } else if (name === 'pine-1') {
    addFoot(growth, 0.15);
    addStonePine(growth);
  } else if (name === 'palm-2') {
    addFoot(growth, 0.13);
    addFanPalm(growth, 2.75, 0.34, 0.8);
    addFanPalm({ ...growth, foot: [x - 0.08, y + 0.09, z] }, 2.05, 0.4, -2.1);
  } else addPalm(growth, name);
}
