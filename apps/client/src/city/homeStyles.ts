// The homes of the Heights, Low Tide and the Shallows: each style is its own way of building, not another colour of one.
import { lit, mix, shade } from '../game/palette.js';
import {
  FINISH, ROUND, Wall, aerial, airUnit, awning, band, brackets, chimney, cornice, dice, dormer, downpipe, fireEscape, flowerBox, gableRoof, grown, hipRoof, inRound, isFront, mansard, mass, parapet, parasol,
  pergola, planter, quoins, railing, round, sheet, solarPanels, tuft, vent, wallLamp, wallsOf, washing, waterTank, windowAt, windowRow, type Coat, type G, type Rect, type WindowLook,
} from './facadeKit.js';

/** Everything a style needs to know about the building it draws. */
export interface Job {
  readonly g: G;
  readonly r: Rect;
  readonly seed: number;
  /** How many buildings of this style come before it, so that no two wear the same colours. */
  readonly nth: number;
  /** How high its walls may go, in art pixels. */
  readonly high: number;
  /** Hangs the front door, and in 3D its copy at the back. */
  readonly door: () => void;
  /** Where the front door is along the wall, and the stretch beside it that its name plate takes up. */
  readonly doorAt: number;
  readonly doorHalf: number;
  readonly plate: readonly [number, number] | null;
}

/** Draws one home in its own way. */
export type Style = (job: Job) => void;

/** One of a list, going round it as often as needed. */
export const of = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;
/** A wall's colour and what it is made of. */
export const coat = (color: number, made: Coat['made']): Coat => ({ color, made });

/** How high a storey is, in art pixels. */
export const STOREY = 34;

// Half the width a front door and its frame take, in tiles.
const DOORWAY = 0.46;

/** Whether something this wide on the ground floor of a front would cover the door or the plate beside it. */
export const byDoor = ({ doorAt, plate }: Job, half: number, room = 0.62) => (u: number): boolean => Math.abs(u - doorAt) < room + half || (plate !== null && u + half > plate[0] - 0.06 && u - half < plate[1] + 0.06);

/** Windows on one floor of every wall, clear of the door on the ground. */
export function floorOfWindows(job: Job, r: Rect, c: Coat, z: number, look: WindowLook, { every = 0.95, wide = 0.34, sill = 10, head = 27, sides = true }: { readonly every?: number; readonly wide?: number; readonly sill?: number; readonly head?: number; readonly sides?: boolean } = {}): void {
  for (const w of wallsOf(job.g, r, c)) {
    if (!sides && !isFront(w)) continue;
    const row = (a: number, b: number): void => { windowRow(w, { a, b, every, wide, sill: z + sill, head: z + head, look, seed: job.seed, floor: z }); };
    if (z >= 20 || !isFront(w)) {
      row(w.a + 0.16, w.b - 0.16);
      continue;
    }
    // On the ground floor of a front they share what the door and the name plate leave free.
    const room = wide * (look.shutters === undefined ? 1.25 : 2);
    for (const [a, b] of [[w.a + 0.08, job.doorAt - DOORWAY], [Math.max(job.doorAt + DOORWAY, job.plate?.[1] ?? 0), w.b - 0.08]] as const) if (b - a > room) row(a, b);
  }
}

/** Posts, a head and a step round the front door, and a lamp beside it. */
export function doorway(job: Job, r: Rect, c: Coat, trim: number, lamp = true): void {
  for (const w of wallsOf(job.g, r, c)) {
    if (!isFront(w)) continue;
    const half = job.doorHalf + 0.04;
    for (const s of [-1, 1]) w.box(job.doorAt + s * (half + 0.035) - 0.035, job.doorAt + s * (half + 0.035) + 0.035, 0, 38.5, 0.055, trim, { hidden: ['top'] });
    w.box(job.doorAt - half - 0.09, job.doorAt + half + 0.09, 38.5, 41, 0.075, trim);
    w.box(job.doorAt - half - 0.05, job.doorAt + half + 0.05, 0, 1.3, 0.17, 0xb9ac98);
    if (lamp) wallLamp(w, job.doorAt - half - 0.17, 31);
  }
}

/** A flat hood over the front door on two brackets. */
export function hood(job: Job, r: Rect, c: Coat, z: number, half: number, out: number, color: number): void {
  for (const w of wallsOf(job.g, r, c)) {
    if (!isFront(w)) continue;
    for (const s of [-1, 1]) w.box(job.doorAt + s * (half - 0.05) - 0.03, job.doorAt + s * (half - 0.05) + 0.03, z - 6, z, out * 0.6, shade(color, 0.1), { hidden: ['top'] });
    w.box(job.doorAt - half, job.doorAt + half, z, z + 2.4, out, color);
    w.box(job.doorAt - half - 0.03, job.doorAt + half + 0.03, z + 2.4, z + 4, out + 0.03, lit(color, 0.1));
  }
}

/** Shrubs along the foot of the fronts, low enough to leave the name plate clear. */
export function beds(job: Job, r: Rect, c: Coat): void {
  const from = job.plate?.[0] ?? job.doorAt + 0.62;
  for (const w of wallsOf(job.g, r, c)) {
    if (!isFront(w)) continue;
    for (const [a, b] of [[w.a + 0.14, job.doorAt - 0.66], [from + 0.1, w.b - 0.14]] as const) {
      if (b - a < 0.3) continue;
      w.box(a, b, 0, 3.4, 0.2, 0xa99a86, { top: 0x55432f });
      const n = Math.round((b - a) / (w.round ? 0.13 : 0.24));
      for (let i = 0; i < n; i++) {
        const u = a + ((i + 0.5) * (b - a)) / n;
        const roll = dice(job.seed, i, a);
        w.tuft(u, 5 + roll * 2.6, 0.11, 0.075 + roll * 0.03, mix(0x4f7d4f, 0x86ab5e, roll));
        if (roll > 0.7) w.tuft(u, 8.4, 0.16, 0.03, of([0xf2708a, 0xf6f0e4, 0xffd36e], i));
      }
    }
  }
}

/** Leaves climbing a wall from the ground. */
export function creeper(w: Wall, u: number, high: number, spread: number, seed: number, leaf: number, bloom?: number): void {
  const n = w.round ? 34 : 13;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const at = u + (dice(seed, i, 51) - 0.5) * spread * (0.4 + k);
    w.tuft(at, k * high + 2, 0.03 + dice(seed, i, 52) * 0.03, 0.05 + dice(seed, i, 53) * 0.04, mix(leaf, shade(leaf, 0.3), dice(seed, i, 54)));
    if (bloom !== undefined && i % 3 === 0) w.tuft(at + 0.05, k * high + 4, 0.07, 0.034, bloom);
  }
}

// ---------- The Heights ----------

const BRICKS = [0xb0614a, 0x9c5a4c, 0xc0805a] as const;

