// Gullmoor's heaps: the working tip's rubbish sorted into eight kinds, and the old north tip's hummocks, where heather,
// gorse and thorn have grown back over it. Each fills one solid tile and looks the same on every screen.
import { rng } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { outOf } from '../game/solid.js';
import { ROUND, at, drum, fill, groundShadow, mound, rod, slab, tyre, type G, type V3 } from './scrapShapes.js';

const S = ART_SCALE;

/** What a heap on the working tip is mostly made of. */
const HEAP_KINDS = ['bags', 'whitegoods', 'tyres', 'furniture', 'electronics', 'timber', 'metal', 'rubble'] as const;
/** One of the working tip's kinds of heap. */
export type HeapKind = (typeof HEAP_KINDS)[number];

/** What grows on a hummock of the old north tip. */
export type HummockKind = 'heather' | 'gorse' | 'stones' | 'menhir' | 'thorn' | 'relic' | 'vent';

/** The kind of heap on a tile: never the same as its neighbours along either street or straight down the screen. */
export const heapKindAt = (c: number, r: number): HeapKind => HEAP_KINDS[(Math.floor(c / 3) * 3 + Math.floor(r / 3) * 2) % HEAP_KINDS.length] ?? 'bags';

// The hummocks placed by hand; any other mound on the moor is heather.
const HUMMOCKS: Readonly<Record<string, HummockKind>> = {
  '14,5': 'stones', '20,5': 'heather', '23,5': 'thorn', '26,5': 'gorse', '17,8': 'menhir', '23,8': 'relic', '26,8': 'heather', '14,11': 'gorse', '17,11': 'heather', '20,11': 'vent',
};
/** What grows on the hummock on a tile. */
export const hummockKindAt = (c: number, r: number): HummockKind => HUMMOCKS[`${String(c)},${String(r)}`] ?? 'heather';

/** How high each heap stands at its top, in tiles. */
export const HEAP_HEIGHT: Readonly<Record<HeapKind, number>> = { bags: 0.5, whitegoods: 0.42, tyres: 0.34, furniture: 0.42, electronics: 0.44, timber: 0.44, metal: 0.42, rubble: 0.52 };

// The two heaps that hide something worth a second look: a lost bear and a garden gnome.
const TREASURES: ReadonlySet<string> = new Set(['26,24', '26,27', '20,27', '23,27']);
const HEAP_RADIUS = 0.5;
// Heaps are drawn this much larger than measured, filling their tile up to where a guardian's robe would brush them.
const HEAP_SCALE = 1.2;
// Where a gull can stand on each kind of heap: its offset from the middle and how high, before scaling.
const LOOKOUTS: Readonly<Record<HeapKind, V3>> = {
  bags: [-0.02, -0.06, 0.6], whitegoods: [-0.06, -0.2, 0.76], tyres: [-0.02, -0.04, 0.4], furniture: [0.24, 0.06, 0.54],
  electronics: [0.06, -0.16, 0.54], timber: [0.1, 0, 0.46], metal: [-0.3, 0.02, 0.48], rubble: [-0.06, -0.16, 0.46],
};
const EARTH: Readonly<Record<HeapKind, number>> = { bags: 0x6f5d48, whitegoods: 0x7a6750, tyres: 0x66574a, furniture: 0x7d6a52, electronics: 0x6a5c50, timber: 0x80694c, metal: 0x74604c, rubble: 0x948876 };
const LITTER = [0xe9e2d2, 0xd9dbe0, 0x4f86c6, 0xd45a4a, 0xe2bd4e, 0x6ea878, 0x3a3d46, 0xe9e2d2] as const;

type Item = (g: G, p: V3, yaw: number, rand: () => number) => void;
// An item, its offset from the heap's middle in tiles and the way it is turned.
type Placed = readonly [item: Item, dx: number, dy: number, yaw: number];

const pick = <T>(list: readonly T[], rand: () => number, fallback: T): T => list[Math.floor(rand() * list.length)] ?? fallback;

// A tied bin bag slumped under its own weight, with its knot up.
const bag = (color: number, size = 0.19): Item => (g, p) => {
  const { x, y } = at(...p);
  const w = size * ROUND;
  g.fillStyle(shade(color, 0.3), 1);
  g.fillEllipse(x + 1.2 * S, y - w * 0.3, w * 1.95, w * 1.16);
  g.fillStyle(color, 1);
  g.fillEllipse(x, y - w * 0.4, w * 1.84, w * 1.12);
  g.fillEllipse(x - w * 0.08, y - w * 0.74, w * 1.16, w * 0.78);
  g.fillStyle(shade(color, 0.16), 1);
  g.fillTriangle(x - w * 0.2, y - w * 1.0, x + w * 0.16, y - w * 1.0, x + w * 0.3, y - w * 1.42);
  g.fillTriangle(x - w * 0.16, y - w * 1.0, x + w * 0.1, y - w * 1.0, x - w * 0.3, y - w * 1.36);
  g.fillStyle(lit(color, 0.34), 0.75);
  g.fillEllipse(x - w * 0.36, y - w * 0.72, w * 0.56, w * 0.34);
  g.lineStyle(1 * S, shade(color, 0.42), 0.6);
  g.lineBetween(x - w * 0.02, y - w * 0.96, x - w * 0.34, y - w * 0.36);
  g.lineBetween(x + w * 0.06, y - w * 0.96, x + w * 0.4, y - w * 0.3);
};

const fridge: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.27, 0.25, 0.56], yaw, pitch: 0.24 }, 0xeceae2, ({ side, quad }) => {
    if (side !== 'south' && side !== 'west') return;
    quad(0, 0.64, 1, 0.67, 0x8d8f94);
    quad(0.08, 0.7, 0.15, 0.88, 0x55585f);
    quad(0.08, 0.4, 0.15, 0.58, 0x55585f);
    quad(0.5, 0, 0.92, 0.1, 0xb9744a, 0.7);
    quad(0.56, 0.74, 0.8, 0.86, 0x5f8fc0);
  });
};

