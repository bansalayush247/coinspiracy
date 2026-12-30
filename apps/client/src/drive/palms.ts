// Palms for the street view: ringed trunks that lean, and leaves modelled one by one that arch out from the crown.
import type { TreeName } from '../city/planting.js';
import { GOLDEN, ROOT, SWAY, THROUGH, TURN, UP, add, addBark, addCard, addFoot, addRibbon, cellsOf, cross, crownGlow, from, oneOf, span, square, tinted, unit, way, type Cell, type CellName, type Glow, type Growth, type Row } from './foliage.js';
import type { MeshWriter } from './mesh.js';
import type { V3 } from './types.js';

// How much of the light a tile of leaves takes away.
const DENSE = 1.6;

/** A palm with feathered leaves; `turn` is the way it leans, as in its picture. */
interface Palm {
  readonly high: number;
  readonly lean: number;
  readonly turn: number;
  readonly thick: number;
  readonly thin: number;
  readonly bark: V3;
  readonly fronds: number;
  readonly reach: number;
  /** How steeply the first and the last leaf leave the crown, in degrees, and how far they sag, in radians. */
  readonly first: number;
  readonly last: number;
  readonly sag: number;
  /** How much narrower than its picture a leaf is. */
  readonly slim: number;
  readonly cells: CellName;
  readonly fruit: CellName;
}

const PALMS = {
  'palm-0': { high: 2.45, lean: 0.3, turn: -3.7, thick: 0.074, thin: 0.05, bark: [1, 0.97, 0.92], fronds: 25, reach: 1.22, first: 82, last: -40, sag: 1.2, slim: 0.62, cells: 'palm-0', fruit: 'nuts' },
  'palm-3': { high: 2.8, lean: 0.85, turn: -0.6, thick: 0.074, thin: 0.05, bark: [1.06, 1.02, 0.95], fronds: 25, reach: 1.22, first: 82, last: -40, sag: 1.2, slim: 0.62, cells: 'palm-0', fruit: 'nuts' },
  'palm-1': { high: 1.75, lean: 0.05, turn: -0.8, thick: 0.125, thin: 0.11, bark: [0.8, 0.7, 0.62], fronds: 25, reach: 1.06, first: 86, last: -42, sag: 0.62, slim: 0.6, cells: 'palm-1', fruit: 'dates' },
} as const satisfies Partial<Record<TreeName, Palm>>;
// How many pieces a leaf is made of along its spine, and how many steps its bend is worked out in for each.
const PIECES = 4;
const STEPS = 3;

// A palm's trunk, ringed by the scars of its old leaves and leaning more the higher it gets; returns where it ends.
function addPalmTrunk({ out, foot, rand }: Growth, high: number, lean: number, turn: number, thick: number, thin: number, tint: V3, sides = 7): V3 {
  const [bark = null] = cellsOf('bark-palm');
  const at = (t: number): V3 => add(add(foot, way(turn), lean * t * t), UP, high * t);
  if (bark === null) return at(1);
  const shares = [0, 0.05, 0.25, 0.5, 0.75, 1];
  const points = shares.map((t) => (t === 0 ? add(foot, UP, -ROOT) : at(t)));
  const girths = shares.map((t) => thick + (thin - thick) * t ** 0.6 + thick * 0.55 * Math.max(0, 1 - t / 0.06));
  const crown = add(at(1), UP, 0.1);
  const glow = (p: V3): Glow => ({ facing: UP, light: Math.min(1, 0.5 + Math.hypot(...add(p, crown, -1)) * 0.6) * (0.7 + 0.3 * Math.min(1, Math.max(0, (p[2] - foot[2]) * 6))) });
  addBark(out, { bark, points, thick: girths, sides, tint, glow, gnarl: 0.02, turn: rand() * TURN });
  return at(1);
}

