// The offices of the Mint and Council Hill and Signet's towers: stone banks, brick lofts, stepped spires, glass, concrete
// and flats with gardens hung down them. The name plate over an office's door hangs on a plain band kept clear for it.
import { lit, mix, shade } from '../game/palette.js';
import {
  FINISH, ROUND, Wall, aerial, airUnit, awning, balcony, band, brackets, cornice, dice, dormer, downpipe, grown, hipRoof, inRound, isFront, mansard, mass, parapet, parasol, pergola, pilaster, planter, quoins, railing, round, sheet, skylight, solarPanels,
  stairHut, tuft, vent, wallsOf, waterTank, windowAt, type Coat, type G, type Rect, type WindowLook,
} from './facadeKit.js';

/** Everything an office's style needs to know about the building it draws. */
export interface OfficeJob {
  readonly g: G;
  readonly r: Rect;
  readonly seed: number;
  readonly nth: number;
  readonly high: number;
  readonly door: () => void;
  /** Where its front door is along the wall; null for a tower without one. */
  readonly doorAt: number | null;
}

/** Draws one office or tower in its own way. */
export type OfficeDrawing = (job: OfficeJob) => void;
type Style = OfficeDrawing;

/** One of a list, going round it as often as needed. */
export const of = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;
/** A wall's colour and what it is made of. */
export const coat = (color: number, made: Coat['made']): Coat => ({ color, made });
const GLASS = 0x7fb0bc;
/** The colour of a lit pane. */
export const LAMP = 0xffd27a;

// Heights in art pixels: the street floor, the band the name plate hangs on, and each floor over it.
const STREET = 46;
/** Where the street floor and the band for the name plate end, in art pixels. */
export const PLATE = 75;
/** How high each floor over that is, in art pixels. */
export const FLOOR = 31;

/** A run of glass with the rooms of a whole floor behind it, its frame, and bars `every` tiles. */
export function ribbon(w: Wall, a: number, b: number, z0: number, z1: number, { frame, every = 0.4, floor = z0 - 8, seed, glass = GLASS, shop = false }: { readonly frame: number; readonly every?: number; readonly floor?: number; readonly seed: number; readonly glass?: number; readonly shop?: boolean }): void {
  if (b - a < 0.1) return;
  const n = Math.max(1, Math.round((b - a) / every));
  if (w.round) {
    w.quad(a, b, z0, z1, mix(glass, 0xffffff, 0.3), 0.006, { made: shop ? 'shop' : 'room', left: a - (shop ? 1.5 : 0.35), floor: floor / ROUND, cell: Math.floor(dice(seed, z0, w.side.length + a) * 20) * 8, lit: shop ? true : 'some' });
    w.box(a - 0.025, b + 0.025, z1, z1 + 1.4, 0.03, frame, { hidden: ['ends'] });
    w.box(a - 0.025, b + 0.025, z0 - 1.4, z0, 0.045, frame, { hidden: ['ends', 'under'] });
  } else {
    w.quad(a - 0.025, b + 0.025, z0 - 1.4, z1 + 1.4, frame);
    w.quad(a, b, z0, z1, glass, 0.01);
    w.poly([[a, z1 - (z1 - z0) * 0.4], [b, z1 - (z1 - z0) * 0.2], [b, z1 - 1], [a, z1 - (z1 - z0) * 0.22]], 0xf3f6df, 0.011, FINISH.paint, 0.22);
    for (let i = 0; i < n; i += 2) if (dice(seed, i, z0, a) < 0.26) w.quad(a + (i * (b - a)) / n, a + ((i + 1) * (b - a)) / n, z0, z1, LAMP, 0.011, FINISH.glow);
  }
  const thin = w.round ? 0.011 : 0.013;
  for (let i = 1; i < n; i++) w.quad(a + (i * (b - a)) / n - thin, a + (i * (b - a)) / n + thin, z0, z1, frame, 0.016);
}

const CANVAS = [0x2f6f6a, 0xb04f3f, 0x46507f, 0xc98a3a, 0x7a4468] as const;

// A long tub of greenery under a window.
function tub(w: Wall, u: number, half: number, seed: number): void {
  w.box(u - half, u + half, 0, 6, 0.24, 0x5a5f62, { from: 0.05, top: 0x4a3a2c });
  const n = Math.max(3, Math.round(half / (w.round ? 0.06 : 0.1)));
  for (let i = 0; i < n; i++) w.tuft(u - half + ((i + 0.5) * half * 2) / n, 8 + dice(seed, i, 3) * 4, 0.15, 0.075 + dice(seed, i) * 0.03, mix(0x4f7d4f, 0x8aad62, dice(seed, i, 2)));
}

// Cloth banners on the plain band over the street floor, with a coin or a key on each.
function banners(w: Wall, seed: number): void {
  const n = Math.max(2, Math.round(w.long / 1.7));
  const color = CANVAS[seed % CANVAS.length] ?? 0x2f6f6a;
  for (let i = 0; i < n; i++) {
    const u = w.a + ((i + 0.5) * w.long) / n;
    w.box(u - 0.012, u + 0.012, STREET + 25, STREET + 26.2, 0.36, 0x3a3f46);
    for (const out of [0.06]) {
      const cloth = (z0: number, z1: number, d0: number, d1: number, c: number, side: number): void => { sheet(w.g, c, [w.spot(u + side, z0, d0), w.spot(u + side, z0, d1), w.spot(u + side, z1, d1), w.spot(u + side, z1, d0)]); };
      cloth(STREET + 5, STREET + 25, out, 0.33, color, 0);
      for (const side of [-0.004, 0.004]) {
        cloth(STREET + 5, STREET + 7, out, 0.33, 0xe8b84a, side);
        cloth(STREET + 14, STREET + 20, 0.135, 0.255, 0xf6e6bc, side);
      }
    }
  }
}

// The street floor's glass on every wall, clear of the door.
function streetGlass(job: OfficeJob, r: Rect, c: Coat, frame: number, { sill = 8, head = 40, every = 1.15, wide = 0.9 }: { readonly sill?: number; readonly head?: number; readonly every?: number; readonly wide?: number } = {}): void {
  for (const w of wallsOf(job.g, r, c)) {
    const n = Math.max(2, Math.round((w.long - 0.3) / every));
    for (let i = 0; i < n; i++) {
      const u = w.a + 0.15 + ((i + 0.5) * (w.long - 0.3)) / n;
      const half = Math.min(wide, (w.long - 0.3) / n - 0.16) / 2;
      let [a, b] = [u - half, u + half];
      if (isFront(w) && job.doorAt !== null) {
        if (a < job.doorAt + 0.56 && b > job.doorAt - 0.56) {
          if (u > job.doorAt) a = Math.max(a, job.doorAt + 0.56);
          else b = Math.min(b, job.doorAt - 0.56);
        }
        if (b - a < 0.2) continue;
      }
      const shop = i % 2 === 0;
      ribbon(w, a, b, sill, head, { frame, every: 0.45, floor: 0, seed: job.seed + i, shop });
      const roll = dice(job.seed, i, w.side.length, 61);
      const near = isFront(w) && job.doorAt !== null && a < job.doorAt + 1 && b > job.doorAt - 1;
      if (near) continue;
      if (shop && roll < 0.75) awning(w, a - 0.06, b + 0.06, head + 5, head - 3, 0.3, CANVAS[(job.seed + Math.floor(roll * 8)) % CANVAS.length] ?? 0x2f6f6a, 0xf6efe0, roll < 0.4, 0.15);
      else if (roll < 0.8) tub(w, (a + b) / 2, Math.min(0.5, b - a) / 2, job.seed + i);
    }
    if (!isFront(w) || job.doorAt === null) banners(w, job.seed);
  }
}

/** Where each floor between two heights starts. */
export const floorsTo = (from: number, to: number, rise = FLOOR): readonly number[] => Array.from({ length: Math.max(1, Math.floor((to - from) / rise)) }, (_, i) => from + i * rise);

