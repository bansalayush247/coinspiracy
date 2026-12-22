// The rooms seen through windows, other than homes: each kind is painted once on two sheets, its back wall and what stands
// in its middle, two tiles across and repeating along the room, which the walls' shader finds by the window's number.
import { GLIMPSES, type Glimpse } from '../game/solid.js';
import { mix } from '../game/palette.js';
import { rng } from '../game/groundPaint.js';
import type { Painting } from './gl.js';

type Gl = WebGL2RenderingContext;

/** How tall a home's room is, in tiles. */
export const ROOM_HIGH = 0.86;
/** How tall a shop's room is, in tiles: as tall as its windows. */
export const SHOP_HIGH = 1.2;

/** One sheet's size in pixels, and how many tiles along a room it covers before it repeats, which its painter is laid out for. */
export const SHEET = { width: 256, height: 128, tiles: 2 } as const;

/** How a kind of room is finished and lit round its sheets. */
export interface RoomLook {
  /** The glass it is seen through, which decides how tall its room is. */
  readonly glass: 'shop' | 'room';
  /** Its side walls and ceiling. */
  readonly walls: number;
  readonly ceiling: number;
  /** The two colours of its floor, laid as planks, tiles or a speckled carpet. */
  readonly floor: readonly [number, number];
  readonly laid: 'planks' | 'tiles' | 'carpet';
  /** The colour of the light inside. */
  readonly lamp: number;
  /** How far into the room the middle sheet stands, as a share of its depth; 0 for a room without one. */
  readonly middle: number;
  /** The share of places where somebody stands. */
  readonly people: number;
}

// The warm light of a lamp at home.
const WARM = 0xfad699;

/** Every kind of room's finish; a home's is only its people and light, the rest of it is worked out in the shader. */
export const ROOM_LOOKS: Readonly<Record<Glimpse, RoomLook>> = {
  home: { glass: 'room', walls: 0xdcc4a0, ceiling: 0xe6ded0, floor: [0x805c42, 0x9a6e50], laid: 'planks', lamp: WARM, middle: 0, people: 0.38 },
  goods: { glass: 'shop', walls: 0xdccbaa, ceiling: 0xe6ded0, floor: [0x7a5a40, 0x8e6a4c], laid: 'planks', lamp: WARM, middle: 0.62, people: 0.55 },
  arcade: { glass: 'shop', walls: 0x2c2048, ceiling: 0x1a1230, floor: [0x221a4a, 0xe0559e], laid: 'carpet', lamp: 0xc8a0ff, middle: 0.52, people: 0.6 },
  fishStalls: { glass: 'shop', walls: 0xdfe8e5, ceiling: 0xd2dcda, floor: [0x7f8a8e, 0x919da0], laid: 'tiles', lamp: 0xeef6ff, middle: 0.42, people: 0.55 },
  tailor: { glass: 'shop', walls: 0x7a3446, ceiling: 0xf0e2cc, floor: [0x84583a, 0x744c32], laid: 'planks', lamp: 0xffdcaa, middle: 0.5, people: 0.45 },
  barber: { glass: 'shop', walls: 0x9fd4c4, ceiling: 0xf2f2ee, floor: [0x23232a, 0xeeece4], laid: 'tiles', lamp: 0xfff4e6, middle: 0.46, people: 0.55 },
  hats: { glass: 'shop', walls: 0x7a9a7a, ceiling: 0xf2eada, floor: [0xb08458, 0x9a7048], laid: 'planks', lamp: 0xffe2b0, middle: 0.5, people: 0.45 },
  surf: { glass: 'shop', walls: 0xe2f2f0, ceiling: 0xf4f6f2, floor: [0xd6c098, 0xc4ac86], laid: 'planks', lamp: 0xfff0d8, middle: 0.5, people: 0.5 },
  cafe: { glass: 'shop', walls: 0xf0dcc0, ceiling: 0xf2e4cc, floor: [0xb46a4c, 0xe6d6bc], laid: 'tiles', lamp: 0xffc888, middle: 0.5, people: 0.6 },
  electronics: { glass: 'shop', walls: 0x46566a, ceiling: 0xe6eaee, floor: [0xc4c8cc, 0xb2b6bc], laid: 'tiles', lamp: 0xe8f2ff, middle: 0.5, people: 0.5 },
  ward: { glass: 'shop', walls: 0xcfe6dc, ceiling: 0xf2f4f2, floor: [0xd4ddd8, 0xc2ccc8], laid: 'tiles', lamp: 0xeef6ff, middle: 0.45, people: 0.3 },
  council: { glass: 'room', walls: 0xa23e44, ceiling: 0xf0e6d4, floor: [0x7a2a2e, 0xc8a048], laid: 'carpet', lamp: 0xffd8a0, middle: 0, people: 0.25 },
};

/** What a sheet is painted with: places in tiles along the room (wrapping round every sheet) and up from its floor. */
export interface SheetPen {
  /** How tall the room is, in tiles. */
  readonly high: number;
  /** A box; one that `shines` gives light of its own and shows at full strength after dark. */
  box(x0: number, x1: number, z0: number, z1: number, color: number, shines?: boolean): void;
  /** A filled outline. */
  shape(pts: readonly (readonly [number, number])[], color: number, shines?: boolean): void;
  /** An ellipse about a point. */
  oval(x: number, z: number, rx: number, rz: number, color: number, shines?: boolean): void;
  /** A line `width` tiles thick through some points. */
  line(pts: readonly (readonly [number, number])[], width: number, color: number, shines?: boolean): void;
}

type Painter = (pen: SheetPen, rand: () => number) => void;
type Pt = readonly [number, number];

const of = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;
const dark = (c: number, k: number): number => mix(c, 0x000000, k);
const pale = (c: number, k: number): number => mix(c, 0xffffff, k);
const BRIGHT = [0xd9685a, 0x4f8fa8, 0xe8c06a, 0x7a9a5c, 0x9a6a9a, 0xf2ead8, 0xc87a3a, 0x3f6f9a] as const;

// A run of shelves along the wall, each loaded by `load` from x to x + its width.
function shelves(pen: SheetPen, x0: number, x1: number, levels: readonly number[], wood: number, load: (x: number, z: number, i: number) => number): void {
  for (const z of levels) {
    pen.box(x0, x1, z - 0.025, z, wood);
    pen.box(x0, x1, z - 0.032, z - 0.025, dark(wood, 0.35));
    for (let x = x0 + 0.02, i = 0; x < x1 - 0.06; i++) x += load(x, z, i);
  }
}

// A lamp hanging on a cord from the ceiling: its shade from `z` up, and its bulb under it.
function pendant(pen: SheetPen, x: number, z: number, wide: number, shade: number): void {
  pen.line([[x, pen.high], [x, z + 0.05]], 0.008, 0x2a2a30);
  pen.shape([[x - wide, z], [x + wide, z], [x + wide * 0.35, z + 0.06], [x - wide * 0.35, z + 0.06]], shade);
  pen.oval(x, z - 0.005, wide * 0.45, 0.022, 0xfff0c8, true);
}

