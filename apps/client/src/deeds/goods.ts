// The things that change hands indoors: what shops sell, what the kitchen makes and the tools people work with. Each is
// drawn about the middle of its foot, in art units, at the size a guardian would hold it.
import { mix } from '../game/palette.js';
import { block, hoop, oval, shape, stroke, type Dot, type Ink } from './ink.js';

const WHITE = 0xffffff;
const INK = 0x2a1a33;
const CHINA = 0xf8f4ea;
const STEEL = 0xc8ccd4;
const BRASS = 0xd9a440;
const GOLD = 0xffd27a;
const dark = (c: number, t = 0.28): number => mix(c, 0x3a2640, t);
const light = (c: number, t = 0.35): number => mix(c, 0xfff4dc, t);

/** A cup with a handle, `level` from 0 (empty) to 1 (full). */
export function drawCup(g: Ink, drink: number, level: number, glaze = CHINA): void {
  g.clear();
  hoop(g, dark(glaze, 0.2), 1.5, 5, -4.4, 4.4, 4.6);
  shape(g, glaze, [[-4.6, -8.4], [4.6, -8.4], [3.5, -0.8], [-3.5, -0.8]]);
  shape(g, dark(glaze, 0.18), [[1, -8.4], [4.6, -8.4], [3.5, -0.8], [1, -0.8]]);
  oval(g, dark(glaze, 0.14), 0, -0.8, 7, 2);
  oval(g, light(glaze, 0.6), 0, -8.4, 9.6, 3.4);
  oval(g, dark(glaze, 0.3), 0, -8.3, 8.2, 2.6);
  if (level > 0.02) oval(g, drink, 0, -8.2 + (1 - level) * 1.4, 8 - (1 - level) * 1.6, 2.5 - (1 - level) * 0.8);
  if (level > 0.4) oval(g, light(drink, 0.3), -1.4, -8.6 + (1 - level), 2.8, 0.8, 0.8);
}

function plate(g: Ink, w = 19): void {
  oval(g, INK, 0.6, 0.6, w, 5, 0.16);
  oval(g, dark(CHINA, 0.2), 0, -0.4, w, 5.4);
  oval(g, CHINA, 0, -1, w, 5);
  oval(g, dark(CHINA, 0.1), 0, -1, w * 0.7, 3.2);
}

/** A plate of fishcakes with a slice of lemon, `left` of the three still on it. */
export function drawFishcakes(g: Ink, left: number): void {
  g.clear();
  plate(g);
  oval(g, 0x7fb85a, 5.6, -2.4, 6, 2.2);
  shape(g, 0xffe27a, [[3.4, -2.6], [7.6, -3.2], [6, -5.6]]);
  shape(g, 0xfff4c0, [[4.4, -3], [6.8, -3.4], [5.8, -4.8]]);
  const spots: readonly Dot[] = [[-5, -3], [0.4, -3.4], [-2.4, -5.4]];
  for (let i = 0; i < 3; i++) {
    const [x, y] = spots[i] ?? [0, 0];
    const size = Math.max(0, Math.min(1, left - i));
    if (size <= 0) continue;
    oval(g, 0xa8642e, x, y + 0.5, 6.6 * size, 3.8 * size);
    oval(g, 0xd9964a, x, y, 6.4 * size, 3.4 * size);
    oval(g, 0xf0bc74, x - 0.8, y - 0.5, 3.2 * size, 1.4 * size, 0.9);
  }
}

/** Grilled fish on a plate, eaten from the head down to its bones as `left` falls from 1 to 0. */
export function drawGrilledFish(g: Ink, left: number): void {
  g.clear();
  plate(g, 22);
  oval(g, 0x6aa84a, -7, -2.2, 5, 2);
  stroke(g, 0xf4ecdc, 0.9, [[-7.4, -3.4], [7, -3.4]]);
  for (let x = -5; x <= 5; x += 2) stroke(g, 0xf4ecdc, 0.7, [[x, -4.8], [x - 0.5, -2.2]]);
  const head = -9 + (1 - left) * 15;
  const body: Dot[] = [[Math.max(head, -9), -3.4]];
  for (let x = Math.max(head, -8); x <= 6.2; x += 1.2) body.push([x, -3.4 - 2.8 * Math.sin(((x + 9) / 15.4) * Math.PI) ** 0.7]);
  for (let x = 6.2; x >= Math.max(head, -8); x -= 1.2) body.push([x, -3.4 + 2 * Math.sin(((x + 9) / 15.4) * Math.PI) ** 0.7]);
  if (left > 0.04) {
    shape(g, 0xb8743a, body);
    for (let x = Math.max(head + 1, -5.5); x < 5; x += 2.6) stroke(g, 0x6a3a1e, 0.9, [[x, -5.4], [x + 1.4, -2]]);
  }
  shape(g, 0x9a5a2c, [[5.8, -3.4], [10, -6.4], [9, -3.4], [10, -0.6]]);
  if (left > 0.92) oval(g, 0xfff4dc, -6.8, -4, 1.1, 1.1);
}

