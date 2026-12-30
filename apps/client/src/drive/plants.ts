// Everything low that grows in the street view: flower beds, the earth and grass round trees, and the hedges, window boxes
// and creepers of the fronts, which the city's art draws as round tufts.
import type { BedName } from '../city/planting.js';
import { rng } from '../game/groundPaint.js';
import { GOLDEN, SWAY, THROUGH, TURN, UP, add, addCard, addFlake, addFoot, cellsOf, cross, from, oneOf, packLeaf, packTint, span, square, tinted, unit, way, type Cell, type CellName, type Glow, type Growth } from './foliage.js';
import { packColor, packTraits, type MeshWriter } from './mesh.js';
import type { V3 } from './types.js';

const still = packTraits(0);

// Low plants look up at the sky: the higher in the plant, the more of it there is.
const lowGlow = (z: number, high: number, middle: V3 | null = null) => (at: V3): Glow => {
  const lean = middle === null ? 0 : 1.4;
  return { facing: unit(add([0, 0, 0.9], [at[0] - (middle?.[0] ?? 0), at[1] - (middle?.[1] ?? 0), 0], lean)), light: 0.45 + 0.55 * Math.min(1, Math.max(0, (at[2] - z) / high)) };
};

// Something flat that lies on the ground, rising a little to its middle.
function addMound(out: MeshWriter, cell: Cell, [x, y, z]: V3, wide: number, deep: number, high: number, turn: number, tint: V3): void {
  const n = 10;
  const at = (u: number, v: number, rise: number): number => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return out.leaf(x + (u * c - v * s) * wide, y + (u * s + v * c) * deep, z + rise, cell.x + cell.w * (0.5 + u * 0.5), cell.y + cell.h * (0.5 + v * 0.5), cell.layer, packTint(tint, 1), packLeaf(unit([(u * c - v * s) * 0.3, (u * s + v * c) * 0.3, 1]), 0, 0));
  };
  const middle = at(0, 0, high);
  const rim = span(n).map((i) => at(Math.cos((i / n) * TURN), Math.sin((i / n) * TURN), 0.004));
  rim.forEach((a, i) => { out.triangle(middle, a, rim[(i + 1) % n] ?? a, 'leaf'); });
}

function addTuft({ out, rand }: Growth, name: CellName, at: V3, scale: number, glow: (at: V3) => Glow, fold = 0.35): void {
  const front = way(rand() * TURN, from(-0.12, 0.2, rand));
  addCard(out, { cell: oneOf(cellsOf(name), rand), foot: at, along: unit(square(UP, front)), front, scale: scale * from(0.85, 1.15, rand), flip: rand() < 0.5, fold, bend: from(0, 0.12, rand), tint: tinted(rand, 0.07), sway: [0, SWAY.leaf * 0.6], through: THROUGH.leaf, rank: from(0, 1, rand), glow });
}

// How many plants a flower bed has, and the oval they stand in, in tiles.
const BED = { plants: 17, wide: 0.36, deep: 0.29, high: 0.24, soil: { wide: 0.47, deep: 0.39, high: 0.045 }, grass: 7 } as const;

/** Plants the flower bed called `name` about the middle of a grass tile. */
export function addFlowerBed(out: MeshWriter, name: BedName, x: number, y: number, z: number, seed: number): void {
  const growth: Growth = { out, foot: [x, y, z], rand: rng(seed * 6007 + 5) };
  const { rand } = growth;
  const [mulch] = cellsOf('mulch');
  const spin = rand() * TURN;
  if (mulch !== undefined) addMound(out, mulch, [x, y, z + 0.004], BED.soil.wide, BED.soil.deep, BED.soil.high, 0, tinted(rand, 0.08));
  const glow = lowGlow(z, BED.high, [x, y, z]);
  for (const i of span(BED.plants)) {
    const r = Math.sqrt((i + 0.4) / BED.plants);
    const a = spin + i * GOLDEN;
    const foot: V3 = [x + Math.cos(a) * r * BED.wide, y + Math.sin(a) * r * BED.deep, z + BED.soil.high * (1 - r) * 0.8];
    const [turn, scale, tint] = [rand() * TURN, from(0.85, 1.15, rand), tinted(rand, 0.07)];
    // Two across each other, so that one of them always shows its front.
    for (const across of [0, Math.PI / 2]) {
      const front = way(turn + across, from(-0.12, 0.12, rand));
      addFlake(out, { cell: oneOf(cellsOf(name), rand), foot, along: unit(square(UP, front)), front, scale, flip: rand() < 0.5, fold: 0.5, bend: from(-0.05, 0.05, rand), tint, sway: [0, SWAY.leaf * 0.6], through: THROUGH.leaf, rank: across === 0 ? 0 : from(0.3, 1, rand), glow });
    }
  }
  for (const i of span(BED.grass)) {
    const a = spin + (i / BED.grass) * TURN + from(-0.2, 0.2, rand);
    addTuft(growth, 'grass', [x + Math.cos(a) * BED.soil.wide * 0.96, y + Math.sin(a) * BED.soil.deep * 0.96, z], 0.4, lowGlow(z, 0.08));
  }
}

const GRASS = { park: 15, pit: 8 } as const;

/** Grass that the mower leaves round the foot of a tree this thick, in a park. */
export function addVerge(out: MeshWriter, x: number, y: number, z: number, thick: number, seed: number): void {
  const growth: Growth = { out, foot: [x, y, z], rand: rng(seed * 4447 + 9) };
  for (const i of span(GRASS.park)) {
    const a = (i / GRASS.park) * TURN + from(-0.3, 0.3, growth.rand);
    const r = thick * from(1.3, 3.4, growth.rand);
    addTuft(growth, 'grass', [x + Math.cos(a) * r, y + Math.sin(a) * r, z - 0.005], from(0.2, 0.42, growth.rand), lowGlow(z, 0.12));
  }
}