// A figure as seen across a room: a robe, a hood and the dark of a face.
function figure(pen: SheetPen, x: number, z: number, tall: number, robe: number): void {
  pen.shape([[x - tall * 0.2, z], [x + tall * 0.2, z], [x + tall * 0.12, z + tall * 0.78], [x - tall * 0.12, z + tall * 0.78]], robe);
  pen.oval(x, z + tall * 0.84, tall * 0.13, tall * 0.15, robe);
  pen.oval(x, z + tall * 0.83, tall * 0.08, tall * 0.09, 0x1c1826);
}

const goodsBack: Painter = (pen, rand) => {
  pen.box(0, 2, 0, pen.high, ROOM_LOOKS.goods.walls);
  const wood = 0x6b4a32;
  for (const x of [0, 0.5, 1, 1.5]) pen.box(x, x + 0.03, 0, 1.02, dark(wood, 0.2));
  shelves(pen, 0, 2, [0.1, 0.34, 0.58, 0.82, 1.02], wood, (x, z) => {
    const [w, h] = [0.04 + rand() * 0.07, 0.07 + rand() * 0.12];
    const c = of(BRIGHT, Math.floor(rand() * 8));
    if (rand() > 0.15 && z < 1) {
      pen.box(x, x + w, z, z + h, c);
      pen.box(x, x + w, z + h - 0.014, z + h, pale(c, 0.35));
    }
    return w + 0.012 + rand() * 0.02;
  });
};

const goodsMiddle: Painter = (pen, rand) => {
  const wood = 0x7a5236;
  pen.box(0.2, 1.1, 0, 0.36, wood);
  pen.box(0.18, 1.12, 0.36, 0.39, pale(wood, 0.25));
  for (let x = 0.28; x < 1.0; x += 0.2) pen.box(x, x + 0.14, 0.05, 0.3, dark(wood, 0.15));
  pen.box(0.9, 1.04, 0.39, 0.5, 0x3a3440);
  pen.box(0.92, 1.02, 0.47, 0.52, 0x6fbf8a, true);
  for (let i = 0; i < 3; i++) {
    const x = 1.38 + i * 0.16;
    pen.box(x, x + 0.13, 0, 0.18 + i * 0.03, 0xa8783e);
    for (let k = 0; k < 4; k++) pen.oval(x + 0.025 + k * 0.028, 0.2 + i * 0.03, 0.02, 0.02, of(BRIGHT, Math.floor(rand() * 8)));
  }
};

const ARCADE_CABINETS = [0x3a5bd9, 0xd93a6a, 0x2bb673, 0xf2a93b, 0x8a4fd9, 0x2a7fbf] as const;
const NEON = { pink: 0xff5fa2, cyan: 0x5fd3ff, gold: 0xffd27a, green: 0x8fe07a } as const;

// One arcade cabinet facing the room, its screen and marquee lit.
function cabinet(pen: SheetPen, x: number, body: number, game: number, rand: () => number): void {
  const w = 0.26;
  pen.box(x, x + w, 0, 0.78, body);
  pen.box(x + w - 0.03, x + w, 0, 0.78, dark(body, 0.35));
  pen.box(x + 0.02, x + w - 0.02, 0.7, 0.77, pale(body, 0.55), true);
  pen.box(x + 0.03, x + w - 0.05, 0.42, 0.65, 0x0e1430);
  const screen = of([NEON.cyan, NEON.green, NEON.pink, NEON.gold], game);
  for (let i = 0; i < 7; i++) {
    const [px, pz] = [x + 0.045 + rand() * 0.15, 0.45 + rand() * 0.17];
    pen.box(px, px + 0.018, pz, pz + 0.018, of([screen, 0xffffff, NEON.pink], i), true);
  }
  pen.box(x + 0.03, x + w - 0.05, 0.43, 0.445, screen, true);
  pen.shape([[x, 0.33], [x + w, 0.33], [x + w, 0.4], [x, 0.42]], dark(body, 0.25));
  pen.oval(x + 0.08, 0.385, 0.014, 0.012, NEON.pink, true);
  pen.oval(x + 0.13, 0.385, 0.014, 0.012, NEON.gold, true);
  pen.line([[x + 0.19, 0.375], [x + 0.19, 0.415]], 0.01, 0x1a1a22);
  pen.box(x + 0.09, x + 0.16, 0.1, 0.2, dark(body, 0.45));
  pen.box(x + 0.115, x + 0.135, 0.15, 0.17, 0xff9a3a, true);
}

const arcadeBack: Painter = (pen, rand) => {
  pen.box(0, 2, 0, pen.high, ROOM_LOOKS.arcade.walls);
  pen.line([[0, 0.9], [2, 0.9]], 0.018, NEON.cyan, true);
  const zig: Pt[] = Array.from({ length: 17 }, (_, i) => [i / 8, i % 2 === 0 ? 1.0 : 1.1]);
  pen.line(zig, 0.016, NEON.pink, true);
  for (let i = 0; i < 2; i++) {
    const x = 0.62 + i;
    pen.box(x, x + 0.22, 0.8, 0.86, NEON.gold, true);
    pen.box(x + 0.02, x + 0.2, 0.81, 0.85, 0x2a1d44);
    for (let k = 0; k < 5; k++) pen.box(x + 0.035 + k * 0.032, x + 0.055 + k * 0.032, 0.822, 0.838, of([NEON.pink, NEON.cyan, NEON.green], k + i), true);
  }
  for (let i = 0; i < 6; i++) cabinet(pen, 0.035 + i * (2 / 6), of(ARCADE_CABINETS, i), i, rand);
};

const arcadeMiddle: Painter = (pen, rand) => {
  // A claw machine full of prizes.
  const [x0, x1] = [0.22, 0.6];
  pen.box(x0, x1, 0, 0.34, NEON.pink);
  pen.box(x1 - 0.05, x1, 0, 0.34, dark(NEON.pink, 0.3));
  pen.box(x0 + 0.08, x0 + 0.16, 0.14, 0.24, 0x3a1830);
  pen.box(x0, x1, 0.34, 0.86, pale(NEON.cyan, 0.55));
  for (let i = 0; i < 14; i++) pen.oval(x0 + 0.04 + rand() * 0.3, 0.38 + rand() * 0.1, 0.032, 0.03, of([NEON.gold, NEON.green, NEON.pink, 0x8a7ae0, 0xffffff], i));
  pen.line([[(x0 + x1) / 2, 0.86], [(x0 + x1) / 2, 0.64]], 0.008, 0x6a6a78);
  pen.shape([[(x0 + x1) / 2 - 0.04, 0.6], [(x0 + x1) / 2 + 0.04, 0.6], [(x0 + x1) / 2, 0.65]], 0x8a8a98);
  for (const u of [x0, x1 - 0.02]) pen.box(u, u + 0.02, 0.34, 0.86, 0xf6efe0);
  pen.box(x0 - 0.01, x1 + 0.01, 0.86, 0.96, NEON.gold, true);
  pen.box(x0 + 0.04, x1 - 0.04, 0.89, 0.93, NEON.pink, true);
  // An air hockey table with its rim lit.
  pen.box(1.08, 1.12, 0, 0.26, 0x1a1a2a);
  pen.box(1.78, 1.82, 0, 0.26, 0x1a1a2a);
  pen.box(1.02, 1.88, 0.2, 0.3, 0x2a3a7a);
  pen.box(1.02, 1.88, 0.3, 0.33, NEON.cyan, true);
  pen.oval(1.3, 0.345, 0.04, 0.018, 0xe84a4a);
  pen.oval(1.62, 0.345, 0.04, 0.018, 0xe84a4a);
};