const washer: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.29, 0.27, 0.31], yaw, roll: -0.12 }, 0xe2e4e4, ({ side, quad, disc }) => {
    if (side !== 'south') return;
    quad(0, 0.82, 1, 1, 0xb8bec6);
    disc(0.8, 0.91, 0.05, 0.05, 0x4b5058);
    disc(0.46, 0.42, 0.33, 0.32, 0x9aa4ae);
    disc(0.46, 0.42, 0.24, 0.23, 0x35424f);
    disc(0.4, 0.5, 0.08, 0.06, 0x9fc0cc);
  });
};

const cooker: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.28, 0.26, 0.3], yaw, pitch: -0.14 }, 0xd8d2c4, ({ side, quad, disc }) => {
    if (side === 'south') {
      quad(0.12, 0.12, 0.88, 0.62, 0x2c3138);
      quad(0.12, 0.66, 0.88, 0.7, 0x8f9298);
      for (const u of [0.2, 0.4, 0.6, 0.8]) disc(u, 0.86, 0.05, 0.05, 0x3a3d44);
    }
    if (side === 'top') for (const [u, v] of [[0.27, 0.28], [0.72, 0.28], [0.27, 0.72], [0.72, 0.72]] as const) disc(u, v, 0.15, 0.15, 0x33363d);
  });
};

const crt: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.31, 0.25, 0.25], yaw, roll: -0.1 }, 0x5a4a44, ({ side, quad, disc, put }) => {
    if (side !== 'south') return;
    quad(0.07, 0.12, 0.76, 0.9, 0x23272e);
    quad(0.1, 0.16, 0.73, 0.86, 0x6f95a2);
    fill(g, 0xd9eef0, [put(0.14, 0.8), put(0.4, 0.8), put(0.2, 0.3), put(0.14, 0.3)], 0.4);
    for (const v of [0.72, 0.5]) disc(0.87, v, 0.05, 0.07, 0xc9b98a);
  });
  rod(g, [p[0], p[1] - 0.04, p[2] + 0.25], [p[0] - 0.12, p[1] + 0.02, p[2] + 0.5], 1.2, 0xb9bec6);
  rod(g, [p[0], p[1] - 0.04, p[2] + 0.25], [p[0] + 0.14, p[1] - 0.06, p[2] + 0.48], 1.2, 0xb9bec6);
};

const tower: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.14, 0.27, 0.28], yaw, pitch: 0.2 }, 0xcfc7b2, ({ side, quad, disc }) => {
    if (side === 'south') {
      quad(0.14, 0.74, 0.86, 0.82, 0x8d8878);
      quad(0.14, 0.6, 0.86, 0.68, 0x8d8878);
      disc(0.5, 0.36, 0.14, 0.07, 0x6ec28a);
    }
    if (side === 'east') for (const v of [0.2, 0.3, 0.4]) quad(0.2, v, 0.7, v + 0.04, 0x8d8878);
  });
};

const keyboard: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.34, 0.13, 0.025], yaw, roll: 0.24 }, 0xd9d3c4, ({ side, quad }) => {
    if (side !== 'top') return;
    for (const v of [0.14, 0.4, 0.66]) quad(0.06, v, 0.94, v + 0.18, 0x8e8a80);
  });
};

const cables: Item = (g, p, _yaw, rand) => {
  const c = at(...p);
  for (const color of [0xd45a4a, 0x2f333b, 0x3f76b8, 0xe2bd4e]) {
    g.lineStyle(1.3 * S, color, 1);
    g.beginPath();
    const a = rand() * Math.PI * 2;
    for (let i = 0; i <= 14; i++) {
      const t = a + i * 0.9;
      const r = (3 + ((i * 7) % 5) * 1.1) * S;
      const q = { x: c.x + Math.cos(t) * r * 1.2, y: c.y - 2 * S + Math.sin(t) * r * 0.62 };
      if (i === 0) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    }
    g.strokePath();
  }
};

// An armchair or sofa with a burst cushion, its back to the north-east.
const sofa = (color: number): Item => (g, p, yaw) => {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const part = (u: number, v: number, z: number, size: V3, tint: number): void => {
    slab(g, { at: [p[0] + u * c - v * s, p[1] + u * s + v * c, p[2] + z], size, yaw }, tint);
  };
  part(0, -0.11, 0, [0.62, 0.09, 0.34], color);
  part(-0.28, 0.02, 0, [0.08, 0.26, 0.24], shade(color, 0.08));
  part(0, 0.02, 0, [0.5, 0.26, 0.13], color);
  part(-0.12, 0.03, 0.13, [0.22, 0.22, 0.05], lit(color, 0.16));
  part(0.13, 0.03, 0.13, [0.22, 0.22, 0.05], lit(color, 0.12));
  part(0.28, 0.02, 0, [0.08, 0.26, 0.24], shade(color, 0.08));
  const f = at(p[0] + 0.16 * c, p[1] + 0.16 * s, p[2] + 0.2);
  g.fillStyle(0xf2e6c4, 1);
  g.fillCircle(f.x, f.y, 3 * S);
  g.fillCircle(f.x + 3 * S, f.y + 1 * S, 2 * S);
};

const mattress: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.62, 0.36, 0.09], yaw, roll: 0.85 }, 0xe8dfcd, ({ side, quad, disc }) => {
    if (side !== 'south' && side !== 'top' && side !== 'under') return;
    for (let i = 1; i < 9; i++) quad(i / 9 - 0.012, 0, i / 9 + 0.012, 1, 0x8fa9c4, 0.8);
    disc(0.7, 0.4, 0.12, 0.18, 0xc9a878);
  });
};

const drawers: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.3, 0.22, 0.34], yaw, pitch: 0.1 }, 0x9c6c45, ({ side, quad, disc }) => {
    if (side !== 'south') return;
    for (const v of [0.06, 0.38, 0.7]) {
      quad(0.08, v, 0.92, v + 0.25, v === 0.38 ? 0x3d2a1e : 0xb5825a);
      if (v !== 0.38) disc(0.5, v + 0.13, 0.05, 0.04, 0xe2bd4e);
    }
  });
};

