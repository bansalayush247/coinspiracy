// Stencilled capitals and numbers drawn as strokes, for signs painted on tin, timber, steel and brick.
import { ART_SCALE } from '../game/iso.js';
import { solidOf, type SolidShapes } from '../game/solid.js';
import type { G, Pt } from './scrapShapes.js';

type Stroke = readonly (readonly [number, number])[];

// Each glyph on a grid four across and six up.
const STROKES: Readonly<Record<string, readonly Stroke[]>> = {
  A: [[[0, 0], [2, 6], [4, 0]], [[0.8, 2], [3.2, 2]]],
  B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
  C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [[[0, 0], [0, 6], [2.6, 6], [4, 4.6], [4, 1.4], [2.6, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]],
  F: [[[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2.4, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  I: [[[2, 0], [2, 6]]],
  J: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 2.6]], [[1.4, 3.8], [4, 0]]],
  L: [[[0, 6], [0, 0], [3.6, 0]]],
  M: [[[0, 0], [0, 6], [2, 2.6], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  P: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 3.6], [3, 2.6], [0, 2.6]]],
  Q: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]], [[2.4, 1.8], [4.2, -0.4]]],
  R: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]],
  S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  V: [[[0, 6], [2, 0], [4, 6]]],
  W: [[[0, 6], [1, 0], [2, 3.8], [3, 0], [4, 6]]],
  X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
  Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
  0: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  1: [[[0.8, 4.8], [2, 6], [2, 0]], [[0.8, 0], [3.2, 0]]],
  2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1.6, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  4: [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  5: [[[4, 6], [0, 6], [0, 3.4], [3, 3.4], [4, 2.5], [4, 1], [3, 0], [1, 0], [0, 1]]],
  6: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.5], [3, 3.4], [0, 3.4]]],
  7: [[[0, 6], [4, 6], [1.4, 0]]],
  8: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
  9: [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.5], [1, 2.6], [4, 2.6]]],
  '-': [[[0.8, 3], [3.2, 3]]],
  '.': [[[2, 0], [2, 0.5]]],
};

const STEP = 5.5;

/** How wide a word is for its height, to set letters in their right proportions. */
export const lettersAspect = (text: string): number => (text.length * STEP - (STEP - 4)) / 6;

// The same strokes as flat strips lying on the board, for a view in 3D, where a line would stand out from it like a bar.
function layLetters(solid: SolidShapes, text: string, put: (u: number, v: number) => Pt, width: number, color: number, alpha: number): void {
  const total = text.length * STEP - (STEP - 4);
  const [foot, head] = [put(0, 0), put(0, 1)];
  const tall = Math.hypot(head.x - foot.x, head.y - foot.y) || 1;
  // Small letters keep thin enough strokes to stay open.
  const half = Math.min((3 * width * ART_SCALE) / tall, tall < 8 * ART_SCALE ? 0.46 : 2);
  Array.from(text, (ch, i) => {
    for (const stroke of STROKES[ch] ?? []) {
      for (let k = 1; k < stroke.length; k++) {
        const [[u0, v0], [u1, v1]] = [stroke[k - 1] ?? [0, 0], stroke[k] ?? [0, 0]];
        const long = Math.hypot(u1 - u0, v1 - v0) || 1;
        const [du, dv] = [((u1 - u0) / long) * half, ((v1 - v0) / long) * half];
        // Each strip runs on a little past its ends, so that two of them close a corner.
        const spot = (u: number, v: number, along: number, across: number): Pt => put((i * STEP + u + du * along - dv * across) / total, (v + dv * along + du * across) / 6);
        solid.face(color, [spot(u0, v0, -0.6, 1), spot(u1, v1, 0.6, 1), spot(u1, v1, 0.6, -1), spot(u0, v0, -0.6, -1)], alpha);
      }
    }
  });
}

/** Paints stencilled capitals on a board: `put` maps 0 to 1 across the words and 0 to 1 up the letters onto it. */
export function letters(g: G, text: string, put: (u: number, v: number) => Pt, width: number, color: number, alpha = 1): void {
  const solid = solidOf(g);
  if (solid !== null) {
    layLetters(solid, text, put, width, color, alpha);
    return;
  }
  const total = text.length * STEP - (STEP - 4);
  g.lineStyle(width * ART_SCALE, color, alpha);
  Array.from(text, (ch, i) => {
    for (const stroke of STROKES[ch] ?? []) {
      g.beginPath();
      stroke.forEach(([u, v], k) => {
        const p = put((i * STEP + u) / total, v / 6);
        if (k === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      });
      g.strokePath();
    }
  });
}