const TILE_LINE = 0xc4cfcc;
const ICE = 0xe6f2f4;
const FISH = [0xb8c4cc, 0x9aa8b4, 0xe8a08a, 0xd8dde0] as const;

// A fish lying head to the left, `long` tiles from its nose to the end of its tail.
function fish(pen: SheetPen, x: number, z: number, long: number, color: number, hanging = false): void {
  const [r, tail] = [long * 0.22, long * 0.3];
  if (hanging) {
    pen.oval(x, z - long * 0.35, r, long * 0.35, color);
    pen.shape([[x, z], [x - tail * 0.6, z + tail * 0.5], [x + tail * 0.6, z + tail * 0.5]], dark(color, 0.18));
    pen.oval(x - r * 0.3, z - long * 0.6, r * 0.18, r * 0.18, 0x1a1a22);
    return;
  }
  pen.oval(x + long * 0.35, z, long * 0.35, r, color);
  pen.shape([[x + long * 0.62, z], [x + long, z + tail * 0.4], [x + long, z - tail * 0.4]], dark(color, 0.18));
  pen.oval(x + long * 0.12, z + r * 0.25, r * 0.18, r * 0.18, 0x1a1a22);
}

const fishBack: Painter = (pen, rand) => {
  const F = ROOM_LOOKS.fishStalls;
  pen.box(0, 2, 0, pen.high, F.walls);
  for (let z = 0.1; z < pen.high; z += 0.1) pen.box(0, 2, z, z + 0.006, TILE_LINE);
  for (let x = 0; x < 2; x += 0.1) pen.box(x, x + 0.005, 0, pen.high, TILE_LINE);
  pen.box(0, 2, 0.46, 0.51, 0x3f8f7f);
  // A slate of the day's catch.
  pen.box(0.16, 0.8, 0.54, 0.82, 0x8a6a48);
  pen.box(0.18, 0.78, 0.56, 0.8, 0x2e3a36);
  for (let i = 0; i < 4; i++) pen.line(Array.from({ length: 9 }, (_, k): Pt => [0.24 + k * 0.035 + (i % 2) * 0.03, 0.76 - i * 0.05 + Math.sin(k * 2.1 + i) * 0.006]), 0.008, 0xe8f0ec);
  fish(pen, 0.56, 0.74, 0.16, 0xe8f0ec);
  // A rail of fish hung by their tails.
  pen.line([[0.95, 0.98], [1.95, 0.98]], 0.012, 0x7a868c);
  for (let i = 0; i < 6; i++) {
    const x = 1.04 + i * 0.16;
    pen.line([[x, 0.98], [x, 0.93]], 0.006, 0x5a6268);
    fish(pen, x, 0.93, 0.2 + rand() * 0.06, of(FISH, i));
  }
  // The counter of ice along the back.
  pen.box(0, 2, 0, 0.36, 0x9aa6ac);
  for (let x = 0; x < 2; x += 0.25) pen.box(x, x + 0.01, 0, 0.36, 0x7f8a90);
  pen.box(0, 2, 0.36, 0.41, ICE);
  for (let x = 0.03; x < 1.95; x += 0.09 + rand() * 0.04) fish(pen, x, 0.43, 0.07, of(FISH, Math.floor(rand() * 4)));
};

const fishMiddle: Painter = (pen, rand) => {
  const [stripe, cream] = [0x2f7f9a, 0xf4efe2];
  // A stall with its catch on a slope of ice.
  for (let x = 0.08, i = 0; x < 1.32; x += 0.08, i++) pen.box(x, Math.min(1.32, x + 0.08), 0, 0.38, i % 2 === 0 ? stripe : cream);
  pen.shape([[0.06, 0.38], [1.34, 0.38], [1.34, 0.54], [0.06, 0.45]], ICE);
  pen.line([[0.06, 0.45], [1.34, 0.54]], 0.006, pale(0x9ac8d4, 0.3));
  for (let x = 0.1; x < 1.24; x += 0.1) {
    const z = 0.42 + ((x - 0.06) / 1.28) * 0.08;
    fish(pen, x, z, 0.09, of(FISH, Math.floor(rand() * 4)));
    if (rand() > 0.7) pen.oval(x + 0.06, z + 0.03, 0.014, 0.012, 0xf2d04a);
  }
  for (const x of [0.3, 0.9]) {
    pen.line([[x, 0.47], [x, 0.58]], 0.005, 0x3a3440);
    pen.box(x - 0.03, x + 0.03, 0.55, 0.59, 0xffffff);
  }
  // Crates of the catch stacked by the stall.
  for (let i = 0; i < 4; i++) {
    const [x, z] = [1.44 + (i % 2) * 0.2, Math.floor(i / 2) * 0.18];
    pen.box(x, x + 0.18, z, z + 0.17, mix(0xb98a58, 0x7a5a3a, rand() * 0.4));
    for (const k of [0.05, 0.11]) pen.box(x, x + 0.18, z + k, z + k + 0.01, 0x7a5a3a);
  }
  pen.oval(1.53, 0.38, 0.05, 0.025, 0xd2503c);
  // A scale hung from a beam, and enamel lamps hung low over the counters.
  pen.line([[0.62, pen.high], [0.62, 0.74]], 0.006, 0x2a2a30);
  pen.oval(0.62, 0.7, 0.05, 0.045, 0xe8e4d8);
  pen.oval(0.62, 0.7, 0.035, 0.032, 0xf6f4ee);
  pen.shape([[0.55, 0.62], [0.69, 0.62], [0.66, 0.6], [0.58, 0.6]], 0xb8c0c4);
  for (const x of [0.3, 0.98, 1.62]) pendant(pen, x, 0.7, 0.075, 0x2f6a5a);
};

const CLOTHS = [0x2f5f8a, 0xc8a040, 0xb84a5a, 0x4f7a5a, 0xe8dcc0, 0x6a4a8a, 0xd9785a] as const;

const tailorBack: Painter = (pen, rand) => {
  const T = ROOM_LOOKS.tailor;
  pen.box(0, 2, 0, pen.high, T.walls);
  for (let x = 0; x < 2; x += 0.08) pen.box(x, x + 0.02, 0, pen.high, pale(T.walls, 0.08));
  // Pigeonholes of folded cloth.
  const wood = 0x8a5a3a;
  pen.box(0.08, 1.12, 0.08, 1.02, wood);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const [x, z] = [0.11 + col * 0.255, 0.11 + row * 0.225];
    pen.box(x, x + 0.23, z, z + 0.2, dark(wood, 0.45));
    for (let k = 0, top = z; k < 3 && top < z + 0.17; k++) {
      const c = of(CLOTHS, Math.floor(rand() * 7));
      const h = 0.035 + rand() * 0.02;
      pen.box(x + 0.02, x + 0.21, top, top + h, c);
      pen.box(x + 0.02, x + 0.21, top + h - 0.008, top + h, pale(c, 0.3));
      top += h + 0.003;
    }
  }
  // A long glass in a gilt frame.
  pen.box(1.26, 1.62, 0.12, 0.98, 0xd9b45a);
  pen.box(1.29, 1.59, 0.15, 0.95, 0xb8cdd4);
  pen.shape([[1.32, 0.55], [1.44, 0.95], [1.5, 0.95], [1.38, 0.55]], 0xd6e4e8);
  // Bolts of cloth standing on end.
  for (let i = 0; i < 3; i++) {
    const [x, c] = [1.7 + i * 0.09, of(CLOTHS, i + 3)];
    pen.box(x, x + 0.07, 0, 0.62 + i * 0.08, c);
    pen.box(x, x + 0.02, 0, 0.62 + i * 0.08, pale(c, 0.25));
  }
};