/** A bowl of something hot with a spoon in it: `soup` is its colour, and noodles and greens float in it if asked. */
export function drawBowl(g: Ink, soup: number, level: number, glaze: number, noodles: boolean): void {
  g.clear();
  oval(g, INK, 0.5, 0.4, 13, 3, 0.16);
  shape(g, glaze, [[-8.6, -7.6], [8.6, -7.6], [6.4, -2.2], [3.4, -0.4], [-3.4, -0.4], [-6.4, -2.2]]);
  shape(g, dark(glaze, 0.2), [[1.6, -7.6], [8.6, -7.6], [6.4, -2.2], [3.4, -0.4], [1.6, -0.4]]);
  stroke(g, light(glaze, 0.5), 0.9, [[-7.6, -5.2], [-2, -4.4], [4, -4.4], [7.6, -5.2]], 0.7);
  oval(g, light(glaze, 0.5), 0, -7.6, 17.6, 5);
  oval(g, dark(glaze, 0.34), 0, -7.5, 15.8, 4);
  if (level > 0.03) {
    const k = 0.72 + level * 0.28;
    const y = -7.3 + (1 - level) * 1.2;
    oval(g, soup, 0, y, 15.4 * k, 3.7 * k);
    oval(g, light(soup, 0.35), -2.4, y - 0.5, 6 * k, 1.2 * k, 0.7);
    if (level > 0.25) {
      if (noodles) for (const dx of [-3.4, 0.4, 3.4]) stroke(g, 0xffe9b0, 0.8, [[dx - 1.6, y + 0.4], [dx - 0.4, y - 0.7], [dx + 0.6, y + 0.4], [dx + 1.6, y - 0.4]]);
      for (const [dx, dy, c] of [[-4.6, 0.2, 0x6ab04a], [2.2, 0.9, 0xff9a5a], [4.8, -0.3, 0x6ab04a]] as const) oval(g, c, dx * k, y + dy, 1.7, 0.9);
    }
  }
  stroke(g, STEEL, 1.2, [[5, -8.2], [9.4, -14.4]]);
  stroke(g, light(STEEL), 0.6, [[5.2, -8.6], [9.2, -14.2]]);
}

/** A round flatbread or cake with `bites` taken from its right side: a pupusa, golden with char marks. */
export function drawPupusa(g: Ink, bites: number): void {
  g.clear();
  const rim: Dot[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    let r = 1;
    for (let b = 0; b < bites; b++) {
      const at = 0.1 - b * 0.62;
      const d = Math.abs(Math.atan2(Math.sin(a - at), Math.cos(a - at)));
      if (d < 0.36) r = Math.min(r, 0.52 + 0.1 * Math.sin(d * 14) + b * 0.02);
    }
    rim.push([Math.cos(a) * 7.4 * r, -6 + Math.sin(a) * 5.6 * r]);
  }
  shape(g, 0xc08a3e, rim.map(([x, y]) => [x + 0.4, y + 0.7]));
  shape(g, 0xf2cf86, rim);
  for (const [x, y, w] of [[-3.4, -7.6, 3], [-1, -4.4, 2.6], [-4.6, -5, 1.8]] as const) oval(g, 0xb8783a, x, y, w, w * 0.62, 0.8);
  if (bites > 0) oval(g, 0xfff0c8, 3 - bites * 0.8, -6 - bites * 0.6, 2.2, 3);
}

/** A green coconut with its top cut off, a straw and a paper umbrella. */
export function drawCoconut(g: Ink): void {
  g.clear();
  oval(g, 0x5f9a4a, 0, -5.6, 13.4, 12);
  oval(g, 0x7fba5f, -1.6, -6.4, 9, 9);
  oval(g, 0x9fd27a, -3.4, -8, 3.6, 4, 0.7);
  oval(g, 0xf6f0dc, 0, -10.6, 8.4, 3);
  oval(g, 0xd8ecec, 0, -10.4, 5.8, 1.8);
  stroke(g, 0xff8a8a, 1.1, [[0.8, -10.6], [3, -18], [5, -19]]);
  stroke(g, 0x9a6a3e, 0.6, [[-1.6, -10.6], [-5, -17.4]]);
  shape(g, 0xffb347, [[-5, -19.4], [-9.4, -15.4], [-5.2, -16], [-1.2, -17.2]]);
  shape(g, 0xff7f6a, [[-5, -19.4], [-5.2, -16], [-1.2, -17.2]]);
}

