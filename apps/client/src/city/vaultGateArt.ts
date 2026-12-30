// The Mint's vault gate: a round steel door as thick as a strongroom's, set in a granite portal on the east side of the
// hall, where pockets are emptied. The building shows it shut; while someone uses it, it is drawn again over that, open.
import { MINT_HALL, VAULT_GATE } from '@byzantine-council/shared/city';
import { ART_SCALE, TALL } from '../game/iso.js';
import { P, fan, prism } from '../game/isoShapes.js';
import { lit, mix, shade } from '../game/palette.js';
import { outOf, solidOf } from '../game/solid.js';
import { toned, type G, type Pt, type V3 } from './scrapShapes.js';
import { letters, lettersAspect } from './strokeFont.js';

/** How the hall's walls stand on its plinth: how far in from the edge, in tiles, and how high up, in art pixels. */
export const HALL_PLINTH = { inset: 0.5, high: 14 } as const;

const STONE = 0xa7a3ad;
const STEEL = 0xa3abb6;
const DARK = 0x2b2c36;
const BRASS = 0xe2b65a;
const GOLD = 0xffd27a;
const LAMP = 0xffdf98;

const MID = VAULT_GATE.y;
const EDGE = MINT_HALL.box.c1 + 0.95;
const WALL = EDGE - HALL_PLINTH.inset;
const FRONT = MINT_HALL.box.r1 + 0.95;
const FOOT = HALL_PLINTH.high;

// The round door: its radius and thickness in tiles, and the height of its middle in art pixels.
const R = 0.98;
const THICK = 0.14;
const HUB = FOOT + 7 + R * TALL;
const FACETS = 40;
// How far out from the wall each part stands, in tiles.
const OUT = { plate: 0.06, jamb: 0.21, lintel: 0.27, cornice: 0.33 } as const;
const HALF = { plate: 1.12, jamb: 1.4, lintel: 1.46, cornice: 1.52 } as const;
const LINTEL = { from: HUB + R * TALL + 7, to: HUB + R * TALL + 24 } as const;
// The hinge is on the side away from the viewer, so the open door stands behind whoever uses it and hides nothing.
const HINGE = R * 1.03;
const WIDE_OPEN = 1.42;
// Toward the viewer of the city, for leaving out the parts of the rim that face away.
const EYE: V3 = [0.612, 0.612, 0.5];
// The hall stands between the gate and the sun, so its colours are a little in the shade.
const dim = (color: number): number => shade(color, 0.22);

/** The middle of the gate's opening, where coins go in: tiles east and south, art pixels up. */
export const VAULT_MOUTH = Object.freeze({ x: WALL + OUT.plate + 0.05, y: MID, z: HUB });

// A place on the gate as someone facing it sees it: `u` tiles to the right of its middle, `z` up, `out` from the wall.
const at = (u: number, z: number, out: number): Pt => P(WALL + out, MID - u, z);

const quad = (g: G, color: number, u0: number, u1: number, z0: number, z1: number, out: number, alpha = 1): void => {
  fan(g, color, [at(u0, z0, out), at(u1, z0, out), at(u1, z1, out), at(u0, z1, out)], alpha);
};

const round = (put: (u: number, z: number) => Pt, r: number, u = 0, z = HUB, n = FACETS): Pt[] =>
  Array.from({ length: n }, (_, i) => put(u + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r * TALL));

// A flat hoop, as a strip of facets so that it is open in the middle.
function hoop(g: G, color: number, put: (u: number, z: number) => Pt, outer: number, inner: number, n = 28): void {
  const [a, b] = [round(put, outer, 0, HUB, n), round(put, inner, 0, HUB, n)];
  a.forEach((p, i) => {
    const j = (i + 1) % n;
    fan(g, color, [p, a[j] ?? p, b[j] ?? p, b[i] ?? p]);
  });
}

// A box standing out from the wall between two heights.
const jut = (g: G, u0: number, u1: number, z0: number, z1: number, out: number, color: number, from = 0): void => {
  prism(g, WALL + from, MID - u1, WALL + out, MID - u0, z0, z1 - z0, color, lit(color, 0.22));
};

/** Draws the gate shut, with its step and the plaque on the hall's front that points round the corner to it. */
export function drawVaultGate(g: G): void {
  drawVaultDoor(g);
  apron(g);
  plaque(g);
}