const tailorMiddle: Painter = (pen) => {
  // Two dress forms in robes.
  for (const [x, c] of [[0.3, 0x2f5f8a], [0.75, 0xc8a040]] as const) {
    pen.line([[x, 0.02], [x, 0.3]], 0.016, 0x3a2a22);
    pen.shape([[x - 0.09, 0], [x + 0.09, 0], [x, 0.04]], 0x3a2a22);
    pen.shape([[x - 0.12, 0.28], [x + 0.12, 0.28], [x + 0.08, 0.62], [x + 0.1, 0.7], [x, 0.74], [x - 0.1, 0.7], [x - 0.08, 0.62]], c);
    pen.shape([[x, 0.28], [x + 0.12, 0.28], [x + 0.08, 0.62], [x + 0.1, 0.7], [x, 0.74]], dark(c, 0.18));
    pen.box(x - 0.07, x + 0.07, 0.5, 0.53, 0xe8b84a);
    pen.oval(x, 0.78, 0.03, 0.03, 0x3a2a22);
  }
  // A rail of robes.
  pen.line([[1.08, 0], [1.08, 0.8]], 0.014, 0xb89a5a);
  pen.line([[1.86, 0], [1.86, 0.8]], 0.014, 0xb89a5a);
  pen.line([[1.06, 0.78], [1.88, 0.78]], 0.014, 0xc8a85a);
  for (let i = 0; i < 6; i++) {
    const [x, c] = [1.16 + i * 0.13, of(CLOTHS, i + 1)];
    pen.line([[x, 0.78], [x, 0.74]], 0.006, 0x6a6a70);
    pen.shape([[x - 0.06, 0.73], [x + 0.06, 0.73], [x + 0.075, 0.3], [x - 0.075, 0.3]], c);
    pen.shape([[x, 0.73], [x + 0.06, 0.73], [x + 0.075, 0.3], [x, 0.3]], dark(c, 0.15));
  }
};

const barberBack: Painter = (pen) => {
  const B = ROOM_LOOKS.barber;
  pen.box(0, 2, 0, pen.high, B.walls);
  pen.box(0, 2, 0, 0.42, 0xf2f2ec);
  for (let z = 0.06; z < 0.42; z += 0.06) pen.box(0, 2, z, z + 0.005, 0xcfd4cc);
  for (let x = 0; x < 2; x += 0.12) pen.box(x, x + 0.005, 0, 0.42, 0xcfd4cc);
  for (const x of [0.15, 1.15]) {
    pen.box(x, x + 0.7, 0.46, 0.96, 0xb8c0c8);
    pen.box(x + 0.025, x + 0.675, 0.485, 0.935, 0xa4c0c8);
    pen.shape([[x + 0.1, 0.485], [x + 0.26, 0.935], [x + 0.36, 0.935], [x + 0.2, 0.485]], 0xc4dade);
    for (let k = 0; k < 4; k++) pen.oval(x + 0.12 + k * 0.155, 1.01, 0.03, 0.03, 0xfff4d8, true);
    pen.box(x - 0.02, x + 0.72, 0.4, 0.44, 0xe8e4dc);
    const bottles = [0x2f8a94, 0xd9a440, 0xb84a4a, 0x4a6ab8, 0x2f8a94];
    for (let k = 0; k < 5; k++) {
      const bx = x + 0.06 + k * 0.13;
      pen.box(bx, bx + 0.035, 0.44, 0.5 + (k % 2) * 0.03, of(bottles, k));
      pen.box(bx + 0.01, bx + 0.025, 0.5 + (k % 2) * 0.03, 0.52 + (k % 2) * 0.03, 0x2a2a30);
    }
  }
  // The striped pole between the glasses.
  pen.box(0.96, 1.04, 0.5, 0.9, 0xf6f2ea);
  for (let z = 0.5; z < 0.88; z += 0.08) pen.shape([[0.96, z], [1.04, z + 0.04], [1.04, z + 0.07], [0.96, z + 0.03]], z % 0.16 < 0.08 ? 0xc8343a : 0x2f5aa8);
};

// A barber's chair from behind: its foot, seat, back and headrest.
function barberChair(pen: SheetPen, x: number): void {
  const leather = 0x8a3030;
  pen.shape([[x - 0.1, 0], [x + 0.1, 0], [x + 0.04, 0.05], [x - 0.04, 0.05]], 0xb8c0c8);
  pen.box(x - 0.025, x + 0.025, 0.05, 0.18, 0xa0a8b0);
  pen.box(x - 0.16, x + 0.16, 0.18, 0.25, dark(leather, 0.2));
  pen.box(x - 0.17, x - 0.12, 0.25, 0.36, 0xb8c0c8);
  pen.box(x + 0.12, x + 0.17, 0.25, 0.36, 0xb8c0c8);
  pen.box(x - 0.12, x + 0.12, 0.25, 0.58, leather);
  pen.box(x - 0.1, x + 0.1, 0.27, 0.56, pale(leather, 0.1));
  pen.box(x - 0.008, x + 0.008, 0.58, 0.62, 0xb8c0c8);
  pen.box(x - 0.07, x + 0.07, 0.62, 0.68, leather);
}

const barberChairs: Painter = (pen) => {
  barberChair(pen, 0.5);
  barberChair(pen, 1.5);
};

// One hat sitting at `z`, in one of five shapes.
function hat(pen: SheetPen, x: number, z: number, kind: number, c: number): void {
  const band = dark(c, 0.45);
  switch (kind % 5) {
    case 0:
      pen.box(x - 0.09, x + 0.09, z, z + 0.015, c);
      pen.box(x - 0.055, x + 0.055, z + 0.015, z + 0.15, c);
      pen.box(x - 0.055, x + 0.055, z + 0.02, z + 0.045, band);
      return;
    case 1:
      pen.oval(x, z + 0.01, 0.09, 0.015, c);
      pen.oval(x, z + 0.02, 0.055, 0.06, c);
      pen.box(x - 0.055, x + 0.055, z + 0.015, z + 0.035, band);
      return;
    case 2:
      pen.box(x - 0.1, x + 0.1, z, z + 0.014, 0xe8c878);
      pen.box(x - 0.055, x + 0.055, z + 0.014, z + 0.06, 0xe8c878);
      pen.box(x - 0.055, x + 0.055, z + 0.014, z + 0.03, c);
      return;
    case 3:
      pen.shape([[x - 0.07, z], [x + 0.07, z], [x + 0.05, z + 0.07], [x, z + 0.09], [x - 0.05, z + 0.07]], c);
      pen.box(x - 0.065, x + 0.065, z + 0.01, z + 0.025, band);
      return;
    default:
      pen.oval(x, z + 0.008, 0.12, 0.018, c);
      pen.oval(x, z + 0.025, 0.05, 0.04, pale(c, 0.1));
      pen.box(x - 0.05, x + 0.05, z + 0.012, z + 0.026, band);
  }
}