/** A slice of toast, browner as `done` rises from 0 to 1, with `jam` spread over it and `bites` taken from its top. */
export function drawToast(g: Ink, done: number, jam: number, bites: number): void {
  g.clear();
  const crust = mix(0xe8c088, 0x9a5a28, done);
  const crumb = mix(0xfbeccb, 0xe3a756, done);
  const top = (inset: number): Dot[] => {
    const pts: Dot[] = [[-6 + inset, 0 - inset], [6 - inset, 0 - inset], [6 - inset, -7], [7 - inset, -9], [6 - inset, -12 + inset]];
    for (let i = 0; i <= 10; i++) {
      const x = 5.4 - inset - (i / 10) * (10.8 - inset * 2);
      let y = -13.2 + inset;
      for (let b = 0; b < bites; b++) {
        const at = 3.2 - b * 3.2;
        const d = Math.abs(x - at);
        if (d < 2) y = Math.max(y, -8.6 + d * 1.4 + b * 0.4);
      }
      pts.push([x, y]);
    }
    pts.push([-6 + inset, -12 + inset], [-7 + inset, -9], [-6 + inset, -7]);
    return pts;
  };
  shape(g, dark(crust, 0.25), top(0).map(([x, y]) => [x + 0.8, y + 0.6]));
  shape(g, crust, top(0));
  shape(g, crumb, top(1.1));
  if (jam > 0.02) {
    const w = 8.6 * jam;
    oval(g, 0xb8324a, 0, -5.4, w, 7.6 * jam * (bites > 2 ? 0.7 : 1));
    oval(g, 0xe0566a, -1.2, -6.6, w * 0.5, 2.6 * jam, 0.8);
  }
}

/** A robe folded into a neat square and tied with ribbon, in its own light, dark and highlight colours. */
export function drawFolded(g: Ink, lit: number, shadow: number, trim: number): void {
  g.clear();
  oval(g, INK, 1, 0.4, 17, 4, 0.16);
  for (let i = 0; i < 4; i++) {
    const y = -i * 2.2;
    block(g, -0.8, y, 13 - i * 0.4, 2, 3.4, i % 2 === 0 ? lit : mix(lit, shadow, 0.25), shadow, mix(lit, WHITE, 0.25));
  }
  shape(g, trim, [[-1.8, 0], [0.2, 0], [0.2, -8.8], [-1.8, -8.8]]);
  shape(g, trim, [[-1.8, -8.8], [0.2, -8.8], [3.6, -10.5], [1.6, -10.5]]);
  shape(g, light(trim), [[-0.4, -9.8], [-4.4, -12.4], [-4, -8.8]]);
  shape(g, light(trim), [[0.4, -9.8], [4.6, -12.8], [4.8, -9]]);
  oval(g, trim, 0, -9.9, 2, 1.8);
}

/** A round hat box, its lid lifted by `open` from 0 to 1. */
export function drawHatBox(g: Ink, color: number, open: number): void {
  g.clear();
  oval(g, INK, 0.8, 0.5, 19, 5, 0.16);
  shape(g, color, [[-9, -9], [9, -9], [9, -1], [-9, -1]]);
  oval(g, color, 0, -1, 18, 4.6);
  shape(g, dark(color), [[2, -9], [9, -9], [9, -1], [5, 0.9], [2, 1.2]]);
  for (const x of [-6, -2.4]) shape(g, light(color, 0.4), [[x, -9], [x + 1.4, -9], [x + 1.4, 0.6], [x, 0.4]], 0.8);
  oval(g, 0x3a2a3a, 0, -9, 18, 4.6);
  if (open > 0.98) return;
  const y = -9 - open * 9;
  const tilt = open * 3;
  oval(g, dark(color, 0.34), tilt, y + 1, 20, 5.2);
  shape(g, light(color, 0.2), [[-10 + tilt, y], [10 + tilt, y], [10 + tilt, y - 2.4], [-10 + tilt, y - 2.4]]);
  oval(g, light(color, 0.2), tilt, y, 20, 5.2);
  oval(g, light(color, 0.42), tilt, y - 2.4, 20, 5.2);
  oval(g, GOLD, tilt, y - 3, 3.4, 1.8);
}