/** The plant on a flat roof: coolers, vents, a stair hut, a tank or an aerial. */
export function plant(g: G, r: Rect, z: number, seed: number, c: Coat, what: readonly ('air' | 'tank' | 'hut' | 'sun' | 'light' | 'garden' | 'mast')[]): void {
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  if (what.includes('hut')) stairHut(g, { x0: r.x0 + 0.3, x1: r.x0 + 1.1, y0: r.y0 + 0.3, y1: r.y0 + 1 }, z, c, shade(c.color, 0.2));
  if (what.includes('tank')) waterTank(g, r.x1 - 0.7, r.y0 + 0.7, z);
  if (what.includes('air')) for (let i = 0; i < 2 + (seed % 2); i++) airUnit(g, r.x0 + 0.4 + i * 0.62, r.y0 + d * 0.42, z, 0.48);
  if (what.includes('light')) skylight(g, { x0: r.x1 - w * 0.46, x1: r.x1 - 0.4, y0: r.y0 + d * 0.46, y1: r.y0 + d * 0.68 }, z);
  if (what.includes('sun')) solarPanels(g, r.x0 + 0.4, r.y0 + d * 0.6, z, Math.max(2, Math.floor((w * 0.5) / 0.42)), 1);
  if (what.includes('garden')) {
    planter(g, { x0: r.x0 + 0.3, x1: r.x1 - 0.3, y0: r.y1 - 0.5, y1: r.y1 - 0.25 }, z, seed);
    parasol(g, r.x1 - 0.8, r.y1 - 1, z, of([0xd9685a, 0xe8b04a, 0x4f8a94], seed));
  }
  vent(g, r.x0 + w * 0.5, r.y0 + 0.4, z, 12);
  if (what.includes('mast')) aerial(g, r.x0 + w * 0.5, r.y0 + d * 0.3, z, 46);
}

// The bank's younger rival: warm sandstone with bowed corners of glass and copper domes, and a glazed hall in its roof.
function turretBank(job: OfficeJob): void {
  const { g, r, seed, high } = job;
  const c = coat(0xc98f6c, 'ashlar');
  const trim = 0xf0dcc0;
  const copper = 0x5f9a88;
  const top = PLATE + floorsTo(PLATE, high - 12).length * FLOOR + 4;
  streetBase(job, coat(0xa8735a, 'ashlar'), 0x4a3630, trim);
  mass(g, r, PLATE, top, c, undefined, ['top']);
  for (const w of wallsOf(g, r, c)) {
    const [a, b] = [w.a + 0.62, w.b - 0.62];
    const n = Math.max(2, Math.round((b - a) / 1.15));
    for (const [f, z] of floorsTo(PLATE, top - 3).entries()) {
      for (let i = 0; i < n; i++) {
        const u = a + ((i + 0.5) * (b - a)) / n;
        for (const side of [-0.19, 0.19]) windowAt(w, u + side, 0.28, z + 7, z + 25, { kind: 'sash', trim, head: f % 2 === 0 ? 'arch' : 'lintel', cloths: [0xf4ead2, 0x8a4f44] }, seed + i, z);
        if (f % 2 === 1) balcony(w, u - 0.42, u + 0.42, z + 1, 0.2, { rail: 'iron', color: 0x3a3330, floor: trim, seed: seed + i, door: false });
      }
      w.box(a, b, z - 1, z + 1, 0.04, trim);
    }
  }
  cornice(g, r, top, trim, 1.3);
  parapet(g, r, top, 9, coat(trim, 'ashlar'), lit(trim, 0.2), 0x8f8278);
  const hall: Rect = { x0: r.x0 + 1.1, x1: r.x1 - 1.1, y0: r.y0 + 1.1, y1: r.y1 - 1.1 };
  mass(g, hall, top, top + 12, coat(trim, 'ashlar'));
  const panes = 5;
  const [wide, deep] = [(hall.x1 - hall.x0 - 0.2) / panes, (hall.y1 - hall.y0 - 0.2) / 2];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < panes; i++) {
      const [x, y] = [hall.x0 + 0.1 + i * wide, hall.y0 + 0.1 + row * deep];
      skylight(g, { x0: x + 0.03, x1: x + wide - 0.03, y0: y + 0.05, y1: y + deep - 0.05 }, top + 12);
    }
  }
  for (const [x, y] of [[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]] as const) {
    const [cx, cy] = [x + (x === r.x0 ? 0.36 : -0.36), y + (y === r.y0 ? 0.36 : -0.36)];
    round(g, cx, cy, PLATE, top - PLATE + 12, 0.43, 0.43, c.color);
    round(g, cx, cy, top + 12, 3, 0.5, 0.5, trim);
    round(g, cx, cy, top + 15, 9, 0.44, 0.36, copper);
    round(g, cx, cy, top + 24, 9, 0.36, 0.08, copper);
    round(g, cx, cy, top + 33, 12, 0.03, 0.01, 0xd9a440);
  }
}

/** A stone bank: a rusticated foot, giant pilasters and a slate roof full of dormers; every second one has turrets. */
const bank: Style = (job) => {
  if (job.nth % 2 === 1) {
    turretBank(job);
    return;
  }
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xe3d5b8, 0xcfc6b6, 0xe6cfb4], nth), 'ashlar');
  const trim = 0xfaf2e0;
  const frame = 0x3f4a48;
  const top = PLATE + floorsTo(PLATE, high - 22).length * FLOOR + 4;
  mass(g, r, 0, top, c, undefined, ['top']);
  band(g, r, 0, 5, 0.04, shade(c.color, 0.22), 'ashlar');
  const look: WindowLook = { kind: 'cross', trim, head: 'arch', cloth: 'none', lamps: 0.6 };
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(3, Math.round(w.long / 0.95));
    const step = w.long / n;
    for (let i = 0; i < n; i++) {
      const u = w.a + (i + 0.5) * step;
      if (!isFront(w) || job.doorAt === null || Math.abs(u - job.doorAt) > 0.84) windowAt(w, u, 0.5, 9, 41, look, seed, 0);
      for (const z of floorsTo(PLATE, top - 8)) windowAt(w, u, 0.34, z + 7, z + 26, { kind: 'cross', trim, head: z === PLATE ? 'gable' : 'lintel', cloths: [0xf4ead2, 0x7f8f7a] }, seed, z);
    }
    for (let i = 0; i <= n; i++) pilaster(w, Math.max(w.a + 0.08, Math.min(w.b - 0.08, w.a + i * step)), 0.15, PLATE, top - 5, 0.055, trim);
    if (!w.round) for (let z = 9; z < STREET; z += 8) w.quad(w.a, w.b, z, z + 0.9, shade(c.color, 0.22), 0.003);
  }
  band(g, r, STREET, STREET + 2, 0.05, trim);
  band(g, r, PLATE - 2.4, PLATE, 0.07, trim);
  job.door();
  cornice(g, r, top + 2, trim, 1.6);
  for (const w of wallsOf(g, r, c)) brackets(w, top - 9, top - 3, 0.12, 0.3, trim);
  const roof = coat(of([0x54707a, 0x5f6672, 0x5f8078], nth), 'slates');
  const cap = mansard(g, r, top + 2, 34, roof, 0.44);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(2, Math.round((w.long - 0.6) / 0.95));
    for (let i = 0; i < n; i++) dormer(w, w.a + 0.3 + ((i + 0.5) * (w.long - 0.6)) / n, top + 6, -0.06, 0.42, { kind: 'cross', trim }, roof, seed + i, 0.3, 18);
  }
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  // A little lantern tower in the middle of the roof.
  round(g, cx, cy, cap.z, 8, 0.62, 0.62, trim);
  round(g, cx, cy, cap.z + 8, 14, 0.46, 0.46, 0xe9dcc0);
  round(g, cx, cy, cap.z + 22, 3, 0.56, 0.56, trim);
  round(g, cx, cy, cap.z + 25, 14, 0.5, 0.16, 0x6fa090);
  round(g, cx, cy, cap.z + 39, 16, 0.04, 0.01, 0xd9a440);
  for (const w of wallsOf(g, cap.top, c)) if (w.round || w.side === 'south') railing(w, w.a, w.b, cap.z, 0, 'iron', frame, false, 8);
};

