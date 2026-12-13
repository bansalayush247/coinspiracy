// Small drawing calls in art units, for the things guardians hold and hand over. Up is negative, and the light comes
// from the left as it does in every room.
import type Phaser from 'phaser';
import { ART_SCALE } from '../game/iso.js';

const S = ART_SCALE;

/** What the things are drawn on. */
export type Ink = Phaser.GameObjects.Graphics;
/** A point in art units. */
export type Dot = readonly [number, number];

function trace(g: Ink, pts: readonly Dot[]): void {
  g.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x * S, y * S);
    else g.lineTo(x * S, y * S);
  });
}

/** A filled outline. */
export function shape(g: Ink, color: number, pts: readonly Dot[], alpha = 1): void {
  g.fillStyle(color, alpha);
  trace(g, pts);
  g.closePath();
  g.fillPath();
}

/** A filled oval, `w` wide and `h` high about its middle. */
export function oval(g: Ink, color: number, x: number, y: number, w: number, h: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillEllipse(x * S, y * S, w * S, h * S, Math.max(10, Math.round((w + h) * 1.4)));
}

/** The outline of an oval. */
export function hoop(g: Ink, color: number, width: number, x: number, y: number, w: number, h: number, alpha = 1): void {
  g.lineStyle(width * S, color, alpha);
  g.strokeEllipse(x * S, y * S, w * S, h * S, Math.max(12, Math.round((w + h) * 1.4)));
}

/** A line through points. */
export function stroke(g: Ink, color: number, width: number, pts: readonly Dot[], alpha = 1): void {
  g.lineStyle(width * S, color, alpha);
  trace(g, pts);
  g.strokePath();
}

/** An upright box seen from the front with its lid showing: `w` wide, `h` high, the lid `d` deep. */
export function block(g: Ink, x: number, y: number, w: number, h: number, d: number, front: number, side: number, lid: number): void {
  const k = d * 0.5;
  shape(g, front, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y - h], [x - w / 2, y - h]]);
  shape(g, side, [[x + w / 2, y], [x + w / 2 + d, y - k], [x + w / 2 + d, y - k - h], [x + w / 2, y - h]]);
  shape(g, lid, [[x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2 + d, y - h - k], [x - w / 2 + d, y - h - k]]);
}
