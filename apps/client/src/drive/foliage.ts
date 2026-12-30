// The foliage sheet and the pieces cut from it: folded cards that show a spray of leaves each, and limbs wrapped in bark.
// The pictures are rendered by tools/blender/foliage.py, which also writes down what lies where.
import listed from '../art/foliage/foliage.json' with { type: 'json' };
import type { MeshWriter } from './mesh.js';
import { addShade } from './roundShapes.js';
import type { V3 } from './types.js';

/** A picture on the sheet: its layer, its place there from the top left as shares of it, and its size in tiles. */
export interface Cell {
  readonly layer: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly wide: number;
  readonly high: number;
  /** How much of its width is painted at its foot and at its tip. */
  readonly foot: number;
  readonly tip: number;
}

/** What is on the sheet by name, each in one or more pictures that differ. */
export type CellName = keyof (typeof listed)['cells'];

/** How the sheet is cut: square layers this many pixels across, and the files they come in. */
export const FOLIAGE = { size: listed.size, layers: listed.layers, across: listed.across, down: listed.down } as const;

/** The mean colour of each layer, 0 to 255, for as long as the pictures have not arrived. */
export const LAYER_TONES: readonly (readonly number[])[] = listed.tones;

/** The pictures under a name. */
export const cellsOf = (name: CellName): readonly Cell[] => listed.cells[name];

export type Random = () => number;

/** What a plant being grown is made with: where it stands and the chances its seed gives it. */
export interface Growth {
  readonly out: MeshWriter;
  readonly foot: V3;
  readonly rand: Random;
}

export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const TURN = Math.PI * 2;
export const UP: V3 = [0, 0, 1];
/** How far a trunk reaches below the ground, in tiles. */
export const ROOT = 0.05;
/** How far leaves, their stems, boughs and palm leaves give in the wind, from 0 to 1. */
export const SWAY = { leaf: 0.42, foot: 0.16, bough: 0.16, frond: 0.7 } as const;
/** How much light leaves, petals, needles and palm leaves let through. */
export const THROUGH = { leaf: 0.85, petal: 0.7, needle: 0.25, frond: 0.6 } as const;
// The soft dark round the foot of a trunk: how many times as wide as it, and how dark.
const CONTACT = { wide: 2.6, dark: 0.42 } as const;

/** The whole numbers from 0 to below `n`. */
export const span = (n: number): readonly number[] => Array.from({ length: n }, (_, i) => i);
/** A way over the ground, turned `a` round and tilted up by `rise`, both in radians. */
export const way = (a: number, rise = 0): V3 => [Math.cos(a) * Math.cos(rise), Math.sin(a) * Math.cos(rise), Math.sin(rise)];

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const between = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A vector of length one the same way, or straight up for one without length. */
export function unit(a: V3): V3 {
  const l = Math.hypot(...a);
  return l < 1e-6 ? [0, 0, 1] : [a[0] / l, a[1] / l, a[2] / l];
}

/** The part of a way that lies square to another. */
export const square = (a: V3, to: V3): V3 => add(a, to, -dot(a, to));

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** A leaf vertex's traits: the way it faces, folded into two bytes, how far the wind moves it and how much light it lets through. */
export function packLeaf(facing: V3, sway: number, through: number): number {
  const [x, y, z] = facing;
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [u, v] = [x / l, y / l];
  const [a, b] = z >= 0 ? [u, v] : [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)];
  return (byte(a * 0.5 + 0.5) | (byte(b * 0.5 + 0.5) << 8) | (byte(sway) << 16) | (byte(through) << 24)) >>> 0;
}

/** What a leaf vertex does to the sheet's colours, up to twice as bright, and how much of the open sky reaches it. */
export function packTint([r, g, b]: V3, light: number): number {
  return (byte(r / 2) | (byte(g / 2) << 8) | (byte(b / 2) << 16) | (byte(light) << 24)) >>> 0;
}

/** How a place in a plant is lit: the way it faces as part of the whole, and how much of the open sky reaches it. */
export interface Glow {
  readonly facing: V3;
  readonly light: number;
}

/** How a piece of greenery looks and moves, however it is shaped. */
interface Looks {
  readonly cell: Cell;
  readonly flip: boolean;
  /** How far its two halves are folded back from its middle, in radians. */
  readonly fold: number;
  readonly tint: V3;
  /** How far the wind moves its foot and its tip, and how much light it lets through, both from 0 to 1. */
  readonly sway: readonly [foot: number, tip: number];
  readonly through: number;
  /** From 0 to 1: the higher, the sooner it is left out in the distance. */
  readonly rank: number;
  readonly glow: (at: V3) => Glow;
}

/** A place on the middle line of a ribbon, the way across it there and the way its front looks. */
export interface Row {
  readonly at: V3;
  readonly across: V3;
  readonly face: V3;
}