// The brick loft's rival, its whole front cast in iron and painted sage: tier on tier of columns and round-headed glass.
function ironFront(job: OfficeJob): void {
  const { g, r, seed, high } = job;
  const c = coat(0x9fb3a0, 'stucco');
  const pale = 0xe6ead8;
  const dark = 0x3f5550;
  const tiers = floorsTo(PLATE, high - 8, 37);
  const top = PLATE + tiers.length * 37 + 4;
  streetBase(job, coat(0x7f9684, 'stucco'), dark, pale);
  mass(g, r, PLATE, top, c, undefined, ['top']);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(3, Math.round(w.long / 0.78));
    const step = w.long / n;
    for (const z of tiers) {
      for (let i = 0; i < n; i++) windowAt(w, w.a + (i + 0.5) * step, step - 0.2, z + 4, z + 33, { kind: 'sash', trim: dark, head: 'arch', cloth: 'none', lamps: 0.45 }, seed + i, z);
      for (let i = 0; i <= n; i++) {
        const u = Math.min(w.b - 0.06, Math.max(w.a + 0.06, w.a + i * step));
        w.box(u - 0.08, u + 0.08, z, z + 5, 0.12, pale);
        const at = w.spot(u, 0, 0.055);
        round(g, at[0], at[1], z + 5, 21, 0.05, 0.042, pale);
        w.box(u - 0.075, u + 0.075, z + 26, z + 29, 0.12, lit(pale, 0.1));
      }
      w.box(w.a - 0.02, w.b + 0.02, z + 34, z + 37, 0.13, pale);
      brackets(w, z + 31, z + 34, 0.1, 0.26, shade(pale, 0.08));
    }
    // A curved gable with an urn at each side crowns every front.
    const [mid, half] = [w.mid, Math.min(1.3, w.long * 0.3)];
    const bow = Array.from({ length: 11 }, (_, i): readonly [number, number] => [mid + Math.cos((i / 10) * Math.PI) * half, top + 5 + Math.sin((i / 10) * Math.PI) * 19]);
    w.poly(bow, c.color, 0.02);
    if (w.round) w.poly(bow, shade(c.color, 0.2), -0.12);
    for (const [i, p] of bow.entries()) {
      const q = bow[i + 1];
      if (q !== undefined) sheet(g, pale, [w.spot(p[0], p[1], 0.07), w.spot(q[0], q[1], 0.07), w.spot(q[0], q[1], -0.12), w.spot(p[0], p[1], -0.12)]);
    }
    w.poly(bow.map(([u, z]) => [mid + (u - mid) * 0.5, top + 7 + (z - top - 5) * 0.55] as const), 0xc9a35a, 0.03, FINISH.metal);
  }
  cornice(g, r, top, pale, 1.5);
  parapet(g, r, top, 5, c, pale, 0x7d8280);
  // Painters rent the glazed studio on the roof.
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const studio: Rect = { x0: r.x0 + w * 0.16, x1: r.x1 - w * 0.34, y0: r.y0 + d * 0.16, y1: r.y0 + d * 0.62 };
  mass(g, studio, top, top + 22, coat(pale, 'planks'), undefined, ['top']);
  for (const f of wallsOf(g, studio, coat(pale, 'planks'))) ribbon(f, f.a + 0.1, f.b - 0.1, top + 4, top + 20, { frame: dark, every: 0.36, seed: seed + 7, floor: top });
  hipRoof(g, studio, top + 22, 13, coat(0x4f6a68, 'seams'), 0.24, pale);
  for (const [x, y] of [[r.x1 - 0.45, r.y0 + 0.5], [r.x1 - 0.45, r.y0 + 1.5]] as const) {
    round(g, x, y, top, 7, 0.13, 0.18, 0xb3603f);
    tuft(g, [x, y, top + 13], 0.24, 0x5d8a52);
  }
  planter(g, { x0: r.x0 + 0.35, x1: r.x1 - 0.35, y0: r.y1 - 0.55, y1: r.y1 - 0.28 }, top, seed);
  airUnit(g, r.x1 - w * 0.28, r.y0 + d * 0.62, top, 0.46);
}

// The spire's neighbour in white and oxblood glazed brick, a clock tower over its corner.
function clockOffice(job: OfficeJob): void {
  const { g, r, seed, high } = job;
  const c = coat(0x9a4f48, 'brick');
  const pale = 0xf2e8d2;
  const copper = coat(0x5f9c88, 'seams');
  const iron = 0x2f3f3c;
  const floors = floorsTo(PLATE + 3, high - 14);
  const top = PLATE + 3 + floors.length * FLOOR + 5;
  streetBase(job, coat(0xd9cdb6, 'ashlar'), iron, pale);
  mass(g, r, PLATE, top, c, undefined, ['top']);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(2, Math.round((w.long - 0.2) / 1.05));
    const step = (w.long - 0.2) / n;
    for (const [f, z] of floors.entries()) {
      const last = f === floors.length - 1;
      for (let i = 0; i < n; i++) {
        const u = w.a + 0.1 + (i + 0.5) * step;
        if (last) windowAt(w, u, step * 0.66, z + 3, z + FLOOR - 3, { kind: 'grid', trim: pale, head: 'arch', cloth: 'none', lamps: 0.5 }, seed + i, z);
        else for (const s of [-1, 1]) windowAt(w, u + s * step * 0.2, step * 0.3, z + 7, z + 25, { kind: 'sash', trim: pale, head: 'keystone' }, seed + i + f * 9, z);
      }
      for (const k of [0, 2]) w.box(w.a, w.b, z - 1 - k * 1.6, z + 0.4 - k * 1.6, 0.03 + k * 0.004, pale);
    }
    for (let i = 0; i <= n; i++) pilaster(w, Math.min(w.b - 0.1, Math.max(w.a + 0.1, w.a + 0.1 + i * step)), 0.16, PLATE + 3, top - 3, 0.07, i % 2 === 0 ? pale : lit(c.color, 0.1));
  }
  cornice(g, r, top, pale, 1.3);
  const cap = mansard(g, r, top, 24, copper, 0.42);
  for (const w of wallsOf(g, r, c)) for (let i = 0, n = Math.max(2, Math.round(w.long / 1.3)); i < n; i++) dormer(w, w.a + ((i + 0.5) * w.long) / n, top + 3, -0.05, 0.4, { kind: 'cross', trim: pale }, copper, seed + i, 0.36, 15);
  solarPanels(g, cap.top.x0 + 0.35, cap.top.y0 + 0.4, cap.z, Math.max(2, Math.floor((cap.top.x1 - cap.top.x0 - 1.9) / 0.42)), 2);
  // The clock tower stands on the corner that faces the streets.
  const tower: Rect = { x0: r.x1 - 1.3, x1: r.x1 + 0.06, y0: r.y1 - 1.3, y1: r.y1 + 0.06 };
  const [cx, cy] = [(tower.x0 + tower.x1) / 2, (tower.y0 + tower.y1) / 2];
  const peak = top + 62;
  mass(g, tower, top - 4, peak, c, undefined, ['top']);
  band(g, tower, top + 25, top + 28, 0.06, pale);
  for (const w of wallsOf(g, tower, c)) {
    quoins(w, top + 1, peak - 4, pale, 6);
    windowAt(w, w.mid, 0.5, top + 5, top + 23, { kind: 'cross', trim: pale, head: 'none' }, seed + 40, top);
    const face = (k: number): (readonly [number, number])[] => Array.from({ length: 22 }, (_, i) => [w.mid + Math.cos((i / 22) * Math.PI * 2) * k, top + 44 + Math.sin((i / 22) * Math.PI * 2) * k * ROUND] as const);
    w.poly(face(0.46), 0xc9a35a, 0.03, FINISH.metal);
    w.poly(face(0.4), 0xfff2cf, 0.036, FINISH.glow);
    for (let i = 0; i < 12; i++) {
      const [a, long] = [(i / 12) * Math.PI * 2, i % 3 === 0 ? 0.09 : 0.05];
      const at = (k: number, s: number): readonly [number, number] => [w.mid + Math.cos(a) * k - Math.sin(a) * s, top + 44 + (Math.sin(a) * k + Math.cos(a) * s) * ROUND];
      w.poly([at(0.36 - long, -0.012), at(0.36, -0.012), at(0.36, 0.012), at(0.36 - long, 0.012)], iron, 0.042);
    }
    // Ten past ten, as clocks in shop windows have it.
    for (const [turn, long] of [[0.83, 0.22], [0.17, 0.3]] as const) {
      const a = turn * Math.PI;
      const at = (k: number, s: number): readonly [number, number] => [w.mid + Math.cos(a) * k - Math.sin(a) * s, top + 44 + (Math.sin(a) * k + Math.cos(a) * s) * ROUND];
      w.poly([at(-0.05, -0.018), at(long, -0.01), at(long, 0.01), at(-0.05, 0.018)], iron, 0.046);
    }
  }
  cornice(g, tower, peak, pale);
  const bell = grown(tower, -0.24);
  mass(g, bell, peak, peak + 4, coat(pale, 'ashlar'));
  for (const [x, y] of [[bell.x0, bell.y0], [bell.x1, bell.y0], [bell.x0, bell.y1], [bell.x1, bell.y1]] as const) mass(g, { x0: x - 0.07, x1: x + 0.07, y0: y - 0.07, y1: y + 0.07 }, peak + 4, peak + 22, coat(pale, 'ashlar'));
  round(g, cx, cy, peak + 8, 9, 0.22, 0.12, 0xc9a35a);
  hipRoof(g, bell, peak + 22, 34, copper, 0.16, pale);
  round(g, cx, cy, peak + 54, 14, 0.025, 0.01, 0xc9a35a);
}