/** A symmetrical brick house with sash windows, dressed corners and dormers in a slate roof. */
const georgian: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of(BRICKS, nth), 'brick');
  const stone = 0xeadfcb;
  const floors = job.high > 104 ? 3 : 2;
  const top = floors * STOREY + 6;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 5, 0.03, 0xb9ad9b, 'ashlar');
  const look: WindowLook = { kind: 'sash', trim: 0xf6f1e6, head: 'keystone', flowers: 0.2 };
  for (let f = 0; f < floors; f++) floorOfWindows(job, r, wall, f * STOREY + (f === 0 ? 0 : 3), { ...look, head: f === floors - 1 ? 'lintel' : 'keystone' }, { sill: f === 0 ? 9 : 8, head: f === floors - 1 ? 24 : 27 });
  for (const w of wallsOf(g, r, wall)) quoins(w, 5, top - 6, stone);
  band(g, r, STOREY + 1, STOREY + 3.6, 0.028, stone);
  job.door();
  doorway(job, r, wall, stone);
  hood(job, r, wall, 45, 0.56, 0.34, stone);
  cornice(g, r, top, stone);
  for (const w of wallsOf(g, r, wall)) brackets(w, top - 6.4, top - 1.6, 0.075, 0.26, shade(stone, 0.06));
  const roof = coat(of([0x5b6472, 0x6b5f66, 0x4f5f66], nth), 'slates');
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const rise = Math.min(w, d) * 8.5;
  chimney(g, r.x0 + w * 0.2, r.y0 + d * 0.42, top + rise * 0.3, top + rise + 12, coat(shade(wall.color, 0.1), 'brick'), 3, 0.34);
  hipRoof(g, r, top, rise, roof, 0.12, stone);
  chimney(g, r.x1 - w * 0.2, r.y0 + d * 0.42, top + rise * 0.3, top + rise + 12, coat(shade(wall.color, 0.1), 'brick'), 3, 0.34);
  const n = w > 4.5 ? 3 : 2;
  for (const f of wallsOf(g, r, wall)) if (isFront(f)) for (let i = 0; i < n; i++) dormer(f, f.mid + (i - (n - 1) / 2) * 0.95, top + 4, -0.3, 0.85, { ...look, trim: 0xf6f1e6 }, roof, seed + i);
  beds(job, r, wall);
};

/** A sunny villa in render and clay tiles, with a tower at one corner and an arcade upstairs. */
const villa: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0xefc98f, 0xe9a987, 0xf2e2bd], nth), 'stucco');
  const trim = 0xf8eedb;
  const tiles = coat(of([0xc46a48, 0xb5593f, 0xcb7d50], nth), 'tiles');
  const left = seed % 2 === 0;
  const ground = 40;
  mass(g, r, 0, ground, wall, 0xd9b48c);
  band(g, r, 0, 4, 0.025, shade(wall.color, 0.2));
  const plain: WindowLook = { kind: 'cross', trim, head: 'arch', cloths: [0xf7ecd6, 0xe8b888] };
  const look: WindowLook = { ...plain, shutters: of([0x4f7a78, 0x6f8a5c, 0x5d7396], nth) };
  floorOfWindows(job, r, wall, 0, plain, { every: 1.1, wide: 0.42, sill: 8, head: 31 });
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const wide = Math.min(1.5, w * 0.36);
  const tower: Rect = left ? { x0: r.x0, x1: r.x0 + wide, y0: r.y0 + d * 0.3, y1: r.y1 } : { x0: r.x1 - wide, x1: r.x1, y0: r.y0 + d * 0.3, y1: r.y1 };
  const hall: Rect = left ? { x0: tower.x1, x1: r.x1, y0: r.y0, y1: r.y1 - 0.75 } : { x0: r.x0, x1: tower.x0, y0: r.y0, y1: r.y1 - 0.75 };
  const upper = ground + 33;
  job.door();
  doorway(job, r, wall, trim);
  const eave = (): void => { awning(new Wall(g, r, 'south', wall), job.doorAt - 0.6, job.doorAt + 0.6, 51, 45, 0.36, tiles.color, shade(tiles.color, 0.08), false, 0.13); };
  mass(g, hall, ground, upper, wall, undefined, ['top']);
  for (const f of wallsOf(g, hall, wall)) {
    if (f.side !== 'south') {
      windowRow(f, { a: f.a + 0.2, b: f.b - 0.2, every: 1, wide: 0.34, sill: ground + 8, head: ground + 26, look: { ...look, head: 'ledge' }, seed, floor: ground });
      continue;
    }
    const n = Math.max(2, Math.round(f.long / 0.72));
    for (let i = 0; i < n; i++) {
      const u = f.a + ((i + 0.5) * f.long) / n;
      windowAt(f, u, 0.46, ground + 1, ground + 27, { kind: 'casement', trim, head: 'arch' }, seed, ground);
      if (i > 0) f.box(u - f.long / n / 2 - 0.035, u - f.long / n / 2 + 0.035, ground, ground + 20, 0.05, trim);
    }
  }
  hipRoof(g, hall, upper, 17, tiles, 0.2, trim);
  const peak = Math.max(upper + 26, job.high + 8);
  mass(g, tower, ground, peak, wall, undefined, ['top']);
  for (const f of wallsOf(g, tower, wall)) {
    windowRow(f, { a: f.a + 0.1, b: f.b - 0.1, every: 1.2, wide: 0.36, sill: ground + 8, head: ground + 27, look, seed: seed + 3, floor: ground });
    const n = f.long > 2 ? 4 : 3;
    for (let i = 0; i < n; i++) windowAt(f, f.a + ((i + 0.5) * f.long) / n, 0.24, peak - 21, peak - 5, { kind: 'plain', trim, head: 'arch', cloth: 'none' }, seed + 5, peak - 24);
    f.box(f.a, f.b, peak - 25, peak - 23, 0.04, trim);
  }
  hipRoof(g, tower, peak, 14, tiles, 0.18, trim);
  const deck = new Wall(g, { ...hall, y1: r.y1 }, 'south', wall);
  railing(deck, deck.a + 0.05, deck.b - 0.02, ground, 0, 'stone', trim, false, 11);
  for (let i = 0; i < 3; i++) {
    const x = deck.a + 0.35 + (i * (deck.long - 0.7)) / 2;
    mass(g, { x0: x - 0.08, x1: x + 0.08, y0: r.y1 - 0.32, y1: r.y1 - 0.16 }, ground, ground + 6, coat(0xb3603f, 'paint'), 0x4a3628);
    tuft(g, [x, r.y1 - 0.24, ground + 11], 0.12, 0x5d8a52);
    tuft(g, [x + 0.05, r.y1 - 0.2, ground + 14], 0.07, i === 1 ? 0xd85f9a : 0x79a35c);
  }
  eave();
  for (const f of wallsOf(g, r, wall)) if (f.side === 'south' || f.side === 'west') creeper(f, left ? f.b - 0.2 : f.a + 0.2, 34, 0.34, seed, 0x55804e, 0xd85f9a);
  beds(job, r, wall);
};