const HAT_COLORS = [0x2e2a2c, 0x7a4a3a, 0x4e7659, 0xb84a5a, 0x3f5f92, 0xc89a5a, 0x6a4a8a] as const;

const hatsBack: Painter = (pen, rand) => {
  const H = ROOM_LOOKS.hats;
  pen.box(0, 2, 0, pen.high, H.walls);
  pen.box(0, 2, 0, 0.3, dark(H.walls, 0.25));
  pen.box(0, 2, 0.3, 0.32, pale(H.walls, 0.4));
  shelves(pen, 0.04, 1.46, [0.42, 0.66, 0.9], 0x8a6a48, (x, z, i) => {
    hat(pen, x + 0.11, z, i + Math.floor(z * 10), of(HAT_COLORS, Math.floor(rand() * 7)));
    return 0.25;
  });
  // Hat boxes stacked on the floor.
  for (const [x, z, w, h, c] of [[1.52, 0, 0.3, 0.16, 0xe87a9a], [1.55, 0.16, 0.24, 0.13, 0x2f8a94], [1.58, 0.29, 0.2, 0.11, 0xf2ead8]] as const) {
    pen.box(x, x + w, z, z + h, c);
    for (let k = x + 0.03; k < x + w; k += 0.06) pen.box(k, k + 0.025, z, z + h, pale(c, 0.6));
    pen.box(x - 0.01, x + w + 0.01, z + h - 0.025, z + h, dark(c, 0.2));
  }
};

const hatsMiddle: Painter = (pen) => {
  for (const [x, high, kind, c] of [[0.24, 0.62, 0, 0x2e2a2c], [0.62, 0.74, 4, 0xe8c0a0], [1.22, 0.56, 1, 0x7a4a3a], [1.7, 0.7, 2, 0x3f5f92]] as const) {
    pen.oval(x, 0.015, 0.07, 0.015, 0x4a3428);
    pen.line([[x, 0], [x, high]], 0.014, 0x6a4a34);
    hat(pen, x, high, kind, c);
  }
  // A standing glass to try them on in.
  pen.line([[0.95, 0], [0.95, 0.24]], 0.016, 0x8a6a48);
  pen.oval(0.95, 0.42, 0.12, 0.18, 0xd9b45a);
  pen.oval(0.95, 0.42, 0.1, 0.16, 0xb8cdd4);
};

const BOARDS = [0xf2a93b, 0x2f8a94, 0xe85a5a, 0xf2ead8, 0x5a9ad9, 0x8fd07a] as const;

// A surfboard standing on its tail, `long` tiles tall.
function board(pen: SheetPen, x: number, z: number, wide: number, long: number, c: number, flat = false): void {
  const outline: Pt[] = [[0, 0], [0.38, 0.06], [0.5, 0.4], [0.42, 0.8], [0, 1], [-0.42, 0.8], [-0.5, 0.4], [-0.38, 0.06]];
  const at = (u: number, v: number): Pt => (flat ? [x + v * long, z + u * wide] : [x + u * wide, z + v * long]);
  pen.shape(outline.map(([u, v]) => at(u, v)), c);
  pen.shape([[-0.06, 0.04], [0.06, 0.04], [0.06, 0.94], [-0.06, 0.94]].map(([u, v]) => at(u ?? 0, v ?? 0)), pale(c, 0.55));
}

const surfBack: Painter = (pen) => {
  const S = ROOM_LOOKS.surf;
  pen.box(0, 2, 0, pen.high, S.walls);
  pen.box(0, 2, 0, 0.32, 0x2f9aa4);
  pen.line(Array.from({ length: 33 }, (_, i): Pt => [i / 16, 0.3 + Math.sin(i * 1.6) * 0.025]), 0.02, 0xf4fbfb);
  pen.line(Array.from({ length: 33 }, (_, i): Pt => [i / 16, 0.18 + Math.sin(i * 1.6 + 2) * 0.02]), 0.012, pale(0x2f9aa4, 0.4));
  for (let i = 0; i < 5; i++) board(pen, 0.14 + i * 0.27, 0.02, 0.17, 0.84 + (i % 3) * 0.07, of(BOARDS, i));
  // Wetsuits on hangers.
  pen.line([[1.48, 0.98], [1.96, 0.98]], 0.012, 0x8a8a90);
  for (const [x, c] of [[1.6, 0xe85a5a], [1.84, 0x2f8a94]] as const) {
    pen.line([[x, 0.98], [x, 0.94]], 0.006, 0x6a6a70);
    pen.shape([[x - 0.1, 0.93], [x + 0.1, 0.93], [x + 0.13, 0.7], [x + 0.08, 0.68], [x + 0.06, 0.3], [x - 0.06, 0.3], [x - 0.08, 0.68], [x - 0.13, 0.7]], 0x22262c);
    pen.box(x - 0.06, x + 0.06, 0.62, 0.68, c);
  }
};

const surfMiddle: Painter = (pen) => {
  // A rack of boards lying flat.
  for (const x of [0.2, 0.96]) pen.box(x, x + 0.04, 0, 0.62, 0x9a7048);
  for (const [z, c] of [[0.28, 0x5a9ad9], [0.48, 0xf2a93b]] as const) {
    pen.box(0.18, 1.02, z - 0.02, z, 0x7a5638);
    board(pen, 0.14, z + 0.035, 0.07, 0.92, c, true);
  }
  // Shirts on a rail.
  pen.line([[1.2, 0], [1.2, 0.72]], 0.012, 0x8a8a90);
  pen.line([[1.86, 0], [1.86, 0.72]], 0.012, 0x8a8a90);
  pen.line([[1.18, 0.7], [1.88, 0.7]], 0.012, 0x9a9aa0);
  for (let i = 0; i < 5; i++) {
    const [x, c] = [1.29 + i * 0.125, of([0xf2a93b, 0xf4f2ea, 0x2f8a94, 0xe87a9a, 0x8fd07a], i)];
    pen.shape([[x - 0.07, 0.66], [x + 0.07, 0.66], [x + 0.1, 0.6], [x + 0.055, 0.58], [x + 0.055, 0.4], [x - 0.055, 0.4], [x - 0.055, 0.58], [x - 0.1, 0.6]], c);
  }
};