// The spire's tallest cousin: a round tower of glass with a fin of light, its floors ringed in white.
function drumTower(job: OfficeJob): void {
  const { g, r, seed, high } = job;
  const c = coat(0xdfe3e2, 'concrete');
  const white = 0xf6f5ef;
  const steel = 0x6f8792;
  streetBase(job, c, 0x37424a, 0xc9a35a);
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const wide = Math.min(r.x1 - r.x0, r.y1 - r.y0) / 2 - 0.12;
  parapet(g, r, PLATE, 5, c, white, 0xb7bab6);
  for (const [i, [x, y]] of ([[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]] as const).entries()) for (let k = 0; k < 4; k++) tuft(g, [x + (x < cx ? 1 : -1) * (0.28 + (k % 2) * 0.26), y + (y < cy ? 1 : -1) * (0.28 + (k > 1 ? 0.22 : 0)), PLATE + 9 + ((i + k) % 3) * 2], 0.17, mix(0x4f7d4f, 0x8aad62, dice(seed, i, k)));
  // A drum of floors `n` high, glass between white rings; returns how high it ends.
  const drum = (z: number, n: number, radius: number): number => {
    const rise = 24;
    const panes = Math.round(radius * 11);
    for (let f = 0; f < n; f++) {
      const low = z + f * rise;
      round(g, cx, cy, low, 6, radius, radius, white);
      round(g, cx, cy, low + 6, rise - 6, radius - 0.09, radius - 0.09, steel);
      for (let i = 0; i < panes; i++) {
        const [a, b] = [(i / panes) * Math.PI * 2, ((i + 0.86) / panes) * Math.PI * 2];
        const mid = (a + b) / 2;
        if (!inRound(g) && Math.cos(mid) + Math.sin(mid) < 0.1) continue;
        const at = (t: number, h: number): readonly [number, number, number] => [cx + Math.cos(t) * (radius - 0.078), cy + Math.sin(t) * (radius - 0.078), h];
        const on = dice(seed, f, i) < 0.2;
        sheet(g, on ? LAMP : mix(0x8fbccb, 0xc6dde2, dice(seed, f, i, 4)), [at(a, low + 6.5), at(b, low + 6.5), at(b, low + rise - 0.5), at(a, low + rise - 0.5)], on ? FINISH.glow : FINISH.glass);
      }
    }
    round(g, cx, cy, z + n * rise, 5, radius + 0.05, radius + 0.05, white);
    return z + n * rise + 5;
  };
  const total = Math.max(5, Math.round((high - PLATE - 10) / 24));
  const first = drum(PLATE + 1, Math.ceil(total * 0.62), wide);
  // The ledge where the tower narrows is planted all the way round.
  for (let i = 0; i < 30; i++) tuft(g, [cx + Math.cos((i / 30) * Math.PI * 2) * (wide - 0.2), cy + Math.sin((i / 30) * Math.PI * 2) * (wide - 0.2), first + 4 + (i % 3) * 2], 0.14, mix(0x4f7d4f, 0x8aad62, dice(seed, i)));
  const second = drum(first, total - Math.ceil(total * 0.62), wide - 0.46);
  round(g, cx, cy, second, 3, wide - 0.7, wide - 0.7, 0x8f979a);
  round(g, cx, cy, second + 3, 14, 0.7, 0.7, steel);
  // The fin rises out of the roof like a sail.
  mass(g, { x0: cx - 0.07, x1: cx + 0.07, y0: cy - 0.9, y1: cy + 0.9 }, second + 3, second + 46, coat(white, 'concrete'));
  mass(g, { x0: cx + 0.07, x1: cx + 0.1, y0: cy - 0.7, y1: cy + 0.7 }, second + 24, second + 40, { color: 0xffd98a, made: 'glow' });
  aerial(g, cx, cy - 0.6, second + 46, 34);
}

/** A brick loft with windows wider than its piers, tanks and bold lettering bands of stone. */
const loft: Style = (job) => {
  if (job.nth % 2 === 1) {
    ironFront(job);
    return;
  }
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xa2604a, 0x8a6a58, 0xb98a5e], nth), 'brick');
  const stone = 0xe2d3b6;
  const frame = of([0x2f4a4a, 0x3a3f4c, 0x5a3a34], nth);
  const floors = floorsTo(PLATE, high);
  const top = PLATE + floors.length * FLOOR + 6;
  mass(g, r, 0, top, c, undefined, ['top']);
  band(g, r, 0, 7, 0.03, shade(stone, 0.1), 'ashlar');
  streetGlass(job, r, c, frame);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(2, Math.round(w.long / 1.2));
    const step = w.long / n;
    for (const z of floors) {
      for (let i = 0; i < n; i++) {
        const u = w.a + (i + 0.5) * step;
        ribbon(w, u - step / 2 + 0.16, u + step / 2 - 0.16, z + 6, z + 26, { frame, every: 0.28, seed: seed + i, floor: z });
        w.quad(u - step / 2 + 0.16, u + step / 2 - 0.16, z + 15.4, z + 16.6, frame, 0.017);
        w.box(u - step / 2 + 0.12, u + step / 2 - 0.12, z + 3, z + 4.8, 0.06, stone);
      }
    }
    for (let i = 0; i <= n; i++) {
      const u = Math.max(w.a + 0.09, Math.min(w.b - 0.09, w.a + i * step));
      w.box(u - 0.09, u + 0.09, PLATE, top - 8, 0.075, c);
      if (i > 0 && i < n && w.round) w.box(u - 0.05, u + 0.05, top - 14, top - 10, 0.11, stone);
    }
    downpipe(w, w.b - 0.22, top - 8, 0x3f444c, isFront(w) ? PLATE : 0);
  }
  for (const [z0, z1] of [[STREET - 1, STREET + 1.6], [PLATE - 2.6, PLATE]] as const) band(g, r, z0, z1, 0.045, stone);
  job.door();
  for (const w of wallsOf(g, r, c)) brackets(w, top - 8, top - 3, 0.1, 0.22, c.color);
  band(g, r, top - 3, top + 1, 0.13, stone);
  parapet(g, r, top + 1, 8, c, stone, 0x857c76);
  waterTank(g, r.x0 + 0.9, r.y0 + 0.9, top + 1);
  if (r.x1 - r.x0 > 3.4) waterTank(g, r.x1 - 0.9, r.y0 + 0.8, top + 1, 0x7f6f62);
  plant(g, r, top + 1, seed, c, ['air', 'light', 'garden']);
};

