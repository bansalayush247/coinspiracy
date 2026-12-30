// Cars, ships and people for the car view, made from the city's own drawings of them. A car or a ship is drawn four times,
// turned a quarter each time, and every part is kept from the drawing that looks straight at it, which gives all its sides.
import { drawReach, type Reach } from '../game/armArt.js';
import { drawCostume, type Costume } from '../game/costumes.js';
import { drawGuardian, type Wear } from '../game/guardianArt.js';
import { ART_SCALE, TALL, TILE_H, TILE_W } from '../game/iso.js';
import { COLORS, shade, type GuardianColors } from '../game/palette.js';
import { addModernCar, carHalfLength, carHalfWidth, type CarStyle } from '../city/carArt.js';
import { PILE_FACE, PILE_SPOTS, drawCoinFace, pileOf } from '../city/coinPile.js';
import { SHIP_GLASS, drawShip, type ShipHeading } from '../city/shipArt.js';
import type Phaser from 'phaser';
import type { ShipKind } from '@byzantine-council/shared/city';
import { MeshWriter, packTraits } from './mesh.js';
import { addShade } from './roundShapes.js';
import { buildSolid } from './solidBuild.js';
import { SolidPen, normalOf, type Shape } from './solidPen.js';
import type { MeshData, V3 } from './types.js';

type G = Phaser.GameObjects.Graphics;

const QUARTER = Math.PI / 2;
// The compass direction the city is drawn looking from, and how steeply, for telling a part's outside from its inside.
const CAMERA = Math.PI / 4;
const CAMERA_UP = 0.5;
// Flat sides look exactly along the edge between two drawings; this settles which one they are taken from.
const EDGE = 1e-4;

const turned = ([x, y, z]: V3, by: number): V3 => [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by), z];
const apart = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// The parts of a drawing turned by `turn` that its camera looks at squarely, set back to face east.
function facingParts(shapes: readonly Shape[], turn: number, level: boolean): Shape[] {
  const view = CAMERA - turn;
  const eye: V3 = [Math.cos(view) * 0.866, Math.sin(view) * 0.866, CAMERA_UP];
  return shapes.flatMap((shape): Shape[] => {
    if (shape.kind === 'rod') return level ? [{ ...shape, a: turned(shape.a, -turn), b: turned(shape.b, -turn) }] : [];
    if (shape.kind === 'sticker') return level ? [{ ...shape, at: turned(shape.at, -turn) }] : [];
    const pts = shape.pts.map((p) => turned(p, -turn));
    const n = normalOf(pts);
    const out = n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] < 0 ? ([-n[0], -n[1], -n[2]] as const) : n;
    const flat = Math.hypot(out[0], out[1]);
    if (flat < 0.3) return level ? [{ ...shape, pts, block: null, side: null }] : [];
    const off = apart(Math.atan2(out[1], out[0]), view);
    return off > EDGE - Math.PI / 4 && off <= EDGE + Math.PI / 4 ? [{ ...shape, pts, block: null, side: null }] : [];
  });
}

// Draws something at four headings and puts its sides together; `yield`s between them so the work can be spread out.
function* allRound(draw: (g: G, turn: number) => void, from: number, keep: (shape: Shape) => boolean): Generator<undefined, Shape[]> {
  const parts: Shape[] = [];
  for (let k = 0; k < 4; k++) {
    const turn = from + k * QUARTER;
    const pen = new SolidPen().draw((g) => { draw(g, turn); });
    parts.push(...facingParts(pen.shapes.filter(keep), turn, k === 1));
    yield;
  }
  return parts;
}

// The robe's outline, a touch inside the one it is drawn with: art pixels across and up, as tiles.
const LINING = ([[-12.4, 0.5], [-11.4, 32], [-9.6, 47.4], [0, 55], [9.6, 47.4], [11.4, 32], [12.4, 0.5], [0, -2.4]] as const).map(([u, v]) => [(u * ART_SCALE) / (TILE_W * Math.SQRT1_2), v / TALL] as const);

const aboveGround = (shape: Shape): boolean => shape.kind !== 'patch' || shape.pts.some((p) => p[2] > 0.012);

