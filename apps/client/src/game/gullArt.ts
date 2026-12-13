// Gulls drawn small: one on the wing, seen from a ship or the street, and one on its feet.
import type Phaser from 'phaser';
import { ART_SCALE } from './iso.js';

type G = Phaser.GameObjects.Graphics;

const WHITE = 0xfaf8f2;
const BACK = 0x9aa8b8;
const TIPS = 0x39404a;
const BILL = 0xf2b23a;

/** A gull on the wing: wings `span` pixels long each, raised by `beat` (-1 down, 1 up), facing `dir`. */
export function drawFlyingGull(g: G, x: number, y: number, span: number, beat: number, dir: number): void {
  for (const side of [-1, 1]) {
    const elbow = { x: x + side * span * 0.46, y: y - span * (0.16 + beat * 0.34) };
    const tip = { x: x + side * span, y: y - span * (0.02 + beat * 0.5) };
    const root = span * 0.15;
    g.fillStyle(side === dir ? 0xf6f4ee : 0xdde3e8, 1);
    g.fillTriangle(x, y - root, elbow.x, elbow.y - root * 0.5, elbow.x, elbow.y + root);
    g.fillTriangle(x, y - root, elbow.x, elbow.y + root, x, y + root);
    g.fillTriangle(elbow.x, elbow.y - root * 0.5, tip.x, tip.y, elbow.x, elbow.y + root);
    g.fillStyle(0x4b5560, 1);
    g.fillTriangle(tip.x, tip.y, tip.x - side * span * 0.17, tip.y - span * 0.03 + beat * span * 0.08, tip.x - side * span * 0.17, tip.y + span * 0.06 + beat * span * 0.08);
  }
  g.fillStyle(WHITE, 1);
  g.fillEllipse(x + dir * span * 0.06, y, span * 0.5, span * 0.2, 12);
  g.fillStyle(0xf0a640, 1);
  g.fillTriangle(x + dir * span * 0.3, y - span * 0.04, x + dir * span * 0.3, y + span * 0.05, x + dir * span * 0.42, y + span * 0.02);
}

/** A gull on its feet at the origin, facing `dir`; `bow` from 0 to 1 tips it down to peck. */
export function drawStandingGull(g: G, dir: number, bow = 0): void {
  const u = ART_SCALE * 0.86;
  const [lean, drop] = [bow * 3, bow * 10.5];
  const pt = (x: number, y: number): { x: number; y: number } => ({ x: dir * x * u, y: y * u });
  const shape = (color: number, points: readonly (readonly [number, number])[]): void => {
    const [first, ...rest] = points.map(([x, y]) => pt(x, y));
    if (first === undefined) return;
    g.fillStyle(color, 1);
    for (let i = 0; i < rest.length - 1; i++) {
      const [a, b] = [rest[i], rest[i + 1]];
      if (a !== undefined && b !== undefined) g.fillTriangle(first.x, first.y, a.x, a.y, b.x, b.y);
    }
  };
  g.lineStyle(1.1 * u, 0xe59a82, 1);
  for (const x of [-0.6, 1.8]) {
    const [hip, foot] = [pt(x, -5), pt(x + 0.2, 0)];
    g.lineBetween(hip.x, hip.y, foot.x, foot.y);
    const toe = pt(x + 1.8, 0.2);
    g.lineBetween(foot.x, foot.y, toe.x, toe.y);
  }
  shape(WHITE, [[-10, -7.4 - lean], [-4, -11.6 - lean * 0.4], [3.4, -13 + lean], [7, -10.4 + lean], [6.4, -6.8 + lean * 0.6], [2, -4.6], [-4.4, -5.2]]);
  shape(BACK, [[4.6, -11.8 + lean], [-3.4, -12 - lean * 0.4], [-11.4, -8.2 - lean], [-4.4, -6.6], [4, -7.8 + lean * 0.6]]);
  shape(TIPS, [[-8.4, -9.8 - lean], [-14, -7.8 - lean], [-7.6, -7.2 - lean * 0.6]]);
  shape(WHITE, [[3, -12.4 + lean], [6.4, -9.6 + lean], [8.6 + lean * 0.7, -14.4 + drop], [5 + lean * 0.7, -15.4 + drop]]);
  const head = pt(7 + lean * 0.8, -15.4 + drop);
  g.fillStyle(WHITE, 1);
  g.fillCircle(head.x, head.y, 3.1 * u);
  shape(BILL, [[9.4 + lean * 0.8, -16.4 + drop], [14 + lean * 0.5, -14.4 + drop + bow * 2.4], [9.2 + lean * 0.8, -14 + drop]]);
  const [eye, spot] = [pt(8 + lean * 0.8, -16 + drop), pt(12.2 + lean * 0.6, -14.5 + drop + bow * 1.6)];
  g.fillStyle(0xd0443c, 1);
  g.fillCircle(spot.x, spot.y, 0.55 * u);
  g.fillStyle(0x2a2430, 1);
  g.fillCircle(eye.x, eye.y, 0.65 * u);
}
