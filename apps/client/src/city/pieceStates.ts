// The states of furniture that are rendered as pictures of their own, besides how each piece stands when nobody is at it:
// tools/blender/rooms.ts renders these, and a room shows whichever is nearest to what a deed asks for.
import type { Piece } from '@byzantine-council/shared/city';
import { VESSELS, type PieceState } from './interiorArt.js';

/** A state with a picture, and the end of that picture's name. */
export interface NamedState {
  readonly name: string;
  readonly state: PieceState;
}

/** How far the vault's wheel turns before its door opens, in radians. */
const WHEEL = Math.PI * 1.5;
const STEPS = [1, 2, 3, 4, 5] as const;
const ajar = (turn?: number): readonly NamedState[] => STEPS.map((i) => ({ name: `open${String(i)}`, state: turn === undefined ? { open: i / STEPS.length } : { open: i / STEPS.length, turn } }));
const glowing = (levels: readonly number[]): readonly NamedState[] => levels.map((glow, i) => ({ name: `glow${String(i)}`, state: { glow } }));

const STATES: Readonly<Partial<Record<Piece, readonly NamedState[]>>> = {
  wardrobe: ajar(),
  vaultDoor: [...[1, 2, 3, 4].map((i) => ({ name: `turn${String(i)}`, state: { open: 0, turn: (WHEEL * i) / 4 } })), ...ajar(WHEEL)],
  // The hob while something off it is being cooked with.
  kitchen: VESSELS.map((taken) => ({ name: `no-${taken}`, state: { taken } })),
  // Switched off, then one level of glow for each hue the screen flickers through.
  tv: glowing([0, 0.9, 0.98, 1.12, 1.26]),
  cabinet: glowing([0, 0.35, 0.65, 1]),
  candles: [1, 2, 3].map((lit) => ({ name: `lit${String(lit)}`, state: { lit } })),
};

/** The states of a kind of furniture that have pictures; none for one that is only ever seen at rest. */
export const statesOf = (piece: Piece): readonly NamedState[] => STATES[piece] ?? [];

const amounts = ({ open = 0, turn = 0, swing = 0, pull = 0, lit = 0, taken, glow = 0 }: PieceState): readonly number[] => [open, turn / WHEEL, swing, pull, lit, ...VESSELS.map((v) => (v === taken ? 1 : 0)), glow];
const apart = (a: PieceState, b: PieceState): number => {
  const other = amounts(b);
  return amounts(a).reduce((sum, v, i) => sum + Math.abs(v - (other[i] ?? 0)), 0);
};

/** The name of the state nearest to this one: empty for the piece at rest, null when it has to be drawn. */
export function nearestState(piece: Piece, state: PieceState): string | null {
  // A screen left alone always glows, so one that is told how brightly to glow is never at rest.
  const told = state.glow !== undefined;
  if (!told && apart(state, {}) === 0) return '';
  const known = statesOf(piece);
  if (known.length === 0) return null;
  const all = told ? known : [{ name: '', state: {} }, ...known];
  return all.reduce((best, s) => (apart(state, s.state) < apart(state, best.state) ? s : best)).name;
}