/** Pale ribs running up past stepped shoulders to a lit crown. */
const spire: Style = (job) => {
  const other = job.nth % 3;
  if (other > 0) {
    if (other === 1) clockOffice(job);
    else drumTower(job);
    return;
  }
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xe9dcc4, 0xcfae8e, 0xc9ccc8, 0xb7c4c2], nth), 'ashlar');
  const metal = of([0xc9a35a, 0x6fa08c, 0xb88a5a, 0x8fa8b0], nth);
  const tall = high - PLATE;
  const small = Math.min(r.x1 - r.x0, r.y1 - r.y0) < 3.4;
  const steps: readonly (readonly [Rect, number, number])[] = [
    [r, 0, PLATE + tall * 0.52],
    [grown(r, small ? -0.25 : -0.5), PLATE + tall * 0.52, PLATE + tall * 0.82],
    [grown(r, small ? -0.55 : -1.05), PLATE + tall * 0.82, high + 12],
  ];
  streetBase(job, c, 0x3a3f46, metal);
  for (const [i, [part, z0, z1]] of steps.entries()) {
    mass(g, part, i === 0 ? PLATE : z0, z1, c, lit(c.color, 0.14));
    for (const w of wallsOf(g, part, c)) {
      const n = Math.max(2, Math.round(w.long / 0.62));
      const step = w.long / n;
      const from = i === 0 ? PLATE : z0;
      const floors = floorsTo(from + 4, z1 - 5, 25);
      for (let k = 0; k < n; k++) {
        const u = w.a + (k + 0.5) * step;
        // Glass and dark spandrels in one slot between the ribs.
        w.quad(u - 0.15, u + 0.15, from + 5, z1 - 6, shade(c.color, 0.5), 0.004);
        for (const z of floors) ribbon(w, u - 0.15, u + 0.15, z + 5, Math.min(z + 21, z1 - 7), { frame: metal, every: 0.3, seed: seed + k, floor: z });
      }
      for (let k = 0; k <= n; k++) {
        const u = Math.max(w.a + 0.06, Math.min(w.b - 0.06, w.a + k * step));
        w.box(u - 0.055, u + 0.055, from, z1 + (k % 2 === 0 ? 6 : 2), 0.07, lit(c.color, 0.06));
      }
      w.box(w.a, w.b, z1 - 5, z1 - 2, 0.05, metal);
    }
    const ledge = grown(part, -0.1);
    if (i < 2 && !small) for (const [x, y] of [[ledge.x0 + 0.14, ledge.y1 - 0.14], [ledge.x1 - 0.14, ledge.y1 - 0.14], [ledge.x1 - 0.14, ledge.y0 + 0.14], [ledge.x0 + 0.14, ledge.y0 + 0.14]] as const) tuft(g, [x, y, z1 + 4], 0.13, 0x5f8a58);
  }
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const crown = grown(steps[2]?.[0] ?? r, -0.2);
  mass(g, crown, high + 12, high + 26, { color: 0xffdf9a, made: 'glow' }, metal);
  for (const w of wallsOf(g, crown, c)) for (let k = 0, n = 5; k <= n; k++) w.box(w.a + (k * w.long) / n - 0.025, w.a + (k * w.long) / n + 0.025, high + 12, high + 27, 0.03, lit(c.color, 0.06));
  hipRoof(g, crown, high + 27, 22, { color: metal, made: 'seams' }, 0.1, lit(c.color, 0.1));
  mass(g, { x0: cx - 0.025, x1: cx + 0.025, y0: cy - 0.025, y1: cy + 0.025 }, high + 46, high + 86, { color: 0xc9ced2, made: 'metal' });
  tuft(g, [cx, cy, high + 88], 0.05, 0xff7a5a, FINISH.glow);
};

/** A street floor and the plain band over it, for the buildings that stand on one. */
export function streetBase(job: OfficeJob, c: Coat, frame: number, trim: number, r: Rect = job.r): void {
  mass(job.g, r, 0, PLATE, c, lit(c.color, 0.2));
  band(job.g, r, 0, 6, 0.025, shade(c.color, 0.35));
  streetGlass(job, r, c, frame);
  band(job.g, r, STREET - 2, STREET, 0.05, trim);
  band(job.g, r, PLATE - 2, PLATE, 0.05, trim);
  job.door();
}

/** Arcades one over the other, a tiled roof with deep eaves and a loggia under it. */
const palazzo: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xd99a6a, 0xe3bf86, 0xc98676], nth), 'stucco');
  const stone = 0xf3e7cf;
  const floors = floorsTo(PLATE, high - 8);
  const top = PLATE + floors.length * FLOOR;
  mass(g, r, 0, STREET + 2, coat(shade(stone, 0.08), 'ashlar'), undefined, ['top']);
  mass(g, r, STREET + 2, top, c, undefined, ['top']);
  for (const w of wallsOf(g, r, c)) {
    const n = Math.max(3, Math.round(w.long / 1));
    const step = w.long / n;
    for (let i = 0; i < n; i++) {
      const u = w.a + (i + 0.5) * step;
      if (!isFront(w) || job.doorAt === null || Math.abs(u - job.doorAt) > 0.9) windowAt(w, u, 0.54, 4, 42, { kind: 'cross', trim: shade(stone, 0.1), head: 'arch', cloth: 'none', lamps: 0.7 }, seed, 0);
      floors.forEach((z, f) => {
        const last = f === floors.length - 1;
        if (last) {
          for (const s of [-1, 1]) windowAt(w, u + s * step * 0.23, step * 0.36, z + 7, z + 26, { kind: 'plain', trim: stone, head: 'arch', cloth: 'none' }, seed + s, z);
          return;
        }
        windowAt(w, u, 0.36, z + 6, z + 26, { kind: 'cross', trim: stone, head: f % 2 === 0 ? 'gable' : 'arch', shutters: of([0x4f6f5f, 0x8a5a44, 0x4f6a7a], nth) }, seed, z);
        if (f === 0 && i % 2 === 0) balcony(w, u - 0.34, u + 0.34, z + 4, 0.22, { rail: 'stone', color: stone, floor: stone, seed, door: false });
      });
    }
    quoins(w, PLATE, top - 4, stone, 7);
  }
  band(g, r, STREET, STREET + 2.4, 0.06, stone);
  for (const z of [PLATE, ...floors.slice(1)]) band(g, r, z - 1.6, z + 0.6, 0.045, stone);
  job.door();
  for (const w of wallsOf(g, r, c)) brackets(w, top - 5, top - 1, 0.26, 0.28, 0x7a5640);
  hipRoof(g, r, top, 26, coat(of([0xbb6244, 0xc9774e, 0xa8553f], nth), 'tiles'), 0.34, 0x8a6248);
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const tower: Rect = { x0: cx - 0.5, x1: cx + 0.5, y0: cy - 0.5, y1: cy + 0.5 };
  mass(g, tower, top + 14, top + 48, c, undefined, ['top']);
  for (const w of wallsOf(g, tower, c)) for (const s of [-1, 1]) windowAt(w, w.mid + s * 0.22, 0.26, top + 28, top + 44, { kind: 'plain', trim: stone, head: 'arch', cloth: 'none', lamps: 1 }, seed, top + 26);
  hipRoof(g, tower, top + 48, 14, coat(0xbb6244, 'tiles'), 0.14, stone);
};