/** Grows a palm with feathered leaves. */
export function addPalm(growth: Growth, name: keyof typeof PALMS): void {
  const { out, foot, rand } = growth;
  const k: Palm = PALMS[name];
  const reach = k.reach * from(0.94, 1.06, rand);
  const top = addPalmTrunk(growth, k.high * from(0.95, 1.05, rand), k.lean * from(0.85, 1.15, rand), k.turn, k.thick, k.thin, k.bark);
  const glow = crownGlow([{ middle: add(top, UP, 0.02), r: 0.46, flat: 0.75 }], add(top, UP, -0.2), DENSE);
  const cells = cellsOf(k.cells);
  const spin = rand() * TURN;
  for (const f of span(k.fronds)) {
    const age = f / (k.fronds - 1);
    const a = spin + f * GOLDEN + from(-0.18, 0.18, rand);
    const pitch = ((k.first + (k.last - k.first) * age ** 0.85 + from(-6, 6, rand)) * Math.PI) / 180;
    const long = reach * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, 0.25 + age * 0.75))) * from(0.9, 1.08, rand);
    const old = Math.max(0, age - 0.7) / 0.3;
    const tone = tinted(rand, 0.07);
    addFrond(out, { cell: oneOf(cells, rand), top: add(top, way(a), 0.03), a, pitch, long, slim: k.slim, sag: k.sag * from(0.8, 1.2, rand) * (1 - 0.35 * age), drift: from(-0.3, 0.3, rand), tint: [tone[0] * (1 + 0.2 * old), tone[1], tone[2] * (1 - 0.12 * old)], flip: rand() < 0.5, hang: name === 'palm-1' ? -0.3 : 0.42 + 0.3 * age, rank: age > 0.6 ? from(0.4, 0.9, rand) : 0, glow });
  }
  const fruit = cellsOf(k.fruit);
  for (const i of span(3)) {
    const a = spin + 1 + (i / 3) * TURN;
    const at = add(add(top, way(a), k.thin + 0.05), UP, -0.02);
    addCard(out, { cell: oneOf(fruit, rand), foot: at, along: [0, 0, -1], front: way(a), scale: 1, flip: i % 2 === 0, fold: 0.5, bend: 0, tint: tinted(rand, 0.08), sway: [0.02, 0.06], through: 0, rank: 0.3, glow });
  }
  addFoot({ out, foot, rand }, k.thick * 1.2);
}

interface Frond {
  readonly cell: Cell;
  readonly top: V3;
  /** The way it grows, how steeply it leaves the crown, how long it is, how far it sags and how far it swings aside. */
  readonly a: number;
  readonly pitch: number;
  readonly long: number;
  readonly slim: number;
  readonly sag: number;
  readonly drift: number;
  readonly tint: V3;
  readonly flip: boolean;
  /** How far its leaflets hang from its spine, in radians; below nought they stand up from it. */
  readonly hang: number;
  readonly rank: number;
  readonly glow: (at: V3) => Glow;
}

// One long leaf arching out from the crown, bent along its spine.
function addFrond(out: MeshWriter, { cell, top, a, pitch, long, slim, sag, drift, tint, flip, hang, rank, glow }: Frond): void {
  const rows: Row[] = [];
  let at = top;
  for (const i of span(PIECES * STEPS + 1)) {
    const t = i / (PIECES * STEPS);
    const along = way(a + drift * t, pitch - sag * t ** 1.4);
    const across = way(a + drift * t + Math.PI / 2);
    if (i % STEPS === 0) rows.push({ at, across, face: cross(along, across) });
    at = add(at, along, long / (PIECES * STEPS));
  }
  addRibbon(out, { cell, rows, half: ((cell.wide * long) / cell.high / 2) * slim, fold: hang, tint, flip, rank, sway: [0, SWAY.frond], through: THROUGH.frond, glow });
}

/** Grows one fan palm that leans toward `turn`: a thin trunk, pleated leaves like open hands, and last year's leaves hanging dry beneath. */
export function addFanPalm(growth: Growth, high: number, lean: number, turn: number): void {
  const { out, rand } = growth;
  const top = addPalmTrunk(growth, high, lean, turn, 0.066, 0.05, [0.96, 0.9, 0.84], 6);
  const glow = crownGlow([{ middle: top, r: 0.42, flat: 0.9 }], add(top, UP, -0.15), DENSE);
  const fans = cellsOf('fan');
  const count = 22;
  const spin = rand() * TURN;
  for (const f of span(count)) {
    const age = f / (count - 1);
    const a = spin + f * GOLDEN + from(-0.2, 0.2, rand);
    const along = way(a, ((80 - 105 * age) * Math.PI) / 180);
    const front = unit(square(add(UP, way(rand() * TURN), 0.35), along));
    addCard(out, { cell: oneOf(fans, rand), foot: top, along, front: Math.abs(along[2]) > 0.95 ? way(a + 1) : front, scale: from(0.88, 1.1, rand), flip: rand() < 0.5, fold: 0.34, bend: 0.1 + 0.12 * age, tint: tinted(rand, 0.08, age < 0.3 ? 0.05 : 0), sway: [0.02, SWAY.frond * 0.6], through: THROUGH.frond, rank: from(0, 0.8, rand), glow });
  }
  const skirt = cellsOf('skirt');
  for (const i of span(7)) {
    const a = spin + i * GOLDEN;
    addCard(out, { cell: oneOf(skirt, rand), foot: add(add(top, way(a), 0.04), UP, from(-0.16, 0.04, rand)), along: unit(add([0, 0, -1], way(a), 0.34)), front: way(a), scale: from(0.8, 1.1, rand), flip: rand() < 0.5, fold: 0.5, bend: -0.1, tint: tinted(rand, 0.1), sway: [0, 0.1], through: 0.2, rank: from(0, 0.8, rand), glow });
  }
}