/** White, concrete and timber blocks set across each other, with glass from floor to ceiling. */
const modern: Style = (job) => {
  const { g, r, seed, nth } = job;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const white = coat(of([0xf1efe9, 0xdcd8cf, 0xe9ebe9], nth), 'stucco');
  const wood = coat(of([0xa8734c, 0x8c6246, 0xb88a5c], nth), 'planks');
  const grey = coat(0xa7a5a2, 'concrete');
  const left = seed % 2 === 0;
  const ground = 40;
  const frame = 0x3a4048;
  const pane: WindowLook = { kind: 'casement', trim: frame, cloth: 'none', lamps: 0.5 };
  mass(g, r, 0, ground, grey, 0xb9b6b0);
  for (const f of wallsOf(g, r, grey)) {
    const skip = isFront(f) ? byDoor(job, 0.36, 0.6) : undefined;
    windowRow(f, { a: f.a + 0.2, b: f.b - 0.2, every: 0.86, wide: 0.68, sill: 5, head: 33, look: pane, seed, floor: 0, ...(skip === undefined ? {} : { skip }) });
    if (isFront(f)) f.quad(job.doorAt - 0.6, job.doorAt + 0.6, 0, ground - 2, shade(wood.color, 0.06), 0.006, { made: 'planks' });
  }
  job.door();
  mass(g, grown(r, 0.07), ground - 2, ground + 2, coat(0xe6e3dc, 'paint'), 0xcac5bb);
  // The upper block slides out to one side over the lower.
  const big: Rect = left ? { x0: r.x0 - 0.1, x1: r.x0 + w * 0.64, y0: r.y0 + 0.1, y1: r.y1 + 0.08 } : { x0: r.x1 - w * 0.64, x1: r.x1 + 0.1, y0: r.y0 + 0.1, y1: r.y1 + 0.08 };
  const small: Rect = left ? { x0: big.x1, x1: r.x1 - 0.12, y0: r.y0 + 0.3, y1: r.y0 + d * 0.55 } : { x0: r.x0 + 0.12, x1: big.x0, y0: r.y0 + 0.3, y1: r.y0 + d * 0.55 };
  const upper = Math.max(ground + 36, job.high - 14);
  mass(g, small, ground + 2, ground + 34, wood, undefined, ['top']);
  for (const f of wallsOf(g, small, wood)) if (isFront(f)) windowRow(f, { every: 0.9, wide: 0.6, sill: ground + 4, head: ground + 29, look: pane, seed: seed + 2, floor: ground + 2 });
  mass(g, grown(small, 0.1), ground + 34, ground + 37, coat(0xe6e3dc, 'paint'), 0x9aa392);
  mass(g, big, ground + 2, upper, white, undefined, ['top']);
  for (const f of wallsOf(g, big, white)) {
    const [a, b] = [f.a + 0.22, f.b - 0.22];
    if (isFront(f)) {
      const [lo, hi] = [ground + 8, upper - 8];
      // One great window in a deep frame.
      const n = Math.max(2, Math.round((b - a) / 0.62));
      for (let i = 0; i < n; i++) windowAt(f, a + ((i + 0.5) * (b - a)) / n, (b - a) / n - 0.035, lo, hi, { ...pane, kind: 'plain', cloth: i === 0 ? 'curtains' : 'none' }, seed + 7, ground + 2);
      for (const [u0, u1, z0, z1] of [[a - 0.1, b + 0.1, hi + 1, hi + 4], [a - 0.1, b + 0.1, lo - 5, lo - 2]] as const) f.box(u0, u1, z0, z1, 0.2, 0xffffff);
      for (const u of [a - 0.1, b + 0.04]) f.box(u, u + 0.06, lo - 2, hi + 1, 0.2, 0xffffff, { hidden: ['top', 'under'] });
    } else {
      const n = f.round ? 15 : 8;
      for (let i = 0; i < n; i++) f.box(a + (i * (b - a) * 0.6) / n, a + (i * (b - a) * 0.6) / n + 0.04, ground + 6, upper - 4, 0.06, wood.color, { hidden: ['top', 'under'] });
      windowRow(f, { a: f.b - (b - a) * 0.34, b, every: 0.7, wide: 0.5, sill: ground + 8, head: upper - 8, look: pane, seed, floor: ground + 2 });
    }
  }
  const top = upper;
  parapet(g, big, top, 4, white, 0xf7f5f0, 0xb7b2a8);
  solarPanels(g, big.x0 + 0.4, big.y0 + 0.4, top, Math.max(2, Math.floor((big.x1 - big.x0 - 0.8) / 0.42)), d > 4.5 ? 2 : 1);
  airUnit(g, big.x1 - 0.8, big.y1 - 0.9, top, 0.4);
  // The terrace on the lower roof.
  const terrace: Rect = left ? { x0: big.x1 + 0.1, x1: r.x1, y0: small.y1, y1: r.y1 } : { x0: r.x0, x1: big.x0 - 0.1, y0: small.y1, y1: r.y1 };
  parasol(g, (terrace.x0 + terrace.x1) / 2, (terrace.y0 + terrace.y1) / 2 - 0.1, ground + 2, of([0xd9685a, 0x4f8a8a, 0xe0a850], nth));
  planter(g, { x0: terrace.x0 + 0.12, x1: terrace.x1 - 0.12, y0: terrace.y1 - 0.34, y1: terrace.y1 - 0.14 }, ground + 2, seed, 0xe6e3dc);
  const edge = new Wall(g, terrace, 'south', grey);
  railing(edge, edge.a, edge.b, ground + 2, 0.02, 'glass', 0xd9dcdc, false, 13);
  const outer = new Wall(g, terrace, left ? 'east' : 'west', grey);
  if (left || inRound(g)) railing(outer, outer.a, outer.b, ground + 2, 0.02, 'glass', 0xd9dcdc, false, 13);
  beds(job, r, grey);
};

/** Painted boards, a round turret, a bay and steep gables. */
const victorian: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0x9db8b4, 0xd9a6a0, 0xc9c08a, 0xa9b0cc], nth), 'boards');
  const trim = 0xfbf5ea;
  const dark = shade(wall.color, 0.4);
  const roof = coat(of([0x5a4a5c, 0x4d5a64, 0x6a4a48], nth), 'slates');
  const left = seed % 2 === 1;
  const floors = 2;
  const top = floors * STOREY + 8;
  const body: Rect = { ...r, y1: r.y1 };
  mass(g, body, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 6, 0.02, 0x9a8f86, 'brick');
  const look: WindowLook = { kind: 'sash', trim, head: 'ledge', cloths: [0xf7efe0, 0xd98aa0, 0x7f9fb0], flowers: 0.3 };
  for (let f = 0; f < floors; f++) floorOfWindows(job, body, wall, f * STOREY + (f === 0 ? 2 : 4), look, { every: 1.05, wide: 0.32, sill: 8, head: 26 });
  for (const w of wallsOf(g, body, wall)) {
    for (const u of [w.a, w.b - 0.07]) w.box(u, u + 0.07, 6, top, 0.02, trim, { hidden: ['top'] });
    w.quad(w.a, w.b, STOREY + 2, STOREY + 6, dark, 0.012);
    w.box(w.a, w.b, STOREY + 6, STOREY + 7.4, 0.04, trim);
  }
  job.door();
  doorway(job, r, wall, trim);
  // A veranda over the door on turned posts.
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) continue;
    const [a, b] = [job.doorAt - 1, job.doorAt + 0.62];
    for (const u of [a + 0.06, b - 0.06]) {
      w.box(u - 0.03, u + 0.03, 0, 43, 0.4, trim, { from: 0.34 });
      for (const s of [-1, 1]) if (u + s * 0.14 > a && u + s * 0.14 < b) w.poly([[u, 43], [u + s * 0.16, 43], [u, 36]], trim, 0.37);
    }
    awning(w, a - 0.06, b + 0.06, 53, 45, 0.48, roof.color, shade(roof.color, 0.12), false, 0.17);
    w.box(a, b, 42, 45, 0.42, trim, { from: 0.34 });
  }
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const rise = 34;
  gableRoof(g, body, top, rise, 'x', roof, wall, 0.16, trim);
  // A cross gable to the street with fish-scale boards and a round light.
  const gw = Math.min(1.9, w * 0.42);
  const gx = left ? r.x1 - gw / 2 - 0.35 : r.x0 + gw / 2 + 0.35;
  const front: Rect = { x0: gx - gw / 2, x1: gx + gw / 2, y0: r.y0, y1: r.y1 };
  gableRoof(g, { ...front, y0: r.y0 - 0.02, y1: r.y1 + 0.02 }, top, gw * ROUND * 0.5, 'y', roof, coat(lit(wall.color, 0.16), 'tiles'), 0.14, trim);
  for (const f of wallsOf(g, { ...front, y0: front.y0 - 0.02, y1: front.y1 + 0.02 }, wall)) if (isFront(f)) windowAt(f, gx, 0.3, top + 6, top + 22, { kind: 'grid', trim, head: 'arch', cloth: 'none' }, seed, top);
  // The turret.
  const [tx, ty, tr] = [left ? r.x0 + 0.42 : r.x1 - 0.42, r.y1 - 0.42, 0.56];
  const peak = top + 22;
  round(g, tx, ty, 0, peak, tr, tr, wall.color);
  for (const z of [5, STOREY + 4, top - 2, peak - 3]) round(g, tx, ty, z, 2.4, tr * 1.04, tr * 1.04, trim);
  for (const z of [12, STOREY + 13, top + 3]) turretWindows(g, tx, ty, tr, z, z > top ? 14 : 17, trim, seed);
  round(g, tx, ty, peak, 3, tr * 1.16, tr * 1.16, trim);
  round(g, tx, ty, peak + 3, 40, tr * 1.2, 0, roof.color);
  round(g, tx, ty, peak + 41, 5, 0.03, 0.03, 0xd9a440);
  chimney(g, left ? r.x1 - 0.5 : r.x0 + 0.5, r.y0 + d * 0.34, top + 8, top + rise + 14, coat(0xa8604a, 'brick'), 2, 0.26);
  beds(job, r, wall);
};