const cafeBack: Painter = (pen, rand) => {
  const C = ROOM_LOOKS.cafe;
  pen.box(0, 2, 0, pen.high, C.walls);
  pen.box(0, 2, 0, 0.44, 0x5a3a2a);
  pen.box(0, 2, 0.42, 0.45, 0x7a5236);
  // The board of the day's cakes and drinks.
  pen.box(0.1, 0.92, 0.58, 1.06, 0x7a5236);
  pen.box(0.13, 0.89, 0.61, 1.03, 0x2a2e2c);
  for (let i = 0; i < 6; i++) {
    const z = 0.97 - i * 0.065;
    const len = 0.3 + rand() * 0.3;
    pen.line([[0.19, z], [0.19 + len, z]], 0.01, 0xf2ece0);
    pen.box(0.76, 0.82, z - 0.005, z + 0.005, 0xe8c06a);
  }
  // Cups and jars on shelves, the machine on the back counter.
  shelves(pen, 1.0, 1.94, [0.76, 0.96], 0x7a5236, (x, z, i) => {
    if (z > 0.9 && i % 3 === 2) pen.box(x, x + 0.07, z, z + 0.11, 0x8a5a3a);
    else pen.shape([[x, z + 0.06], [x + 0.06, z + 0.06], [x + 0.05, z], [x + 0.01, z]], 0xf6f2ea);
    return 0.09;
  });
  pen.box(1.18, 1.56, 0.45, 0.68, 0xc0c4c8);
  pen.box(1.18, 1.56, 0.64, 0.68, 0x8a9096);
  pen.box(1.22, 1.52, 0.5, 0.56, 0x3a3e44);
  for (const x of [1.27, 1.45]) pen.oval(x, 0.6, 0.012, 0.012, 0xe84a3a, true);
  for (const x of [1.24, 1.32, 1.4]) pen.shape([[x, 0.73], [x + 0.06, 0.73], [x + 0.05, 0.68], [x + 0.01, 0.68]], 0xf6f2ea);
  pen.box(1.7, 1.8, 0.45, 0.62, 0x3a3e44);
  pen.shape([[1.69, 0.62], [1.81, 0.62], [1.78, 0.7], [1.72, 0.7]], 0x8a5a3a);
};

const CAKES = [0xf2a0b0, 0x8a5238, 0xf0d0a0, 0xc98a56, 0xfff4e0] as const;

const cafeMiddle: Painter = (pen) => {
  // The counter with its lit glass case of cakes.
  const wood = 0x8a5a3a;
  pen.box(0.12, 1.32, 0, 0.38, wood);
  for (let x = 0.18; x < 1.26; x += 0.2) pen.box(x, x + 0.16, 0.05, 0.33, pale(wood, 0.12));
  pen.box(0.16, 0.98, 0.38, 0.58, 0xe2f0ee, true);
  pen.box(0.16, 0.98, 0.38, 0.4, 0xc0c8c8);
  pen.box(0.16, 0.98, 0.56, 0.58, 0xc0c8c8);
  for (let i = 0; i < 6; i++) {
    const x = 0.24 + i * 0.13;
    pen.shape([[x - 0.045, 0.41], [x + 0.045, 0.41], [x + 0.04, 0.47], [x - 0.04, 0.47]], of(CAKES, i));
    pen.box(x - 0.042, x + 0.042, 0.46, 0.48, of(CAKES, i + 2));
    pen.oval(x, 0.49, 0.01, 0.01, 0xc8343a);
  }
  pen.box(1.08, 1.24, 0.38, 0.48, 0x3a3440);
  pen.box(1.1, 1.22, 0.46, 0.5, 0x6fbf8a, true);
  for (const x of [0.4, 0.9]) pendant(pen, x, 0.82, 0.07, 0xc8843a);
  // A table for two by the window.
  pen.oval(1.68, 0.36, 0.14, 0.02, 0xf2ece0);
  pen.line([[1.68, 0], [1.68, 0.35]], 0.014, 0x3a3440);
  for (const x of [1.48, 1.88]) {
    pen.box(x - 0.05, x + 0.05, 0.22, 0.25, 0x6a4a34);
    pen.line([[x + (x < 1.68 ? -0.05 : 0.05), 0.24], [x + (x < 1.68 ? -0.05 : 0.05), 0.5]], 0.012, 0x6a4a34);
    pen.line([[x - 0.04, 0], [x - 0.04, 0.22]], 0.01, 0x6a4a34);
    pen.line([[x + 0.04, 0], [x + 0.04, 0.22]], 0.01, 0x6a4a34);
  }
  pen.oval(1.68, 0.4, 0.025, 0.025, 0xf6f2ea);
};

// A picture on a screen: a hill under the sky, a sunset, a rising chart, or the network's mark.
function screen(pen: SheetPen, x0: number, x1: number, z0: number, z1: number, show: number): void {
  const [w, h] = [x1 - x0, z1 - z0];
  pen.box(x0 - 0.015, x1 + 0.015, z0 - 0.015, z1 + 0.015, 0x15181c);
  switch (show % 4) {
    case 0:
      pen.box(x0, x1, z0, z1, 0x7ac4f0, true);
      pen.oval(x0 + w * 0.5, z0, w * 0.6, h * 0.45, 0x5ab45a, true);
      return;
    case 1:
      pen.box(x0, x1, z0, z1, 0xf08a5a, true);
      pen.box(x0, x1, z0, z0 + h * 0.35, 0x3a4a8a, true);
      pen.oval(x0 + w * 0.5, z0 + h * 0.35, w * 0.16, h * 0.2, 0xffe08a, true);
      return;
    case 2:
      pen.box(x0, x1, z0, z1, 0x102030, true);
      pen.line([[x0 + w * 0.08, z0 + h * 0.2], [x0 + w * 0.35, z0 + h * 0.45], [x0 + w * 0.55, z0 + h * 0.35], [x0 + w * 0.9, z0 + h * 0.8]], 0.012, 0x5fe08a, true);
      return;
    default:
      pen.box(x0, x1, z0, z1, 0x2a3a6a, true);
      pen.oval(x0 + w * 0.5, z0 + h * 0.5, h * 0.3, h * 0.3, 0xf7931a, true);
  }
}

const electronicsBack: Painter = (pen, rand) => {
  const E = ROOM_LOOKS.electronics;
  pen.box(0, 2, 0, pen.high, E.walls);
  pen.line([[0, 1.1], [2, 1.1]], 0.016, NEON.cyan, true);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    const [x, z] = [0.1 + col * 0.31, 0.46 + row * 0.2];
    screen(pen, x, x + 0.25, z, z + 0.14, row * 4 + col + (row % 2));
  }
  pen.box(0.04, 1.32, 0.38, 0.42, 0xdde2e6);
  shelves(pen, 1.4, 1.96, [0.12, 0.36, 0.6, 0.84], 0xdde2e6, (x, z) => {
    const [w, h] = [0.08 + rand() * 0.06, 0.08 + rand() * 0.1];
    const c = of([0xf4f6f8, 0x3f6f9a, 0x2a2e34, 0xf7931a], Math.floor(rand() * 4));
    pen.box(x, x + w, z, z + h, c);
    pen.box(x + 0.01, x + w - 0.01, z + h * 0.4, z + h * 0.6, pale(c, 0.4));
    return w + 0.02;
  });
};

const electronicsMiddle: Painter = (pen) => {
  for (const x0 of [0.14, 1.14]) {
    pen.box(x0, x0 + 0.72, 0.31, 0.35, 0xe8eaec);
    pen.box(x0 + 0.03, x0 + 0.06, 0, 0.31, 0xb8bcc0);
    pen.box(x0 + 0.66, x0 + 0.69, 0, 0.31, 0xb8bcc0);
  }
  // A laptop, tablets and phones on stands, and the wallets the shop is known for.
  pen.shape([[0.2, 0.35], [0.42, 0.35], [0.44, 0.37], [0.18, 0.37]], 0x9aa0a8);
  pen.box(0.21, 0.41, 0.37, 0.52, 0x2a2e34);
  screen(pen, 0.225, 0.395, 0.385, 0.505, 2);
  for (const [x, show] of [[0.56, 0], [0.72, 3]] as const) {
    pen.box(x - 0.005, x + 0.005, 0.35, 0.39, 0x6a6e74);
    screen(pen, x - 0.05, x + 0.05, 0.39, 0.52, show);
  }
  for (let i = 0; i < 4; i++) {
    const x = 1.22 + i * 0.16;
    pen.box(x, x + 0.08, 0.35, 0.37, 0x6a6e74);
    pen.box(x + 0.01, x + 0.07, 0.37, 0.48, 0x1e2228);
    pen.box(x + 0.02, x + 0.06, 0.42, 0.46, i % 2 === 0 ? 0xf7931a : 0x5fd3ff, true);
  }
};