const lampshade: Item = (g, p) => {
  rod(g, [p[0], p[1], p[2]], [p[0] + 0.05, p[1] - 0.05, p[2] + 0.42], 1.8, 0x8a6a3c);
  const t = at(p[0] + 0.05, p[1] - 0.05, p[2] + 0.5);
  fill(g, 0xe7b7a0, [{ x: t.x - 9 * S, y: t.y + 6 * S }, { x: t.x + 9 * S, y: t.y + 6 * S }, { x: t.x + 5 * S, y: t.y - 5 * S }, { x: t.x - 5 * S, y: t.y - 5 * S }]);
  fill(g, 0xc98a78, [{ x: t.x + 2 * S, y: t.y + 6 * S }, { x: t.x + 9 * S, y: t.y + 6 * S }, { x: t.x + 5 * S, y: t.y - 5 * S }, { x: t.x + 1 * S, y: t.y - 5 * S }]);
};

const pallet: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.44, 0.4, 0.07], yaw, roll: -0.2 }, 0xb88a58, ({ side, quad }) => {
    if (side === 'top') for (const v of [0.17, 0.39, 0.61, 0.83]) quad(0, v - 0.03, 1, v + 0.03, 0x5c4029);
    else quad(0.16, 0.2, 0.84, 0.7, 0x4c3422);
  });
};

const plank = (color: number, pitch: number): Item => (g, p, yaw) => {
  slab(g, { at: p, size: [0.8, 0.09, 0.035], yaw, pitch }, color, ({ side, quad }) => {
    if (side === 'top') quad(0.02, 0.45, 0.98, 0.52, shade(color, 0.2), 0.7);
  });
};

const doorLeaf: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.32, 0.045, 0.62], yaw, roll: -0.5 }, 0x5f938c, ({ side, quad, disc }) => {
    if (side !== 'south') return;
    quad(0.16, 0.08, 0.84, 0.44, 0x4c7d77);
    quad(0.16, 0.54, 0.84, 0.92, 0x4c7d77);
    disc(0.88, 0.5, 0.05, 0.03, 0xe2bd4e);
  });
};

// A shopping trolley on its side wheels: a wire basket with a red handle.
const trolley: Item = (g, p, yaw) => {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const q = (u: number, v: number, z: number): V3 => [p[0] + u * c - v * s, p[1] + u * s + v * c, p[2] + z];
  const steel = 0xc4cad2;
  for (const v of [-0.11, 0.11]) {
    rod(g, q(-0.19, v, 0.32), q(0.2, v, 0.28), 1.6, steel);
    rod(g, q(-0.15, v, 0.12), q(0.17, v, 0.12), 1.4, steel);
    for (let i = 0; i <= 6; i++) rod(g, q(-0.15 + i * 0.053, v, 0.12), q(-0.19 + i * 0.065, v, 0.32 - i * 0.006), 0.7, steel);
    rod(g, q(-0.15, v, 0.12), q(0.1, v, 0.02), 1.4, 0x8d949e);
  }
  for (const u of [-0.19, 0.2]) rod(g, q(u, -0.11, u < 0 ? 0.32 : 0.28), q(u, 0.11, u < 0 ? 0.32 : 0.28), 1.6, steel);
  rod(g, q(-0.22, -0.11, 0.35), q(-0.22, 0.11, 0.35), 2.8, 0xd0443c);
  g.fillStyle(0x24242a, 1);
  for (const [u, v] of [[-0.13, -0.1], [-0.13, 0.1], [0.12, -0.1], [0.12, 0.1]] as const) {
    const w = at(...q(u, v, 0.02));
    g.fillCircle(w.x, w.y, 2 * S);
  }
};

const bikeWheel: Item = (g, p, yaw) => {
  const c = at(p[0], p[1], p[2] + 0.2);
  const [rx, ry] = [0.17 * ROUND * (0.5 + 0.35 * Math.abs(Math.cos(yaw))), 0.2 * ROUND * 0.86];
  g.lineStyle(0.7 * S, 0xbfc5cd, 0.9);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    g.lineBetween(c.x - Math.cos(a) * rx, c.y - Math.sin(a) * ry, c.x + Math.cos(a) * rx, c.y + Math.sin(a) * ry);
  }
  g.lineStyle(2.2 * S, 0x2c2c32, 1);
  g.strokeEllipse(c.x, c.y, rx * 2, ry * 2, 22);
};

const oilDrum = (color: number): Item => (g, p) => {
  drum(g, p[0], p[1], p[2], 0.12, 0.34, color, shade(color, 0.2));
  const c = at(p[0], p[1], p[2]);
  g.lineStyle(1.4 * S, lit(color, 0.25), 0.8);
  for (const z of [0.12, 0.23]) {
    const y = c.y - z * 39.2 * S;
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      const q = { x: c.x - Math.cos(a) * 0.12 * ROUND, y: y + Math.sin(a) * 0.06 * ROUND };
      if (i === 0) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    }
    g.strokePath();
  }
};

const radiator: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.4, 0.07, 0.26], yaw, roll: -0.35 }, 0xddd8cc, ({ side, quad }) => {
    if (side === 'south') for (let i = 1; i < 8; i++) quad(i / 8 - 0.02, 0.04, i / 8 + 0.02, 0.96, 0x9d988c);
  });
};

const pipe = (color: number): Item => (g, p, yaw) => {
  const reach: V3 = [p[0] + Math.cos(yaw) * 0.42, p[1] + Math.sin(yaw) * 0.42, p[2] + 0.2];
  rod(g, [p[0] - Math.cos(yaw) * 0.3, p[1] - Math.sin(yaw) * 0.3, p[2]], reach, 5, shade(color, 0.12));
  rod(g, [p[0] - Math.cos(yaw) * 0.3, p[1] - Math.sin(yaw) * 0.3, p[2] + 0.025], [reach[0], reach[1], reach[2] + 0.025], 1.8, lit(color, 0.3));
  const e = at(...reach);
  g.fillStyle(0x201d22, 1);
  g.fillCircle(e.x, e.y, 2.2 * S);
};