/** Tall panes set round a turret, the ones that can be seen from above or all of them. */
export function turretWindows(g: G, x: number, y: number, r: number, z: number, high: number, trim: number, seed: number, n = 8): void {
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    if (!inRound(g) && c + s < 0.3) continue;
    const pane = (half: number, z0: number, z1: number, out: number, color: number, glow: boolean): void => {
      const at = (k: number, h: number): readonly [number, number, number] => [x + c * (r + out) - s * k, y + s * (r + out) + c * k, h];
      const c2 = glow ? color : s > 0.7 ? lit(color, 0.05) : c > 0.5 ? shade(color, 0.3) : shade(color, 0.14);
      sheet(g, c2, [at(-half, z0), at(half, z0), at(half, z1), at(-half, z1)], glow ? FINISH.glow : color === trim ? FINISH.paint : FINISH.glass);
    };
    const on = dice(seed, i, z) < 0.3;
    pane(0.13, z - 1.5, z + high + 1.5, 0.004, trim, false);
    pane(0.1, z, z + high, 0.012, on ? 0xffd27a : 0x6d99a8, on);
    pane(0.1, z + high * 0.5 - 0.7, z + high * 0.5 + 0.7, 0.02, trim, false);
  }
}

/** A row of narrow houses side by side, every one with a gable of its own. */
const terrace: Style = (job) => {
  const { g, r, seed, nth } = job;
  const paints: readonly Coat[] = [coat(0xa9503e, 'brick'), coat(0x53727c, 'stucco'), coat(0xe3c27c, 'stucco'), coat(0x7d5148, 'brick'), coat(0xe8dcc6, 'stucco'), coat(0x5f7a5c, 'boards')];
  const n = Math.max(2, Math.round((r.x1 - r.x0) / 1.45));
  const wide = (r.x1 - r.x0) / n;
  const trim = 0xf6f0e3;
  const roof = coat(0x6b4a44, 'tiles');
  for (let i = 0; i < n; i++) {
    const house: Rect = { x0: r.x0 + i * wide, x1: r.x0 + (i + 1) * wide, y0: r.y0, y1: r.y1 };
    const wall = of(paints, i + nth * 2 + seed);
    const floors = 2 + ((i + seed) % 2);
    const top = floors * 31 + 8;
    const inner = [...(i > 0 ? (['west'] as const) : []), ...(i < n - 1 && 2 + ((i + 1 + seed) % 2) >= floors ? (['east'] as const) : [])];
    mass(g, house, 0, top, wall, undefined, ['top', ...inner]);
    const mid = (house.x0 + house.x1) / 2;
    const look: WindowLook = { kind: of(['sash', 'grid', 'cross'] as const, i + seed), trim, head: of(['lintel', 'ledge', 'arch'] as const, i), flowers: 0.45, ...(i % 3 === 1 ? { shutters: 0x3f5a5a } : {}) };
    for (const w of wallsOf(g, house, wall)) {
      if (!isFront(w)) {
        if ((w.side === 'east' && i < n - 1) || (w.side === 'west' && i > 0)) continue;
        for (let f = 0; f < floors; f++) windowRow(w, { a: w.a + 0.2, b: w.b - 0.2, every: 1.25, wide: 0.3, sill: f * 31 + 12, head: f * 31 + 28, look: { ...look, flowers: 0 }, seed: seed + i, floor: f * 31 });
        continue;
      }
      w.quad(w.a, w.b, 0, 5, shade(wall.color, 0.34), 0.01);
      for (let f = 0; f < floors; f++) {
        const pair = wide > 1.1;
        for (const u of pair ? [mid - wide * 0.22, mid + wide * 0.22] : [mid]) {
          if (f === 0 && byDoor(job, 0.17, 0.56)(u)) continue;
          windowAt(w, u, pair ? 0.26 : 0.36, f * 31 + 11, f * 31 + 28, look, seed + i, f * 31 + 2);
        }
      }
      w.box(w.a + 0.02, w.b - 0.02, 31, 33, 0.03, trim);
      gableFront(w, top, wide, of(['steps', 'bell', 'neck', 'straight'] as const, i + seed), wall, trim, seed + i);
      downpipe(w, w.b - 0.03, top, 0x4a4650);
    }
    gableRoof(g, { ...house, y0: house.y0 + 0.1, y1: house.y1 - 0.1, x0: house.x0 + 0.04, x1: house.x1 - 0.04 }, top, wide * ROUND * 0.46, 'y', roof, wall, 0, shade(wall.color, 0.2));
    chimney(g, house.x1 - 0.12, r.y0 + (r.y1 - r.y0) * (0.3 + 0.2 * (i % 2)), top, top + 34, coat(shade(wall.color, 0.14), 'brick'), 2, 0.18);
  }
  job.door();
  doorway(job, r, of(paints, 0), trim);
  hood(job, r, of(paints, 0), 45, 0.5, 0.28, trim);
  beds(job, r, of(paints, 0));
};

// The raised top of a narrow front: stepped, curved like a bell, with a neck, or a plain point, with its coping.
function gableFront(w: Wall, z: number, wide: number, kind: 'steps' | 'bell' | 'neck' | 'straight', wall: Coat, trim: number, seed: number): void {
  const [a, b, mid, half] = [w.a, w.b, w.mid, wide / 2];
  const rise = wide * ROUND * (kind === 'straight' ? 0.52 : 0.62);
  const right: (readonly [number, number])[] = kind === 'steps' ? [[1, 0], [1, 0.24], [0.74, 0.24], [0.74, 0.5], [0.48, 0.5], [0.48, 0.76], [0.22, 0.76], [0.22, 1]]
    : kind === 'bell' ? [[1, 0], [0.96, 0.16], [0.8, 0.3], [0.6, 0.42], [0.46, 0.6], [0.42, 0.84], [0.3, 0.96], [0.12, 1]]
      : kind === 'neck' ? [[1, 0], [1, 0.12], [0.72, 0.2], [0.56, 0.36], [0.5, 0.5], [0.5, 0.82], [0.56, 0.82], [0, 1.08]] : [[1, 0], [1, 0.08], [0, 1]];
  const line = [...right.map(([u, v]) => [mid + u * half, z + v * rise] as const), ...right.slice().reverse().map(([u, v]) => [mid - u * half, z + v * rise] as const)];
  const thick = 0.1;
  w.poly(line, wall.color, 0, { made: wall.made });
  if (w.round) w.poly(line, shade(wall.color, 0.2), -thick, { made: wall.made });
  // The coping along the top edge.
  for (let i = 0; i < line.length - 1; i++) {
    const [p, q] = [line[i], line[i + 1]];
    if (p === undefined || q === undefined) continue;
    if (Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3) continue;
    sheet(w.g, lit(trim, 0.1), [w.spot(p[0], p[1], 0.03), w.spot(q[0], q[1], 0.03), w.spot(q[0], q[1], -thick), w.spot(p[0], p[1], -thick)]);
    const down = Math.abs(p[1] - q[1]) > Math.abs(p[0] - q[0]) * ROUND * 2 ? 0 : 2.2;
    if (down > 0) w.poly([[p[0], p[1] - down], [q[0], q[1] - down], [q[0], q[1] + 0.3], [p[0], p[1] + 0.3]], trim, 0.03);
  }
  w.box(a, b, z - 1.6, z + 0.6, 0.05, trim);
  windowAt(w, mid, Math.min(0.26, wide * 0.24), z + rise * 0.2, z + rise * 0.66, { kind: 'casement', trim, head: 'arch', cloth: 'none' }, seed, z);
}