/** A picture on a strip bent through some rows, from its foot to its tip, `half` as wide on either side. */
export interface Ribbon extends Looks {
  readonly rows: readonly Row[];
  readonly half: number;
}

// A layer's number and a rank share one float.
const MOST_RANK = 0.98;
const layerOf = (layer: number, rank: number): number => layer + Math.max(0, Math.min(1, rank)) * MOST_RANK;

// How much of a picture's width is needed so far up it, so that no clear corners are drawn.
const needed = ({ foot, tip }: Cell, t: number): number => foot + (tip - foot) * t;

/** Adds a ribbon: four triangles between every two rows. */
export function addRibbon(out: MeshWriter, { cell, rows, half, flip, fold, tint, sway, through, rank, glow }: Ribbon): void {
  const [reach, back] = [half * Math.cos(fold), half * Math.sin(fold)];
  const layer = layerOf(cell.layer, rank);
  const first = out.size;
  rows.forEach(({ at, across, face }, row) => {
    const t = row / (rows.length - 1);
    const wide = needed(cell, t);
    for (const side of [-wide, 0, wide]) {
      const [x, y, z] = side === 0 ? at : add(add(at, across, side * reach), face, -back * Math.abs(side));
      const { facing, light } = glow([x, y, z]);
      out.leaf(x, y, z, cell.x + cell.w * (0.5 + (flip ? -side : side) * 0.5), cell.y + cell.h * (1 - t), layer, packTint(tint, light), packLeaf(facing, sway[0] + (sway[1] - sway[0]) * t ** 1.3, through));
    }
    if (row === 0) return;
    for (const k of [first + row * 3 - 3, first + row * 3 - 2]) {
      out.triangle(k, k + 1, k + 4, 'leaf');
      out.triangle(k, k + 4, k + 3, 'leaf');
    }
  });
}

/** A card with a spray of leaves on it, folded along its middle. */
export interface Card extends Looks {
  /** Where its stem starts, the way it grows and the way its front looks. */
  readonly foot: V3;
  readonly along: V3;
  readonly front: V3;
  readonly scale: number;
  /** How far its tip bends over, as a share of its length. */
  readonly bend: number;
  /** How many pieces it is made of along its length. */
  readonly pieces?: number;
}

/** Adds a card. */
export function addCard(out: MeshWriter, { foot, along, front, scale, bend, pieces = 1, ...looks }: Card): void {
  const up = unit(along);
  const across = unit(cross(up, front));
  const face = cross(across, up);
  const high = looks.cell.high * scale;
  const rows = span(pieces + 1).map((row): Row => {
    const t = row / pieces;
    return { at: add(add(foot, up, high * t), face, -bend * high * t * t), across, face };
  });
  addRibbon(out, { ...looks, rows, half: (looks.cell.wide * scale) / 2 });
}

/** Adds a small card as two triangles, two of its corners across from each other bent back. */
export function addFlake(out: MeshWriter, { cell, foot, along, front, scale, bend, flip, fold, tint, sway, through, rank, glow }: Card): void {
  const up = unit(along);
  const across = unit(cross(up, front));
  const face = cross(across, up);
  const [half, high] = [(cell.wide * scale) / 2, cell.high * scale];
  const [layer, color] = [layerOf(cell.layer, rank), (light: number): number => packTint(tint, light)];
  const [a, b, c, d] = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([side = 0, t = 0]) => {
    const back = side * (t * 2 - 1) > 0 ? half * Math.sin(fold) : 0;
    const wide = side * needed(cell, t);
    const [x, y, z] = add(add(add(foot, up, high * t), across, wide * half), face, -back - bend * high * t);
    const { facing, light } = glow([x, y, z]);
    return out.leaf(x, y, z, cell.x + cell.w * (0.5 + (flip ? -wide : wide) * 0.5), cell.y + cell.h * (1 - t), layer, color(light), packLeaf(facing, t === 0 ? sway[0] : sway[1], through));
  }) as [number, number, number, number];
  out.triangle(a, b, c, 'leaf');
  out.triangle(a, c, d, 'leaf');
}

/** A stretch of trunk, bough or stem: the points it runs through and how thick it is at each. */
export interface Limb {
  readonly bark: Cell;
  readonly points: readonly V3[];
  readonly thick: readonly number[];
  readonly sides: number;
  readonly tint: V3;
  readonly glow: (at: V3) => Glow;
  /** How far the wind moves its far end. */
  readonly sway?: number;
  readonly rank?: number;
  /** How uneven its girth is, and where round it that starts. */
  readonly gnarl?: number;
  readonly turn?: number;
}