// Lamps stay lit after dark. Glass is the dark bluish paint and mirrors most of the sky; bodywork mirrors a little, tyres none.
const LAMPS = new Set([0xfff6da, 0xdce9ff, 0xff3b4a, 0xfff4d6, 0xfff3c0]);
function carTraits(color: number): number {
  if (LAMPS.has(color)) return packTraits(1);
  const [r, g, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  if (b > r + 12 && g > r && r < 110) return packTraits(0, 0, 0, 0.85);
  return packTraits(0, 0, 0, Math.max(r, g, b) > 70 ? 0.3 : 0);
}

// A ship's windows mirror the sky; nothing on her glows.
const shipTraits = (color: number): number => packTraits(0, 0, 0, color === SHIP_GLASS[0] || color === SHIP_GLASS[1] ? 0.6 : 0);

// In the dark only a guardian's eyes are seen to shine.
const personTraits = (color: number): number => packTraits(color === COLORS.eye ? 1 : 0);

/** Builds a car facing east, a quarter at a time: each `next()` does some of it and the last returns the mesh. */
export function* buildCar(style: CarStyle, color: number, occupied: boolean): Generator<undefined, MeshData | null> {
  const parts = yield* allRound((g, turn) => { addModernCar(g, turn, color, occupied, style); }, CAMERA, aboveGround);
  const out = new MeshWriter();
  const [long, wide] = [carHalfLength(style), carHalfWidth(style)];
  addShade(out, 0.02, 0, 0.014, long * 1.22, wide * 1.7, 0.5, 0x1e1426);
  addShade(out, 0, 0, 0.016, long * 0.95, wide * 1.05, 0.75, 0x1e1426);
  buildSolid(out, parts, { x: 0, y: 0, z: 0, traits: carTraits });
  return out.finish();
}

const SHIP_HEADINGS: readonly ShipHeading[] = ['e', 's', 'w', 'n'];

/** Builds a ship facing east, a quarter at a time; its keel lies at height 0, on the water. A fishing boat can wear a name. */
export function* buildShip(kind: ShipKind, seed: number, name = ''): Generator<undefined, MeshData | null> {
  const parts = yield* allRound((g, turn) => { drawShip(g, kind, SHIP_HEADINGS[Math.round(turn / QUARTER) % 4] ?? 'e', seed, false, name); }, 0, aboveGround);
  const out = new MeshWriter();
  buildSolid(out, parts, { x: 0, y: 0, z: 0, traits: shipTraits });
  return out.finish();
}

const COIN = { radius: 0.11, thick: 1.5, edge: 0xd9a23a, rim: 0xb8862f, face: 0xffd27a } as const;

/** Builds a pile of dropped coins, stacked as the city draws it, with one standing on top that turns to the viewer. */
export function buildCoins(amount: number): MeshData | null {
  const { stacks, height } = pileOf(amount);
  const pen = new SolidPen();
  for (const [i, [across, down]] of PILE_SPOTS.slice(0, stacks).entries()) {
    const [a, b] = [(across * ART_SCALE) / (TILE_W / 2), (down * ART_SCALE) / (TILE_H / 2)];
    for (let level = 0; level < Math.max(1, height - i); level++) {
      const turn = (level * 2.4 + i) * 1.7;
      const [x, y] = [(a + b) / 2 + Math.cos(turn) * 0.007, (b - a) / 2 + Math.sin(turn) * 0.007];
      pen.drum(x, y, level * COIN.thick, COIN.thick * 0.3, COIN.radius * 0.97, COIN.radius, COIN.rim, null);
      pen.drum(x, y, (level + 0.3) * COIN.thick, COIN.thick * 0.7, COIN.radius, COIN.radius * 0.97, COIN.edge, COIN.face);
    }
  }
  const top = height * COIN.thick + PILE_FACE.over;
  pen.draw((g) => { drawCoinFace(g, 0, -top * ART_SCALE, PILE_FACE.radius * ART_SCALE); });
  const out = new MeshWriter();
  addShade(out, 0.03, 0, 0.012, 0.26, 0.22, 0.4);
  buildSolid(out, pen.shapes, { x: 0, y: 0, z: 0, traits: () => packTraits(0.35, 0, 0, 0.35) });
  return out.finish();
}

export { PERSON_SCALE } from '../game/iso.js';

/** How someone looks: their robe, what they wear, and for townsfolk their costume. */
export interface PersonLook {
  readonly robe: GuardianColors;
  readonly wear: Wear;
  readonly costume: Costume | null;
}

/** Builds someone on foot as a flat figure that turns to the viewer: facing them or walking away, looking right or left. */
export function buildPerson({ robe, wear, costume }: PersonLook, facing: 1 | -1, back: boolean): MeshData | null {
  const pen = new SolidPen().draw((g) => {
    drawGuardian(g, robe, facing, wear, back);
    if (costume !== null) drawCostume(g, costume, facing, back);
  });
  // The drawing leaves slits beside the sleeves that never show from afar; close up, a darker robe fills them.
  const lining: Shape = { kind: 'sticker', at: [0, 0, 0], pts: LINING, color: shade(robe.shadow, 0.3), alpha: 1, bent: false, halo: false };
  const out = new MeshWriter();
  addShade(out, 0.02, 0, 0.014, 0.34, 0.3, 0.42);
  buildSolid(out, [lining, ...pen.shapes], { x: 0, y: 0, z: 0, traits: personTraits });
  return out.finish();
}

/** Builds the soft shade on the ground round somebody's feet. */
export function buildFootShade(): MeshData | null {
  const out = new MeshWriter();
  addShade(out, 0.02, 0, 0.014, 0.34, 0.3, 0.42);
  return out.finish();
}

/** Builds the arms someone holds out of their robe, as flat as the rest of them. */
export function buildReaches(reaches: readonly Reach[], robe: GuardianColors): MeshData | null {
  const pen = new SolidPen().draw((g) => {
    for (const reach of reaches) drawReach(g, reach, robe);
  });
  const out = new MeshWriter();
  buildSolid(out, pen.shapes, { x: 0, y: 0, z: 0, traits: personTraits });
  return out.finish();
}