/** A stone manor under a steep slate roof, with balconies and a pointed corner tower. */
const manor: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0xddd0b4, 0xcbc4b6, 0xe2c9a8], nth), 'ashlar');
  const trim = 0xf7f0e0;
  const iron = 0x2f333d;
  const roof = coat(of([0x55616e, 0x6a7d78, 0x594f5e], nth), 'slates');
  const floors = job.high > 108 ? 3 : 2;
  const top = floors * STOREY;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 7, 0.035, shade(wall.color, 0.14), 'ashlar');
  const look: WindowLook = { kind: 'cross', trim, head: 'ledge', cloths: [0xf4ead2, 0xb04a4a, 0x8a9a6a] };
  for (const w of wallsOf(g, r, wall)) {
    const n = Math.max(2, Math.round((w.long - 0.3) / 1));
    for (let i = 0; i < n; i++) {
      const u = w.a + 0.15 + ((i + 0.5) * (w.long - 0.3)) / n;
      for (let f = 0; f < floors; f++) {
        if (f === 0 && isFront(w) && byDoor(job, 0.24)(u)) continue;
        const tall = f === 1 && isFront(w);
        windowAt(w, u, 0.36, f * STOREY + (tall ? 5 : 9), f * STOREY + 27, { ...look, head: f === 1 ? 'gable' : 'ledge' }, seed, f * STOREY + 3);
        if (tall) {
          w.box(u - 0.28, u + 0.28, f * STOREY + 2, f * STOREY + 4, 0.16, trim);
          railing(w, u - 0.28, u + 0.28, f * STOREY + 4, 0.16, 'iron', iron, true, 10);
        }
      }
    }
    quoins(w, 7, top - 6, trim, 5);
  }
  band(g, r, STOREY - 1.4, STOREY + 1, 0.04, trim);
  job.door();
  doorway(job, r, wall, trim);
  hood(job, r, wall, 46, 0.6, 0.4, trim);
  cornice(g, r, top, trim, 1.2);
  const cap = mansard(g, r, top, 32, roof, 0.4);
  for (const w of wallsOf(g, r, wall)) {
    const n = Math.max(2, Math.round((w.long - 0.6) / 1));
    for (let i = 0; i < n; i++) dormer(w, w.a + 0.3 + ((i + 0.5) * (w.long - 0.6)) / n, top + 4, -0.06, 0.4, { kind: 'cross', trim }, roof, seed + i, 0.28, 17);
  }
  for (const [x, y] of [[cap.top.x0 + 0.3, cap.top.y0 + 0.4], [cap.top.x1 - 0.3, cap.top.y0 + 0.4]] as const) chimney(g, x, y, cap.z, cap.z + 20, coat(shade(wall.color, 0.08), 'brick'), 3, 0.36);
  for (const w of wallsOf(g, cap.top, wall)) if (w.side === 'south' || w.round) railing(w, w.a, w.b, cap.z, 0, 'iron', iron, false, 8);
  const [tx, ty] = [seed % 2 === 0 ? r.x0 + 0.3 : r.x1 - 0.3, r.y1 - 0.3];
  round(g, tx, ty, STOREY - 6, 6, 0.2, 0.44, trim);
  round(g, tx, ty, STOREY, top - STOREY + 20, 0.44, 0.44, wall.color);
  for (let f = 1; f < floors; f++) turretWindows(g, tx, ty, 0.44, f * STOREY + 9, 16, trim, seed);
  turretWindows(g, tx, ty, 0.44, top + 4, 11, trim, seed + 1);
  round(g, tx, ty, top + 20, 3, 0.52, 0.52, trim);
  round(g, tx, ty, top + 23, 46, 0.54, 0, roof.color);
  round(g, tx, ty, top + 66, 8, 0.025, 0.025, 0xd9a440);
  beds(job, r, wall);
};

// ---------- Low Tide ----------

/** How high the upper floor of a small house is, in art pixels. */
export const FIRST = 56;

/** Render, long shutters and an iron gallery right across the front. */
const gallery: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0xe9b98a, 0x9fc3b4, 0xe2a3a0, 0xe9d89c], nth), 'stucco');
  const trim = 0xfbf3e3;
  const green = of([0x3f6f66, 0x8a4a44, 0x3f5f86, 0x5f7a44], nth);
  const top = Math.max(88, job.high + 8);
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 5, 0.02, shade(wall.color, 0.26));
  const look: WindowLook = { kind: 'cross', trim, shutters: green, cloths: [0xf7ecd6, 0xe0a070], head: 'lintel' };
  floorOfWindows(job, r, wall, 0, { ...look, flowers: 0.6 }, { every: 0.95, wide: 0.28, sill: 13, head: 33 });
  job.door();
  doorway(job, r, wall, trim);
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) {
      windowRow(w, { a: w.a + 0.1, b: w.b - 0.1, every: 0.95, wide: 0.28, sill: FIRST + 8, head: FIRST + 26, look, seed, floor: FIRST });
      continue;
    }
    const out = 0.4;
    for (const k of [0.2, 0.5, 0.8]) windowAt(w, w.a + w.long * k, 0.3, FIRST + 1, FIRST + 25, { ...look, head: 'none' }, seed + 2, FIRST);
    w.quad(w.a, w.b, FIRST - 7, FIRST - 3, shade(wall.color, 0.22), 0.004, { made: 'stucco' });
    w.box(w.a - 0.04, w.b + 0.04, FIRST - 3, FIRST, out, mix(green, trim, 0.2), { top: 0xb98a62 });
    for (const u of [w.a + 0.02, w.b - 0.06]) w.box(u, u + 0.035, 0, top - 4, out - 0.01, green, { from: out - 0.045 });
    for (const u of [w.a + 0.2, w.b - 0.5]) {
      w.box(u, u + 0.3, FIRST - 4, FIRST - 3, out + 0.01, green, { from: out - 0.03 });
      w.tuft(u + 0.15, FIRST - 7, out - 0.1, 0.07, 0x5f8f5a);
    }
    railing(w, w.a - 0.02, w.b + 0.02, FIRST, out, 'iron', green);
    w.tuft(w.a + 0.16, FIRST + 8, 0.28, 0.1, 0x5d8a52);
    if (seed % 2 === 0) washing(w, w.mid, w.b - 0.1, FIRST + 13.5, out + 0.016, seed, 8);
    awning(w, w.a - 0.08, w.b + 0.08, top - 1, top - 8, out + 0.05, 0x8f9a98, 0xa3adaa, false, 0.16);
  }
  gableRoof(g, r, top, 22, 'x', coat(of([0xbe6a4a, 0x8f5a50, 0xc07a54, 0xa8604a], nth), 'tiles'), wall, 0.1, trim);
  chimney(g, seed % 3 === 0 ? r.x0 + 0.4 : r.x1 - 0.4, (r.y0 + r.y1) / 2 - 0.3, top + 6, top + 33, coat(0xa8604a, 'brick'), 2, 0.22);
};