/** Adds a limb wrapped in bark, open at both ends. */
export function addBark(out: MeshWriter, { bark, points, thick, sides, tint, glow, sway = 0, rank = 0, gnarl = 0, turn = 0 }: Limb): void {
  const layer = layerOf(bark.layer, rank);
  const stoutest = Math.max(...thick);
  const wraps = Math.max(1, Math.round((Math.PI * 2 * stoutest) / bark.wide));
  const long = ((Math.PI * 2 * stoutest) / wraps / bark.wide) * bark.high;
  const first = out.size;
  let gone = 0;
  points.forEach((p, i) => {
    const before = points[Math.max(0, i - 1)] ?? p;
    const after = points[Math.min(points.length - 1, i + 1)] ?? p;
    if (i > 0) gone += Math.hypot(...add(p, before, -1));
    const way = unit(add(after, before, -1));
    const across = unit(cross(way, Math.abs(way[0]) > 0.8 ? [0, 1, 0] : [1, 0, 0]));
    const over = cross(way, across);
    const r = thick[i] ?? 0;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2 + turn;
      const outward = add(add([0, 0, 0], across, Math.cos(a)), over, Math.sin(a));
      const [x, y, z] = add(p, outward, r * (1 + gnarl * Math.sin(a * 3 + turn * 5 + i * 0.9)));
      const { light } = glow([x, y, z]);
      out.leaf(x, y, z, (k / sides) * wraps, -gone / long, layer, packTint(tint, light), packLeaf(outward, (sway * i) / (points.length - 1), 0));
    }
  });
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = first + i * (sides + 1) + k;
      out.triangle(a, a + 1, a + sides + 2, 'leaf');
      out.triangle(a, a + sides + 2, a + sides + 1, 'leaf');
    }
  }
}

/** Darkens the ground right round the foot of a trunk this thick. */
export function addFoot({ out, foot: [x, y, z] }: Growth, thick: number): void {
  addShade(out, x, y, z + 0.006, thick * CONTACT.wide, thick * CONTACT.wide, CONTACT.dark);
}

/** One of a list, by chance. */
export function oneOf<T>(list: readonly T[], rand: Random): T {
  const one = list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  if (one === undefined) throw new Error('nothing to pick from');
  return one;
}

/** A number between two, by chance. */
export const from = (least: number, most: number, rand: Random): number => least + (most - least) * rand();

/** A colour a little lighter or darker, warmer or cooler than white, by chance. */
export function tinted(rand: Random, spread: number, warm = 0): V3 {
  const light = 1 + (rand() - 0.5) * 2 * spread;
  const heat = warm + (rand() - 0.5) * spread;
  return [light * (1 + heat), light * (1 + heat * 0.25), light * (1 - heat)];
}

/** A round mass of leaves, `flat` times as high as it is wide. */
export interface Clump {
  readonly middle: V3;
  readonly r: number;
  readonly flat: number;
}

// The ways daylight comes in, each with its share of it: most from overhead, some from the sides, a little from below.
const SKY: readonly (readonly [V3, number])[] = [
  [[0, 0, 1], 3],
  ...[0.4, 1.97, 3.54, 5.11].map((a) => [unit([Math.cos(a), Math.sin(a), 1]), 2] as const),
  ...[0.9, 2.99, 5.09].map((a) => [unit([Math.cos(a), Math.sin(a), 0.05]), 1] as const),
  [[0, 0, -1], 0.6],
];
const SKY_SUM = SKY.reduce((sum, [, k]) => sum + k, 0);

// How much of a line from `p` on lies inside a clump, in tiles.
function through({ middle, r, flat }: Clump, p: V3, way: V3): number {
  const [o, d]: readonly V3[] = [[p[0] - middle[0], p[1] - middle[1], (p[2] - middle[2]) / flat], [way[0], way[1], way[2] / flat]];
  if (o === undefined || d === undefined) return 0;
  const a = dot(d, d);
  const b = dot(o, d);
  const root = b * b - a * (dot(o, o) - r * r);
  if (root <= 0) return 0;
  const s = Math.sqrt(root);
  return Math.max(0, (-b + s) / a - Math.max(0, (-b - s) / a));
}

/**
 * Lights a crown made of clumps: every place in it takes the daylight the leaves around it let in, `thick` of them to a
 * tile, and faces the way the clump it belongs to bulges there.
 */
export function crownGlow(clumps: readonly Clump[], heart: V3, thick: number): (at: V3) => Glow {
  return (at) => {
    let light = 0;
    for (const [way, share] of SKY) light += share * Math.exp(-thick * clumps.reduce((sum, c) => sum + through(c, at, way), 0));
    let facing = add([0, 0, 0.12], unit(add(at, heart, -1)), 0.8);
    for (const { middle, r, flat } of clumps) {
      const off = add(at, middle, -1);
      const far = Math.hypot(off[0], off[1], off[2] / flat) / r;
      if (far < 2) facing = add(facing, [off[0] / r, off[1] / r, off[2] / (r * flat * flat)], Math.exp(-2 * far * far) * 1.6);
    }
    return { facing: unit(facing), light: light / SKY_SUM };
  };
}