const bricks: Item = (g, p, _yaw, rand) => {
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.03 + rand() * 0.13;
    slab(g, { at: [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, p[2] + (i > 4 ? 0.07 : 0)], size: [0.14, 0.07, 0.06], yaw: rand() * 3 }, pick([0xb5573f, 0xa34a36, 0xc26a4c], rand, 0xb5573f));
  }
};

const concrete: Item = (g, p, yaw) => {
  for (const v of [-0.08, 0.04]) rod(g, [p[0] + v, p[1], p[2] + 0.1], [p[0] + v + 0.26, p[1] - 0.14, p[2] + 0.42], 1.4, 0x9a5638);
  slab(g, { at: p, size: [0.46, 0.34, 0.09], yaw, pitch: -0.4 }, 0xb2aca0, ({ side, quad }) => {
    if (side === 'top') quad(0.1, 0.2, 0.5, 0.24, 0x8d877c, 0.8);
  });
};

const bath: Item = (g, p, yaw) => {
  slab(g, { at: p, size: [0.56, 0.28, 0.2], yaw, roll: -0.16 }, 0xebe9e0, ({ side, quad }) => {
    if (side !== 'top') return;
    quad(0.06, 0.12, 0.94, 0.88, 0xb7bcc0);
    quad(0.1, 0.18, 0.9, 0.62, 0x8f969c);
  });
};

const toilet: Item = (g, p, yaw) => {
  slab(g, { at: [p[0] - 0.02, p[1] - 0.1, p[2]], size: [0.2, 0.09, 0.3], yaw }, 0xf0eee6);
  drum(g, p[0], p[1] + 0.02, p[2], 0.1, 0.16, 0xf0eee6, 0xbfc4c8);
};

const teddy: Item = (g, p) => {
  const { x, y } = at(...p);
  const fur = 0xb98652;
  g.fillStyle(shade(fur, 0.2), 1);
  for (const dx of [-5, 5]) g.fillEllipse(x + dx * S, y - 2 * S, 6 * S, 4.6 * S);
  g.fillStyle(fur, 1);
  g.fillEllipse(x, y - 7 * S, 11 * S, 12 * S);
  for (const dx of [-3.8, 3.8]) g.fillCircle(x + dx * S, y - 19 * S, 2.3 * S);
  g.fillCircle(x, y - 15.5 * S, 5 * S);
  g.fillStyle(0xe8cfa4, 1);
  g.fillEllipse(x, y - 14 * S, 4.6 * S, 3.4 * S);
  g.fillEllipse(x, y - 6.6 * S, 6 * S, 7 * S);
  g.fillStyle(0x2a2028, 1);
  g.fillCircle(x - 1.8 * S, y - 16.6 * S, 0.8 * S);
  g.fillCircle(x + 1.8 * S, y - 16.6 * S, 0.8 * S);
  g.fillCircle(x, y - 14.8 * S, 0.9 * S);
};

const gnome: Item = (g, p) => {
  const { x, y } = at(...p);
  const k = 0.66 * S;
  g.fillStyle(0x3f6fa8, 1);
  g.fillTriangle(x - 5 * k, y, x + 5 * k, y, x, y - 13 * k);
  g.fillStyle(0xf0c09a, 1);
  g.fillCircle(x, y - 11.5 * k, 3 * k);
  g.fillStyle(0xf3efe4, 1);
  g.fillTriangle(x - 4 * k, y - 10.5 * k, x + 4 * k, y - 10.5 * k, x, y - 3 * k);
  g.fillStyle(0xd0443c, 1);
  g.fillTriangle(x - 4.4 * k, y - 12.5 * k, x + 4.4 * k, y - 12.5 * k, x + 1 * k, y - 23 * k);
};

const flatTyre: Item = (g, p) => {
  tyre(g, [p[0], p[1], p[2] + 0.05], 0.19);
};
const leaningTyre: Item = (g, p, yaw) => {
  tyre(g, [p[0], p[1], p[2] + 0.17], 0.2, 1.15, yaw);
};

const BAGS = [0x30343d, 0x2d5243, 0x36404f, 0x453a50, 0x3d5f86, 0xd9d4c6] as const;