/** A hardware wallet: a dark slab with two buttons and a screen that glows by `glow`, 0 to 1. */
export function drawWallet(g: Ink, glow: number): void {
  g.clear();
  oval(g, INK, 0.8, 0.5, 10, 2.6, 0.18);
  shape(g, 0x1c222e, [[-5, 0], [5, 0], [5.6, -1], [5.6, -15], [5, -16], [-4.4, -16], [-5, -15]]);
  shape(g, 0x3f4e63, [[-5, -0.6], [4.4, -0.6], [4.4, -15.6], [-5, -15.6]]);
  shape(g, 0x55677f, [[-5, -0.6], [-3.8, -0.6], [-3.8, -15.6], [-5, -15.6]]);
  shape(g, 0x10141c, [[-3.6, -8], [3.4, -8], [3.4, -14.2], [-3.6, -14.2]]);
  if (glow > 0) {
    shape(g, 0x5fd3b0, [[-3.6, -8], [3.4, -8], [3.4, -14.2], [-3.6, -14.2]], 0.25 + glow * 0.5);
    stroke(g, 0xeafff6, 1.1, [[-1.8, -11], [-0.4, -9.7], [2, -12.8]], glow);
  }
  oval(g, 0xd9dde6, -1.8, -4.4, 2.6, 2.2);
  oval(g, GOLD, 1.8, -4.4, 2.6, 2.2);
}

/** The carton a hardware wallet is sold in, its flap lifted by `open` from 0 to 1. */
export function drawCarton(g: Ink, open: number): void {
  g.clear();
  oval(g, INK, 1.4, 0.4, 17, 4, 0.16);
  block(g, -1, 0, 13, 9, 4, 0x4f7fa8, 0x34587a, 0x2a3c50);
  shape(g, 0xdff0ff, [[-5.6, -2.6], [-0.6, -2.6], [-0.6, -6.6], [-5.6, -6.6]], 0.9);
  stroke(g, 0x34587a, 0.9, [[-4.4, -4.8], [-3.2, -3.6], [-1.6, -5.8]]);
  const lift = open * 6;
  shape(g, light(0x4f7fa8, 0.3), [[-7.5, -9], [5.5, -9], [9.5 + open * 2, -11 - lift], [-3.5 + open * 2, -11 - lift]]);
}

/** A play-sat ecash note, cream with a gold frame, for its value to be written on. */
export function drawNote(g: Ink, tint = 0xfff1d6): void {
  g.clear();
  shape(g, INK, [[-7, 3.9], [8, 3.9], [8, -3.5], [-7, -3.5]], 0.2);
  shape(g, 0xb8862f, [[-8, 4.2], [8, 4.2], [8, -4.2], [-8, -4.2]]);
  shape(g, tint, [[-7.4, 3.6], [7.4, 3.6], [7.4, -3.6], [-7.4, -3.6]]);
  stroke(g, GOLD, 0.6, [[-6.4, 2.6], [6.4, 2.6], [6.4, -2.6], [-6.4, -2.6], [-6.4, 2.6]], 0.9);
  for (const x of [-5.2, 5.2]) oval(g, GOLD, x, 0, 1.5, 1.5, 0.9);
}

/** Barber's scissors pointing left, their blades `open` apart from 0 to 1. */
export function drawScissors(g: Ink, open: number): void {
  g.clear();
  const a = 0.05 + open * 0.42;
  for (const s of [-1, 1] as const) {
    const tip: Dot = [-Math.cos(a) * 10, s * Math.sin(a) * 10];
    const heel: Dot = [Math.cos(a) * 5.6, -s * Math.sin(a) * 5.6 - s * 0.8];
    stroke(g, s < 0 ? light(STEEL) : STEEL, 1.5, [tip, [0, 0]]);
    stroke(g, 0x3a3640, 1.5, [[0, 0], heel]);
    hoop(g, 0x3a3640, 1.2, heel[0] + 1.6, heel[1], 4, 3.2);
  }
  oval(g, BRASS, 0, 0, 1.6, 1.6);
}

/** A comb, teeth down. */
export function drawComb(g: Ink, color = 0x8a4a2a): void {
  g.clear();
  shape(g, color, [[-7, -2.6], [7, -2.6], [7, -0.8], [-7, -0.8]]);
  for (let x = -6.6; x < 6.6; x += 1.3) shape(g, color, [[x, -0.9], [x + 0.7, -0.9], [x + 0.6, 2.4], [x + 0.1, 2.4]]);
  shape(g, light(color), [[-7, -2.6], [7, -2.6], [7, -2.1], [-7, -2.1]], 0.7);
}