/** Draws the portal and its door, swung `open` from 0 to 1 with the wheel turned by `turn` radians. */
export function drawVaultDoor(g: G, open = 0, turn = 0): void {
  if (open > 0) spill(g, open);
  jut(g, -HALF.plate, HALF.plate, FOOT, LINTEL.from, OUT.plate, 0x6d7480);
  const face = OUT.plate + 0.004;
  for (const u of [-1, 1]) for (let i = 0; i < 7; i++) rivet(g, u * (HALF.plate - 0.09), FOOT + 8 + (i * (LINTEL.from - FOOT - 16)) / 6, face);
  const flat = (u: number, z: number): Pt => at(u, z, face);
  for (const [r, color] of [[R + 0.1, DARK], [R + 0.075, dim(lit(STEEL, 0.25))], [R + 0.02, DARK]] as const) fan(g, color, round(flat, r));
  if (open > 0) strongroom(g, flat);
  jamb(g, 1);
  const swing = open * WIDE_OPEN;
  hinges(g);
  door(g, swing, turn);
  jamb(g, -1);
  lintel(g);
}

function rivet(g: G, u: number, z: number, out: number, r = 0.032): void {
  fan(g, dim(0x4b505a), round((a, b) => at(a, b, out), r, u, z, 8));
  fan(g, dim(0xd9dfe7), round((a, b) => at(a, b, out), r * 0.5, u - r * 0.25, z + r * 10, 6));
}

const VAULT_LANTERN_SIDES = [1, -1] as const;

/** Positions of the two lanterns beside the Mint's vault gate, in tiles (`x`, `y`) and art pixels up (`z`). */
export function vaultLanterns(): readonly { readonly x: number; readonly y: number; readonly z: number }[] {
  const z = LINTEL.from - 27 + 7;
  const far = OUT.jamb + 0.15;
  return VAULT_LANTERN_SIDES.map((side) => {
    const mid = (side * (HALF.plate + HALF.jamb)) / 2;
    return { x: WALL + far, y: MID - mid, z };
  });
}

// A granite pier beside the door, in courses, with a lantern on it: the near one has the coin slot, the far one the keypad.
function jamb(g: G, side: -1 | 1): void {
  const [u0, u1] = side > 0 ? [HALF.plate, HALF.jamb] : [-HALF.jamb, -HALF.plate];
  outOf('stone', () => { jut(g, u0, u1, FOOT, LINTEL.from, OUT.jamb, STONE); });
  const face = OUT.jamb + 0.004;
  for (let z = FOOT + 15; z < LINTEL.from - 4; z += 15) quad(g, dim(shade(STONE, 0.4)), u0, u1, z - 0.5, z + 0.5, face);
  quad(g, dim(lit(STONE, 0.3)), u0, u0 + 0.025, FOOT, LINTEL.from, face, 0.7);
  const mid = (u0 + u1) / 2;
  if (side > 0) {
    quad(g, DARK, mid - 0.09, mid + 0.09, 43, 63, face);
    quad(g, 0x7fe0a8, mid - 0.065, mid + 0.065, 56, 60.5, face + 0.002);
    for (let i = 0; i < 9; i++) quad(g, 0xc4cad3, mid - 0.06 + (i % 3) * 0.045, mid - 0.03 + (i % 3) * 0.045, 45 + Math.floor(i / 3) * 3.4, 47.2 + Math.floor(i / 3) * 3.4, face + 0.002);
  } else {
    quad(g, dim(BRASS), mid - 0.085, mid + 0.085, 45, 62, face);
    quad(g, DARK, mid - 0.018, mid + 0.018, 48, 59, face + 0.002);
  }
  lantern(g, mid, LINTEL.from - 27);
}

function lantern(g: G, u: number, z: number): void {
  const [near, far] = [OUT.jamb, OUT.jamb + 0.15];
  jut(g, u - 0.025, u + 0.025, z + 13, z + 15, far, DARK, near);
  jut(g, u - 0.07, u + 0.07, z, z + 1.8, far, DARK, near + 0.02);
  jut(g, u - 0.055, u + 0.055, z + 1.8, z + 11.5, far - 0.015, 0x3a3640, near + 0.035);
  quad(g, LAMP, u - 0.042, u + 0.042, z + 2.8, z + 10.6, far - 0.011);
  fan(g, lit(LAMP, 0.3), [P(WALL + near + 0.05, MID - u + 0.059, z + 2.8), P(WALL + far - 0.028, MID - u + 0.059, z + 2.8), P(WALL + far - 0.028, MID - u + 0.059, z + 10.6), P(WALL + near + 0.05, MID - u + 0.059, z + 10.6)]);
  jut(g, u - 0.08, u + 0.08, z + 11.5, z + 13.4, far + 0.01, DARK, near + 0.01);
  // Its glow would lie on the sunlit wall like a disc; seen from a car, it only shows after dark.
  if (solidOf(g) === null) return;
  const light = at(u, z + 7, far);
  g.fillStyle(LAMP, 0.14);
  g.fillCircle(light.x, light.y, 17 * ART_SCALE);
}

