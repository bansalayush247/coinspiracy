// Saltmarket's market stalls: a planked counter under a striped awning on four posts, open on every side, so the street
// beyond shows through. Each sells something of its own: fruit, the morning's fish, flowers, cloth or pots and lamps.
import { rng } from '../game/groundPaint.js';
import { lit, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { outOf, solidOf } from '../game/solid.js';
import { fishBox } from './coopArt.js';
import { TALL, at, drum, fill, mound, rod, slab, type G } from './scrapShapes.js';

/** A stall's footprint, in whole tiles. */
export interface StallBox {
  readonly c0: number;
  readonly r0: number;
  readonly c1: number;
  readonly r1: number;
}

// Heights in tiles: the counter's top, and the awning over the customers and over the back.
const COUNTER = 0.68;
const AWNING = { front: 66 / TALL, back: 82 / TALL, drop: 8 / TALL } as const;
const WOOD = 0xb8784e;
const POST = 0x7a4e3e;

// The counter's top as the goods are laid out on it: its ends, the line down its middle, its height and how large things are.
interface Spread {
  readonly g: G;
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  readonly z: number;
  readonly k: number;
  readonly rand: () => number;
}

interface Trade {
  readonly cloth: number;
  readonly band: number;
  readonly lay: (s: Spread) => void;
  /** What hangs from the bar along the front, over people's heads. */
  readonly hang?: (g: G, x0: number, x1: number, y: number) => void;
}

const pick = <T>(from: readonly [T, ...T[]], i: number): T => from[((i % from.length) + from.length) % from.length] ?? from[0];

type Pair = readonly [number, number];

// Runs something for each of `count` places spread evenly along the counter.
function along({ x0, x1 }: Spread, count: number, put: (x: number, i: number) => void): void {
  for (let i = 0; i < count; i++) put(x0 + ((i + 0.5) / count) * (x1 - x0), i);
}

// A shallow wooden crate, tipped toward the customers.
function crate({ g, y, z, k }: Spread, x: number, wide: number): void {
  outOf('wood', () => { slab(g, { at: [x, y, z + 0.05 * k], size: [wide, 0.5 * k, 0.11 * k], roll: -0.2 }, 0xc99a63, ({ side, quad }) => {
    if (side === 'top') quad(0.05, 0.08, 0.95, 0.92, 0x6b4a30);
    else quad(0, 0.42, 1, 0.54, shade(0xc99a63, 0.35), 0.7);
  }); });
}

// Each kind's colour and size.
const FRUIT: readonly [Pair, ...Pair[]] = [[0xff9a2e, 0.062], [0xd9402f, 0.056], [0xf7cf3c, 0.054], [0x7fb24a, 0.078], [0x8a4fa0, 0.05]];

function fruit(s: Spread): void {
  const { g, y, z, k, rand } = s;
  const wide = (s.x1 - s.x0) / FRUIT.length;
  along(s, FRUIT.length, (x, i) => {
    crate(s, x, wide * 0.9);
    const [color, size] = pick(FRUIT, i);
    const r = size * Math.sqrt(k);
    const across = Math.max(2, Math.floor((wide * 0.8) / (r * 2.2)));
    const deep = Math.max(2, Math.floor((0.42 * k) / (r * 2)));
    for (let row = 0; row < deep; row++) {
      for (let col = 0; col < across; col++) {
        const [dx, dy] = [((col + 0.5) / across - 0.5) * wide * 0.8, ((row + 0.5) / deep - 0.5) * 0.4 * k];
        const tint = rand() > 0.5 ? lit(color, rand() * 0.14) : shade(color, rand() * 0.12);
        drum(g, x + dx, y + dy, z + 0.12 * k - dy * 0.2, r, r * 1.25, tint, lit(tint, 0.1), r * 0.55);
      }
    }
  });
}

const BOXES = [0x2f78a8, 0xe9e7de, 0x2f78a8, 0xcf4f43, 0xe9e7de, 0x2f78a8] as const;

function fish(s: Spread): void {
  const { g, y, z, k, rand } = s;
  const size = Math.min(1.15, k * 1.2);
  const count = Math.floor((s.x1 - s.x0 - 0.5) / (0.5 * size));
  for (let i = 0; i < count; i++) fishBox(g, s.x0 + 0.1 + (i + 0.5) * 0.5 * size, y, z, pick(BOXES, i), (rand() - 0.5) * 0.06, true, rand, size);
  // The scales, with a fish in the pan.
  const x = s.x1 - 0.2;
  drum(g, x, y, z, 0.11 * k, 0.05 * k, 0x6b737a);
  rod(g, [x, y, z + 0.05 * k], [x, y, z + 0.16 * k], 2.4 * k, 0x8f989f);
  drum(g, x, y, z + 0.16 * k, 0.13 * k, 0.03 * k, 0xc9d0d4, 0xe4e9ec, 0.17 * k);
  mound(g, x, y, 0.11 * k, 0.07 * k, 0x8fa4b0, rand, 6, z + 0.19 * k, 'boulder');
}

// Petals and hearts.
const BLOOMS: readonly [Pair, ...Pair[]] = [[0xe94f6a, 0xffb3c0], [0xf7cf3c, 0xfff0a8], [0xffffff, 0xf7e07a], [0xa45fd0, 0xdcb4f0], [0xff8a3c, 0xffd09a], [0x5f8fe0, 0xc4d8ff]];
const PAILS = [0x8fb7c4, 0xd9d2c0, 0x6f9a8c] as const;

function flowers(s: Spread): void {
  const { g, y, z, k, rand } = s;
  const count = Math.round((s.x1 - s.x0) / 0.56);
  for (const [row, dy] of [-0.15, 0.17].entries()) {
    along(s, count - row, (x, i) => {
      const [petal, heart] = pick(BLOOMS, i * 2 + row * 3);
      const high = (row === 0 ? 0.12 : 0.08) * k;
      drum(g, x, y + dy * k, z, 0.1 * k, high, pick(PAILS, i + row), 0x4a6a3a, 0.125 * k);
      mound(g, x, y + dy * k, 0.2 * k, 0.13 * k, 0x4f8a45, rand, 7, z + high, 'boulder');
      const heads = quality.current === 'low' ? 4 : 7;
      for (let j = 0; j < heads; j++) {
        const [a, far] = [j * 2.4 + i, (j === 0 ? 0 : 0.07 + (j % 3) * 0.045) * k];
        drum(g, x + Math.cos(a) * far, y + dy * k + Math.sin(a) * far, z + high + (0.12 - far * 0.35) * k, 0.052 * k, 0.034 * k, petal, heart, 0.036 * k);
      }
    });
  }
}

const CLOTHS = [0xe0525a, 0x2f7a8a, 0xf2b23e, 0x7d4fa8, 0xf4ece0, 0x3f8f5a, 0xe87ba0, 0x2c4f7a] as const;

function cloth(s: Spread): void {
  const { g, y, z, k } = s;
  along(s, Math.round((s.x1 - s.x0) / 0.44), (x, i) => {
    const high = 2 + ((i * 5) % 3);
    for (let j = 0; j < high; j++) {
      const color = pick(CLOTHS, i * 3 + j * 2);
      slab(g, { at: [x, y + ((i + j) % 2) * 0.02, z + j * 0.062 * k], size: [0.36, 0.44 * k, 0.058 * k] }, color, ({ side, quad }) => {
        if (side === 'top') quad(0.1, 0.12, 0.9, 0.2, lit(color, 0.45), 0.8);
        else quad(0, 0.4, 1, 0.56, shade(color, 0.25), 0.8);
      });
    }
  });
}

// Scarves over the bar, each a strip with a fringe in its own colour.
function scarves(g: G, x0: number, x1: number, y: number): void {
  const count = Math.round((x1 - x0) / 0.42);
  for (let i = 0; i < count; i++) {
    const [x, color] = [x0 + ((i + 0.5) / count) * (x1 - x0), pick(CLOTHS, i * 3 + 1)];
    const low = AWNING.front - 0.5 - (i % 3) * 0.05;
    const strip = (a: number, e: number, z0: number, z1: number, c: number): void => {
      fill(g, c, [at(x + a, y, z1), at(x + e, y, z1), at(x + e, y, z0), at(x + a, y, z0)]);
    };
    strip(-0.1, 0.1, low, AWNING.front - 0.06, color);
    strip(-0.1, 0.1, low + 0.05, low + 0.1, lit(color, 0.4));
    strip(0.03, 0.1, low, AWNING.front - 0.06, shade(color, 0.16));
  }
}

const CLAYS = [0xc9683c, 0x3f7fa8, 0xe9dcc0, 0x4f8f7a, 0xd98f4a] as const;

function pots(s: Spread): void {
  const { g, y, z, k, rand } = s;
  along(s, Math.round((s.x1 - s.x0) / 0.36), (x, i) => {
    const color = pick(CLAYS, i * 2 + (i > 4 ? 1 : 0));
    const r = (0.09 + rand() * 0.035) * k;
    const dy = (i % 2 === 0 ? -0.08 : 0.1) * k;
    if (i % 3 === 2) {
      // A bowl, wide and low.
      drum(g, x, y + dy, z, r * 0.6, 0.1 * k, color, shade(color, 0.3), r * 1.35);
      return;
    }
    drum(g, x, y + dy, z, r * 0.7, 0.09 * k, color, color, r * 1.15);
    drum(g, x, y + dy, z + 0.09 * k, r * 1.15, 0.11 * k, lit(color, 0.06), color, r * 0.55);
    drum(g, x, y + dy, z + 0.2 * k, r * 0.5, 0.05 * k, color, shade(color, 0.45), r * 0.68);
    if (i % 3 === 0) rod(g, [x + r * 1.05, y + dy, z + 0.11 * k], [x + r * 0.7, y + dy, z + 0.22 * k], 1.8 * k, shade(color, 0.2));
  });
}

// Paper lamps of three colours on short cords.
function lanterns(g: G, x0: number, x1: number, y: number): void {
  const count = Math.round((x1 - x0) / 0.5);
  for (let i = 0; i < count; i++) {
    const x = x0 + ((i + 0.5) / count) * (x1 - x0);
    const z = AWNING.front - 0.42 - (i % 2) * 0.1;
    const color = pick([0xffb347, 0xf0665a, 0xffe2a0], i);
    rod(g, [x, y, AWNING.front], [x, y, z + 0.24], 0.8, 0x4a3a30);
    drum(g, x, y, z, 0.05, 0.06, shade(color, 0.06), color, 0.1);
    drum(g, x, y, z + 0.06, 0.1, 0.08, color, color, 0.1);
    drum(g, x, y, z + 0.14, 0.1, 0.06, lit(color, 0.08), 0x5a3a2a, 0.05);
  }
}

const TRADES: readonly [Trade, ...Trade[]] = [
  { cloth: 0xffa45c, band: 0x3f8f5a, lay: fruit },
  { cloth: 0x3fa7b5, band: 0x2f5f8a, lay: fish },
  { cloth: 0xe0525a, band: 0xf2c14e, lay: flowers },
  { cloth: 0x8a5fc0, band: 0xe0525a, lay: cloth, hang: scarves },
  { cloth: 0xd9822e, band: 0x2f7a8a, lay: pots, hang: lanterns },
];

/**
 * Draws a market stall. `people` is how tall someone beside it stands, as a share of a guardian on the map: the counter and
 * what lies on it keep to their size, while the awning always hangs over everybody's heads.
 */
export function drawMarketStall(g: G, { c0, r0, c1, r1 }: StallBox, seed: number, people = 1): void {
  const trade = pick(TRADES, [21, 22, 23, 29, 41].indexOf(seed));
  const rand = rng(seed * 131 + 7);
  const [x0, x1, y0, y1] = [c0, c1 + 1, r0, r1 + 1];
  const [mid, wide] = [(x0 + x1) / 2, x1 - x0];
  const k = people;
  const top = COUNTER * k;
  for (const [grow, alpha] of [[0.1, 0.1], [-0.02, 0.14]] as const) {
    const [a, e, n, s] = [x0 + 0.06 - grow, x1 + 0.1 + grow, y0 + 0.12 - grow, y1 + 0.12 + grow];
    fill(g, 0x24183c, [at(a, n, 0.004), at(e, n, 0.004), at(e, s, 0.004), at(a, s, 0.004)], alpha);
  }
  const post = (x: number, y: number, high: number): void => {
    outOf('planks', () => {
      slab(g, { at: [x, y, 0], size: [0.07, 0.07, high] }, POST);
      slab(g, { at: [x, y, 0], size: [0.14, 0.14, 0.06] }, shade(POST, 0.2));
    });
  };
  for (const x of [x0 + 0.06, x1 - 0.06]) post(x, y0 + 0.06, AWNING.back - 0.03);

  // The counter: boards behind a painted band, on a dark plinth, under a pale top that stands a little proud.
  const y = y0 + 0.52;
  const deep = 0.62;
  slab(g, { at: [mid, y, 0], size: [wide - 0.4, deep - 0.08, 0.06 * k] }, shade(WOOD, 0.45));
  const boards = Math.round(wide * (quality.current === 'low' ? 3 : 6));
  const drawn = solidOf(g) === null;
  outOf('planks', () => { slab(g, { at: [mid, y, 0.06 * k], size: [wide - 0.34, deep, top - 0.12 * k] }, WOOD, ({ side, quad }) => {
    if (side === 'top' || side === 'under') return;
    const long = side === 'south' || side === 'north';
    const count = long ? boards : 3;
    for (let i = 0; i < count && drawn; i++) {
      const tint = ((i * 7) % 5) / 5;
      quad(i / count, 0, (i + 1) / count, 1, tint > 0.5 ? lit(WOOD, tint * 0.14) : shade(WOOD, 0.1 - tint * 0.14));
      if (i > 0) quad(i / count - (long ? 0.0016 : 0.01), 0, i / count + (long ? 0.0016 : 0.01), 1, shade(WOOD, 0.42), 0.8);
    }
    quad(0, 0.56, 1, 0.84, trade.band);
    for (const v of [0.56, 0.8]) quad(0, v, 1, v + 0.04, lit(trade.band, 0.35));
  }); });
  outOf('wood', () => { slab(g, { at: [mid, y, top - 0.06 * k], size: [wide - 0.22, deep + 0.12, 0.06 * k] }, 0xd69a68, ({ side, quad }) => {
    if (side === 'top' && drawn) for (const v of [0.34, 0.67]) quad(0, v - 0.008, 1, v + 0.008, shade(0xd69a68, 0.3), 0.7);
  }); });
  trade.lay({ g, x0: x0 + 0.24, x1: x1 - 0.24, y, z: top, k, rand });

  for (const x of [x0 + 0.06, x1 - 0.06]) post(x, y1 - 0.06, AWNING.front + 0.02);
  trade.hang?.(g, x0 + 0.3, x1 - 0.3, y1 - 0.04);
  awning(g, x0 - 0.06, x1 + 0.06, y0 - 0.06, y1 + 0.18, trade.cloth);
}

// Striped canvas sloping down to the front, with a scalloped edge at both ends of every stripe.
function awning(g: G, x0: number, x1: number, y0: number, y1: number, color: number): void {
  const stripes = Math.round((x1 - x0) * 4);
  const { front, back, drop } = AWNING;
  const edge = (a: number, e: number, y: number, z: number, c: number): void => {
    const step = (e - a) / 4;
    fill(g, c, [at(a, y, z), at(e, y, z), at(e, y, z - drop * 0.6), at(e - step, y, z - drop * 0.92), at(a + step * 2, y, z - drop), at(a + step, y, z - drop * 0.92), at(a, y, z - drop * 0.6)]);
  };
  for (let i = 0; i < stripes; i++) {
    const [a, e] = [x0 + (i * (x1 - x0)) / stripes, x0 + ((i + 1) * (x1 - x0)) / stripes];
    const c = i % 2 === 0 ? 0xf4ece0 : color;
    edge(a, e, y0, back, shade(c, 0.18));
    fill(g, lit(c, 0.04), [at(a, y0, back), at(e, y0, back), at(e, y1, front), at(a, y1, front)]);
    edge(a, e, y1, front, shade(c, 0.08));
  }
  // The gable at the end that faces the viewer, and the bars the canvas is stretched over.
  rod(g, [x0, y1, front], [x1, y1, front], 1.6, shade(color, 0.3), 0.7);
  rod(g, [x1, y0, back], [x1, y1, front], 1.6, shade(color, 0.3), 0.7);
}