/** Government stone: a deep row of columns over the street floor and a flag on the roof. */
const ministry: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xd9d2c4, 0xd6bfa4], nth), 'ashlar');
  const trim = 0xf6f1e6;
  const floors = floorsTo(PLATE, high - 20);
  const top = PLATE + floors.length * FLOOR + 4;
  mass(g, r, 0, PLATE, c, lit(c.color, 0.2));
  streetGlass(job, r, c, 0x4a5058, { every: 1, wide: 0.46, sill: 12 });
  if (!inRound(g)) for (let z = 8; z < STREET; z += 7.6) band(g, r, z, z + 0.8, 0.002, shade(c.color, 0.28));
  band(g, r, STREET, STREET + 2.4, 0.05, trim);
  band(g, r, PLATE - 3, PLATE, 0.09, trim);
  job.door();
  const core = grown(r, -0.4);
  mass(g, core, PLATE, top, coat(shade(c.color, 0.06), 'ashlar'), undefined, ['top']);
  for (const w of wallsOf(g, core, c)) {
    const n = Math.max(3, Math.round(w.long / 0.8));
    for (let i = 0; i < n; i++) for (const z of floors) windowAt(w, w.a + ((i + 0.5) * w.long) / n, 0.34, z + 6, z + 26, { kind: 'grid', trim, cloth: 'none', lamps: 0.5 }, seed, z);
  }
  const posts = grown(r, -0.17);
  for (const w of wallsOf(g, posts, c)) {
    const n = Math.max(4, Math.round(w.long / 0.72));
    for (let i = 0; i <= n; i++) {
      if (!isFront(w) && (i === 0 || i === n)) continue;
      const [x, y] = w.spot(w.a + (i * w.long) / n, 0);
      round(g, x, y, PLATE + 2, top - PLATE - 6, 0.095, 0.08, trim);
      mass(g, { x0: x - 0.13, x1: x + 0.13, y0: y - 0.13, y1: y + 0.13 }, PLATE, PLATE + 2.6, coat(trim, 'paint'));
      mass(g, { x0: x - 0.12, x1: x + 0.12, y0: y - 0.12, y1: y + 0.12 }, top - 4, top, coat(trim, 'paint'));
    }
  }
  mass(g, r, top, top + 12, coat(trim, 'ashlar'), 0xbdb6a8);
  cornice(g, r, top + 14, trim, 1.4);
  const attic = grown(r, -0.5);
  mass(g, attic, top + 14, top + 34, c, 0xa8a296);
  for (const w of wallsOf(g, attic, c)) {
    for (let i = 0, n = Math.max(3, Math.round(w.long / 0.7)); i < n; i++) w.quad(w.a + ((i + 0.2) * w.long) / n, w.a + ((i + 0.8) * w.long) / n, top + 18, top + 29, shade(c.color, 0.18), 0.006, { made: 'ashlar' });
  }
  band(g, attic, top + 32, top + 35, 0.06, trim);
  flag(g, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, top + 35, 0x6a4a9a);
  plant(g, attic, top + 35, seed, c, ['hut', 'air']);
};

function flag(g: G, x: number, y: number, z: number, color: number): void {
  mass(g, { x0: x - 0.02, x1: x + 0.02, y0: y - 0.02, y1: y + 0.02 }, z, z + 62, coat(0xe8e4da, 'paint'));
  for (let i = 0; i < 5; i++) {
    const [a, b] = [i * 0.16, (i + 1) * 0.16];
    const wave = (k: number): number => Math.sin(k * 8) * 0.04;
    sheet(g, i % 2 === 0 ? color : shade(color, 0.14), [[x + a, y + wave(a), z + 38], [x + b, y + wave(b), z + 38], [x + b, y + wave(b), z + 59], [x + a, y + wave(a), z + 59]]);
    sheet(g, 0xe8b84a, [[x + a, y + wave(a) + 0.004, z + 46], [x + b, y + wave(b) + 0.004, z + 46], [x + b, y + wave(b) + 0.004, z + 51], [x + a, y + wave(a) + 0.004, z + 51]]);
  }
}

// White concrete in long level bands with a brick stair tower standing up through them, and a garden on the roof.
function bandedConcrete(job: OfficeJob): void {
  const { g, r, seed, high } = job;
  const c = coat(0xe4ded2, 'concrete');
  const dark = 0x2f4a52;
  const top = PLATE + floorsTo(PLATE, high).length * FLOOR + 2;
  streetBase(job, coat(0x9a5f4a, 'brick'), dark, c.color);
  const body = grown(r, -0.16);
  mass(g, body, PLATE, top, coat(0xb9b2a6, 'concrete'), undefined, ['top']);
  for (const w of wallsOf(g, body, c)) {
    for (const z of floorsTo(PLATE, top)) ribbon(w, w.a + 0.1, w.b - 0.1, z + 8, z + 25, { frame: dark, every: 0.62, seed, floor: z });
  }
  for (const z of floorsTo(PLATE, top)) band(g, body, z - 1, z + 5, 0.16, c.color, 'concrete');
  for (const w of wallsOf(g, body, c)) {
    for (const [f, z] of floorsTo(PLATE, top).entries()) {
      const at = w.a + 0.5 + dice(seed, f, w.side.length) * (w.long - 1.6);
      w.box(at, at + 0.7, z + 5, z + 9, 0.15, 0x9a6a48, { from: 0.05 });
      for (let i = 0; i < 6; i++) w.tuft(at + 0.06 + i * 0.116, z + 11, 0.1, 0.07, mix(0x4f7d4f, 0x8aad62, dice(seed, f, i)));
    }
  }
  parapet(g, r, top, 6, c, lit(c.color, 0.2), 0x9aa08a);
  mass(g, { x0: r.x0 + 0.3, x1: r.x0 + 1.4, y0: r.y0 + 0.3, y1: r.y0 + 1.9 }, top, top + 34, coat(0x9a5f4a, 'brick'), 0x8a857c);
  pergola(g, { x0: r.x1 - 2.2, x1: r.x1 - 0.6, y0: r.y0 + 0.6, y1: r.y0 + 1.9 }, top, 0x8f6448);
  planter(g, { x0: r.x0 + 0.4, x1: r.x0 + 0.75, y0: r.y0 + 2.3, y1: r.y1 - 0.4 }, top, seed);
  skylight(g, { x0: r.x0 + 1.3, x1: r.x0 + 2.4, y0: r.y1 - 1.5, y1: r.y1 - 0.8 }, top);
  planter(g, { x0: r.x1 - 2, x1: r.x1 - 0.4, y0: r.y1 - 0.7, y1: r.y1 - 0.35 }, top, seed + 1);
}

/** Raw concrete in deep frames, its upper floors pushed out over the lower; every second one is white and banded. */
const concrete: Style = (job) => {
  if (job.nth % 2 === 1) {
    bandedConcrete(job);
    return;
  }
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xb3aea6, 0xc4a78e, 0x9fa9a6], nth), 'concrete');
  const dark = 0x3b4148;
  streetBase(job, c, dark, shade(c.color, 0.1));
  const tail = grown(r, -0.14);
  const split = PLATE + Math.floor((high - PLATE) * 0.45 / FLOOR) * FLOOR;
  const top = split + floorsTo(split, high).length * FLOOR + 4;
  mass(g, tail, PLATE, split, coat(shade(c.color, 0.08), 'concrete'), undefined, ['top']);
  mass(g, r, split, top, c, 0x9a958d);
  for (const [part, z0, z1, deep] of [[tail, PLATE, split, 0.06], [r, split, top - 4, 0.12]] as const) {
    for (const w of wallsOf(g, part, c)) {
      const n = Math.max(3, Math.round(w.long / 0.74));
      const step = w.long / n;
      for (const z of floorsTo(z0, z1)) {
        for (let i = 0; i < n; i++) {
          const u = w.a + (i + 0.5) * step;
          ribbon(w, u - step / 2 + 0.07, u + step / 2 - 0.07, z + 6, z + 27, { frame: dark, every: 0.36, seed: seed + i, floor: z });
          // One bay in a few has its own concrete sunshade or an orange blind.
          if (dice(seed, i, z) < 0.2) w.box(u - step / 2 + 0.07, u + step / 2 - 0.07, z + 19, z + 27, deep, of([0xd9824a, 0xe0b04a, 0x6f8f8a], i), { from: deep - 0.03 });
        }
        w.box(w.a, w.b, z + 1, z + 5, deep, c, { hidden: ['ends'] });
      }
      for (let i = 0; i <= n; i++) {
        const u = Math.max(w.a + 0.05, Math.min(w.b - 0.05, w.a + i * step));
        w.box(u - 0.05, u + 0.05, z0, z1 + 1, deep, c);
      }
    }
  }
  band(g, r, split - 4, split + 1, 0.14, c.color, 'concrete');
  parapet(g, r, top, 7, c, lit(c.color, 0.16), 0x8f8a84);
  mass(g, { x0: r.x0 + 0.5, x1: r.x0 + 1.5, y0: r.y0 + 0.5, y1: r.y0 + 1.5 }, top, top + 38, c, 0x9a958d);
  plant(g, r, top, seed, c, ['air', 'sun', 'garden']);
};