// The lintel with the gate's name on it in gold between two coins, under a cornice.
function lintel(g: G): void {
  outOf('stone', () => { jut(g, -HALF.lintel, HALF.lintel, LINTEL.from, LINTEL.to, OUT.lintel, STONE); });
  quad(g, dim(shade(STONE, 0.35)), -HALF.lintel, HALF.lintel, LINTEL.from, LINTEL.from + 1.6, OUT.lintel + 0.004);
  const face = OUT.lintel + 0.006;
  const [z0, z1] = [LINTEL.from + 2.6, LINTEL.to - 1.4];
  quad(g, dim(BRASS), -0.82, 0.82, z0, z1, face);
  quad(g, 0x2c2438, -0.79, 0.79, z0 + 1, z1 - 1, face + 0.002);
  const high = z1 - z0 - 4.4;
  const wide = (high * lettersAspect('VAULT')) / TALL;
  letters(g, 'VAULT', (u, v) => at((u - 0.5) * wide, z0 + 2.2 + v * high, face + 0.006), 2.1, GOLD);
  for (const u of [-1.14, 1.14]) {
    const coin = (r: number, color: number): void => { fan(g, color, round((a, b) => at(a, b, face), r, u, (z0 + z1) / 2, 16)); };
    coin(0.17, 0xa9772c);
    coin(0.145, dim(GOLD));
    coin(0.095, 0xd79a3a);
  }
  outOf('stone', () => { jut(g, -HALF.cornice, HALF.cornice, LINTEL.to, LINTEL.to + 4, OUT.cornice, lit(STONE, 0.16)); });
}

// Two steel knuckles the door turns on.
function hinges(g: G): void {
  for (const z of [-0.5, 0.5]) jut(g, HINGE - 0.02, HINGE + 0.1, HUB + z * R * TALL - 6, HUB + z * R * TALL + 6, OUT.plate + THICK + 0.03, 0x5d626d, OUT.plate);
}

// The door itself, swung out by `swing` radians. Past half way it shows its back, where the bolts are worked.
function door(g: G, swing: number, turn: number): void {
  const [cos, sin] = [Math.cos(swing), Math.sin(swing)];
  const base = OUT.plate + 0.01;
  // A point of the door: across and up it as it stands shut, and `d` tiles out from its back.
  const on = (u: number, z: number, d: number): Pt => at(HINGE - (HINGE - u) * cos + d * sin, z, base + (HINGE - u) * sin + d * cos);
  const solid = solidOf(g) !== null;
  for (let i = 0; i < FACETS; i++) {
    const [a, b] = [(i / FACETS) * Math.PI * 2, ((i + 1) / FACETS) * Math.PI * 2];
    const mid = (a + b) / 2;
    const n: V3 = [-Math.cos(mid) * sin, -Math.cos(mid) * cos, Math.sin(mid)];
    if (!solid && n[0] * EYE[0] + n[1] * EYE[1] + n[2] * EYE[2] <= 0) continue;
    const rim = (t: number, d: number): Pt => on(Math.cos(t) * R, HUB + Math.sin(t) * R * TALL, d);
    fan(g, toned(STEEL, n), [rim(a, 0), rim(b, 0), rim(b, THICK), rim(a, THICK)]);
    // The bolts that shoot into the frame, let into the rim.
    if (i % 4 === 1) fan(g, toned(0xe7ecf2, n), [rim(a, THICK * 0.3), rim(b, THICK * 0.3), rim(b, THICK * 0.72), rim(a, THICK * 0.72)]);
  }
  if (cos >= sin) outside(g, on, turn);
  else inside(g, on);
}

type OnDoor = (u: number, z: number, d: number) => Pt;

