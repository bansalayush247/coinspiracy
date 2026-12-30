// Writes every walk-in room, as interiorArt.ts draws it, to files that tools/blender/rooms.py renders:
//   npx tsx --conditions=source --import ./tools/blender/noPhaser.ts tools/blender/rooms.ts FOLDER [seed ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type Phaser from 'phaser';
import { BUILDING_DOORS, layoutFor, shopIn, type Furniture, type RoomKind, type RoomLayout } from '@byzantine-council/shared/city';
import { drawPiece, drawRoomShell, roomBackdrop, type PieceState } from '../../apps/client/src/city/interiorArt.js';
import { statesOf } from '../../apps/client/src/city/pieceStates.js';
import { normalOf, type Shape } from '../../apps/client/src/drive/solidPen.js';
import type { V3 } from '../../apps/client/src/drive/types.js';
import { COLORS, lit } from '../../apps/client/src/game/palette.js';
import { RoundPen, solidsOf } from './solids.js';

type G = Phaser.GameObjects.Graphics;
// People are drawn by the game itself.
const NOT_FURNITURE = new Set(['keeper', 'host']);

// Painted light fainter than this is left out: lamps and screens light the pictures themselves.
const FAINT = 0.2;
// Floors lose their thin painted grain too, as the wood they are laid in has its own.
const GRAIN = 0.3;
// The panes of a display case, and how solid they are handed on, so they are not taken for painted light.
const PANE = 0xd8eef4;
const PANE_ALPHA = 0.5;
// How much shade the drawings give a wall that looks east, and how much solids.ts takes off again.
const WALL_SHADE = 0.24;
const EAST_SHADE = 0.38;

// Hanging bells are drawn at rest, so the turn they swing by is always nothing.
class RoomPen extends RoundPen {
  rotateCanvas(): this {
    return this;
  }
}

// How much sun solids.ts takes off what lies flat, and the brightness below which a floor would go black by that.
const FLAT_SUN = 0.3;
const DARK_FLOOR = 0.45;

const bright = (c: number): number => (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
// Floors are drawn in their plain colours, so dark ones get beforehand the sun that solids.ts will take off.
const floored = (shapes: readonly Shape[]): Shape[] =>
  shapes.map((s) => {
    if (s.kind !== 'patch' || Math.abs(normalOf(s.pts)[2]) < 0.9) return s;
    return { ...s, color: lit(s.color, FLAT_SUN * Math.max(0, Math.min(1, 2 - (2 * bright(s.color)) / DARK_FLOOR))) };
  });

// The colour with a share `t` of the shade's mixed in, or taken out again when `t` is negative.
function shaded(color: number, t: number): number {
  return [16, 8, 0].reduce((sum, bit) => {
    const [c, dark] = [(color >> bit) & 255, (COLORS.shadow >> bit) & 255];
    const v = t >= 0 ? c + (dark - c) * t : (c + dark * t) / (1 + t);
    return sum * 256 + Math.max(0, Math.min(255, Math.round(v)));
  }, 0);
}

const clean = (shapes: readonly Shape[], faint = FAINT): Shape[] =>
  shapes.filter((s) => s.alpha >= faint || s.color === PANE).map((s) => (s.color === PANE && s.alpha < PANE_ALPHA ? { ...s, alpha: PANE_ALPHA } : s));
// Walls that look east carry less shade than furniture does, and what is under the floor none, so each gets the shade solids.ts expects.
const evened = (shapes: readonly Shape[]): Shape[] =>
  shapes.map((s) => {
    if (s.kind !== 'patch' || Math.abs(normalOf(s.pts)[0]) < 0.9) return s;
    const outside = Math.max(...s.pts.map((p) => p[2])) < 0.01;
    return { ...s, color: shaded(outside ? s.color : shaded(s.color, -WALL_SHADE), EAST_SHADE) };
  });

// Where the walls run out into the dark, the drawings lay bands of that dark over them; the pictures fade by themselves.
const without = (shapes: readonly Shape[], dark: number): Shape[] => shapes.filter((s) => s.color !== dark);
const laid = (pen: RoomPen, dark: number, faint = FAINT): object[] => solidsOf(evened(floored(clean(without(pen.shapes, dark), faint))));

interface Solid {
  readonly kind: string;
  readonly pts?: readonly V3[];
}

// How far off its wall a board must stand to need an end, and how far the things on a wall reach at most.
const [PROUD, REACH] = [0.045, 0.5];
// Sills and shelves are drawn face and top only; their near end is added, or one would look into them.
function ended(solids: readonly Solid[]): Solid[] {
  return solids.flatMap((s) => {
    const pts = s.kind === 'face' && s.pts?.length === 4 ? s.pts : [];
    for (const [off, along] of [[1, 0], [0, 1]] as const) {
      const out = pts.map((p) => p[off] - 1);
      if (out.length === 0 || Math.max(...out) - Math.min(...out) > 1e-3 || Math.min(...out) < PROUD || Math.max(...out) > REACH) continue;
      const [end, low, high] = [Math.max(...pts.map((p) => p[along])), Math.min(...pts.map((p) => p[2])), Math.max(...pts.map((p) => p[2]))];
      const at = (depth: number, z: number): V3 => (off === 1 ? [end, 1 + depth, z] : [1 + depth, end, z]);
      const proud = out[0] ?? 0;
      return [s, { ...s, pts: [at(proud, low), at(0, low), at(0, high), at(proud, high)] }];
    }
    return [s];
  });
}

function shell(layout: RoomLayout, kind: RoomKind, seed: number): Record<'floor' | 'walls' | 'front', object[]> {
  const [floor, walls, front] = [new RoomPen(), new RoomPen(), new RoomPen()];
  const dark = roomBackdrop(layout, kind);
  // One drawing call fills all three, so it is replayed for each with the other two thrown away.
  const spare = (): G => new RoomPen() as unknown as G;
  floor.draw((g) => { drawRoomShell(g, spare(), spare(), layout, kind, seed); });
  walls.draw((g) => { drawRoomShell(spare(), g, spare(), layout, kind, seed); });
  front.draw((g) => { drawRoomShell(spare(), spare(), g, layout, kind, seed); });
  return { floor: laid(floor, dark, GRAIN), walls: ended(laid(walls, dark) as Solid[]), front: solidsOf(clean(without(front.shapes, dark))) };
}

const [folder, ...seeds] = process.argv.slice(2);
if (folder === undefined) throw new Error('usage: rooms.ts FOLDER [seed ...]');
mkdirSync(folder, { recursive: true });
for (const { building, room } of BUILDING_DOORS) {
  if (seeds.length > 0 && !seeds.includes(String(building.seed))) continue;
  const layout = layoutFor(room, building.seed);
  const drawn = (f: Furniture, state?: PieceState): object[] => solidsOf(clean(new RoomPen().draw((g) => { drawPiece(g, f, layout, room, building.seed, state); }).shapes));
  const pieces = layout.furniture.flatMap((f, i) =>
    NOT_FURNITURE.has(f.piece) ? [] : [{ i, ...f, shapes: drawn(f), states: statesOf(f.piece).map(({ name, state }) => ({ name: `${String(i)}-${name}`, shapes: drawn(f, state) })) }],
  );
  writeFileSync(join(folder, `${String(building.seed)}.json`), JSON.stringify({ seed: building.seed, room, trade: shopIn(room, building.seed), w: layout.w, d: layout.d, floor: layout.floor, wall: layout.wall, backdrop: roomBackdrop(layout, room), shell: shell(layout, room, building.seed), pieces }));
}