function itemsOf(kind: HeapKind, rand: () => number, treasure: boolean): readonly Placed[] {
  const spare = bag(pick(BAGS, rand, 0x30343d), 0.15);
  switch (kind) {
    case 'bags':
      return [
        ...[[-0.26, -0.08], [0.02, -0.24], [0.24, -0.1], [-0.12, 0.04], [0.12, 0.02], [-0.3, 0.16], [0.28, 0.14], [0.0, 0.24], [-0.02, -0.06]].map(([dx = 0, dy = 0], i): Placed => [bag(BAGS[(i * 5 + Math.floor(rand() * 2)) % BAGS.length] ?? 0x30343d, 0.15 + rand() * 0.06), dx, dy, 0]),
        ...(treasure ? ([[teddy, 0.3, 0.3, 0]] as const) : []),
      ];
    case 'whitegoods':
      return [[fridge, -0.1, -0.2, 0.25], [cooker, 0.22, -0.08, -0.2], [washer, -0.22, 0.12, 0.12], [spare, 0.12, 0.22, 0], [bag(0xd9d4c6, 0.13), 0.32, 0.2, 0]];
    case 'tyres':
      return [[flatTyre, -0.2, -0.2, 0], [flatTyre, 0.18, -0.16, 0], [flatTyre, -0.02, -0.04, 0], [leaningTyre, -0.28, 0.1, 0.7], [flatTyre, 0.08, 0.14, 0], [leaningTyre, 0.26, 0.2, 0.95], [oilDrum(0x3f76b8), 0.34, -0.02, 0]];
    case 'furniture':
      return [[mattress, -0.04, -0.24, 0.1], [lampshade, 0.26, -0.12, 0], [drawers, 0.24, 0.06, -0.25], [sofa(0xa8514a), -0.08, 0.12, 0.12], [spare, 0.28, 0.28, 0]];
    case 'electronics':
      return [[tower, -0.26, -0.12, 0.2], [crt, 0.06, -0.16, -0.1], [tower, 0.3, -0.04, -0.4], [cables, -0.04, 0.12, 0], [crt, -0.2, 0.18, 0.2], [keyboard, 0.2, 0.2, -0.5], [bag(0x3d5f86, 0.13), 0.34, 0.2, 0]];
    case 'timber':
      return [[plank(0xb07c4c, 0.3), -0.06, -0.16, 0.7], [doorLeaf, -0.24, -0.04, 0.2], [pallet, 0.1, 0.0, 0.2], [plank(0x8f643f, -0.26), 0.04, 0.06, -0.5], [plank(0xc79a66, 0.12), 0.02, 0.22, 0.1], [bricks, 0.32, 0.2, 0]];
    case 'metal':
      return [[pipe(0x9a6a48), -0.1, -0.18, -0.5], [radiator, 0.18, -0.12, 0.15], [oilDrum(0xc65a3c), -0.3, 0.02, 0], [trolley, 0.02, 0.1, 0.35], [bikeWheel, 0.3, 0.14, 0.4], [pipe(0x6f7a86), -0.02, 0.28, 0.2]];
    case 'rubble':
      return [[concrete, -0.06, -0.16, 0.4], [bricks, 0.24, -0.06, 0], [bath, -0.14, 0.12, 0.2], [bricks, 0.1, 0.24, 0], [toilet, 0.3, 0.12, -0.2], ...(treasure ? ([[gnome, -0.26, 0.28, 0]] as const) : [])];
  }
}

// Scraps of paper, card and plastic pressed into a heap's sides.
function litter(g: G, x: number, y: number, radius: number, rise: (dx: number, dy: number) => number, rand: () => number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    const [dx, dy] = [Math.cos(a) * d, Math.sin(a) * d];
    const p = at(x + dx, y + dy, rise(dx, dy));
    const w = (1.4 + rand() * 2.6) * S;
    const h = (0.9 + rand() * 1.4) * S;
    const skew = (rand() - 0.5) * 3 * S;
    const color = pick(LITTER, rand, 0xe9e2d2);
    fill(g, dx - dy > 0.1 ? shade(color, 0.22) : color, [{ x: p.x - w, y: p.y + skew * 0.3 }, { x: p.x + skew, y: p.y - h }, { x: p.x + w, y: p.y - skew * 0.3 }, { x: p.x - skew * 0.4, y: p.y + h }], 0.95);
  }
}

// An item on a heap laid out the other way round: boxes still face the street, while a leaning tyre swings with its axle.
const swapped = ([item, dx, dy, yaw]: Placed): Placed => [item, dy, dx, item === leaningTyre ? Math.PI / 2 - yaw : -yaw];

// Every other heap of a kind is laid out the other way round, so no two in view match.
const mirrored = (c: number, r: number): boolean => (Math.floor(c / 3) + Math.floor(r / 3)) % 2 === 1;

/** The highest footing on a heap, in tiles. */
export function heapLookout(c: number, r: number): V3 {
  const [u, v, z] = LOOKOUTS[heapKindAt(c, r)];
  const [dx, dy] = mirrored(c, r) ? [v, u] : [u, v];
  return [c + 0.5 + dx * HEAP_SCALE, r + 0.5 + dy * HEAP_SCALE, z * HEAP_SCALE];
}

/** One heap on the working tip, in world coordinates. */
export function drawHeap(g: G, c: number, r: number): void {
  const rand = rng(c * 977 + r * 613);
  const kind = heapKindAt(c, r);
  const x = c + 0.5;
  const y = r + 0.5;
  const foot = at(x, y);
  g.save();
  g.translateCanvas(foot.x * (1 - HEAP_SCALE), foot.y * (1 - HEAP_SCALE));
  g.scaleCanvas(HEAP_SCALE, HEAP_SCALE);
  groundShadow(g, x + 0.06, y, HEAP_RADIUS * 1.04, HEAP_RADIUS * 0.98, 0.24);
  earthen(g, x, y, HEAP_RADIUS * 1.04, 0.1, shade(EARTH[kind], 0.12), rand, 13);
  const rise = earthen(g, x, y, HEAP_RADIUS * 0.9, HEAP_HEIGHT[kind] * 0.8, EARTH[kind], rand, 11);
  litter(g, x, y, HEAP_RADIUS * 0.84, rise, rand, 30);
  const items = [...itemsOf(kind, rand, TREASURES.has(`${String(c)},${String(r)}`))].map((placed) => (mirrored(c, r) ? swapped(placed) : placed));
  for (const [item, dx, dy, yaw] of items.sort((a, b) => a[1] + a[2] - b[1] - b[2])) {
    item(g, [x + dx, y + dy, Math.max(0, rise(dx, dy) - 0.03)], yaw + (rand() - 0.5) * 0.5, rand);
  }
  g.restore();
}

const HEATHER = [0x8d5a9a, 0xa66db2, 0x74487f, 0xbd86c6, 0x93609f] as const;
const TURF = 0x66713f;