const CURTAIN = 0x8fc4c0;

const wardBack: Painter = (pen) => {
  const W = ROOM_LOOKS.ward;
  pen.box(0, 2, 0, pen.high, W.walls);
  pen.box(0, 2, 0, 0.3, 0xa8cfc0);
  pen.box(0, 2, 0.3, 0.32, 0xf4f8f6);
  pen.line([[0, 0.96], [2, 0.96]], 0.01, 0xb8c0c4);
  for (const [x, blanket] of [[0, 0x9fc4e0], [1, 0xe8a8b8]] as const) {
    // A bed seen from its foot, its head to the wall, with a lamp and a monitor over it.
    const mid = x + 0.5;
    pen.box(mid - 0.2, mid + 0.2, 0.22, 0.6, 0xb8c0c4);
    pen.box(mid - 0.17, mid + 0.17, 0.36, 0.57, 0xf4f6f4);
    pen.oval(mid, 0.4, 0.13, 0.05, 0xffffff);
    pen.box(mid - 0.22, mid + 0.22, 0.12, 0.2, 0x9aa4a8);
    for (const u of [-0.19, 0.19]) {
      pen.box(mid + u - 0.015, mid + u + 0.015, 0.03, 0.12, 0xb8c0c4);
      pen.oval(mid + u, 0.03, 0.025, 0.025, 0x4a5056);
    }
    pen.box(mid - 0.22, mid + 0.22, 0.2, 0.34, blanket);
    pen.box(mid - 0.22, mid + 0.22, 0.31, 0.35, 0xf4f6f4);
    pen.box(mid - 0.22, mid + 0.22, 0.2, 0.22, dark(blanket, 0.15));
    pen.box(mid - 0.14, mid + 0.14, 0.84, 0.87, 0xf4fbff, true);
    pen.box(mid + 0.26, mid + 0.42, 0.62, 0.76, 0x2a3034);
    pen.line([[mid + 0.28, 0.69], [mid + 0.32, 0.69], [mid + 0.335, 0.73], [mid + 0.35, 0.65], [mid + 0.365, 0.69], [mid + 0.4, 0.69]], 0.006, 0x6fe08a, true);
    pen.box(mid - 0.42, mid - 0.27, 0, 0.3, 0xe6ece8);
    pen.box(mid - 0.42, mid - 0.27, 0.27, 0.3, 0xb8c0c4);
    pen.box(mid - 0.4, mid - 0.29, 0.14, 0.16, 0xb8c0c4);
    // The curtain between this bed and the next, drawn back.
    pen.box(x + 0.9, x + 1.04, 0.06, 0.95, CURTAIN);
    for (let u = x + 0.91; u < x + 1.04; u += 0.035) pen.box(u, u + 0.01, 0.06, 0.95, dark(CURTAIN, 0.12));
  }
  pen.oval(1.4, 0.36, 0.035, 0.03, 0xf2d04a);
  pen.box(1.385, 1.415, 0.3, 0.33, 0xb8d8f0);
};

const wardMiddle: Painter = (pen) => {
  // A drip stand, a trolley and a screen on wheels.
  pen.line([[0.82, 0.02], [0.82, 0.78]], 0.01, 0xb8c0c4);
  pen.line([[0.76, 0.78], [0.88, 0.78]], 0.008, 0xb8c0c4);
  pen.oval(0.79, 0.7, 0.025, 0.05, 0xe0f0f4);
  pen.line([[0.76, 0.02], [0.88, 0.02]], 0.01, 0x8a9296);
  pen.box(0.18, 0.46, 0.22, 0.24, 0xc8d0d4);
  pen.box(0.18, 0.46, 0.4, 0.42, 0xc8d0d4);
  for (const u of [0.19, 0.44]) pen.box(u, u + 0.015, 0.02, 0.42, 0xa8b0b4);
  pen.box(0.22, 0.32, 0.42, 0.48, 0x6aa8d8);
  pen.box(0.34, 0.42, 0.42, 0.46, 0xf4f6f4);
  for (let i = 0; i < 3; i++) {
    const x = 1.36 + i * 0.16;
    pen.box(x, x + 0.15, 0.06, 0.6, 0xf0f4f2);
    pen.box(x, x + 0.15, 0.06, 0.08, 0xb8c0c4);
    pen.box(x, x + 0.15, 0.58, 0.6, 0xb8c0c4);
    pen.box(x + 0.145, x + 0.16, 0.04, 0.6, 0xb8c0c4);
  }
  for (const u of [1.38, 1.82]) pen.oval(u, 0.02, 0.02, 0.02, 0x4a5056);
};

const BOOKS = [0x7a2a2a, 0x2f4a3a, 0x5a3a24, 0x2a3a5a, 0x8a6a3a] as const;

const councilBack: Painter = (pen, rand) => {
  const C = ROOM_LOOKS.council;
  pen.box(0, 2, 0, pen.high, C.walls);
  pen.box(0, 2, 0, 0.32, 0x6a4630);
  for (let x = 0.04; x < 2; x += 0.24) pen.box(x, x + 0.18, 0.05, 0.27, 0x7e5a3e);
  pen.box(0, 2, 0.32, 0.34, 0xd9b45a);
  pen.box(0, 2, 0.72, 0.735, 0xd9b45a);
  // A councillor's portrait in a gilt frame.
  pen.box(0.24, 0.76, 0.38, 0.7, 0xd9b45a);
  pen.box(0.27, 0.73, 0.41, 0.67, 0x2f4a3a);
  figure(pen, 0.5, 0.41, 0.24, 0x3f5f92);
  pen.box(0.46, 0.54, 0.5, 0.53, 0xe8b84a);
  // A case of ledgers, and the city's flag beside it.
  pen.box(1.18, 1.86, 0, 0.7, 0x4a2e1e);
  for (let row = 0; row < 4; row++) {
    const z = 0.04 + row * 0.165;
    pen.box(1.2, 1.84, z - 0.012, z, 0x3a2416);
    for (let x = 1.21; x < 1.82;) {
      const w = 0.025 + rand() * 0.02;
      pen.box(x, x + w, z, z + 0.11 + rand() * 0.03, of(BOOKS, Math.floor(rand() * 5)));
      x += w + 0.004;
    }
  }
  pen.line([[1.0, 0], [1.0, 0.74]], 0.012, 0xd9b45a);
  pen.shape([[1.006, 0.72], [1.13, 0.7], [1.12, 0.56], [1.006, 0.58]], 0x2f5aa8);
  pen.shape([[1.006, 0.66], [1.125, 0.64], [1.122, 0.61], [1.006, 0.63]], 0xf2ead8);
  pen.oval(1.0, 0.76, 0.012, 0.012, 0xe0b54a);
};

const nothing: Painter = () => undefined;

