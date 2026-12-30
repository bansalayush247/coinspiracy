// Concord Point Lighthouse: a round tapering tower in red and white on a granite drum, with a railed gallery, a glazed
// lantern under a copper cap and the keeper's store leaning against its foot.
import type { Box } from '@byzantine-council/shared';
import { P } from '../game/isoShapes.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, shade } from '../game/palette.js';
import { outOf } from '../game/solid.js';
import { inRound } from './facadeKit.js';
import { TALL, at, drum, fill, rod, slab, toned, type G, type Pt, type V3 } from './scrapShapes.js';

const S = ART_SCALE;
const WHITE = 0xf4efe4;
const RED = 0xcf4a44;
const GRANITE = 0xa39b8f;
const COPPER = 0x5f9a86;

/** The tower's measurements, in tiles: its plinth, the shaft's height and how wide it is at foot and head. */
export const LIGHTHOUSE = { plinth: 0.34, shaft: 5.1, foot: 0.98, head: 0.62, lamp: 5.94, bands: 7 } as const;

// Where the lamp burns, in tiles.
const lighthouseLamp = ({ c0, r0, c1, r1 }: Box): V3 => [(c0 + c1 + 1) / 2, (r0 + r1 + 1) / 2, LIGHTHOUSE.lamp];

/** Draws the lighthouse on its footprint. */
export function drawLighthouse(g: G, { c0, r0, c1, r1 }: Box): void {
  const [x, y] = [(c0 + c1 + 1) / 2, (r0 + r1 + 1) / 2];
  const { plinth, shaft, foot, head, bands } = LIGHTHOUSE;
  const radiusAt = (z: number): number => foot + (head - foot) * ((z - plinth) / shaft) ** 0.8;
  // A point on the tower's skin: `turn` is measured from due south towards the east.
  const skin = (turn: number, z: number, out = 0.01): V3 => {
    const r = radiusAt(z) + out;
    return [x + Math.sin(turn) * r, y + Math.cos(turn) * r, z];
  };
  const patch = (turn0: number, turn1: number, z0: number, z1: number, color: number, out = 0.01): void => {
    const mid = (turn0 + turn1) / 2;
    fill(g, toned(color, [Math.sin(mid), Math.cos(mid), 0]), [skin(turn0, z0, out), skin(turn1, z0, out), skin(turn1, z1, out), skin(turn0, z1, out)].map((p) => at(...p)));
  };
  fill(g, 0x24183c, [at(x - 0.2, y + 1.34), at(x + 0.9, y + 1.06), at(x + 4.4, y + 1.36), at(x + 4.4, y + 0.5), at(x + 1.1, y - 0.8)], 0.18);
  const round = inRound(g);
  outOf('stone', () => {
    drum(g, x, y, 0, 1.4, 0.16, shade(GRANITE, 0.08), GRANITE);
    drum(g, x, y, 0.16, 1.2, 0.18, GRANITE, lit(GRANITE, 0.1));
  });
  for (let i = 0; i < 14 && !round; i++) {
    const a = Math.PI * (0.02 + i / 14) - Math.PI / 4;
    for (const [r, z0, z1] of [[1.405, 0.01, 0.15], [1.205, 0.17, 0.33]] as const) {
      const [p, q] = [at(x + Math.cos(a) * r, y + Math.sin(a) * r, z0), at(x + Math.cos(a) * r, y + Math.sin(a) * r, z1)];
      g.lineStyle(0.9 * S, 0x6b645c, 0.5);
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
  }
  for (let i = 0; i < bands; i++) {
    const [z0, z1] = [plinth + (shaft * i) / bands, plinth + (shaft * (i + 1)) / bands];
    outOf('stucco', () => { drum(g, x, y, z0, radiusAt(z0), z1 - z0, i % 2 === 0 ? WHITE : RED, i % 2 === 0 ? WHITE : RED, radiusAt(z1)); });
  }
  // Courses of stone showing through the paint, and the odd streak of rust below the windows.
  for (let i = 1; i < 22 && !round; i++) {
    const z = plinth + (shaft * i) / 22;
    g.lineStyle(0.6 * S, 0x5a4450, 0.13);
    g.beginPath();
    for (let k = 0; k <= 14; k++) {
      const p = at(...skin(-Math.PI / 4 + (k / 14) * Math.PI, z));
      if (k === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.strokePath();
  }
  for (const [turn, z] of [[0.42, 1.5], [0.98, 2.5], [0.36, 3.5], [0.92, 4.5]] as const) {
    patch(turn - 0.17, turn + 0.17, z - 0.06, z + 0.48, 0xe9e0cc, 0.015);
    patch(turn - 0.12, turn + 0.12, z, z + 0.42, 0x2d3944, 0.02);
    patch(turn - 0.12, turn - 0.02, z + 0.04, z + 0.38, 0x86aebb, 0.025);
    patch(turn - 0.03, turn + 0.03, z - 0.34, z - 0.06, 0x9a5c3f, 0.012);
  }
  // The keeper's store, its lean-to roof running up to the tower.
  outOf('stucco', () => { slab(g, { at: [x + 0.98, y + 0.36, 0.16], size: [0.62, 0.84, 0.62] }, 0xece5d6, ({ side, quad }) => {
    if (side === 'east') {
      quad(0.14, 0, 0.5, 0.82, 0x3f6f86);
      quad(0.18, 0.04, 0.46, 0.78, 0x4d84a0);
      quad(0.62, 0.4, 0.88, 0.74, 0x33424e);
      quad(0.65, 0.44, 0.85, 0.7, 0xffd58a);
    }
    if (side === 'south') quad(0, 0, 1, 0.1, 0xb8ae9d);
  }); });
  outOf('seams', () => { fill(g, shade(RED, 0.16), [at(x + 0.62, y - 0.12, 1), at(x + 0.62, y + 0.84, 1), at(x + 1.36, y + 0.84, 0.74), at(x + 1.36, y - 0.12, 0.74)]); });
  fill(g, shade(RED, 0.42), [at(x + 0.62, y + 0.84, 1), at(x + 0.62, y + 0.84, 0.94), at(x + 1.36, y + 0.84, 0.68), at(x + 1.36, y + 0.84, 0.74)]);
  // The door faces the walk along the breakwater, up two steps.
  outOf('stone', () => { for (const [out, z] of [[0.62, 0.08], [0.42, 0.2]] as const) slab(g, { at: [x, y + 0.98 + out / 2, 0], size: [0.66, out, z + 0.08] }, lit(GRANITE, 0.12)); });
  patch(-0.34, 0.34, plinth, plinth + 0.92, 0xd8cdb6, 0.02);
  patch(-0.26, 0.26, plinth, plinth + 0.82, 0x2f5f78, 0.03);
  for (const t of [-0.12, 0.02, 0.15]) patch(t - 0.01, t + 0.01, plinth + 0.04, plinth + 0.78, 0x214658, 0.035);
  patch(0.14, 0.19, plinth + 0.38, plinth + 0.44, 0xe8b84a, 0.04);
  const deck = plinth + shaft;
  outOf('stone', () => { drum(g, x, y, deck - 0.22, head, 0.14, 0x8f877c, 0x8f877c, 0.82); });
  outOf('steel', () => { drum(g, x, y, deck - 0.08, 0.92, 0.1, 0x4a4f57, 0x676d76); });
  // The far rail, the lantern, then the near rail over it.
  const rail = (from: number, to: number): void => {
    const posts = 8;
    for (let i = 0; i <= posts; i++) {
      const a = from + ((to - from) * i) / posts;
      const spot = (z: number): V3 => [x + Math.cos(a) * 0.88, y + Math.sin(a) * 0.88, deck + z];
      rod(g, spot(0.02), spot(0.36), 1.1, 0x3b4149);
      if (i === posts) continue;
      const b = from + ((to - from) * (i + 1)) / posts;
      for (const z of [0.2, 0.36]) rod(g, spot(z), [x + Math.cos(b) * 0.88, y + Math.sin(b) * 0.88, deck + z], z > 0.3 ? 1.6 : 0.9, 0x3b4149);
    }
  };
  rail(Math.PI * 0.75, Math.PI * 1.75);
  outOf('steel', () => { drum(g, x, y, deck + 0.02, 0.46, 0.2, 0xf1ece0); });
  drum(g, x, y, deck + 0.22, 0.42, 0.54, 0xffe6a2, 0xfff2cc);
  const glow = at(x, y, LIGHTHOUSE.lamp);
  g.fillStyle(0xfff6d8, 0.95);
  g.fillEllipse(glow.x, glow.y, 13 * S, 17 * S);
  for (const [k, alpha] of [[24, 0.2], [42, 0.1]] as const) {
    g.fillStyle(0xffe9a8, alpha);
    g.fillCircle(glow.x, glow.y, k * S);
  }
  const pane = (a: number, z: number): Pt => at(x + Math.cos(a) * 0.43, y + Math.sin(a) * 0.43, deck + z);
  g.lineStyle(1.3 * S, 0x3b4149, 1);
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 4 + (i / 6) * Math.PI;
    const [p, q] = [pane(a, 0.22), pane(a, 0.76)];
    g.lineBetween(p.x, p.y, q.x, q.y);
    if (i < 6) {
      const [m, n] = [pane(a, 0.5), pane(a + Math.PI / 6, 0.5)];
      g.lineBetween(m.x, m.y, n.x, n.y);
    }
  }
  drum(g, x, y, deck + 0.76, 0.54, 0.06, 0x3f6f62, COPPER);
  outOf('seams', () => { drum(g, x, y, deck + 0.82, 0.5, 0.2, COPPER, COPPER, 0.3); });
  drum(g, x, y, deck + 1.02, 0.3, 0.12, lit(COPPER, 0.08), COPPER, 0.08);
  rod(g, [x, y, deck + 1.1], [x, y, deck + 1.52], 1.5, 0x3b4149);
  const ball = at(x, y, deck + 1.2);
  g.fillStyle(0xe8b84a, 1);
  g.fillCircle(ball.x, ball.y, 3.2 * S);
  rail(-Math.PI / 4, Math.PI * 0.75);
}

/** Where the lighthouse's gallery is, for gulls to stand on: a point in tiles. */
export const lighthouseGallery = (box: Box): V3 => {
  const [x, y] = lighthouseLamp(box);
  return [x + 0.62, y + 0.62, LIGHTHOUSE.plinth + LIGHTHOUSE.shaft + 0.38];
};

/** The screen point of the lamp, for drawing light round it. */
export const lampOnScreen = (box: Box): Pt => {
  const [x, y, z] = lighthouseLamp(box);
  return P(x, y, z * TALL);
};