// Sprigs of heather over a hummock: upright tufts, brighter where the sun catches them.
function heather(g: G, x: number, y: number, radius: number, rise: (dx: number, dy: number) => number, rand: () => number, count: number): void {
  const sprigs = Array.from({ length: count * 2 }, () => {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, tone: rand(), k: 0.75 + rand() * 0.55 };
  }).sort((p, q) => p.dx + p.dy - q.dx - q.dy);
  for (const { dx, dy, tone, k } of sprigs) {
    const p = at(x + dx, y + dy, rise(dx, dy));
    const base = tone < 0.18 ? 0x5d7034 : (HEATHER[Math.floor(tone * 31) % HEATHER.length] ?? 0x8d5a9a);
    const color = dx - dy < 0 ? lit(base, 0.12) : shade(base, 0.18);
    const tip = { x: p.x + (1.6 + dx * 5) * S, y: p.y - 8.4 * k * S };
    g.fillStyle(shade(color, 0.3), 1);
    g.fillTriangle(p.x - 2.6 * k * S, p.y + 0.8 * S, p.x + 2.9 * k * S, p.y + 0.8 * S, tip.x, tip.y);
    g.fillStyle(color, 1);
    g.fillTriangle(p.x - 2.6 * k * S, p.y + 0.8 * S, p.x + 0.5 * k * S, p.y + 0.8 * S, tip.x, tip.y);
    g.fillStyle(lit(color, 0.42), 0.9);
    g.fillCircle(tip.x - 0.5 * S, tip.y + 1.8 * k * S, 0.75 * k * S);
  }
}

// A mound of soil and whatever else has rotted down in it.
const earthen: typeof mound = (...heap) => outOf('earth', () => mound(...heap));

function boulder(g: G, x: number, y: number, size: number, rand: () => number, color = 0x9a948e): void {
  groundShadow(g, x + size * 0.2, y, size * 1.02, size * 0.9, 0.2);
  const rise = outOf('stone', () => mound(g, x, y, size, size * 0.95, color, rand, 7, 0, 'boulder'));
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.4 + rand() * 0.9);
    const d = size * rand() * 0.6;
    const p = at(x + Math.cos(a) * d, y + Math.sin(a) * d, rise(Math.cos(a) * d, Math.sin(a) * d));
    g.fillStyle(i % 2 === 0 ? 0xc9b25c : 0xd9d6c4, 0.75);
    g.fillEllipse(p.x, p.y, (2 + rand() * 3) * S, (1.2 + rand() * 1.6) * S);
  }
}

// A thorn tree bent flat by the sea wind, streaming east with its last red haws.
function thorn(g: G, x: number, y: number, rise: (dx: number, dy: number) => number, rand: () => number): void {
  const bark = 0x5c4738;
  const spine: readonly V3[] = [[x - 0.06, y + 0.04, rise(0, 0)], [x - 0.05, y + 0.02, 0.8], [x + 0.1, y - 0.06, 1.2], [x + 0.36, y - 0.22, 1.48], [x + 0.62, y - 0.4, 1.6]];
  spine.forEach((p, i) => {
    const q = spine[i + 1];
    if (q === undefined) return;
    rod(g, p, q, 5.2 - i * 1.1, shade(bark, 0.2));
    rod(g, [p[0] - 0.02, p[1] + 0.02, p[2]], [q[0] - 0.02, q[1] + 0.02, q[2]], 2.2 - i * 0.4, lit(bark, 0.25));
  });
  rod(g, [x - 0.02, y, 1], [x - 0.12, y + 0.1, 1.32], 2, bark);
  const leaf = 0x4f6b38;
  const clumps = [[-0.14, 0.12, 1.42, 10], [0.1, -0.04, 1.5, 13], [0.3, -0.16, 1.66, 13], [0.5, -0.3, 1.74, 12], [0.72, -0.46, 1.76, 9], [0.28, -0.24, 1.46, 11], [0.52, -0.42, 1.54, 10]] as const;
  for (const [dx, dy, z, k] of clumps) {
    const p = at(x + dx, y + dy, z);
    g.fillStyle(shade(leaf, 0.34), 1);
    g.fillEllipse(p.x + 1.5 * S, p.y + 2.5 * S, k * 2.3 * S, k * 1.65 * S);
  }
  for (const [dx, dy, z, k] of clumps) {
    const p = at(x + dx, y + dy, z);
    g.fillStyle(leaf, 1);
    g.fillEllipse(p.x, p.y, k * 2.1 * S, k * 1.45 * S);
    g.fillStyle(lit(leaf, 0.3), 0.85);
    g.fillEllipse(p.x - k * 0.3 * S, p.y - k * 0.28 * S, k * 1.3 * S, k * 0.55 * S);
  }
  for (let i = 0; i < 22; i++) {
    const [dx, dy, z, k] = clumps[Math.floor(rand() * clumps.length)] ?? clumps[0];
    const p = at(x + dx, y + dy, z);
    g.fillStyle(rand() > 0.35 ? 0xc8433c : 0xe9dfc2, 1);
    g.fillCircle(p.x + (rand() - 0.5) * k * 2 * S, p.y + (rand() - 0.5) * k * S, 1.1 * S);
  }
}

// A weathered standing stone, far older than the tip, with a ringed hollow worn into its face.
function menhir(g: G, x: number, y: number, rise: (dx: number, dy: number) => number): void {
  const stone = 0x9d968e;
  const z = rise(0, 0) - 0.06;
  const south = [at(x - 0.17, y + 0.12, z), at(x + 0.17, y + 0.12, z), at(x + 0.15, y + 0.1, z + 1.02), at(x + 0.03, y + 0.06, z + 1.46), at(x - 0.09, y + 0.07, z + 1.36), at(x - 0.17, y + 0.11, z + 0.9)];
  const east = [at(x + 0.17, y + 0.12, z), at(x + 0.17, y - 0.14, z), at(x + 0.13, y - 0.12, z + 1.1), at(x + 0.03, y + 0.06, z + 1.46), at(x + 0.15, y + 0.1, z + 1.02)];
  outOf('stone', () => {
    fill(g, shade(stone, 0.4), east);
    fill(g, lit(stone, 0.12), south);
  });
  fill(g, lit(stone, 0.34), [at(x - 0.17, y + 0.11, z + 0.9), at(x - 0.09, y + 0.07, z + 1.36), at(x - 0.06, y + 0.08, z + 0.94)], 0.8);
  const ring = at(x + 0.0, y + 0.12, z + 0.74);
  for (const [k, color] of [[6.4, 0x7a736c], [4.6, 0xb3aca2], [3, 0x746d66]] as const) {
    g.fillStyle(color, 1);
    g.fillEllipse(ring.x, ring.y, k * S, k * 1.2 * S);
  }
  for (const [dx, dz, k] of [[-0.1, 0.4, 5], [0.08, 0.24, 4], [0.07, 1.1, 4.4], [-0.08, 1.16, 3.4]] as const) {
    const p = at(x + dx, y + 0.12, z + dz);
    g.fillStyle(0xc2ad58, 0.7);
    g.fillEllipse(p.x, p.y, k * S, k * 0.7 * S);
  }
}