function outside(g: G, on: OnDoor, turn: number): void {
  const face = (d: number) => (u: number, z: number): Pt => on(u, z, THICK + d);
  const skin = face(0);
  for (const [r, color] of [[R, STEEL], [R * 0.9, shade(STEEL, 0.3)], [R * 0.865, lit(STEEL, 0.14)], [R * 0.56, shade(STEEL, 0.26)], [R * 0.525, STEEL]] as const) fan(g, dim(color), round(skin, r));
  // Straps from the hinges across the door, under the wheel.
  for (const k of [-0.5, 0.5]) {
    const z = HUB + k * R * TALL;
    fan(g, dim(0x6a707c), [skin(0.2, z - 4), skin(R * 0.84, z - 4.6), skin(R * 0.84, z + 4.6), skin(0.2, z + 4)]);
    for (const u of [0.34, 0.56, 0.76]) fan(g, dim(0xdfe4ea), round(skin, 0.028, u, z, 8));
  }
  for (let i = 0; i < 14; i++) {
    const t = ((i + 0.5) / 14) * Math.PI * 2;
    // None where a strap crosses the ring of them.
    if (Math.cos(t) > 0 && Math.abs(Math.abs(Math.sin(t)) * 0.75 - 0.5) < 0.16) continue;
    const [u, z] = [Math.cos(t) * R * 0.75, HUB + Math.sin(t) * R * 0.75 * TALL];
    fan(g, dim(0x555b66), round(skin, 0.045, u, z, 10));
    fan(g, dim(0xeef2f6), round(skin, 0.022, u - 0.01, z + 0.5, 8));
  }
  // The sky caught along the upper left of the plate.
  const arc = (r: number, from: number, to: number): Pt[] => Array.from({ length: 9 }, (_, i) => {
    const t = from + ((to - from) * i) / 8;
    return skin(Math.cos(t) * r, HUB + Math.sin(t) * r * TALL);
  });
  fan(g, 0xffffff, [...arc(R * 0.97, Math.PI * 0.56, Math.PI * 1.02), ...arc(R * 0.91, Math.PI * 1.02, Math.PI * 0.56)], 0.3);
  wheel(g, on, turn);
}

// The brass wheel standing off the door on its spindle, with a grip at the end of each spoke.
function wheel(g: G, on: OnDoor, turn: number): void {
  const off = THICK + 0.11;
  const put = (u: number, z: number): Pt => on(u, z, off);
  const skin = (u: number, z: number): Pt => on(u, z, THICK + 0.004);
  fan(g, 0x1f1a2a, round(skin, R * 0.4, 0.03, HUB - 2.4, 24), 0.28);
  fan(g, dim(0x7a5a26), round((u, z) => on(u, z, THICK + 0.05), R * 0.13, 0, HUB, 14));
  const r = R * 0.36;
  for (let i = 0; i < 5; i++) {
    const t = (i / 5) * Math.PI * 2 + Math.PI / 2 + turn;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const spot = (far: number, side: number): Pt => put(c * far - s * side, HUB + (s * far + c * side) * TALL);
    fan(g, dim(mix(BRASS, 0x7a5a26, 0.25)), [spot(0.04, -0.026), spot(r * 1.22, -0.022), spot(r * 1.22, 0.022), spot(0.04, 0.026)]);
    fan(g, dim(lit(BRASS, 0.25)), round(put, 0.042, c * r * 1.26, HUB + s * r * 1.26 * TALL, 8));
  }
  hoop(g, dim(shade(BRASS, 0.35)), put, r + 0.035, r - 0.035);
  hoop(g, dim(lit(BRASS, 0.3)), put, r + 0.022, r);
  fan(g, dim(BRASS), round(put, R * 0.1, 0, HUB, 14));
  fan(g, dim(lit(BRASS, 0.45)), round(put, R * 0.045, -0.015, HUB + 0.8, 10));
}

// The back of the door: a brass gear ring and the bars it drives out to the bolts.
function inside(g: G, on: OnDoor): void {
  const skin = (u: number, z: number): Pt => on(u, z, 0);
  fan(g, STEEL, round(skin, R));
  fan(g, shade(STEEL, 0.28), round(skin, R * 0.93));
  fan(g, mix(shade(STEEL, 0.12), GOLD, 0.16), round(skin, R * 0.89));
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const spot = (far: number, side: number): Pt => skin(c * far - s * side, HUB + (s * far + c * side) * TALL);
    fan(g, 0x5c626e, [spot(R * 0.36, -0.05), spot(R * 0.97, -0.05), spot(R * 0.97, 0.05), spot(R * 0.36, 0.05)]);
    fan(g, 0xe4e9ef, [spot(R * 0.38, 0.005), spot(R * 0.97, 0.005), spot(R * 0.97, 0.032), spot(R * 0.38, 0.032)]);
  }
  hoop(g, 0x8a6426, skin, R * 0.5, R * 0.34);
  hoop(g, BRASS, skin, R * 0.47, R * 0.38);
  fan(g, 0x454a55, round(skin, R * 0.2));
  fan(g, lit(BRASS, 0.2), round(skin, R * 0.12));
}