// The square of soil in a stone kerb that a tree in the paving stands in, in tiles from its middle.
const PIT = { out: 0.31, in: 0.245, high: 0.034, stone: 0xb3aa9c, lid: 0xc2baad, side: 0x8f877b, soil: 0x453328 } as const;

/** Sets the kerb and the soil round the foot of a tree that stands in the paving. */
export function addPit(out: MeshWriter, x: number, y: number, z: number, seed: number): void {
  const growth: Growth = { out, foot: [x, y, z], rand: rng(seed * 3571 + 3) };
  const { rand } = growth;
  const corner = (r: number, i: number, rise: number, color: number): number => {
    const [u, v] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4] ?? [0, 0];
    return out.vertex(x + (u ?? 0) * r, y + (v ?? 0) * r, z + rise, 0, 0, 0, packColor(color), still);
  };
  const quad = (a: number, b: number, c: number, d: number): void => {
    out.triangle(a, b, c);
    out.triangle(a, c, d);
  };
  for (const i of span(4)) {
    quad(corner(PIT.out, i, -0.03, PIT.side), corner(PIT.out, i + 1, -0.03, PIT.side), corner(PIT.out, i + 1, PIT.high, PIT.stone), corner(PIT.out, i, PIT.high, PIT.stone));
    quad(corner(PIT.out, i, PIT.high, PIT.lid), corner(PIT.out, i + 1, PIT.high, PIT.lid), corner(PIT.in, i + 1, PIT.high, PIT.lid), corner(PIT.in, i, PIT.high, PIT.lid));
    quad(corner(PIT.in, i, PIT.high, PIT.side), corner(PIT.in, i + 1, PIT.high, PIT.side), corner(PIT.in, i + 1, 0, PIT.side), corner(PIT.in, i, 0, PIT.side));
  }
  quad(corner(PIT.in, 0, 0.008, PIT.soil), corner(PIT.in, 1, 0.008, PIT.soil), corner(PIT.in, 2, 0.008, PIT.soil), corner(PIT.in, 3, 0.008, PIT.soil));
  const [mulch] = cellsOf('mulch');
  if (mulch !== undefined) addMound(out, mulch, [x, y, z + 0.009], PIT.in, PIT.in, 0.03, rand() * TURN, tinted(rand, 0.1));
  for (const i of span(GRASS.pit)) {
    const a = (i / GRASS.pit) * TURN + rand();
    const r = from(0.13, 0.21, rand);
    addTuft(growth, 'grass', [x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.006], from(0.18, 0.36, rand), lowGlow(z, 0.09));
  }
  addFoot(growth, 0.09);
}

/** A tuft the art drew: where it is, how large, and whether it is leaves or a flower among them. */
export interface Sprig {
  readonly at: V3;
  readonly radius: number;
  readonly color: number;
  readonly flower: boolean;
}

// The usual green of a drawn tuft, against which a lighter or darker one tints its leaves, and how much of that is kept.
const GREEN = [0x66, 0x80, 0x66] as const;
const KEEPS = 0.55;
// How much larger than the drawn tuft its leaves reach, and below which radius it is a creeper's.
const REACH = { leaf: 3.1, creeper: 4.4, flower: 3.4 } as const;
const CREEPS = 0.062;
// Plants within a stretch this long, in tiles, are of one kind.
const STRETCH = 1.7;

/** Puts real leaves, or a flower, where the art drew a round tuft. */
export function addSprig(out: MeshWriter, { at: [x, y, z], radius, color, flower }: Sprig): void {
  const seed = Math.round(x * 97) * 7 + Math.round(y * 89) * 13 + Math.round(z * 101) * 31;
  const rand = rng(seed);
  const channels = [(color >> 16) & 255, (color >> 8) & 255, color & 255] as const;
  const tint = flower
    ? ([channels[0] / 235, channels[1] / 235, channels[2] / 235] as const)
    : (channels.map((v, i) => 1 + (v / (GREEN[i] ?? 1) - 1) * KEEPS) as unknown as V3);
  const creeps = radius < CREEPS;
  const kinds: readonly CellName[] = creeps ? ['ivy', 'box'] : ['box', 'shrub', 'box'];
  const kind = flower ? 'petals' : (kinds[Math.abs(Math.floor(x / STRETCH) * 5 + Math.floor(y / STRETCH) * 3) % kinds.length] ?? 'box');
  const cells = cellsOf(kind);
  const size = radius * REACH[flower ? 'flower' : creeps ? 'creeper' : 'leaf'];
  const turn = rand() * TURN;
  const glow = (at: V3): Glow => ({ facing: unit([(at[0] - x) / radius, (at[1] - y) / radius, (at[2] - z) / radius + 1.2]), light: flower ? 1 : Math.min(1, 0.72 + ((at[2] - z) / radius) * 0.22) });
  for (const i of span(flower ? 1 : 2)) {
    const cell = oneOf(cells, rand);
    const front = way(turn + i * (Math.PI / 2 + 0.2), from(0, 0.35, rand));
    const along = unit(square(add(UP, way(rand() * TURN), 0.25), front));
    const high = cell.high * (size / cell.wide);
    const foot = add(add([x, y, z], along, -high * 0.5), cross(along, front), from(-0.1, 0.1, rand) * size);
    addCard(out, { cell, foot, along, front, scale: size / cell.wide, flip: rand() < 0.5, fold: 0.5, bend: 0.1, tint, sway: [0.03, 0.12], through: flower ? THROUGH.petal : THROUGH.leaf, rank: i === 0 ? 0 : from(0.3, 1, rand), glow });
  }
}