/** Each kind of room's two sheets: its back wall and what stands in the middle of it. */
export const ROOM_SHEETS: Readonly<Record<Exclude<Glimpse, 'home'>, { readonly back: Painter; readonly middle: Painter }>> = {
  goods: { back: goodsBack, middle: goodsMiddle },
  arcade: { back: arcadeBack, middle: arcadeMiddle },
  fishStalls: { back: fishBack, middle: fishMiddle },
  tailor: { back: tailorBack, middle: tailorMiddle },
  barber: { back: barberBack, middle: barberChairs },
  hats: { back: hatsBack, middle: hatsMiddle },
  surf: { back: surfBack, middle: surfMiddle },
  cafe: { back: cafeBack, middle: cafeMiddle },
  electronics: { back: electronicsBack, middle: electronicsMiddle },
  ward: { back: wardBack, middle: wardMiddle },
  council: { back: councilBack, middle: nothing },
};

/** The kinds of room that have sheets, in the order their sheets lie in the texture, two to each. */
export const SHEETED = GLIMPSES.filter((g): g is Exclude<Glimpse, 'home'> => g !== 'home');

/** The layer of the texture a kind of room's back wall is on; its middle sheet is on the next one. */
export const sheetLayer = (glimpse: Exclude<Glimpse, 'home'>): number => SHEETED.indexOf(glimpse) * 2;

/** Paints the sheets of a kind of room with `pen`, the same every time. */
export function paintSheets(glimpse: Exclude<Glimpse, 'home'>, back: SheetPen, middle: SheetPen): void {
  const seed = GLIMPSES.indexOf(glimpse) * 977 + 31;
  ROOM_SHEETS[glimpse].back(back, rng(seed));
  ROOM_SHEETS[glimpse].middle(middle, rng(seed + 1));
}

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

// A pen on two canvases: the colours, and in white what gives light of its own.
class CanvasPen implements SheetPen {
  constructor(readonly high: number, readonly paint: CanvasRenderingContext2D, readonly light: CanvasRenderingContext2D) {}

  #each(draw: (ctx: CanvasRenderingContext2D, fill: string) => void, color: number, shines: boolean): void {
    for (const [ctx, fill] of shines ? ([[this.paint, css(color)], [this.light, '#ffffff']] as const) : ([[this.paint, css(color)]] as const)) {
      ctx.fillStyle = fill;
      ctx.strokeStyle = fill;
      for (const shift of [-SHEET.width, 0, SHEET.width]) {
        ctx.setTransform(1, 0, 0, 1, shift, 0);
        draw(ctx, fill);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  #x(x: number): number {
    return (x * SHEET.width) / SHEET.tiles;
  }

  #y(z: number): number {
    return SHEET.height * (1 - z / this.high);
  }

  box(x0: number, x1: number, z0: number, z1: number, color: number, shines = false): void {
    this.#each((ctx) => { ctx.fillRect(this.#x(x0), this.#y(z1), this.#x(x1) - this.#x(x0), this.#y(z0) - this.#y(z1)); }, color, shines);
  }

  shape(pts: readonly Pt[], color: number, shines = false): void {
    this.#each((ctx) => {
      ctx.beginPath();
      for (const [x, z] of pts) ctx.lineTo(this.#x(x), this.#y(z));
      ctx.closePath();
      ctx.fill();
    }, color, shines);
  }

  oval(x: number, z: number, rx: number, rz: number, color: number, shines = false): void {
    this.#each((ctx) => {
      ctx.beginPath();
      ctx.ellipse(this.#x(x), this.#y(z), Math.max(0.5, this.#x(rx)), Math.max(0.5, (rz * SHEET.height) / this.high), 0, 0, Math.PI * 2);
      ctx.fill();
    }, color, shines);
  }

  line(pts: readonly Pt[], width: number, color: number, shines = false): void {
    this.#each((ctx) => {
      ctx.lineWidth = Math.max(1, this.#x(width));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [x, z] of pts) ctx.lineTo(this.#x(x), this.#y(z));
      ctx.stroke();
    }, color, shines);
  }
}

// Alpha of a middle sheet: nothing there, something there, or something there giving light of its own.
const MIDDLE_ALPHA = { empty: 0, solid: 128, shining: 255 } as const;
// How many pixels the colours of a middle sheet's shapes are spread past their edges, so that soft edges never go dark.
const BLEED = 3;

// One sheet as the texture keeps it: colour, and in alpha how much it shines (a back wall) or what is there (a middle sheet).
function sheetBytes(paint: CanvasRenderingContext2D, light: CanvasRenderingContext2D, middle: boolean): Uint8Array {
  const { width: w, height: h } = SHEET;
  const colour = paint.getImageData(0, 0, w, h).data;
  const glow = light.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const there = (colour[i * 4 + 3] ?? 0) > 127;
    out.set([colour[i * 4] ?? 0, colour[i * 4 + 1] ?? 0, colour[i * 4 + 2] ?? 0], i * 4);
    const shines = glow[i * 4] ?? 0;
    out[i * 4 + 3] = !middle ? shines : !there ? MIDDLE_ALPHA.empty : shines > 127 ? MIDDLE_ALPHA.shining : MIDDLE_ALPHA.solid;
  }
  if (middle) bleed(out, w, h);
  return out;
}

// Gives the empty pixels of a middle sheet the colour of their filled neighbours.
function bleed(px: Uint8Array, w: number, h: number): void {
  let known = new Uint8Array(w * h).map((_, i) => ((px[i * 4 + 3] ?? 0) > 0 ? 1 : 0));
  for (let round = 0; round < BLEED; round++) {
    const next = known.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (known[i] === 1) continue;
      let [r, g, b, n] = [0, 0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const j = ny * w + ((x + dx + w) % w);
        if (known[j] !== 1) continue;
        [r, g, b, n] = [r + (px[j * 4] ?? 0), g + (px[j * 4 + 1] ?? 0), b + (px[j * 4 + 2] ?? 0), n + 1];
      }
      if (n === 0) continue;
      px.set([r / n, g / n, b / n], i * 4);
      next[i] = 1;
    }
    known = next;
  }
}

/** Somewhere for every kind of room's sheets, black until painted. */
export function roomTexture(gl: Gl): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(Math.max(SHEET.width, SHEET.height)) + 1, gl.RGBA8, SHEET.width, SHEET.height, SHEETED.length * 2);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** Paints every kind of room's sheets into the texture that is bound, a kind at a time. */
export function* paintRooms(gl: Gl): Painting {
  const canvas = (): CanvasRenderingContext2D => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [SHEET.width, SHEET.height];
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx === null) throw new Error('no 2d canvas');
    return ctx;
  };
  const [backPaint, backLight, middlePaint, middleLight] = [canvas(), canvas(), canvas(), canvas()];
  for (const glimpse of SHEETED) {
    for (const ctx of [backPaint, backLight, middlePaint, middleLight]) ctx.clearRect(0, 0, SHEET.width, SHEET.height);
    const high = ROOM_LOOKS[glimpse].glass === 'shop' ? SHOP_HIGH : ROOM_HIGH;
    paintSheets(glimpse, new CanvasPen(high, backPaint, backLight), new CanvasPen(high, middlePaint, middleLight));
    const layer = sheetLayer(glimpse);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SHEET.width, SHEET.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheetBytes(backPaint, backLight, false));
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer + 1, SHEET.width, SHEET.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheetBytes(middlePaint, middleLight, true));
    yield;
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}