// Old rubbish sunk into the turf: a fridge on its back grown through with flowers, and a tyre somebody planted up.
function relic(g: G, x: number, y: number, rise: (dx: number, dy: number) => number, rand: () => number): void {
  slab(g, { at: [x - 0.1, y - 0.06, rise(-0.1, -0.06) - 0.12], size: [0.56, 0.3, 0.24], yaw: 0.22, roll: -0.12 }, 0xcfd2c8, ({ side, quad }) => {
    if (side === 'top') {
      quad(0.06, 0.1, 0.94, 0.9, 0x3f4a30);
      quad(0.06, 0.1, 0.34, 0.9, 0x586a3a);
    } else {
      quad(0.1, 0, 0.5, 0.36, 0xa9683f, 0.65);
      quad(0.7, 0, 0.94, 0.5, 0xa9683f, 0.5);
    }
  });
  const bloom = (p: Pt2, color: number, k: number): void => {
    g.lineStyle(1.1 * S, 0x4f7038, 1);
    g.lineBetween(p.x, p.y, p.x + (rand() - 0.5) * 3 * S, p.y - k * S);
    g.fillStyle(color, 1);
    g.fillCircle(p.x, p.y - k * S, 2.2 * S);
    g.fillStyle(0xfff3c4, 1);
    g.fillCircle(p.x - 0.4 * S, p.y - (k + 0.4) * S, 0.8 * S);
  };
  for (let i = 0; i < 9; i++) bloom(at(x - 0.3 + i * 0.05, y - 0.12 + rand() * 0.14, rise(-0.1, -0.06) + 0.06), [0xf6f0e4, 0xf2c84c, 0xe87a8c][i % 3] ?? 0xf6f0e4, 6 + rand() * 7);
  const t: V3 = [x + 0.2, y + 0.2, rise(0.2, 0.2) + 0.04];
  tyre(g, t, 0.19);
  for (let i = 0; i < 8; i++) bloom(at(t[0] + (rand() - 0.5) * 0.16, t[1] + (rand() - 0.5) * 0.16, t[2] + 0.04), [0xe0525a, 0xffb84c][i % 2] ?? 0xe0525a, 4 + rand() * 6);
}

// A gas vent from the old tip below: a concrete collar, a steel pipe with a cowl and a yellow warning plate.
function vent(g: G, x: number, y: number, rise: (dx: number, dy: number) => number): void {
  const z = rise(0, 0) - 0.08;
  outOf('concrete', () => { drum(g, x, y, z, 0.24, 0.16, 0xb4aea2); });
  outOf('steel', () => {
    drum(g, x, y, z + 0.16, 0.075, 0.74, 0x8f9aa2);
    drum(g, x, y, z + 0.94, 0.15, 0.04, 0x75818a);
  });
  const cap = at(x, y, z + 1.14);
  const brim = at(x, y, z + 0.98);
  for (const [k, color] of [[1, 0x98a4ac], [-1, 0x66717a]] as const) fill(g, color, [{ x: brim.x - k * 0.15 * ROUND, y: brim.y }, { x: brim.x, y: brim.y + 0.075 * ROUND }, cap]);
  const p = at(x, y + 0.08, z + 0.6);
  g.fillStyle(0x2a2a30, 1);
  g.fillTriangle(p.x - 7 * S, p.y + 5 * S, p.x + 7 * S, p.y + 5 * S, p.x, p.y - 8 * S);
  g.fillStyle(0xf2c22e, 1);
  g.fillTriangle(p.x - 5 * S, p.y + 4 * S, p.x + 5 * S, p.y + 4 * S, p.x, p.y - 5.6 * S);
  g.fillStyle(0x2a2a30, 1);
  g.fillRect(p.x - 0.7 * S, p.y - 2.4 * S, 1.4 * S, 3.8 * S);
  g.fillCircle(p.x, p.y + 2.6 * S, 0.8 * S);
}

type Pt2 = ReturnType<typeof at>;