/** A wall of glass hung on fine steel, floors showing as thin lines, with a slanted or stepped top. */
const glass: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const tint = of([0x7fb4c2, 0x86b8a8, 0x8fa4c8], nth);
  const c = coat(tint, 'curtain');
  const steel = of([0xe2e8ea, 0x4a545e, 0xd9d2c2], nth);
  const base = coat(0xd9d6ce, 'ashlar');
  streetBase(job, base, 0x3c4650, steel);
  const top = high - 20;
  mass(g, r, PLATE, top, c, undefined, ['top']);
  const skin = (part: Rect, z0: number, z1: number): void => {
    for (const w of wallsOf(g, part, c)) {
      const floors = floorsTo(z0, z1, 29);
      for (const z of floors) {
        // Every few floors a band of rooms can be looked into.
        if (w.round) {
          if (dice(seed, z, 2) < 0.6) ribbon(w, w.a + 0.06, w.b - 0.06, z + 4, z + 25, { frame: steel, every: 0.45, seed: seed + z, floor: z });
          w.box(w.a, w.b, z - 1, z + 1.4, 0.045, steel, { hidden: ['ends'] });
        } else ribbon(w, w.a + 0.05, w.b - 0.05, z + 4, z + 25, { frame: steel, every: 0.62, seed: seed + z, floor: z, glass: tint });
      }
      const n = Math.max(3, Math.round(w.long / (w.round ? 0.45 : 0.9)));
      for (let i = 0; i <= n; i++) w.box(Math.max(w.a, w.a + (i * w.long) / n - 0.013), Math.min(w.b, w.a + (i * w.long) / n + 0.013), z0, z1, 0.06, steel, { hidden: ['top', 'under'] });
    }
  };
  skin(r, PLATE, top);
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  if (nth % 2 === 0) {
    // The top is cut on a slant, glass on the slope.
    const up = top + 46;
    const e = grown(r, 0);
    for (const side of ['north', 'west'] as const) if (inRound(g)) new Wall(g, e, side, c).poly(side === 'north' ? [[e.x0, top], [e.x1, top], [e.x1, up], [e.x0, up]] : [[e.y0, top], [e.y1, top], [e.y0, up]], tint, 0, { made: 'curtain' });
    new Wall(g, e, 'east', c).poly([[e.y0, top], [e.y1, top], [e.y0, up]], tint, 0, { made: 'curtain' });
    sheet(g, lit(tint, 0.16), [[e.x0, e.y1, top], [e.x1, e.y1, top], [e.x1, e.y0, up], [e.x0, e.y0, up]], { made: 'curtain' });
    for (let i = 0; i <= 5; i++) {
      const x = e.x0 + (i * w) / 5;
      sheet(g, steel, [[x - 0.016, e.y1, top + 0.6], [x + 0.016, e.y1, top + 0.6], [x + 0.016, e.y0, up + 0.6], [x - 0.016, e.y0, up + 0.6]]);
    }
    for (let i = 0; i < 4; i++) sheet(g, steel, [[e.x0, e.y1 - (i * d) / 4, top + (i * 46) / 4 + 0.4], [e.x1, e.y1 - (i * d) / 4, top + (i * 46) / 4 + 0.4], [e.x1, e.y1 - (i * d) / 4 - 0.03, top + (i * 46) / 4 + 0.8], [e.x0, e.y1 - (i * d) / 4 - 0.03, top + (i * 46) / 4 + 0.8]]);
    mass(g, { x0: e.x0, x1: e.x1, y0: e.y0 - 0.03, y1: e.y0 + 0.03 }, up - 1, up + 1.6, coat(steel, 'metal'));
    return;
  }
  const cap: Rect = { x0: r.x0 + w * 0.22, x1: r.x1 - w * 0.1, y0: r.y0 + d * 0.1, y1: r.y1 - d * 0.28 };
  parapet(g, r, top, 5, coat(steel, 'metal'), steel, 0x8f9a94);
  mass(g, cap, top, high + 26, c, undefined, ['top']);
  skin(cap, top + 2, high + 24);
  parapet(g, cap, high + 26, 5, coat(steel, 'metal'), steel, 0x8f9a94);
  planter(g, { x0: r.x0 + 0.2, x1: r.x1 - 0.2, y0: r.y1 - 0.42, y1: r.y1 - 0.16 }, top, seed);
  plant(g, cap, high + 26, seed, coat(steel, 'metal'), ['air', 'mast']);
};

/** Flats: a balcony to every home, each kept its own way, with trees on some. */
const flats: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0xe9e2d4, 0xd8b59a, 0xc7d2cc], nth), 'stucco');
  const wood = of([0xb07a50, 0x4f6a70, 0x9a6a5a], nth);
  streetBase(job, coat(0xbdb2a2, 'ashlar'), 0x3c4650, wood);
  const body = grown(r, -0.16);
  const floors = floorsTo(PLATE, high, 32);
  const top = PLATE + floors.length * 32;
  mass(g, body, PLATE, top, c, undefined, ['top']);
  for (const w of wallsOf(g, body, c)) {
    const n = Math.max(2, Math.round(w.long / 1.5));
    const step = w.long / n;
    floors.forEach((z, f) => {
      for (let i = 0; i < n; i++) {
        const u = w.a + (i + 0.5) * step;
        const out = (i + f + seed) % 2 === 0;
        if (out) {
          balcony(w, u - step * 0.42, u + step * 0.42, z + 1, 0.4, { rail: of(['glass', 'solid', 'iron'] as const, nth), color: of([0xd8e4e4, wood, 0x3f464e], nth), floor: 0xe6e1d6, seed: seed + f * 7 + i, high: 26 });
          if (dice(seed, f, i) < 0.5) {
            const x = u - step * 0.28;
            w.tuft(x, z + 13, 0.22, 0.12, 0x5d8a52);
            w.tuft(x + 0.08, z + 19, 0.2, 0.1, 0x79a35c);
          }
        } else {
          windowAt(w, u - step * 0.2, 0.34, z + 9, z + 26, { kind: 'casement', trim: 0xf8f4ea, lamps: 0.45 }, seed + f, z);
          windowAt(w, u + step * 0.2, 0.34, z + 9, z + 26, { kind: 'casement', trim: 0xf8f4ea, lamps: 0.45 }, seed + f + 1, z);
        }
      }
      w.quad(w.a, w.b, z - 1.2, z + 0.6, shade(c.color, 0.16), 0.004);
    });
    w.box(w.a, w.a + 0.14, PLATE, top, 0.03, coat(wood, 'planks'));
    w.box(w.b - 0.14, w.b, PLATE, top, 0.03, coat(wood, 'planks'));
  }
  parapet(g, body, top, 6, c, 0xf8f4ea, 0xb9ac98);
  plant(g, body, top, seed, c, ['hut', 'sun', 'garden']);
  for (const [x, y] of [[body.x0 + 0.4, body.y1 - 0.9], [body.x1 - 0.5, body.y0 + 1.3]] as const) {
    tuft(g, [x, y, top + 12], 0.2, 0x4f7d4f);
    tuft(g, [x + 0.08, y, top + 18], 0.15, 0x79a35c);
  }
};

