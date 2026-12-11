// The wake a moving ship leaves on the water, laid along the path it actually sailed: churning white wash behind
// the stern that widens and fades, the two foam arms of the V that every boat under way spreads behind it, small
// wavelets feathering off those arms, and bubbles that shimmer in the wash.
import type Phaser from 'phaser';
import { P } from '../beach/beachArt.js';
import { ART_SCALE } from '../game/iso.js';
import { WAKE, wakeLength, type WakePoint } from './wakePath.js';

// Same value for the same inputs, so bubbles hold still within a frame and shimmer between frames.
const hash = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Draws one ship's wake into `g` (world coordinates) at time `t` seconds. */
export function drawWake(g: Phaser.GameObjects.Graphics, points: readonly WakePoint[], beam: number, length: number, t: number): void {
  const total = wakeLength(length);
  const S = ART_SCALE;
  const at = (p: WakePoint, side: number): { x: number; y: number } => P(p.x - p.dy * side, p.y + p.dx * side);
  const quad = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }, color: number, alpha: number): void => {
    if (alpha <= 0.01) return;
    g.fillStyle(color, alpha);
    g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
  };
  const first = points[0];
  if (first !== undefined) {
    const c = P(first.x, first.y);
    g.fillStyle(0xffffff, 0.45);
    g.fillEllipse(c.x, c.y, beam * 70 * S, beam * 32 * S);
  }
  const shimmer = Math.floor(t * 6);
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (p === undefined || q === undefined) continue;
    const k = p.behind / total;
    const fade = 1 - k;
    // The propeller wash: pale churned water, with whiter foam down its middle.
    const wp = beam * 0.32 * (1 + 1.6 * k);
    const wq = beam * 0.32 * (1 + 1.6 * (q.behind / total));
    quad(at(p, -wp), at(q, -wq), at(q, wq), at(p, wp), 0xcdeeee, 0.46 * fade ** 1.4);
    quad(at(p, -wp * 0.45), at(q, -wq * 0.45), at(q, wq * 0.45), at(p, wp * 0.45), 0xffffff, 0.3 * fade ** 2.2);
    // The two arms of the V, with ripples running along them.
    for (const side of [-1, 1]) {
      const op = beam * 0.45 + p.behind * WAKE.spread;
      const oq = beam * 0.45 + q.behind * WAKE.spread;
      const thick = 0.05 + k * 0.035;
      const ripple = 0.55 + 0.45 * Math.sin(p.behind * 7 - t * 2.4 + side);
      quad(at(p, side * op), at(q, side * oq), at(q, side * (oq + thick)), at(p, side * (op + thick)), 0xf4fbfb, 0.55 * fade ** 1.3 * ripple);
      if (i % 4 === 0) {
        const a = at(p, side * op);
        const b = P(p.x - p.dy * side * (op - 0.13) + p.dx * 0.09, p.y + p.dx * side * (op - 0.13) + p.dy * 0.09);
        g.lineStyle(1.2 * S, 0xf4fbfb, 0.35 * fade * ripple);
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    // Bubbles in the wash.
    if (i % 2 === 0) {
      for (let j = 0; j < 2; j++) {
        const h1 = hash(i * 7.1 + j * 3.3 + shimmer * 1.7);
        const h2 = hash(i * 3.7 + j * 5.9 + shimmer * 2.3);
        const b = at(p, (h1 - 0.5) * 2 * wp);
        g.fillStyle(0xffffff, 0.5 * fade ** 1.5);
        g.fillCircle(b.x, b.y, (0.8 + h2 * 1.4) * S);
      }
    }
  }
}