/** A tinting brush loaded with hair colour. */
export function drawTintBrush(g: Ink, color: number): void {
  g.clear();
  stroke(g, 0x2a2a34, 1.6, [[1, 0], [10, 2.6]]);
  shape(g, 0x4a4a56, [[-1.6, -2], [1.4, -2], [1.4, 2], [-1.6, 2]]);
  shape(g, color, [[-1.6, -2.4], [-5.6, -2], [-5.2, 1.6], [-1.6, 2.4]]);
  shape(g, light(color), [[-1.8, -2.2], [-5.2, -1.8], [-5.1, -0.6], [-1.8, -0.8]], 0.8);
}

/** A barber's cape over someone sitting, `drop` from 0 (at the neck) to 1 (over the knees), swaying by `sway`. */
export function drawCape(g: Ink, drop: number, sway: number): void {
  g.clear();
  if (drop <= 0) return;
  const h = 22 * drop;
  const w = 9 + 10 * drop;
  const x = sway * 3;
  const y = -23;
  const hem: Dot[] = [];
  for (let i = 0; i <= 8; i++) hem.push([w - (i / 8) * w * 2 + x, y + h + Math.sin(i * 1.9 + sway * 4) * 1.1 + (i % 2) * 0.8]);
  shape(g, dark(0xf4f2ea, 0.22), [[-7.6, y - 1], [7.6, y - 1], ...hem.map(([hx, hy]) => [hx + 0.8, hy + 0.9] as const)]);
  shape(g, 0xf4f2ea, [[-7.6, y - 1], [7.6, y - 1], ...hem]);
  shape(g, 0xdcd6dc, [[0.6, y], [7.6, y - 1], ...hem.slice(0, 5)], 0.8);
  for (let i = 1; i < 8; i += 2) {
    const [hx, hy] = hem[i] ?? [0, 0];
    stroke(g, 0x5fa8c8, 1, [[(hx - x) * 0.42, y + 0.6], [hx, hy - 0.8]], 0.55);
  }
  shape(g, 0xe0574b, [[-7.8, y - 2.2], [7.8, y - 2.2], [7.4, y + 0.6], [-7.4, y + 0.6]]);
}

/** A book: shut at `open` 0 and lying open at 1, with a page turning by `turn` from 0 to 1. */
export function drawBook(g: Ink, cover: number, open: number, turn = 0): void {
  g.clear();
  if (open < 0.06) {
    shape(g, dark(cover), [[-4.4, 0.6], [5.2, 0.6], [5.2, -12], [-4.4, -12]]);
    shape(g, cover, [[-5, 0], [4.4, 0], [4.4, -12.6], [-5, -12.6]]);
    shape(g, 0xf4ead2, [[4.4, -0.8], [5, -0.6], [5, -12], [4.4, -11.8]]);
    stroke(g, GOLD, 0.7, [[-3.2, -10.4], [2.8, -10.4]]);
    stroke(g, GOLD, 0.7, [[-3.2, -8.6], [1.4, -8.6]]);
    return;
  }
  const w = 10 * open;
  const up = (1 - open) * 2.4;
  shape(g, dark(cover, 0.2), [[-w - 0.8, 0.8 - up], [0, 1.8], [w + 0.8, 0.8 - up], [w + 0.8, -9.4 - up], [0, -8.4], [-w - 0.8, -9.4 - up]]);
  shape(g, 0xfbf3de, [[-w, 0 - up], [0, 1], [0, -8.6], [-w, -9.6 - up]]);
  shape(g, 0xefe2c4, [[0, 1], [w, 0 - up], [w, -9.6 - up], [0, -8.6]]);
  for (let i = 0; i < 4; i++) {
    const y = -7.6 + i * 1.9;
    stroke(g, 0x8a7a6a, 0.5, [[-w + 1.4, y - up * 0.8 + 0.1], [-1.4, y + 0.8]], 0.7);
    stroke(g, 0x8a7a6a, 0.5, [[1.4, y + 0.8], [w - 1.8, y - up * 0.8 + 0.1]], 0.6);
  }
  if (turn > 0.02 && turn < 0.98) {
    const a = Math.PI * turn;
    const x = Math.cos(a) * w;
    const lift = Math.sin(a) * 6;
    shape(g, 0xfffaf0, [[0, 1], [x, -lift], [x, -9.6 - lift], [0, -8.6]]);
    stroke(g, 0xd8c8a8, 0.5, [[x, -lift], [x, -9.6 - lift]]);
  }
  stroke(g, dark(cover, 0.1), 0.7, [[0, 1], [0, -8.6]], 0.6);
}