/** One hummock of the old north tip, in world coordinates. */
export function drawHummock(g: G, c: number, r: number): void {
  const rand = rng(c * 433 + r * 1291);
  const kind = hummockKindAt(c, r);
  const x = c + 0.5;
  const y = r + 0.5;
  groundShadow(g, x + 0.05, y, 0.52, 0.48, 0.2);
  if (kind === 'stones') {
    earthen(g, x, y, 0.5, 0.14, TURF, rand, 12);
    boulder(g, x - 0.12, y - 0.14, 0.27, rand);
    boulder(g, x + 0.2, y - 0.02, 0.2, rand, 0xa69c90);
    heather(g, x - 0.1, y + 0.24, 0.2, () => 0.06, rand, 12);
    boulder(g, x + 0.06, y + 0.24, 0.14, rand, 0x8f8a88);
    return;
  }
  const high = kind === 'heather' ? 0.46 : kind === 'gorse' ? 0.36 : 0.24;
  const rise = earthen(g, x, y, 0.5, high, TURF, rand, 12);
  if (kind === 'heather') {
    heather(g, x, y, 0.47, rise, rand, 64);
    return;
  }
  if (kind === 'gorse') {
    const sprays = Array.from({ length: 40 }, () => ({ a: rand() * Math.PI * 2, d: Math.sqrt(rand()) * 0.44, k: 0.7 + rand() * 0.6 })).sort((p, q) => (Math.cos(p.a) + Math.sin(p.a)) * p.d - (Math.cos(q.a) + Math.sin(q.a)) * q.d);
    for (const { a, d, k } of sprays) {
      const [dx, dy] = [Math.cos(a) * d, Math.sin(a) * d];
      const p = at(x + dx, y + dy, rise(dx, dy));
      const leaf = dx - dy < 0 ? 0x5b7a3e : 0x3c5634;
      g.fillStyle(shade(leaf, 0.24), 1);
      g.fillTriangle(p.x - 5 * k * S, p.y + 1 * S, p.x + 5 * k * S, p.y + 1 * S, p.x + dx * 8 * S, p.y - 13 * k * S);
      g.fillStyle(leaf, 1);
      g.fillTriangle(p.x - 5 * k * S, p.y + 1 * S, p.x + 1 * S, p.y + 1 * S, p.x + dx * 8 * S, p.y - 13 * k * S);
      for (let i = 0; i < 3; i++) {
        g.fillStyle(rand() > 0.3 ? 0xf6cf3c : 0xd99a26, 1);
        g.fillCircle(p.x + (rand() - 0.5) * 8 * S, p.y - (2 + rand() * 9) * k * S, (1.1 + rand() * 0.7) * S);
      }
    }
    return;
  }
  heather(g, x, y, 0.46, rise, rand, 26);
  if (kind === 'thorn') thorn(g, x, y, rise, rand);
  else if (kind === 'menhir') menhir(g, x, y, rise);
  else if (kind === 'relic') relic(g, x, y, rise, rand);
  else vent(g, x, y, rise);
  const front = at(x - 0.08, y + 0.3, 0.05);
  for (let i = 0; i < 5; i++) {
    g.fillStyle(mix(0x74823f, 0xb3a85a, rand()), 1);
    const gx = front.x + (i - 2) * 5 * S;
    g.fillTriangle(gx - 1.4 * S, front.y, gx + 1.4 * S, front.y, gx + (rand() - 0.2) * 5 * S, front.y - (6 + rand() * 5) * S);
  }
}

/** The old yellow skip by the winter heaps: ribbed steel, half full of rubble, with the toaster somebody found. */
export function drawSkip(g: G, c: number, r: number): void {
  const rand = rng(c * 311 + r * 97);
  const [x, y] = [c + 0.5, r + 0.5];
  const paint = 0xdba233;
  const [bx, by, tx, ty, h] = [0.36, 0.27, 0.5, 0.37, 0.5];
  groundShadow(g, x + 0.08, y, 0.56, 0.5, 0.26);
  fill(g, shade(0x3a322c, 0.1), [at(x - tx, y - ty, h), at(x + tx, y - ty, h), at(x + tx, y + ty, h), at(x - tx, y + ty, h)]);
  fill(g, shade(paint, 0.34), [at(x - tx, y - ty, h), at(x + tx, y - ty, h), at(x + tx * 0.9, y - ty * 0.8, h * 0.6), at(x - tx * 0.9, y - ty * 0.8, h * 0.6)]);
  const rise = mound(g, x, y - 0.02, 0.36, 0.22, 0x8e8374, rand, 10, h * 0.62);
  litter(g, x, y - 0.02, 0.28, rise, rand, 12);
  bricks(g, [x - 0.16, y - 0.06, h * 0.86], 0, rand);
  slab(g, { at: [x + 0.14, y + 0.02, h * 0.9], size: [0.2, 0.12, 0.13], yaw: 0.4 }, 0xc9ced4, ({ side, quad }) => {
    if (side === 'top') for (const v of [0.2, 0.6]) quad(0.12, v, 0.88, v + 0.18, 0x2c2c32);
    if (side === 'east') quad(0.3, 0.3, 0.7, 0.7, 0x3a3d44);
  });
  plank(0xb07c4c, 0.5)(g, [x + 0.02, y - 0.16, h * 0.9], 0.3, rand);
  const south = (u: number, z: number): Pt2 => at(x + u * (bx + (tx - bx) * z), y + by + (ty - by) * z, z * h);
  const east = (v: number, z: number): Pt2 => at(x + bx + (tx - bx) * z, y - v * (by + (ty - by) * z), z * h);
  outOf('rust', () => {
    fill(g, shade(paint, 0.42), [east(-1, 0), east(1, 0), east(1, 1), east(-1, 1)]);
    fill(g, lit(paint, 0.04), [south(-1, 0), south(1, 0), south(1, 1), south(-1, 1)]);
    for (const u of [-0.62, 0, 0.62]) fill(g, shade(paint, 0.14), [south(u - 0.05, 0), south(u + 0.05, 0), south(u + 0.05, 1), south(u - 0.05, 1)]);
    for (const v of [-0.4, 0.4]) fill(g, shade(paint, 0.54), [east(v - 0.06, 0), east(v + 0.06, 0), east(v + 0.06, 1), east(v - 0.06, 1)]);
  });
  for (const [u, z, k] of [[-0.8, 0.12, 0.16], [0.3, 0.06, 0.2], [0.78, 0.2, 0.12]] as const) fill(g, 0x9c5432, [south(u - k, z), south(u + k, z - 0.04), south(u + k * 0.6, z + 0.2), south(u - k * 0.5, z + 0.16)], 0.8);
  for (const [a, b] of [[south(-1, 1), south(1, 1)], [east(-1, 1), east(1, 1)], [at(x - tx, y - ty, h), at(x - tx, y + ty, h)], [at(x - tx, y - ty, h), at(x + tx, y - ty, h)]] as const) {
    g.lineStyle(2.6 * S, shade(paint, 0.1), 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
    g.lineStyle(1 * S, lit(paint, 0.5), 0.9);
    g.lineBetween(a.x, a.y - 1 * S, b.x, b.y - 1 * S);
  }
  for (let i = 0; i < 5; i++) fill(g, i % 2 === 0 ? 0xc8433c : 0xf3efe4, [south(-0.5 + i * 0.2, 0.72), south(-0.3 + i * 0.2, 0.72), south(-0.36 + i * 0.2, 0.88), south(-0.56 + i * 0.2, 0.88)]);
}