/** White steel crossing over dark glass from corner to corner. */
const lattice: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const c = coat(of([0x46606e, 0x5a5a78], nth), 'curtain');
  const steel = of([0xf2efe6, 0xe0a04a], nth);
  streetBase(job, coat(0xc9c4ba, 'ashlar'), 0x343c44, steel);
  const core = grown(r, -0.1);
  const top = high;
  mass(g, core, PLATE, top, c, undefined, ['top']);
  const bays = Math.max(2, Math.round((top - PLATE) / 62));
  const rise = (top - PLATE) / bays;
  for (const w of wallsOf(g, core, c)) {
    for (const z of floorsTo(PLATE, top)) ribbon(w, w.a + 0.04, w.b - 0.04, z + 4, z + 25, { frame: shade(c.color, 0.3), every: w.round ? 0.5 : 0.8, seed: seed + z, floor: z, glass: mix(c.color, GLASS, 0.5) });
    const n = 2;
    const step = w.long / n;
    const thick = 0.075;
    for (let k = 0; k < bays; k++) {
      const [z0, z1] = [PLATE + k * rise, PLATE + (k + 1) * rise];
      for (let i = 0; i < n; i++) {
        const up = (i + k) % 2 === 0;
        const [u0, u1] = up ? [w.a + i * step, w.a + (i + 1) * step] : [w.a + (i + 1) * step, w.a + i * step];
        w.poly([[u0 - thick, z0], [u0 + thick, z0], [u1 + thick, z1], [u1 - thick, z1]], steel, 0.1);
        if (w.round) for (const s of [-1, 1]) sheet(g, shade(steel, 0.24), [w.spot(u0 + s * thick, z0, 0.02), w.spot(u1 + s * thick, z1, 0.02), w.spot(u1 + s * thick, z1, 0.1), w.spot(u0 + s * thick, z0, 0.1)]);
      }
      w.box(w.a - 0.1, w.b + 0.1, z0, z0 + 3, 0.1, steel, { hidden: ['ends'] });
    }
    for (const u of [w.a - 0.1, w.b - 0.02]) w.box(u, u + 0.12, PLATE, top + 3, 0.1, steel, { hidden: ['top', 'under'] });
  }
  mass(g, grown(core, 0.1), top, top + 5, coat(steel, 'paint'), 0x8b9298);
  const pad: Rect = { x0: core.x0 + 0.4, x1: core.x1 - 0.4, y0: core.y0 + 0.4, y1: core.y1 - 0.4 };
  const [cx, cy] = [(pad.x0 + pad.x1) / 2, (pad.y0 + pad.y1) / 2];
  // A landing pad, its ring of lamps lit at night.
  round(g, cx, cy, top + 5, 7, 1.15, 1.25, 0x6a7078);
  for (const [k, color] of [[1.1, 0xf2efe6], [1, 0x565c64]] as const) sheet(g, color, Array.from({ length: 20 }, (_, i) => [cx + Math.cos((i / 20) * Math.PI * 2) * k, cy + Math.sin((i / 20) * Math.PI * 2) * k, top + 12.4 + (1.1 - k) * 2] as const));
  for (const [x0, x1, y0, y1] of [[-0.42, -0.26, -0.5, 0.5], [0.26, 0.42, -0.5, 0.5], [-0.26, 0.26, -0.08, 0.08]] as const) sheet(g, 0xf2efe6, [[cx + x0, cy + y0, top + 13], [cx + x1, cy + y0, top + 13], [cx + x1, cy + y1, top + 13], [cx + x0, cy + y1, top + 13]]);
  for (let i = 0; i < 8; i++) tuft(g, [cx + Math.cos((i / 8) * Math.PI * 2) * 1.2, cy + Math.sin((i / 8) * Math.PI * 2) * 1.2, top + 14], 0.035, 0xffd98a, FINISH.glow);
};

/** Blocks stacked out of line, with a garden wherever one leaves a ledge. */
const stacked: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const coats = [coat(0xf1ede4, 'stucco'), coat(of([0xc07a54, 0x5f8a88], nth), 'planks'), coat(of([0xb9b4ac, 0xc8ad92, 0x9aa8a8], nth), 'concrete')] as const;
  const frame = 0x39424a;
  streetBase(job, coats[2], frame, 0xf1ede4);
  const blocks = Math.max(3, Math.min(5, Math.round((high - PLATE) / 58)));
  const rise = (high - PLATE) / blocks;
  for (let k = 0; k < blocks; k++) {
    const c = of(coats, k + seed);
    const [left, up] = [dice(seed, k, 1), dice(seed, k, 2)];
    const cut = k === 0 ? 0 : 0.62;
    const part: Rect = { x0: r.x0 + (left < 0.5 ? cut : 0), x1: r.x1 - (left < 0.5 ? 0 : cut), y0: r.y0 + (up < 0.5 ? cut : 0), y1: r.y1 - (up < 0.5 ? 0 : cut) };
    const [z0, z1] = [PLATE + k * rise, PLATE + (k + 1) * rise];
    mass(g, part, z0 + 2, z1, c, 0xc3bcae);
    for (const w of wallsOf(g, part, c)) {
      const floors = Math.max(1, Math.round((rise - 6) / 29));
      for (let f = 0; f < floors; f++) {
        const z = z0 + 4 + (f * (rise - 6)) / floors;
        if (k % 2 === 0) ribbon(w, w.a + 0.16, w.b - 0.16, z + 5, z + 24, { frame, every: 0.5, seed: seed + f + k, floor: z });
        else for (let i = 0, n = Math.max(3, Math.round(w.long / 0.7)); i < n; i++) windowAt(w, w.a + ((i + 0.5 + (f % 2) * 0.16 - 0.08) * w.long) / n, 0.36, z + 5, z + 24, { kind: 'plain', trim: 0xf7f3ea, cloth: i % 2 === 0 ? 'blind' : 'none' }, seed + k, z);
      }
      w.box(w.a, w.b, z0 + 2, z0 + 4, 0.03, shade(c.color, 0.2));
      w.box(w.a, w.b, z1 - 2, z1, 0.03, lit(c.color, 0.1));
    }
    // Rails and shrubs along the ledge this block leaves for whatever stands on it.
    if (k === blocks - 1) continue;
    const n = inRound(g) ? 12 : 5;
    for (const w of wallsOf(g, grown(part, -0.2), c)) for (let i = 0; i < n; i++) {
      const [x, y] = w.spot(w.a + ((i + 0.5) * w.long) / n, 0);
      const next = dice(seed, k + 1, 1) < 0.5;
      const north = dice(seed, k + 1, 2) < 0.5;
      const open = (next ? x < r.x0 + 0.6 : x > r.x1 - 0.6) || (north ? y < r.y0 + 0.6 : y > r.y1 - 0.6);
      if (open) tuft(g, [x, y, z1 + 4 + dice(seed, i, k) * 4], 0.11 + dice(seed, i) * 0.05, mix(0x4f7d4f, 0x8aad62, dice(seed, i, 4)));
    }
  }
  const last = r;
  plant(g, grown(last, -0.65), high, seed, coats[0], ['air', 'mast', 'light']);
};

/** Warm clay fins from the street to the sky, closer together on the sunny side. */
const fins: Style = (job) => {
  const { g, r, seed, nth, high } = job;
  const clay = of([0xc9805a, 0xd9c8a6, 0x7f9a94], nth);
  const c = coat(0x55666e, 'curtain');
  streetBase(job, coat(shade(clay, 0.1), 'ashlar'), 0x343c44, clay);
  const top = high;
  const core = grown(r, -0.14);
  mass(g, core, PLATE, top, c, undefined, ['top']);
  for (const w of wallsOf(g, core, c)) {
    for (const z of floorsTo(PLATE, top)) {
      ribbon(w, w.a + 0.02, w.b - 0.02, z + 4, z + 26, { frame: 0x39444c, every: w.round ? 0.44 : 0.9, seed: seed + z, floor: z });
      w.box(w.a, w.b, z - 1, z + 1.6, 0.1, lit(clay, 0.16), { hidden: ['ends'] });
    }
    const n = Math.round(w.long / (w.round ? 0.22 : 0.42));
    const end = top + 26;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      // The tops of the fins rise and fall along the roof.
      const z1 = end - 16 * Math.sin((k + (isFront(w) ? 0 : 1)) * Math.PI);
      w.box(w.a + k * w.long - 0.024, w.a + k * w.long + 0.024, PLATE, z1, 0.14, coat(clay, 'paint'), { hidden: ['under'] });
    }
  }
  mass(g, core, top, top + 1, coat(0x8b8780, 'paint'));
  plant(g, core, top + 1, seed, c, ['air', 'tank', 'sun']);
};

/** The ways offices and towers are built, by name. */
export const OFFICE_STYLES = { bank, loft, spire, palazzo, ministry, concrete, glass, flats, lattice, stacked, fins } as const;

export type OfficeStyle = keyof typeof OFFICE_STYLES;