/** A notice on paper with a pin at its top, curling at the foot by `curl` from -1 to 1. */
export function drawNotice(g: Ink, paper: number, curl: number): void {
  g.clear();
  shape(g, INK, [[-4, 1], [5.4, 1], [5.4, -12], [-4, -12]], 0.2);
  shape(g, paper, [[-5, 0 + curl], [0, 0.8 + curl * 1.6], [5, 0 + curl], [5, -13], [-5, -13]]);
  shape(g, dark(paper, 0.14), [[-5, 0 + curl], [0, 0.8 + curl * 1.6], [5, 0 + curl], [5, -2.4], [-5, -2.4]]);
  for (let i = 0; i < 4; i++) stroke(g, 0x5a5a7a, 0.7, [[-3.4, -10 + i * 2.1], [i === 3 ? 0.4 : 3.2, -10 + i * 2.1]], 0.7);
  oval(g, 0xe0574b, 0, -12.4, 2.4, 2.4);
  oval(g, WHITE, -0.4, -12.9, 0.8, 0.8, 0.7);
}

/** A long match, its head at the top; burning once `lit`. */
export function drawMatch(g: Ink, lit: boolean): void {
  g.clear();
  stroke(g, 0xe8cc9a, 1.2, [[0, 3], [0, -8]]);
  oval(g, lit ? 0x3a2a2a : 0xc8404a, 0, -8.6, 2, 2.6);
}

/** A flame standing on the origin, `k` times its usual size, leaning by `lean`. */
export function drawFlame(g: Ink, k: number, lean: number): void {
  g.clear();
  if (k <= 0) return;
  for (const [r, a] of [[12, 0.08], [7, 0.14]] as const) oval(g, 0xffd890, lean * k, -3.4 * k, r * k, r * 1.1 * k, a);
  shape(g, 0xff9a3a, [[-1.9 * k, -1.2 * k], [-1.4 * k, -3.8 * k], [lean * k, -8.4 * k], [1.5 * k, -3.8 * k], [1.9 * k, -1.2 * k], [0, 0]]);
  shape(g, 0xffd860, [[-1.2 * k, -1.2 * k], [-0.8 * k, -3.2 * k], [lean * 0.6 * k, -6 * k], [0.9 * k, -3 * k], [1.2 * k, -1.2 * k], [0, -0.3 * k]]);
  shape(g, 0xfff8e0, [[-0.6 * k, -1 * k], [lean * 0.3 * k, -3.6 * k], [0.6 * k, -1 * k]]);
}

/** A clay lamp with oil in it; its wick burns at the right-hand lip. */
export function drawClayLamp(g: Ink, oil: number): void {
  g.clear();
  oval(g, INK, 0.4, 0.5, 11, 3, 0.2);
  shape(g, 0xa8522e, [[-5.4, -3.6], [5.2, -3.6], [7.4, -4.6], [4, -0.8], [1.8, 0], [-2.4, 0], [-4.4, -1]]);
  shape(g, 0x7a3620, [[0.8, -3.6], [5.2, -3.6], [7.4, -4.6], [4, -0.8], [1.8, 0], [0.8, 0]]);
  oval(g, 0xc86a3e, 0, -3.7, 11, 3.2);
  oval(g, 0x5a2a18, 0, -3.6, 8.8, 2.2);
  if (oil > 0.02) oval(g, 0xe8b848, 0, -3.5, 8.4 * oil, 1.9 * oil);
  stroke(g, 0xf4ead2, 0.9, [[2.4, -3.6], [6.6, -5]]);
}

/** A small brass pot for oil, tipped by its holder. */
export function drawOilPot(g: Ink): void {
  g.clear();
  oval(g, dark(BRASS), 0, -3.4, 8.4, 7.4);
  oval(g, BRASS, -0.6, -3.8, 7.2, 6.4);
  oval(g, light(BRASS, 0.5), -2, -5, 2, 2.4, 0.8);
  shape(g, BRASS, [[-2.2, -6.6], [2.2, -6.6], [2.8, -8.8], [-2.8, -8.8]]);
  shape(g, BRASS, [[-3.4, -5], [-8.2, -8], [-7.4, -9], [-2.8, -6.6]]);
}