/** A boarded cottage with its gable to the lane, a porch, and flowers at every window. */
const cottage: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0x8fb0c4, 0xf0e2b8, 0xb8c8a0, 0xd8b0b8], nth), 'boards');
  const trim = 0xfdf8ee;
  const roof = coat(of([0x6a5a58, 0x4f5f70, 0x7a4f44, 0x5f6a58], nth), 'slates');
  const top = FIRST + 8;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 6, 0.025, 0xa49a8c, 'ashlar');
  const look: WindowLook = { kind: 'grid', trim, head: 'ledge', flowers: 0.85, shutters: of([0x3f5f86, 0x8a4a4a, 0x4f7a5c, 0x6a5a86], nth), cloths: [0xfdf3e0, 0xe89aa8, 0x9ac0c8] };
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.28, sill: 14, head: 32 });
  for (const w of wallsOf(g, r, wall)) for (const u of [w.a, w.b - 0.06]) w.box(u, u + 0.06, 6, top, 0.02, trim, { hidden: ['top'] });
  job.door();
  doorway(job, r, wall, trim);
  const rise = 46;
  gableRoof(g, r, top, rise, 'y', roof, wall, 0.17, trim);
  for (const w of wallsOf(g, r, wall)) {
    if (isFront(w)) {
      windowAt(w, w.mid, 0.4, FIRST + 6, FIRST + 25, { ...look, flowers: 1, head: 'lintel' }, seed + 1, FIRST);
      w.box(w.mid - 0.05, w.mid + 0.05, top + rise - 15, top + rise - 8, 0.015, shade(trim, 0.2));
    } else for (const k of [0.3, 0.72]) dormer(w, w.a + w.long * k, top + 7, -0.22, 0.6, { kind: 'grid', trim }, roof, seed, 0.3, 17);
  }
  chimney(g, r.x1 - 0.55, r.y0 + 0.7, top + 16, top + rise + 8, coat(0xa05a48, 'brick'), 2, 0.24);
  // A fence of pales before the beds.
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) continue;
    for (const [a, b] of [[w.a, job.doorAt - 0.5], [job.doorAt + 0.5, w.b]] as const) {
      const n = Math.round((b - a) / (w.round ? 0.085 : 0.15));
      for (let i = 0; i <= n; i++) w.quad(a + (i * (b - a)) / n - 0.02, a + (i * (b - a)) / n + 0.02, 0, 10, trim, 0.2);
      for (const z of [3, 7]) w.box(a, b, z, z + 1, 0.196, shade(trim, 0.1), { from: 0.18 });
      for (let i = 0; i < 5; i++) w.tuft(a + ((i + 0.5) * (b - a)) / 5, 5 + (i % 2) * 3, 0.1, 0.07, i % 2 === 0 ? 0x5f8f5a : of([0xf2708a, 0xffd36e, 0xc88ae0], i + nth));
    }
  }
};

/** A brick tenement with an iron stair down its side, washing out and a tank on the roof. */
const tenement: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0x9c5546, 0xb27c5c, 0x7d5a58], nth), 'brick');
  const stone = 0xd8cab2;
  const top = Math.max(96, job.high + 10);
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 7, 0.02, shade(stone, 0.12), 'ashlar');
  const look: WindowLook = { kind: 'sash', trim: of([0xe9e0ce, 0x3f4a4a, 0xd8e0d8], nth), head: 'lintel', lamps: 0.5, flowers: 0.15 };
  floorOfWindows(job, r, wall, 0, look, { every: 0.8, wide: 0.28, sill: 13, head: 33 });
  floorOfWindows(job, r, wall, FIRST, look, { every: 0.8, wide: 0.28, sill: 10, head: 28 });
  job.door();
  doorway(job, r, wall, stone);
  for (const w of wallsOf(g, r, wall)) {
    w.box(w.a, w.b, FIRST - 2.6, FIRST, 0.03, stone);
    if (w.side === (seed % 2 === 0 ? 'east' : 'west') || (!w.round && w.side === 'east')) {
      fireEscape(w, w.a + 0.5, w.b - 0.5, FIRST - 2, 1, 34);
      washing(w, w.a + 0.55, w.b - 0.6, FIRST + 8, 0.36, seed, 9);
    } else if (!isFront(w)) {
      downpipe(w, w.a + 0.16, top);
      w.box(w.b - 0.5, w.b - 0.2, FIRST + 1, FIRST + 8, 0.14, 0xc4c8cb);
    }
  }
  cornice(g, r, top, stone, 1.2);
  for (const w of wallsOf(g, r, wall)) brackets(w, top - 10, top - 3, 0.09, 0.3, shade(stone, 0.1));
  parapet(g, r, top, 7, wall, stone, 0x8c8580);
  waterTank(g, r.x0 + 0.62, r.y0 + 0.62, top, of([0x9a6540, 0x7f6f62, 0xa8744a], nth));
  vent(g, r.x1 - 0.5, r.y0 + 0.5, top);
  aerial(g, r.x1 - 0.9, r.y1 - 1.2, top, 34);
  planter(g, { x0: r.x1 - 1.1, x1: r.x1 - 0.3, y0: r.y1 - 0.5, y1: r.y1 - 0.26 }, top, seed);
};

/** Smooth curves, long white bands and portholes, like a liner come ashore. */
const liner: Style = (job) => {
  const { g, r, seed, nth } = job;
  const wall = coat(of([0xf3e6d2, 0xbfe0dc, 0xf3cdb8], nth), 'stucco');
  const line = of([0x3f8a94, 0xd9685a, 0x46608a], nth);
  const left = seed % 2 === 0;
  const radius = 0.72;
  const top = Math.max(90, job.high + 10);
  const cx = left ? r.x0 + radius : r.x1 - radius;
  const cy = r.y1 - radius;
  // The round corner only starts above the ground floor, over the windows there.
  const upper: readonly Rect[] = left ? [{ ...r, x0: cx }, { ...r, x1: cx, y1: cy }] : [{ ...r, x1: cx, y1: cy }, { ...r, x1: cx }, { x0: cx, x1: r.x1, y0: r.y0, y1: cy }];
  mass(g, r, 0, FIRST - 4, wall, 0xe8dcc8);
  band(g, r, 0, 4, 0.02, line);
  const look: WindowLook = { kind: 'casement', trim: 0xf9f6ee, cloth: 'blind', cloths: [0xf7efdc, line] };
  floorOfWindows(job, r, wall, 0, look, { every: 0.9, wide: 0.44, sill: 14, head: 33 });
  job.door();
  doorway(job, r, wall, line);
  band(g, r, FIRST - 4, FIRST - 1, 0.1, 0xfaf6ec);
  for (const part of left ? [upper[1], upper[0]] : [upper[2], upper[1]]) if (part !== undefined) mass(g, part, FIRST - 1, top, wall, undefined, ['top']);
  round(g, cx, cy, FIRST - 1, top - FIRST + 1, radius, radius, wall.color);
  for (const part of [left ? upper[0] : upper[1]]) {
    if (part === undefined) continue;
    for (const w of wallsOf(g, part, wall)) if (isFront(w)) windowRow(w, { a: w.a + 0.08, b: w.b - 0.12, every: 0.6, wide: 0.5, sill: FIRST + 8, head: FIRST + 25, look: { ...look, kind: 'grid' }, seed, floor: FIRST });
  }
  for (const w of wallsOf(g, r, wall)) {
    if (isFront(w)) continue;
    const clear = w.b - radius - 0.1;
    for (let i = 0; i < 3; i++) porthole(w, w.a + 0.3 + i * ((clear - w.a - 0.4) / 2), FIRST + 18, 0.15, line);
    downpipe(w, w.a + 0.1, top, 0xe8e0d0);
  }
  turretWindows(g, cx, cy, radius, FIRST + 8, 17, 0xf9f6ee, seed);
  for (const z of [FIRST + 3, FIRST + 29, top - 2]) {
    round(g, cx, cy, z, 2, radius + 0.035, radius + 0.035, line);
    for (const w of wallsOf(g, r, wall)) w.box(left && isFront(w) ? cx : w.a, isFront(w) ? (left ? w.b : cx) : cy, z, z + 2, 0.035, line);
  }
  const deck = grown(r, 0);
  sheet(g, 0xcfc4b2, [[deck.x0 + (left ? radius * 0.3 : 0), deck.y0, top], [deck.x1 - (left ? 0 : radius * 0.3), deck.y0, top], [deck.x1 - (left ? 0 : radius * 0.3), deck.y1 - radius * 0.3, top], [deck.x0 + (left ? radius * 0.3 : 0), deck.y1 - radius * 0.3, top]]);
  // A bridge house and a mast on top.
  const house: Rect = { x0: r.x0 + 0.6, x1: r.x1 - 0.6, y0: r.y0 + 0.2, y1: r.y0 + 1.25 };
  mass(g, house, top, top + 20, wall, undefined, ['top']);
  for (const w of wallsOf(g, house, wall)) if (isFront(w)) for (let i = 0; i < 3; i++) porthole(w, w.a + (w.long * (i + 0.5)) / 3, top + 11, 0.11, line);
  mass(g, grown(house, 0.1), top + 20, top + 22.6, coat(0xfaf6ec, 'paint'));
  aerial(g, house.x1 - 0.3, house.y0 + 0.4, top + 22, 28);
  const rail = new Wall(g, r, 'south', wall);
  railing(rail, left ? cx : rail.a, left ? rail.b : cx, top, -0.02, 'timber', 0xfaf6ec, false, 11);
  if (seed % 3 !== 0) parasol(g, left ? r.x1 - 0.7 : r.x0 + 0.7, r.y1 - 0.75, top, line);
};

