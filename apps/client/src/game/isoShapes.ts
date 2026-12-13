// The three calls the world's art is built from: a point of the world on the screen, a flat outline and an upright box.
// They draw on the city view's graphics, or hand the shape over whole to a pen that keeps it in 3D.
import type Phaser from 'phaser';
import { ART_SCALE, TILE_H, TILE_W } from './iso.js';
import { lit, shade } from './palette.js';
import { solidOf, tellWorldPoint } from './solid.js';

type G = Phaser.GameObjects.Graphics;

interface Pt {
  readonly x: number;
  readonly y: number;
}

/** Where a point of the world lands on the screen: tiles east and south, art pixels up. */
export function P(x: number, y: number, z = 0): Pt {
  const p = { x: (x - y) * (TILE_W / 2), y: (x + y) * (TILE_H / 2) - z * ART_SCALE };
  tellWorldPoint(p, x, y, z);
  return p;
}

/** Fills a convex outline. */
export function fan(g: G, color: number, pts: readonly Pt[], alpha = 1): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.face(color, pts, alpha);
    return;
  }
  const [a] = pts;
  if (a === undefined) return;
  g.fillStyle(color, alpha);
  for (let i = 1; i < pts.length - 1; i++) {
    const b = pts[i];
    const c = pts[i + 1];
    if (b !== undefined && c !== undefined) g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
}

/** An upright box `h` art pixels tall from height `z0`, its south side lit, its east side in shade and a lid in `top`. */
export function prism(g: G, x0: number, y0: number, x1: number, y1: number, z0: number, h: number, col: number, top?: number): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.box(x0, y0, x1, y1, z0, h, col, top ?? lit(col, 0.3));
    return;
  }
  const z1 = z0 + h;
  fan(g, lit(col, 0.05), [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]);
  fan(g, shade(col), [P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)]);
  fan(g, top ?? lit(col, 0.3), [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]);
}
