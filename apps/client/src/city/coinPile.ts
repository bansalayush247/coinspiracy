// How a pile of dropped coins is stacked, for both the street and the view from the driver's seat.
import type { Pen } from '../game/pen.js';

/** Where each stack of a pile stands, in art pixels about its middle, the first one first. */
export const PILE_SPOTS = [[0, 0], [-7, 3], [7, 3], [-4, -3], [5, -4]] as const;

/** How many stacks `amount` sats make, and how many coins are in the tallest; each next stack is a coin lower. */
export function pileOf(amount: number): { readonly stacks: number; readonly height: number } {
  return {
    stacks: amount >= 500 ? 5 : amount >= 100 ? 3 : amount >= 30 ? 2 : 1,
    height: Math.min(6, 1 + Math.floor(Math.log2(Math.max(1, amount)) / 2)),
  };
}

/** The coin standing on every pile: how far over the top of the first stack its middle is, and its radius, in art pixels. */
export const PILE_FACE = { over: 6.5, radius: 7.5 } as const;

/** Draws a gold coin with the ₿ mark facing the viewer, `r` pixels in radius. */
export function drawCoinFace(g: Pen, x: number, y: number, r: number): void {
  const k = r / 63;
  const round = (size: number, color: number, up = 0): void => {
    g.fillStyle(color, 1);
    g.fillEllipse(x, y - up * k, size * 2 * k, size * 2 * k);
  };
  round(63, 0x2a1a33);
  round(59, 0xb8862f);
  round(51, 0xffd27a, 2);
  round(45.5, 0xe0a63f, 2);
  round(42.5, 0xffd27a, 2);
  const [c, s] = [Math.cos(0.244), Math.sin(0.244)];
  const stroke = (pts: readonly (readonly [number, number])[]): void => {
    g.beginPath();
    pts.forEach(([u, v], i) => {
      const [px, py] = [x + (u * c - v * s - 3) * k, y + (u * s + v * c - 2) * k];
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.strokePath();
  };
  const bow = (mid: number, top: number): (readonly [number, number])[] => Array.from({ length: 9 }, (_, i) => [mid + Math.sin((i / 8) * Math.PI) * 13, top + 13 - Math.cos((i / 8) * Math.PI) * 13] as const);
  g.lineStyle(10 * k, 0x8a5a14, 1);
  stroke([[-14, -26], [-14, 26]]);
  stroke([[-14, -26], ...bow(4, -26), [-14, 0]]);
  stroke([[-14, 0], ...bow(6, 0), [-14, 26]]);
  for (const u of [-8, 2]) for (const [from, to] of [[-26, -38], [26, 38]] as const) stroke([[u, from], [u, to]]);
}