function porthole(w: Wall, u: number, z: number, radius: number, trim: number): void {
  const ring = (k: number): (readonly [number, number])[] => Array.from({ length: 14 }, (_, i) => [u + Math.cos((i / 14) * Math.PI * 2) * k, z + Math.sin((i / 14) * Math.PI * 2) * k * ROUND] as const);
  w.poly(ring(radius + 0.04), trim, 0.016);
  w.poly(ring(radius), 0x77a3b0, 0.022, w.round ? { made: 'room', left: u - 0.5, floor: z / ROUND - 0.45, cell: Math.floor(dice(u, z) * 90), lit: dice(u, z, 3) < 0.4 } : FINISH.paint);
}

/** Sun-washed cubes piled up round an outside stair, the roofs lived on. */
const cubes: Style = (job) => {
  const { g, r, seed, nth } = job;
  const walls = [[0xd9845c, 0xf0d09a], [0xe6b45e, 0x7fb0a8], [0x6f9fb0, 0xf3e3c6], [0xc96f6a, 0xf0dcb8]] as const;
  const [low, high] = of(walls, nth);
  const [ground, upper] = [coat(low, 'stucco'), coat(high, 'stucco')];
  const trim = 0xfbf2de;
  const left = seed % 2 === 0;
  mass(g, r, 0, FIRST - 2, ground, 0xd8b890);
  const look: WindowLook = { kind: 'cross', trim, head: 'arch', flowers: 0.7, cloths: [0xf2e2c0, 0xd98a4a, 0x6fa0a0] };
  floorOfWindows(job, r, ground, 0, look, { every: 1, wide: 0.32, sill: 13, head: 33 });
  for (const w of wallsOf(g, r, ground)) {
    const n = w.round ? 7 : 4;
    for (let i = 0; i < n; i++) w.box(w.a + ((i + 0.5) * w.long) / n - 0.03, w.a + ((i + 0.5) * w.long) / n + 0.03, FIRST - 12, FIRST - 9, 0.1, 0x7a5038);
  }
  job.door();
  doorway(job, r, ground, trim);
  const z = FIRST - 2;
  parapet(g, r, z, 5, ground, trim, 0xd8b890);
  const room: Rect = left ? { x0: r.x0, x1: r.x0 + 1.55, y0: r.y0, y1: r.y1 - 0.85 } : { x0: r.x1 - 1.55, x1: r.x1, y0: r.y0, y1: r.y1 - 0.85 };
  const top = Math.max(z + 36, job.high + 6);
  const free: Rect = left ? { x0: room.x1 + 0.1, x1: r.x1 - 0.14, y0: r.y0 + 0.16, y1: r.y1 - 0.16 } : { x0: r.x0 + 0.14, x1: room.x0 - 0.1, y0: r.y0 + 0.16, y1: r.y1 - 0.16 };
  if (!left) pergola(g, { ...free, y0: free.y0 + 0.1, y1: free.y0 + 0.9, x1: free.x1 - 0.1, x0: free.x0 + 0.1 }, z, 0x9a6a48);
  mass(g, room, z, top, upper, undefined, ['top']);
  for (const w of wallsOf(g, room, upper)) {
    if (w.side === 'south') windowAt(w, w.mid, 0.36, z + 1, z + 25, { kind: 'casement', trim, head: 'arch' }, seed, z);
    else windowRow(w, { every: 1, wide: 0.28, sill: z + 11, head: z + 27, look: { ...look, flowers: 0.3 }, seed: seed + 4, floor: z });
    w.box(w.a, w.b, top - 5, top - 3, 0.03, trim);
  }
  parapet(g, room, top, 4, upper, trim, 0xcfa880);
  round(g, (room.x0 + room.x1) / 2, room.y0 + 0.6, top, 15, 0.24, 0.24, 0x3f4650);
  if (left) pergola(g, { ...free, y0: free.y0 + 0.1, y1: free.y0 + 0.9, x1: free.x1 - 0.1, x0: free.x0 + 0.1 }, z, 0x9a6a48);
  // The stair to the upper room, against its front.
  const steps = inRound(g) ? 7 : 5;
  for (let i = 0; i < steps; i++) {
    const k = i / steps;
    const x = left ? r.x1 - 0.5 - k * 0.9 : r.x0 + 0.5 + k * 0.9;
    mass(g, { x0: x - 0.07, x1: x + 0.07, y0: r.y1 - 0.5, y1: r.y1 - 0.22 }, z, z + 3 + k * 12, coat(trim, 'paint'));
  }
  const line = new Wall(g, { ...r, y1: r.y1 - 0.6 }, 'south', ground);
  washing(line, free.x0, free.x1, z + 21, 0, seed, 10);
  for (const x of [free.x0, free.x1]) mass(g, { x0: x - 0.015, x1: x + 0.015, y0: r.y1 - 0.615, y1: r.y1 - 0.585 }, z, z + 23, coat(0x6a4a38, 'paint'));
  for (const [x, c] of [[free.x0 + 0.1, 0x5d8a52], [free.x1 - 0.15, 0x7fa35c]] as const) {
    mass(g, { x0: x - 0.07, x1: x + 0.07, y0: r.y1 - 0.3, y1: r.y1 - 0.16 }, z, z + 6, coat(0xb3603f, 'paint'), 0x4a3628);
    tuft(g, [x, r.y1 - 0.23, z + 11], 0.12, c);
  }
};

// ---------- The Shallows ----------