// Behind the door: a deep warm room with shelves of coins, seen through the round opening.
function strongroom(g: G, put: (u: number, z: number) => Pt): void {
  fan(g, 0x2a1a12, round(put, R));
  for (const [k, color, alpha] of [[0.94, 0x5a3a1a, 0.8], [0.74, 0xa8742a, 0.55], [0.5, GOLD, 0.45], [0.26, 0xfff0c0, 0.55]] as const) fan(g, color, round(put, R * k), alpha);
  for (const row of [-0.62, -0.2, 0.24, 0.62]) {
    const z = HUB + row * R * TALL;
    const half = R * Math.sqrt(1 - row * row) * 0.95;
    fan(g, 0x5a3820, [put(-half, z - 1.8), put(half, z - 1.8), put(half, z), put(-half, z)]);
    for (let u = -half + 0.07; u < half - 0.13; u += 0.15) {
      const coins = 2 + (Math.abs(Math.round((u * 3 + row) * 17)) % 4);
      for (let i = 0; i < coins; i++) fan(g, i % 2 === 0 ? 0xe9a93a : 0xffe09a, [put(u, z + i * 1.9), put(u + 0.12, z + i * 1.9), put(u + 0.12, z + i * 1.9 + 1.5), put(u, z + i * 1.9 + 1.5)]);
    }
  }
}

// The gold light that falls out over the step and the pavement.
function spill(g: G, open: number): void {
  for (const [reach, half, alpha] of [[1.5, 1.35, 0.13], [1, 1.05, 0.16], [0.55, 0.85, 0.2]] as const) {
    fan(g, GOLD, [P(EDGE + 0.02, MID - 0.75), P(EDGE + reach, MID - half), P(EDGE + reach, MID + half), P(EDGE + 0.02, MID + 0.75)], alpha * open);
  }
}

// Steel plate over the plinth before the door, and one stone step up to it from the pavement.
function apron(g: G): void {
  const top = (x0: number, x1: number, half: number, z: number, color: number): void => {
    fan(g, color, [P(x0, MID - half, z), P(x1, MID - half, z), P(x1, MID + half, z), P(x0, MID + half, z)]);
  };
  top(WALL + OUT.jamb, EDGE - 0.02, 0.98, FOOT + 0.15, 0x7d828e);
  for (let y = -0.9; y < 0.92; y += 0.15) fan(g, 0xaab0ba, [P(WALL + 0.27, MID + y, FOOT + 0.2), P(WALL + 0.33, MID + y - 0.05, FOOT + 0.2), P(EDGE - 0.1, MID + y + 0.02, FOOT + 0.2), P(EDGE - 0.12, MID + y + 0.05, FOOT + 0.2)], 0.7);
  outOf('stone', () => { prism(g, EDGE, MID - 0.8, EDGE + 0.19, MID + 0.8, 0, FOOT / 2, 0xc8bca8, 0xe6dac6); });
}

// A bronze plaque on the plinth under the hall's front that points round the corner, clear of the street lamp before it.
function plaque(g: G): void {
  const [x0, x1] = [EDGE - 2.78, EDGE - 1.34];
  const [z0, z1] = [2.4, 12];
  prism(g, x0, FRONT, x1, FRONT + 0.03, z0, z1 - z0, 0x4a3430, 0x7a5a3c);
  const put = (x: number, z: number): Pt => P(x, FRONT + 0.034, z);
  const high = z1 - z0 - 4;
  const wide = (high * lettersAspect('VAULT')) / TALL;
  letters(g, 'VAULT', (u, v) => put(x0 + 0.14 + u * wide, z0 + 2 + v * high), 1.4, GOLD);
  const [tip, mid] = [x1 - 0.12, (z0 + z1) / 2];
  fan(g, GOLD, [put(tip - 0.42, mid - 0.8), put(tip - 0.2, mid - 0.8), put(tip - 0.2, mid + 0.8), put(tip - 0.42, mid + 0.8)]);
  fan(g, GOLD, [put(tip - 0.22, mid - 3.2), put(tip, mid), put(tip - 0.22, mid + 3.2)]);
}