/** A kettle with its spout to the left. */
export function drawKettle(g: Ink, color: number): void {
  g.clear();
  oval(g, INK, 0.4, 0.3, 15, 3.4, 0.2);
  shape(g, color, [[-7, -1], [7, -1], [6.4, -6.4], [3.8, -9.6], [-3.8, -9.6], [-6.4, -6.4]]);
  shape(g, dark(color), [[1.6, -1], [7, -1], [6.4, -6.4], [3.8, -9.6], [1.6, -9.6]]);
  shape(g, light(color, 0.5), [[-5.4, -3], [-4.2, -3], [-3, -8.4], [-4.4, -7]], 0.7);
  shape(g, color, [[-5.8, -3.4], [-11.4, -9.2], [-9.8, -10], [-5.6, -6.6]]);
  oval(g, dark(color, 0.2), 0, -9.6, 7.8, 2.2);
  oval(g, INK, 0, -11, 2.2, 2);
  stroke(g, 0x2a2a30, 1.5, [[-5, -9], [-4.4, -14], [0, -15.8], [4.4, -14], [5, -9]]);
}

/** A frying pan with its handle to the right. */
export function drawPan(g: Ink): void {
  g.clear();
  stroke(g, 0x2a2a30, 2.2, [[8, -2.2], [18, -4.6]]);
  stroke(g, 0x5a4a3a, 1.6, [[12, -3.2], [18, -4.6]]);
  oval(g, 0x2a2a32, 0, -1.2, 20, 6);
  oval(g, 0x4a4a56, 0, -2.2, 20, 6);
  oval(g, 0x33333e, 0, -2, 17, 4.6);
  oval(g, 0x5a5a68, -3.4, -2.8, 6, 1.2, 0.7);
}

/** A cooking pot of broth, its surface at `level` from 0 to 1. */
export function drawPot(g: Ink, color: number, broth: number): void {
  g.clear();
  oval(g, INK, 0.4, 0.4, 18, 4, 0.2);
  for (const s of [-1, 1]) stroke(g, 0x2a2a30, 1.8, [[s * 8.4, -8], [s * 11.6, -8.4], [s * 11.6, -6.4], [s * 8.4, -6]]);
  shape(g, color, [[-9, -10], [9, -10], [8.4, -0.8], [-8.4, -0.8]]);
  oval(g, color, 0, -0.8, 16.8, 4);
  shape(g, dark(color), [[2.4, -10], [9, -10], [8.4, -0.8], [4.6, 0.8], [2.4, 1]]);
  shape(g, light(color, 0.5), [[-7.4, -8.6], [-5.8, -8.4], [-5.8, -1.4], [-7, -1.4]], 0.7);
  oval(g, light(color, 0.4), 0, -10, 18, 5);
  oval(g, broth, 0, -9.8, 15.8, 4);
  oval(g, light(broth, 0.4), -3, -10.4, 5, 1, 0.8);
}

/** The lid of a pot, drawn `up` above the pot's foot, where it lies when the pot is closed. */
export function drawLid(g: Ink, color: number, up: number): void {
  g.clear();
  oval(g, dark(color), 0, 0.6 - up, 18.6, 5.4);
  oval(g, color, 0, -0.4 - up, 18.6, 5.4);
  oval(g, light(color, 0.3), -1.6, -1.2 - up, 11, 2.8);
  oval(g, INK, 0, -3 - up, 3.6, 3);
}

/** A ladle hanging down from the hand that holds it at the origin. */
export function drawLadle(g: Ink, full: boolean): void {
  g.clear();
  stroke(g, STEEL, 1.4, [[0, 0], [-1, 10]]);
  shape(g, dark(STEEL, 0.2), [[-5, 9.4], [2.6, 9.4], [1.2, 13], [-3.6, 13]]);
  oval(g, light(STEEL, 0.4), -1.2, 9.4, 7.6, 2.2);
  if (full) oval(g, 0xe8a04a, -1.2, 9.4, 6, 1.6);
}

/** A jar of berry jam with a cloth lid. */
export function drawJam(g: Ink): void {
  g.clear();
  shape(g, 0xb8324a, [[-3.6, 0], [3.6, 0], [3.8, -6.6], [-3.8, -6.6]]);
  shape(g, 0xe8f0f4, [[-3.8, -0.4], [-2.6, -0.4], [-2.6, -6.2], [-3.8, -6.2]], 0.5);
  shape(g, 0xf8f0dc, [[-2.2, -1.6], [2.2, -1.6], [2.2, -4.6], [-2.2, -4.6]]);
  shape(g, 0xe0574b, [[-4.8, -5.8], [4.8, -5.8], [3.6, -8.6], [-3.6, -8.6]]);
  oval(g, 0xf08a7a, 0, -8.6, 7.2, 2);
}