/** A beach bungalow under a wide thatched roof, boards leaning on the wall. */
const bungalow: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xf4ead0, 'planks');
  const trim = 0x4fa0a0;
  const top = FIRST;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 5, 0.03, 0x9a7a58, 'planks');
  floorOfWindows(job, r, wall, 0, { kind: 'cross', trim: 0xfffaf0, shutters: trim, cloths: [0xfdf3e0, 0xf0a070], flowers: 0.5 }, { every: 0.95, wide: 0.28, sill: 14, head: 33 });
  job.door();
  doorway(job, r, wall, trim);
  for (const w of wallsOf(g, r, wall)) {
    for (const u of [w.a + 0.03, w.b - 0.03]) w.box(u - 0.03, u + 0.03, 0, top - 2, 0.2, 0x8a6244, { from: 0.14 });
    if (w.side === 'east' || w.side === 'west') for (const [k, c] of [[0.3, 0xf08a5a], [0.42, 0x4fb0b8], [0.54, 0xf6d36e]] as const) surfboard(w, w.a + w.long * k, c);
  }
  hipRoof(g, r, top, 40, coat(0xcfa862, 'planks'), 0.28, 0x8a6a40);
  hipRoof(g, { x0: r.x0 + 0.8, x1: r.x1 - 0.8, y0: r.y0 + 0.8, y1: r.y1 - 0.8 }, top + 24, 22, coat(0xdab873, 'planks'), 0.2, 0xa07c48);
  if (seed % 2 === 0) aerial(g, r.x1 - 0.8, r.y0 + 0.9, top + 18, 30);
};

function surfboard(w: Wall, u: number, color: number): void {
  const pts = [[0, 0.02], [0.055, 0.14], [0.075, 0.45], [0.05, 0.82], [0, 1], [-0.05, 0.82], [-0.075, 0.45], [-0.055, 0.14]] as const;
  const shape = (k: number): (readonly [number, number])[] => pts.map(([x, z]) => [u + x * k, 1 + (0.5 + (z - 0.5) * (k === 1 ? 1 : 0.9)) * 44] as const);
  w.poly(shape(1), color, 0.07);
  w.poly(shape(0.5), lit(0xfffaf0, 0), 0.074);
  w.quad(u - 0.006, u + 0.006, 5, 43, shade(color, 0.2), 0.078);
}

/** A boathouse of tarred planks, buoys on its walls and a loft in the gable. */
const boathouse: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xb8574a, 'planks');
  const trim = 0xfaf2e2;
  const top = FIRST + 2;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 7, 0.03, 0x8f8a86, 'ashlar');
  const look: WindowLook = { kind: 'grid', trim, head: 'lintel' };
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.32, sill: 14, head: 32 });
  job.door();
  doorway(job, r, wall, trim);
  const roof = coat(0x5f6a74, 'seams');
  gableRoof(g, r, top, 44, 'y', roof, wall, 0.18, trim);
  for (const w of wallsOf(g, r, wall)) {
    for (const u of [w.a, w.b - 0.07]) w.box(u, u + 0.07, 7, top, 0.02, trim, { hidden: ['top'] });
    if (isFront(w)) {
      w.quad(w.mid - 0.3, w.mid + 0.3, FIRST + 4, FIRST + 25, trim, 0.012);
      for (const s of [-1, 1]) {
        const [a, b] = s === -1 ? [w.mid - 0.26, w.mid - 0.01] : [w.mid + 0.01, w.mid + 0.26];
        w.quad(a, b, FIRST + 5, FIRST + 23, 0x3f6f7a, 0.018, { made: 'planks' });
        w.poly([[a, FIRST + 5], [a + 0.04, FIRST + 5], [b, FIRST + 23], [b - 0.04, FIRST + 23]], trim, 0.022);
      }
      w.box(w.mid - 0.03, w.mid + 0.03, FIRST + 30, FIRST + 33, 0.42, 0x5a4438);
      w.quad(w.mid - 0.006, w.mid + 0.006, FIRST + 18, FIRST + 30, 0x2e2a2c, 0.38);
      w.box(w.mid - 0.05, w.mid + 0.05, FIRST + 14, FIRST + 18, 0.43, 0xd9a440, { from: 0.33 });
      continue;
    }
    for (let i = 0; i < 4; i++) {
      const u = w.a + 0.35 + i * 0.16;
      w.quad(u - 0.005, u + 0.005, 40, 47, 0x3a3034, 0.02);
      w.tuft(u, 37 - (i % 2) * 2, 0.06, 0.055, of([0xf08a3a, 0xfaf2e2, 0xf6d36e, 0x4fa0b0], i));
    }
    const ring = (k: number): (readonly [number, number])[] => Array.from({ length: 12 }, (_, i) => [w.b - 0.4 + Math.cos((i / 12) * Math.PI * 2) * k, 42 + Math.sin((i / 12) * Math.PI * 2) * k * ROUND] as const);
    w.poly(ring(0.14), 0xf4efe2, 0.03);
    w.poly(ring(0.075), shade(wall.color, 0.1), 0.034);
  }
  chimney(g, r.x0 + 0.6, r.y0 + 0.7, top + 14, top + 46, coat(0x7a6a64, 'brick'), 1, 0.2);
  flowerBox(new Wall(g, r, 'south', wall), r.x0 + 0.12, r.x0 + 0.7, 8, seed);
};

/** Whitewashed walls, a blue dome and a roof to sit out on. */
const whitewash: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xf7f4ec, 'stucco');
  const blue = 0x3f7fae;
  const ground = FIRST - 1;
  mass(g, r, 0, ground, wall, 0xe4dccb);
  const look: WindowLook = { kind: 'cross', trim: blue, shutters: blue, flowers: 0.8, cloths: [0xfdf6e8, 0x9ac0d8], glass: 0x6fa0b8 };
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.26, sill: 14, head: 31 });
  job.door();
  doorway(job, r, wall, blue);
  parapet(g, r, ground, 6, wall, 0xffffff, 0xe4dccb);
  const house: Rect = { x0: r.x0 + 0.06, x1: r.x0 + 1.55, y0: r.y0 + 0.06, y1: r.y0 + 1.55 };
  mass(g, house, ground, ground + 24, wall, 0xefe9dc);
  for (const w of wallsOf(g, house, wall)) windowAt(w, w.mid, 0.26, ground + 6, ground + 20, { kind: 'cross', trim: blue, head: 'arch' }, seed, ground);
  const [cx, cy] = [(house.x0 + house.x1) / 2, (house.y0 + house.y1) / 2];
  round(g, cx, cy, ground + 24, 4, 0.6, 0.6, 0xf7f4ec);
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const [p, q] = [(i / steps) * (Math.PI / 2), ((i + 1) / steps) * (Math.PI / 2)];
    round(g, cx, cy, ground + 28 + Math.sin(p) * 20, (Math.sin(q) - Math.sin(p)) * 20, Math.cos(p) * 0.56, Math.max(0.001, Math.cos(q) * 0.56), lit(blue, i * 0.05));
  }
  round(g, cx, cy, ground + 47, 7, 0.02, 0.02, 0xd9a440);
  pergola(g, { x0: r.x1 - 1.02, x1: r.x1 - 0.22, y0: r.y0 + 0.3, y1: r.y0 + 1.3 }, ground, blue);
  parasol(g, r.x1 - 0.75, r.y1 - 0.65, ground, 0xf0a04a);
  creeper(new Wall(g, r, 'south', wall), r.x0 + 0.16, 46, 0.3, seed, 0x55804e, 0xd8488a);
  if (inRound(g)) creeper(new Wall(g, r, 'west', wall), r.y1 - 0.2, 40, 0.3, seed + 1, 0x55804e, 0xd8488a);
};

/** The ways homes are built, by name. */
export const HOME_STYLES = { georgian, villa, modern, victorian, terrace, manor, gallery, cottage, tenement, liner, cubes, bungalow, boathouse, whitewash } as const;

export type HomeStyle = keyof typeof HOME_STYLES;