/** A table knife pointing left. */
export function drawKnife(g: Ink): void {
  g.clear();
  shape(g, light(STEEL), [[0, -1], [-9, -0.8], [-10, 0.2], [-8, 1], [0, 1]]);
  shape(g, 0x6a4030, [[0, -1.2], [7, -1.2], [7.6, 0], [7, 1.2], [0, 1.2]]);
}

/** A padlock about its middle, its shackle raised by `open` from 0 to 1. */
export function drawPadlock(g: Ink, open: number): void {
  g.clear();
  const y = -open * 3.4;
  stroke(g, 0x8a5a14, 3.2, [[-3.4, -1], [-3.4, -5 + y], [-1.8, -7.6 + y], [1.8, -7.6 + y], [3.4, -5 + y], [3.4, open > 0.4 ? -4.4 + y : -1]]);
  stroke(g, STEEL, 2, [[-3.4, -1], [-3.4, -5 + y], [-1.8, -7.6 + y], [1.8, -7.6 + y], [3.4, -5 + y], [3.4, open > 0.4 ? -4.4 + y : -1]]);
  shape(g, 0x8a5a14, [[-6, -2], [6, -2], [6, 7.4], [-6, 7.4]]);
  shape(g, GOLD, [[-5.2, -1.2], [5.2, -1.2], [5.2, 6.6], [-5.2, 6.6]]);
  shape(g, 0xe0a63f, [[1.4, -1.2], [5.2, -1.2], [5.2, 6.6], [1.4, 6.6]]);
  oval(g, INK, 0, 1.8, 2.6, 2.6);
  shape(g, INK, [[-0.8, 2], [0.8, 2], [1.1, 5], [-1.1, 5]]);
}

/** A TV remote with a red button, pointing left. */
export function drawRemote(g: Ink, pressed: boolean): void {
  g.clear();
  shape(g, 0x1c1e26, [[-6, -2], [6, -2], [6, 2], [-6, 2]]);
  shape(g, 0x3a3e4a, [[-6, -2], [6, -2], [6, -0.6], [-6, -0.6]]);
  oval(g, pressed ? 0xff8a7a : 0xe0473b, -3.6, -0.8, 1.8, 1.6);
  for (const x of [-0.6, 1.6, 3.8]) oval(g, 0x9aa0ac, x, -0.8, 1.2, 1);
}

/** A cream envelope-sized panel with a heartbeat running across it, `t` from 0 to 1 along the line. */
export function drawPulse(g: Ink, t: number): void {
  g.clear();
  shape(g, INK, [[-17, 8], [17, 8], [17, -8], [-17, -8]], 0.9);
  shape(g, 0x14283a, [[-16, 7], [16, 7], [16, -7], [-16, -7]]);
  for (let x = -12; x < 16; x += 4) stroke(g, 0x2a4a5e, 0.4, [[x, 7], [x, -7]], 0.7);
  const beat = (x: number): number => {
    const u = (((x + 16) % 11) + 11) % 11;
    if (u < 4) return 0;
    if (u < 5) return -1.4 * (u - 4);
    if (u < 6) return -1.4 + 4.4 * (u - 5);
    if (u < 7) return 3 - 9 * (u - 6);
    if (u < 8) return -6 + 7.4 * (u - 7);
    return u < 9 ? 1.4 - 1.4 * (u - 8) : 0;
  };
  const line: Dot[] = [];
  const to = -15 + 30 * t;
  for (let x = -15; x <= to; x += 0.5) line.push([x, beat(x)]);
  if (line.length < 2) return;
  stroke(g, 0x5fffc0, 2.6, line, 0.2);
  stroke(g, 0x5fd3b0, 1.1, line);
  const [x, y] = line[line.length - 1] ?? [0, 0];
  oval(g, 0xeafff6, x, y, 2.2, 2.2);
}

/** A green cross that says someone is being made better. */
export function drawCross(g: Ink): void {
  g.clear();
  shape(g, INK, [[-1.9, -4.2], [1.9, -4.2], [1.9, -1.9], [4.2, -1.9], [4.2, 1.9], [1.9, 1.9], [1.9, 4.2], [-1.9, 4.2], [-1.9, 1.9], [-4.2, 1.9], [-4.2, -1.9], [-1.9, -1.9]]);
  shape(g, 0x5fe0a8, [[-1.3, -3.6], [1.3, -3.6], [1.3, -1.3], [3.6, -1.3], [3.6, 1.3], [1.3, 1.3], [1.3, 3.6], [-1.3, 3.6], [-1.3, 1.3], [-3.6, 1.3], [-3.6, -1.3], [-1.3, -1.3]]);
}
