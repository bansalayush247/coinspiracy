// The landmarks of Port Concord, built as closely as the homes and offices round them: the Mint's windowless hall, City Hall's portico and its clock
// four minutes fast, the chapel's bell tower, the arcade's wheel on the pier, the fish hall's open bays, and the old stone
// Gate Tower with the dead exchange's glass rising out of it. Seen from above the same calls paint the near two sides.
import { TERMINALS, type CityBuilding } from '@byzantine-council/shared/city';
import { lit, mix, shade } from '../game/palette.js';
import type { Glimpse } from '../game/solid.js';
import {
  FINISH, ROUND, Wall, arched, awning, band, brackets, cornice, dice, gableRoof, grown, hipRoof, inRound, mass, parapet, pilaster, quoins, round, sheet, tuft, wallLamp, wallsOf, windowAt,
  type Coat, type G, type Rect, type SideName, type WindowLook,
} from './facadeKit.js';
import { drawHospital, hospitalTop } from './streetArchitecture.js';
import { HALL_PLINTH, drawVaultGate } from './vaultGateArt.js';
import { glimpseOf } from './windowGlimpses.js';

/** Everything a landmark's drawing needs: where it stands, and a way to hang its front door (and, in 3D, the back one). */
export interface LandmarkJob {
  readonly g: G;
  readonly b: CityBuilding;
  readonly r: Rect;
  readonly door: () => void;
}

type Style = (job: LandmarkJob) => void;
type Pt = readonly [number, number];

const coat = (color: number, made: Coat['made']): Coat => ({ color, made });
const of = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;

// A ring of points on a wall about `u`, `z`, `r` tiles round.
const disc = (u: number, z: number, r: number, n = 14): Pt[] => Array.from({ length: n }, (_, i) => [u + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r * ROUND] as const);

// The outline of an opening under a pointed arch whose two curves meet `rise` art pixels over the spring.
function pointed(u0: number, u1: number, z0: number, spring: number, rise: number): Pt[] {
  const span = u1 - u0;
  const side = (from: number, sign: number): Pt[] => Array.from({ length: 5 }, (_, i) => {
    const a = ((i + 1) / 6) * (Math.PI / 3);
    return [from + sign * span * (1 - Math.cos(a)), spring + (rise * Math.sin(a)) / Math.sin(Math.PI / 3)] as const;
  });
  return [[u0, z0], [u1, z0], [u1, spring], ...side(u1, -1), [(u0 + u1) / 2, spring + rise], ...side(u0, 1).reverse(), [u0, spring]];
}

// A narrow box standing up between two points on the ground, for posts, poles and masts.
const post = (g: G, x: number, y: number, z0: number, z1: number, half: number, color: number, made: Coat['made'] = 'paint'): void => {
  mass(g, { x0: x - half, x1: x + half, y0: y - half, y1: y + half }, z0, z1, coat(color, made));
};

// A flag flying east from the top of a pole, in two colours.
function flag(g: G, x: number, y: number, top: number, long: number, high: number, field: number, stripe: number): void {
  const at = (u: number, z: number): readonly [number, number, number] => [x + u, y, top - z - Math.sin(u * 4) * 1.6];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const [u0, u1] = [(i / n) * long, ((i + 1) / n) * long];
    sheet(g, i % 2 === 0 ? field : shade(field, 0.1), [at(u0, 0), at(u1, 0), at(u1, high), at(u0, high)]);
    sheet(g, stripe, [at(u0, high * 0.4), at(u1, high * 0.4), at(u1, high * 0.6), at(u0, high * 0.6)]);
  }
}

// ---------- City Hall ----------

/** City Hall's portico, in tiles back from its front and art pixels up: where the door and the name on its frieze go. */
export const CITY_HALL = {
  recess: 1.15,
  wing: 1.6,
  podium: 12,
  steps: 3,
  stepDeep: 0.16,
  columns: [0.95, 1.95] as const,
  columnAt: 0.66,
  columnRadius: 0.12,
  capital: 124,
  frieze: { front: 0.44, top: 155, high: 19, half: 2.2 },
  cornice: 161,
  pediment: 36,
  stone: 0xe9dec7,
  dressing: 0xfaf3e4,
  slate: 0x5f7470,
  copper: 0x5f9a86,
  gilt: 0xe0b54a,
  clock: { half: 0.8, top: 232, at: 204, face: 0.5 },
  cupola: { ring: 0.6, high: 30, dome: 0.9 },
  flag: { field: 0x2f4f8a, stripe: 0xe8b84a, pole: 72 },
} as const;

// The chamber clock reads four minutes past seven: it is four minutes fast, and the council starts at seven.
const CLOCK_HOURS = 7 + 4 / 60;

// A clock face on a wall, hands and all; on the east and north walls the face is seen from the other way round.
function clockFace(w: Wall, u: number, z: number, radius: number): void {
  const flip = w.side === 'east' || w.side === 'north' ? -1 : 1;
  w.poly(disc(u, z, radius + 0.05, 18), CITY_HALL.gilt, 0.03);
  w.poly(disc(u, z, radius, 18), 0xfbf6e6, 0.04);
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    w.poly(disc(u + Math.sin(a) * radius * 0.84, z + Math.cos(a) * radius * 0.84 * ROUND, h % 3 === 0 ? 0.04 : 0.025, 6), 0x2a2530, 0.045);
  }
  const hand = (turn: number, long: number, wide: number): void => {
    const a = turn * Math.PI * 2;
    const [s, c] = [Math.sin(a) * flip, Math.cos(a)];
    const [pu, pz] = [c * wide, -s * wide * ROUND];
    w.poly([[u - s * 0.06 - pu, z - c * 0.06 * ROUND - pz], [u + s * long - pu * 0.3, z + c * long * ROUND - pz * 0.3], [u + s * long + pu * 0.3, z + c * long * ROUND + pz * 0.3], [u - s * 0.06 + pu, z - c * 0.06 * ROUND + pz]], 0x1f1a24, 0.05);
  };
  hand(CLOCK_HOURS / 12, radius * 0.5, 0.028);
  hand((CLOCK_HOURS % 1), radius * 0.8, 0.02);
  w.poly(disc(u, z, 0.035, 8), CITY_HALL.gilt, 0.055);
}

/** A round column with its base, its shaft narrowing a little, and a capital under the beam. */
export function column(g: G, x: number, y: number, z0: number, z1: number, radius: number, color: number): void {
  mass(g, { x0: x - radius * 1.35, x1: x + radius * 1.35, y0: y - radius * 1.35, y1: y + radius * 1.35 }, z0, z0 + 3.5, coat(shade(color, 0.05), 'ashlar'));
  round(g, x, y, z0 + 3.5, 2, radius * 1.18, radius * 1.05, color);
  round(g, x, y, z0 + 5.5, z1 - z0 - 11.5, radius, radius * 0.86, color);
  round(g, x, y, z1 - 6, 3, radius * 0.9, radius * 1.22, lit(color, 0.04));
  mass(g, { x0: x - radius * 1.4, x1: x + radius * 1.4, y0: y - radius * 1.4, y1: y + radius * 1.4 }, z1 - 3, z1, coat(color, 'paint'));
}

// One of City Hall's two fronts: steps, columns, the beam with the name on it and the pediment over them.
function cityHallPortico(g: G, r: Rect, south: boolean): void {
  const H = CITY_HALL;
  const mid = (r.x0 + r.x1) / 2;
  const edge = south ? r.y1 : r.y0;
  const back = (d: number): number => (south ? edge - d : edge + d);
  const span = (d0: number, d1: number): readonly [number, number] => [Math.min(back(d0), back(d1)), Math.max(back(d0), back(d1))];
  const [l, rr] = [r.x0 + H.wing, r.x1 - H.wing];
  for (let i = 0; i < H.steps; i++) {
    const [y0, y1] = span(H.recess - 0.02, i * H.stepDeep);
    mass(g, { x0: l, x1: rr, y0, y1 }, 0, ((i + 1) * H.podium) / H.steps, coat(shade(H.stone, 0.06 + i * 0.02), 'ashlar'), lit(H.stone, 0.05));
  }
  const cy = back(H.columnAt);
  for (const s of [-1, 1] as const) for (const d of H.columns) column(g, mid + s * d, cy, H.podium, H.capital + 6, H.columnRadius, H.dressing);
  const [b0, b1] = span(H.recess - 0.02, H.frieze.front);
  const beam: Rect = { x0: l, x1: rr, y0: b0, y1: b1 };
  mass(g, beam, H.capital + 6, H.cornice, coat(H.dressing, 'ashlar'), undefined, ['under']);
  mass(g, beam, H.capital + 6, H.capital + 7, coat(shade(H.dressing, 0.1), 'paint'), undefined, ['top']);
  const front = new Wall(g, beam, south ? 'south' : 'north', coat(H.dressing, 'ashlar'));
  front.box(l, rr, H.capital + 10, H.capital + 11.2, 0.02, shade(H.dressing, 0.12));
  front.box(l - 0.06, rr + 0.06, H.cornice - 6, H.cornice, 0.09, lit(H.dressing, 0.04));
  for (let u = l + 0.12; u < rr - 0.05; u += 0.24) front.box(u - 0.025, u + 0.025, H.cornice - 9, H.cornice - 6, 0.05, H.dressing);
  gableRoof(g, beam, H.cornice, H.pediment, 'y', coat(H.slate, 'slates'), coat(H.dressing, 'ashlar'), 0.1, H.dressing);
  const face = new Wall(g, beam, south ? 'south' : 'north', coat(H.dressing, 'ashlar'));
  face.poly(disc(mid, H.cornice + H.pediment * 0.36, 0.32, 16), H.gilt, 0.012);
  face.poly(disc(mid, H.cornice + H.pediment * 0.36, 0.24, 16), 0x2f4f8a, 0.016);
  face.poly(disc(mid, H.cornice + H.pediment * 0.36, 0.08, 8), H.gilt, 0.02);
}

// A wing of City Hall: rusticated below, tall windows under little pediments above, a balustrade along the top.
function cityHallWing(g: G, b: CityBuilding, wing: Rect, inner: SideName, look: WindowLook, upper: WindowLook): void {
  const H = CITY_HALL;
  const c = coat(H.stone, 'ashlar');
  mass(g, wing, 0, H.cornice, c, undefined, ['top']);
  band(g, wing, 0, 8, 0.04, shade(H.stone, 0.16), 'ashlar');
  for (const w of wallsOf(g, wing, c)) {
    const front = w.side === 'south' || w.side === 'north';
    if (w.side === inner) continue;
    if (!w.round) for (let z = 14; z < 76; z += 9) w.quad(w.a, w.b, z, z + 0.9, shade(H.stone, 0.2), 0.003);
    const n = front ? 1 : Math.max(2, Math.round(w.long / 1.1));
    for (let i = 0; i < n; i++) {
      const u = w.a + ((i + 0.5) * w.long) / n;
      windowAt(w, u, 0.58, 22, 68, look, b.seed, 8);
      windowAt(w, u, 0.54, 94, 136, upper, b.seed, 84);
    }
    quoins(w, 80, H.cornice - 6, H.dressing, 7);
    if (front || !w.round) continue;
    brackets(w, H.cornice - 9, H.cornice - 5, 0.1, 0.36, H.dressing);
  }
  band(g, wing, 80, 83, 0.05, H.dressing);
  cornice(g, wing, H.cornice + 2, H.dressing, 1.3);
  parapet(g, grown(wing, 0.02), H.cornice + 2, 9, coat(H.dressing, 'ashlar'), lit(H.dressing, 0.04), 0x8a8478);
  for (const [x, y] of [[wing.x0 + 0.12, wing.y0 + 0.12], [wing.x1 - 0.12, wing.y0 + 0.12], [wing.x0 + 0.12, wing.y1 - 0.12], [wing.x1 - 0.12, wing.y1 - 0.12]] as const) {
    round(g, x, y, H.cornice + 13, 6, 0.08, 0.12, H.dressing);
    tuft(g, [x, y, H.cornice + 21], 0.06, H.dressing);
  }
}

/** City Hall: two wings in dressed stone with a columned portico between them, steps up to it, and a clock tower and flag on the roof. */
const cityHall: Style = ({ g, b, r, door }) => {
  const H = CITY_HALL;
  const mid = (r.x0 + r.x1) / 2;
  const cy = (r.y0 + r.y1) / 2;
  const trim = H.dressing;
  const glimpse = glimpseOf(b) ?? 'council';
  const look: WindowLook = { kind: 'sash', trim, head: 'arch', cloth: 'curtains', cloths: [0xb8453c, 0xe8d6a8], lamps: 0.5, glimpse };
  const upper: WindowLook = { kind: 'sash', trim, head: 'gable', cloth: 'curtains', cloths: [0xb8453c, 0xe8d6a8], lamps: 0.45, glimpse };
  const west: Rect = { x0: r.x0, x1: r.x0 + H.wing, y0: r.y0, y1: r.y1 };
  const east: Rect = { x0: r.x1 - H.wing, x1: r.x1, y0: r.y0, y1: r.y1 };
  const body: Rect = { x0: west.x1, x1: east.x0, y0: r.y0 + H.recess, y1: r.y1 - H.recess };
  cityHallWing(g, b, west, 'east', look, upper);
  const c = coat(H.stone, 'ashlar');
  mass(g, body, 0, H.cornice, c, undefined, ['top', 'east', 'west']);
  for (const w of wallsOf(g, body, c)) {
    if (w.side === 'east' || w.side === 'west') continue;
    for (const s of [-1, 1] as const) windowAt(w, mid + s * 1.5, 0.5, 26, 70, look, b.seed + 3, H.podium);
    for (const u of [mid - 1.45, mid, mid + 1.45]) windowAt(w, u, 0.46, 88, 120, { ...upper, head: 'lintel' }, b.seed + 5, 80);
  }
  door();
  hipRoof(g, body, H.cornice, 26, coat(H.slate, 'slates'), 0.02, trim);
  // The clock tower stands out of the roof, with its cupola, dome and flag over it.
  const k = H.clock;
  const stage: Rect = { x0: mid - k.half, x1: mid + k.half, y0: cy - k.half, y1: cy + k.half };
  mass(g, stage, H.cornice + 4, k.top, c, undefined, ['under']);
  for (const w of wallsOf(g, stage, c)) {
    clockFace(w, w.mid, k.at, k.face);
    quoins(w, H.cornice + 8, k.top - 4, trim, 6);
  }
  cornice(g, stage, k.top + 3, trim, 1.1);
  const { ring, high, dome: swell } = H.cupola;
  round(g, mid, cy, k.top + 3, high, ring * 0.82, ring * 0.82, 0x4a4250);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    round(g, mid + Math.cos(a) * ring, cy + Math.sin(a) * ring, k.top + 3, high, 0.05, 0.045, trim);
  }
  round(g, mid, cy, k.top + high + 3, 5, ring + 0.08, ring + 0.08, trim);
  const dome = k.top + high + 8;
  for (let i = 0; i < 4; i++) {
    const [a0, a1] = [(i / 4) * (Math.PI / 2), ((i + 1) / 4) * (Math.PI / 2)];
    round(g, mid, cy, dome + Math.sin(a0) * ring * ROUND * swell, (Math.sin(a1) - Math.sin(a0)) * ring * ROUND * swell, ring * Math.cos(a0), Math.max(0.02, ring * Math.cos(a1)), mix(H.copper, 0x9fd6c0, i * 0.12));
  }
  const crown = dome + ring * ROUND * swell;
  round(g, mid, cy, crown - 1, 8, 0.1, 0.08, H.gilt);
  post(g, mid, cy, crown + 7, crown + H.flag.pole, 0.018, 0xe6e2da, 'metal');
  tuft(g, [mid, cy, crown + H.flag.pole + 1], 0.04, H.gilt);
  flag(g, mid + 0.02, cy, crown + H.flag.pole - 2, 0.9, 20, H.flag.field, H.flag.stripe);
  cityHallPortico(g, r, true);
  if (inRound(g)) cityHallPortico(g, r, false);
  // Lamps on posts at the foot of the steps.
  for (const s of [-1, 1] as const) for (const y of inRound(g) ? [r.y1 - 0.2, r.y0 + 0.2] : [r.y1 - 0.2]) {
    const x = mid + s * 2.25;
    post(g, x, y, 0, 40, 0.035, 0x2f2b36);
    mass(g, { x0: x - 0.07, x1: x + 0.07, y0: y - 0.07, y1: y + 0.07 }, 40, 50, coat(0xffe0a0, 'glow'));
    mass(g, { x0: x - 0.09, x1: x + 0.09, y0: y - 0.09, y1: y + 0.09 }, 50, 53, coat(0x2f2b36, 'paint'));
  }
  cityHallWing(g, b, east, 'west', look, upper);
};

// ---------- The Mint Hall ----------

/** The Mint Hall in art pixels up and tiles in from the edge of its ground: a strongroom of dressed stone without a window. */
export const MINT = {
  wall: 130,
  capital: 116,
  beam: 134,
  pediment: 46,
  portico: { side: 0.4, front: 0.3, deep: 1.6, columnAt: 0.38, radius: 0.13 },
  bays: 1.24,
  drum: { radius: 1.72, top: 168 },
  dome: { radius: 1.58, swell: 0.92 },
  lantern: { radius: 0.3, high: 20 },
  coin: 0.3,
  stone: 0xe6dac2,
  dressing: 0xfaf3e4,
  copper: 0x5f9a86,
  lead: 0x7c8790,
  bronze: 0x7a5a34,
  gilt: 0xe0b54a,
} as const;

// A blind niche with a bronze grille in it, a keystone over it and a coin in a wreath above.
function mintNiche(w: Wall, u: number): void {
  const M = MINT;
  const [foot, spring, half] = [36, 72, 0.27];
  const arch = half * ROUND * 0.9;
  w.poly(arched(u - half - 0.07, u + half + 0.07, foot - 2, spring, arch + 3), M.dressing, 0.012);
  w.poly(arched(u - half, u + half, foot, spring, arch), 0x4a4038, 0.018);
  for (let i = -2; i <= 2; i++) w.box(u + i * 0.1 - 0.012, u + i * 0.1 + 0.012, foot, spring + arch * Math.cos(i * 0.5) * 0.9, 0.05, coat(M.bronze, 'metal'), { from: 0.03 });
  for (const z of [foot + 12, foot + 25, spring]) w.box(u - half, u + half, z, z + 1.6, 0.056, coat(M.bronze, 'metal'), { from: 0.03 });
  w.box(u - half - 0.12, u + half + 0.12, foot - 5, foot - 1.6, 0.11, M.dressing);
  w.box(u - 0.06, u + 0.06, spring + arch - 3, spring + arch + 7, 0.075, M.dressing);
  w.poly(disc(u, 101, 0.2, 16), M.dressing, 0.012);
  w.poly(disc(u, 101, 0.155, 16), M.gilt, 0.02, FINISH.metal);
  w.poly(disc(u, 101, 0.115, 16), shade(M.gilt, 0.16), 0.026, FINISH.metal);
  w.poly([[u, 104.4], [u - 0.07, 101], [u, 97.6], [u + 0.07, 101]], lit(M.gilt, 0.3), 0.032, FINISH.metal);
}

// The porch over one of the doors: columns, a beam for the name, and a pediment with a great coin in it.
function mintPortico(g: G, r: Rect, south: boolean): void {
  const M = MINT;
  const { side, front, deep, columnAt, radius } = M.portico;
  const mid = (r.x0 + r.x1) / 2;
  const from = (d: number): number => (south ? r.y1 - d : r.y0 + d);
  for (const s of [-1, 1] as const) for (const d of [1.02, 1.72, 2.42, 3.12]) column(g, mid + s * d, from(columnAt), HALL_PLINTH.high, M.capital, radius, M.dressing);
  const porch: Rect = { x0: r.x0 + side, x1: r.x1 - side, y0: Math.min(from(front), from(deep)), y1: Math.max(from(front), from(deep)) };
  const c = coat(M.dressing, 'ashlar');
  mass(g, porch, M.capital, M.beam, c, undefined, ['top']);
  gableRoof(g, porch, M.beam, M.pediment, 'y', coat(M.lead, 'slates'), c, 0.09, M.dressing);
  const w = new Wall(g, porch, south ? 'south' : 'north', c);
  for (let u = w.a + 0.1; u < w.b; u += 0.2) w.box(u - 0.03, u + 0.03, M.beam - 1, M.beam + 1.6, 0.06, M.dressing);
  const z = M.beam + M.pediment * 0.36;
  w.poly(disc(mid, z, M.coin + 0.06, 20), shade(M.dressing, 0.14), 0.01);
  w.poly(disc(mid, z, M.coin, 20), M.gilt, 0.016, FINISH.metal);
  w.poly(disc(mid, z, M.coin * 0.78, 20), shade(M.gilt, 0.16), 0.022, FINISH.metal);
  w.poly([[mid, z + 7], [mid - 0.13, z], [mid, z - 7], [mid + 0.13, z]], lit(M.gilt, 0.3), 0.028, FINISH.metal);
  // Sprays of laurel either side of the coin, smaller toward the corners.
  for (const s of [-1, 1] as const) for (let i = 0; i < 6; i++) {
    const [u, h] = [mid + s * (0.55 + i * 0.24), 3.4 - i * 0.4];
    const foot = M.beam + 5 + (i % 2);
    w.poly([[u - s * 0.1, foot], [u + s * 0.06, foot + h * 0.4], [u + s * 0.14, foot + h * 2], [u - s * 0.02, foot + h * 1.5]], shade(M.dressing, 0.2), 0.012);
  }
}

// The drum, the ribbed copper dome and the lantern with a gilt coin on top.
function mintDome(g: G, cx: number, cy: number): void {
  const M = MINT;
  const { radius: wide, top } = M.drum;
  round(g, cx, cy, M.wall, 8, wide + 0.12, wide + 0.12, shade(M.stone, 0.06));
  round(g, cx, cy, M.wall + 8, top - M.wall - 12, wide - 0.08, wide - 0.08, M.stone);
  const ring = 16;
  const toward = (a: number): boolean => inRound(g) || Math.cos(a) + Math.sin(a) > -0.1;
  for (let i = 0; i < ring; i++) {
    const a = ((i + 0.5) / ring) * Math.PI * 2;
    if (toward(a)) round(g, cx + Math.cos(a) * wide * 0.99, cy + Math.sin(a) * wide * 0.99, M.wall + 8, top - M.wall - 12, 0.075, 0.065, M.dressing);
  }
  round(g, cx, cy, top - 4, 4, wide + 0.06, wide + 0.14, M.dressing);
  const { radius, swell } = M.dome;
  const steps = 9;
  const at = (i: number): readonly [number, number] => {
    const a = (i / steps) * (Math.PI / 2) * 0.9;
    return [Math.cos(a) * radius, top + Math.sin(a) * radius * ROUND * swell];
  };
  for (let i = 0; i < steps; i++) {
    const [[r0, z0], [r1, z1]] = [at(i), at(i + 1)];
    round(g, cx, cy, z0, z1 - z0, r0, r1, mix(M.copper, 0x9fd6c0, (i / steps) * 0.5));
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      if (!toward(a)) continue;
      const spot = (q: number, z: number, turn: number): readonly [number, number, number] => [cx + Math.cos(a + turn) * (q + 0.035), cy + Math.sin(a + turn) * (q + 0.035), z];
      sheet(g, lit(M.copper, 0.18), [spot(r0, z0, -0.022), spot(r0, z0, 0.022), spot(r1, z1, 0.022), spot(r1, z1, -0.022)]);
    }
  }
  const crown = at(steps)[1];
  const L = M.lantern;
  round(g, cx, cy, crown - 2, 4, L.radius + 0.12, L.radius + 0.12, M.dressing);
  round(g, cx, cy, crown + 2, L.high, L.radius * 0.7, L.radius * 0.7, 0x4a4250);
  for (let i = 0; i < 8; i++) round(g, cx + Math.cos((i / 8) * Math.PI * 2) * L.radius, cy + Math.sin((i / 8) * Math.PI * 2) * L.radius, crown + 2, L.high, 0.04, 0.035, M.dressing);
  round(g, cx, cy, crown + 2 + L.high, 3, L.radius + 0.1, L.radius + 0.1, M.dressing);
  round(g, cx, cy, crown + 5 + L.high, 10, L.radius, 0.04, M.copper);
  post(g, cx, cy, crown + 14 + L.high, crown + 20 + L.high, 0.02, M.gilt, 'metal');
  const coin = (grow: number, color: number, out: number): void => {
    for (const s of inRound(g) ? [-1, 1] : [1]) sheet(g, color, disc(cx, crown + 27 + L.high, grow, 18).map(([u, z]) => [u, cy + s * out, z] as const), FINISH.metal);
  };
  coin(0.2, M.gilt, 0.02);
  coin(0.14, lit(M.gilt, 0.25), 0.03);
}

/** The Mint Hall: a windowless strongroom on a stepped plinth, niches with bronze grilles, a porch at either end and a copper dome. */
const mintHall: Style = ({ g, r, door }) => {
  const M = MINT;
  const { inset, high } = HALL_PLINTH;
  for (let i = 0; i < 3; i++) mass(g, grown(r, -0.07 * i), (i * high) / 3, ((i + 1) * high) / 3, coat(shade(M.stone, 0.12 - i * 0.03), 'ashlar'), lit(M.stone, 0.04), ['under']);
  const body = grown(r, -inset);
  const c = coat(M.stone, 'ashlar');
  mass(g, body, high, M.wall, c, 0x9a9488);
  band(g, body, high, high + 6, 0.05, shade(M.stone, 0.12), 'ashlar');
  band(g, body, high + 14, high + 16, 0.04, M.dressing);
  for (const w of wallsOf(g, body, c)) {
    if (w.side === 'south' || w.side === 'north') continue;
    const bays = Math.floor(w.long / M.bays / 2);
    for (const s of [-1, 1] as const) {
      const end = s < 0 ? w.a : w.b;
      for (let i = 0; i < bays; i++) {
        const u = end - s * (0.16 + (i + 0.5) * (M.bays - 0.12));
        // The vault's gate stands in the middle of the east wall.
        if (Math.abs(u - w.mid) > 1.85) mintNiche(w, u);
      }
      for (let i = 0; i < 3; i++) {
        const u = end - s * (0.12 + i * (M.bays - 0.12));
        if (Math.abs(u - w.mid) > 1.62) pilaster(w, u, 0.17, high + 16, M.wall - 12, 0.07, M.dressing);
      }
    }
    if (w.side === 'west') for (const u of [w.mid - 0.8, w.mid, w.mid + 0.8]) mintNiche(w, u);
    brackets(w, M.wall - 9, M.wall - 5, 0.1, 0.3, M.dressing);
  }
  cornice(g, body, M.wall + 2, M.dressing, 1.4);
  const roof: Rect = { ...body, y0: r.y0 + M.portico.deep + 0.12, y1: r.y1 - M.portico.deep - 0.12 };
  parapet(g, roof, M.wall + 2, 9, coat(M.dressing, 'ashlar'), lit(M.dressing, 0.04), 0x9a9488);
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  mintDome(g, cx, cy);
  // Urns along the parapet over the pilasters.
  for (const x of [roof.x0 + 0.05, roof.x1 - 0.05]) for (const k of [0, 0.33, 0.67, 1]) {
    const y = roof.y0 + 0.08 + (roof.y1 - roof.y0 - 0.16) * k;
    mass(g, { x0: x - 0.09, x1: x + 0.09, y0: y - 0.09, y1: y + 0.09 }, M.wall + 11, M.wall + 15, coat(M.dressing, 'ashlar'));
    round(g, x, y, M.wall + 15, 5, 0.035, 0.1, M.dressing);
    round(g, x, y, M.wall + 20, 4, 0.1, 0.03, lit(M.dressing, 0.05));
  }
  // In 3D the gate is a piece of its own, since it opens.
  if (!inRound(g)) drawVaultGate(g);
  door();
  if (inRound(g)) mintPortico(g, r, false);
  mintPortico(g, r, true);
};

const mintTop = (): number => MINT.drum.top + MINT.dome.radius * ROUND * MINT.dome.swell + MINT.lantern.high + 36;

// ---------- Harbour Chapel ----------

/** The chapel's tower over its door, in tiles and art pixels: where the door and its carved board go. */
export const CHAPEL = {
  tower: { half: 1.15, deep: 2.3, body: 178, belfry: 246, spire: 150 },
  nave: { half: 2.4, back: 1.0, wall: 118, rise: 96 },
  board: { top: 100, high: 24, half: 1.0 },
  stone: 0xcfc4ad,
  dressing: 0xe9e0cc,
  slate: 0x4f5a68,
  bronze: 0xb8893a,
  gilt: 0xe0b54a,
  glass: [0x2f4f9a, 0xa8343a, 0xd9a440, 0x3f7a5a] as const,
  yew: 0x355e3b,
} as const;

// A tall pointed window of coloured glass in a stone surround, its lead lines and a rose of colour near the top.
function lancet(w: Wall, u: number, wide: number, sill: number, spring: number, rise: number, seed: number): void {
  const C = CHAPEL;
  const [a, b] = [u - wide / 2, u + wide / 2];
  w.poly(pointed(a - 0.07, b + 0.07, sill - 2, spring, rise + 5), C.dressing, 0.02);
  const base = of(C.glass, seed);
  w.poly(pointed(a, b, sill, spring, rise), base, 0.03, FINISH.glow);
  if (w.round) {
    for (let i = 0; i < 3; i++) {
      const z0 = sill + 4 + i * ((spring - sill - 8) / 3);
      w.quad(a + 0.02, b - 0.02, z0, z0 + (spring - sill - 8) / 6, of(C.glass, seed + i + 1), 0.032, FINISH.glow);
    }
    w.poly(disc(u, spring + rise * 0.3, wide * 0.24, 10), of(C.glass, seed + 2), 0.034, FINISH.glow);
    w.quad(u - 0.008, u + 0.008, sill, spring + rise * 0.1, 0x3a3440, 0.036);
    for (let z = sill + 7; z < spring; z += 7) w.quad(a, b, z - 0.4, z + 0.4, 0x3a3440, 0.036);
  }
  w.box(a - 0.09, b + 0.09, sill - 3.5, sill - 1, 0.07, C.dressing);
}

// A headstone, rounded on top.
function headstone(g: G, x: number, y: number, high: number, color: number): void {
  mass(g, { x0: x - 0.13, x1: x + 0.13, y0: y - 0.03, y1: y + 0.03 }, 0, high, coat(color, 'ashlar'));
  const w = new Wall(g, { x0: x - 0.13, x1: x + 0.13, y0: y - 0.03, y1: y + 0.03 }, 'south', coat(color, 'ashlar'));
  w.poly(arched(x - 0.13, x + 0.13, high - 0.5, high - 0.5, 4.5).slice(1), color, -0.03);
  if (inRound(g)) new Wall(g, { x0: x - 0.13, x1: x + 0.13, y0: y - 0.03, y1: y + 0.03 }, 'north', coat(color, 'ashlar')).poly(arched(x - 0.13, x + 0.13, high - 0.5, high - 0.5, 4.5).slice(1), color, -0.03);
}

// The churchyard on one side of the tower: headstones in rows and a dark yew.
function churchyard(g: G, x0: number, x1: number, y0: number, y1: number, seed: number): void {
  for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++) {
    const roll = dice(seed, row, i, 11);
    if (roll < 0.25) continue;
    const x = x0 + ((i + 0.5) * (x1 - x0)) / 3 + (roll - 0.5) * 0.2;
    headstone(g, x, y0 + ((row + 0.5) * (y1 - y0)) / 3, 10 + roll * 7, mix(0xb8b2a6, 0x8f8a80, roll));
  }
  const [tx, ty] = [x0 + 0.45, y0 + 0.4];
  post(g, tx, ty, 0, 12, 0.05, 0x5a3e2c);
  round(g, tx, ty, 10, 26, 0.3, 0.26, CHAPEL.yew);
  round(g, tx, ty, 36, 34, 0.26, 0.02, lit(CHAPEL.yew, 0.06));
}

// The bell in the open belfry, on its beam.
function bell(g: G, x: number, y: number, z: number): void {
  const C = CHAPEL;
  mass(g, { x0: x - 0.7, x1: x + 0.7, y0: y - 0.06, y1: y + 0.06 }, z, z + 5, coat(0x5a3e2c, 'paint'));
  round(g, x, y, z - 6, 6, 0.16, 0.12, shade(C.bronze, 0.1));
  round(g, x, y, z - 30, 24, 0.42, 0.18, C.bronze);
  round(g, x, y, z - 33, 3, 0.45, 0.42, lit(C.bronze, 0.1));
  tuft(g, [x, y, z - 34], 0.06, 0x3a3030);
}

/** Harbour Chapel: a stone nave of coloured windows between buttresses, and a bell tower with a spire over its door. */
const chapel: Style = ({ g, b, r, door }) => {
  const C = CHAPEL;
  const mid = (r.x0 + r.x1) / 2;
  const c = coat(C.stone, 'ashlar');
  const T = C.tower;
  const N = C.nave;
  const nave: Rect = { x0: mid - N.half, x1: mid + N.half, y0: r.y0, y1: r.y1 - N.back };
  const tower: Rect = { x0: mid - T.half, x1: mid + T.half, y0: r.y1 - T.deep, y1: r.y1 };
  churchyard(g, r.x0 + 0.1, nave.x0 - 0.35, tower.y0 - 0.5, r.y1 - 0.1, b.seed);
  mass(g, nave, 0, N.wall, c, undefined, ['top']);
  band(g, nave, 0, 7, 0.05, shade(C.stone, 0.14), 'ashlar');
  for (const w of wallsOf(g, nave, c)) {
    if (w.side === 'south') continue;
    if (w.side === 'north') {
      w.poly(disc(w.mid, N.wall + 36, 0.62, 18), C.dressing, 0.02);
      w.poly(disc(w.mid, N.wall + 36, 0.54, 18), of(C.glass, 0), 0.03, FINISH.glow);
      for (let i = 0; i < 8; i++) w.poly(disc(w.mid + Math.cos((i / 8) * Math.PI * 2) * 0.33, N.wall + 36 + Math.sin((i / 8) * Math.PI * 2) * 0.33 * ROUND, 0.12, 8), of(C.glass, i + 1), 0.034, FINISH.glow);
      w.poly(disc(w.mid, N.wall + 36, 0.13, 10), C.glass[2], 0.036, FINISH.glow);
      continue;
    }
    const n = Math.max(3, Math.round((w.long - 0.4) / 1.25));
    const step = (w.long - 0.4) / n;
    for (let i = 0; i < n; i++) lancet(w, w.a + 0.2 + (i + 0.5) * step, 0.42, 30, 88, 20, b.seed + i);
    for (let i = 0; i <= n; i++) {
      const u = Math.max(w.a + 0.12, Math.min(w.b - 0.12, w.a + 0.2 + i * step));
      w.box(u - 0.1, u + 0.1, 0, 70, 0.3, c, { top: lit(C.stone, 0.2) });
      w.box(u - 0.08, u + 0.08, 70, 100, 0.17, c, { top: lit(C.stone, 0.2) });
    }
  }
  gableRoof(g, nave, N.wall, N.rise, 'y', coat(C.slate, 'slates'), c, 0.15, C.dressing);
  // The tower: its door, board and window, angle buttresses, an open belfry with the bell, pinnacles and a spire.
  mass(g, tower, 0, T.body, c, undefined, ['top']);
  band(g, tower, 0, 7, 0.05, shade(C.stone, 0.14), 'ashlar');
  for (const w of wallsOf(g, tower, c)) {
    if (w.side === 'north' && w.round) continue;
    if (w.side !== 'south') lancet(w, w.mid, 0.34, 112, 150, 16, b.seed + 7);
    else lancet(w, w.mid, 0.46, 114, 152, 20, b.seed + 5);
    for (const u of [w.a + 0.1, w.b - 0.1]) {
      w.box(u - 0.11, u + 0.11, 0, 96, 0.2, c, { top: lit(C.stone, 0.2) });
      w.box(u - 0.09, u + 0.09, 96, 150, 0.11, c, { top: lit(C.stone, 0.2) });
    }
  }
  band(g, tower, 106, 109, 0.05, C.dressing);
  door();
  band(g, tower, T.body - 4, T.body, 0.07, C.dressing);
  const [cx, cy] = [mid, (tower.y0 + tower.y1) / 2];
  const pier = 0.42;
  const piers = [[tower.x0, tower.y0], [tower.x1 - pier, tower.y0], [tower.x0, tower.y1 - pier], [tower.x1 - pier, tower.y1 - pier]] as const;
  for (const [i, [x, y]] of piers.entries()) {
    if (i === 3) bell(g, cx, cy, T.belfry - 14);
    mass(g, { x0: x, x1: x + pier, y0: y, y1: y + pier }, T.body, T.belfry, c, undefined, ['under', 'top']);
  }
  const lintel: Rect = grown(tower, 0.02);
  mass(g, lintel, T.belfry - 12, T.belfry, c, undefined, ['under']);
  for (const w of wallsOf(g, lintel, c)) {
    const [a, bb] = [w.a + pier, w.b - pier];
    w.poly([[a, T.belfry - 12], [bb, T.belfry - 12], ...pointed(a, bb, T.belfry - 30, T.belfry - 30, 18).slice(2)], C.stone, 0.004, { made: 'ashlar' });
    w.quad(a + 0.05, bb - 0.05, T.body + 2, T.body + 14, shade(C.stone, 0.1), 0.01);
  }
  band(g, lintel, T.belfry, T.belfry + 4, 0.06, C.dressing);
  for (const [x, y] of [[tower.x0 + 0.1, tower.y0 + 0.1], [tower.x1 - 0.1, tower.y0 + 0.1], [tower.x0 + 0.1, tower.y1 - 0.1], [tower.x1 - 0.1, tower.y1 - 0.1]] as const) {
    mass(g, { x0: x - 0.1, x1: x + 0.1, y0: y - 0.1, y1: y + 0.1 }, T.belfry + 4, T.belfry + 18, c);
    round(g, x, y, T.belfry + 18, 24, 0.1, 0, C.stone);
    tuft(g, [x, y, T.belfry + 43], 0.04, C.gilt);
  }
  const spire = grown(tower, -0.22);
  hipRoof(g, spire, T.belfry + 4, T.spire, coat(C.slate, 'slates'), 0.04, C.dressing);
  const apex = T.belfry + 4 + T.spire;
  post(g, cx, cy, apex - 2, apex + 34, 0.014, C.gilt, 'metal');
  mass(g, { x0: cx - 0.2, x1: cx + 0.2, y0: cy - 0.01, y1: cy + 0.01 }, apex + 12, apex + 13.4, coat(C.gilt, 'metal'));
  mass(g, { x0: cx - 0.01, x1: cx + 0.01, y0: cy - 0.2, y1: cy + 0.2 }, apex + 12, apex + 13.4, coat(C.gilt, 'metal'));
  // A gilt fish for a weathervane.
  sheet(g, C.gilt, [[cx - 0.26, cy, apex + 24], [cx - 0.12, cy, apex + 28], [cx + 0.14, cy, apex + 26.5], [cx + 0.26, cy, apex + 30], [cx + 0.24, cy, apex + 22], [cx + 0.14, cy, apex + 25.5], [cx - 0.12, cy, apex + 20]], FINISH.metal);
  tuft(g, [cx, cy, apex + 35], 0.035, C.gilt);
  churchyard(g, nave.x1 + 0.35, r.x1 - 0.1, tower.y0 - 0.5, r.y1 - 0.1, b.seed + 1);
};

// ---------- Pixel Pier Arcade ----------

/** The arcade's tall front, in art pixels: the neon board hangs on it from 62 to 86. */
export const ARCADE = {
  front: 150,
  wall: 110,
  boards: 0x3a2a52,
  trim: 0xf6efe0,
  pink: 0xff5fa2,
  cyan: 0x5fd3ff,
  gold: 0xffd27a,
  bulb: 0xfff0c0,
  wheel: { radius: 1.9, axle: 206, spokes: 12, cars: 8 },
  canvas: [0xff5fa2, 0xf6efe0] as const,
  cars: [0xff5fa2, 0x5fd3ff, 0xffd27a, 0x8fe07a, 0xc88ae0] as const,
} as const;

// A row of bulbs that light up after dark, along a run of the wall.
function bulbs(w: Wall, pts: readonly Pt[], out: number, every: number): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const [p, q] = [pts[i], pts[i + 1]];
    if (p === undefined || q === undefined) continue;
    const long = Math.hypot(q[0] - p[0], (q[1] - p[1]) / ROUND);
    const n = Math.max(1, Math.round(long / (w.round ? every : every * 2)));
    for (let k = 0; k < n; k++) w.tuft(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, out, w.round ? 0.035 : 0.05, ARCADE.bulb, FINISH.glow);
  }
}

// A little space invader in glowing squares.
const INVADER = ['0010000100', '0001001000', '0011111100', '0110110110', '1111111111', '1011111101', '1010000101', '0001101100'] as const;
function invader(w: Wall, u: number, z: number, cell: number, color: number): void {
  for (const [row, line] of INVADER.entries()) for (let i = 0; i < line.length; i++) {
    if (line[i] !== '1') continue;
    const [a, top] = [u + (i - line.length / 2) * cell, z - row * cell * ROUND];
    w.quad(a, a + cell * 0.92, top - cell * ROUND * 0.92, top, color, 0.02, FINISH.glow);
  }
}

// One front of the arcade: the tall shaped board with bulbs round it, neon, a striped awning and the glowing windows.
function arcadeFront(g: G, r: Rect, side: SideName, seed: number, doorAt: number, glimpse: Glimpse): void {
  const A = ARCADE;
  const w = new Wall(g, r, side, coat(A.boards, 'boards'));
  const [a, b] = [w.a, w.b];
  const mid = (a + b) / 2;
  const shape: Pt[] = [[a, A.wall], [a, A.front - 18], [a + 0.6, A.front - 18], [a + 0.6, A.front - 6], [mid - 1.6, A.front - 6], [mid - 1.2, A.front + 8], [mid, A.front + 16], [mid + 1.2, A.front + 8], [mid + 1.6, A.front - 6], [b - 0.6, A.front - 6], [b - 0.6, A.front - 18], [b, A.front - 18], [b, A.wall]];
  w.poly(shape, A.boards, 0, { made: 'boards' });
  if (w.round) {
    const back = new Wall(g, grown(r, -0.06), side, coat(A.boards, 'boards'));
    back.poly(shape, shade(A.boards, 0.2), 0, { made: 'boards' });
  }
  bulbs(w, shape.slice(1, -1), 0.03, 0.16);
  for (const [u0, u1] of [[a, doorAt - 0.82], [doorAt + 0.82, b]] as const) w.box(u0, u1, 36, 38.2, 0.03, A.pink);
  for (const [z, color] of [[92, A.cyan], [98, A.gold]] as const) w.box(a, b, z, z + 2.2, 0.03, color);
  invader(w, a + 1.05, A.front - 22, 0.07, A.cyan);
  invader(w, b - 1.05, A.front - 22, 0.07, A.pink);
  for (const s of [-1, 1] as const) {
    const [u0, u1] = s < 0 ? [a + 0.3, doorAt - 0.95] : [doorAt + 0.95, b - 0.3];
    if (u1 - u0 < 0.4) continue;
    if (w.round) w.quad(u0, u1, 6, 32, mix(A.pink, 0xffffff, 0.3), 0.006, { made: 'shop', left: u0 - 2, floor: 0, cell: Math.floor(dice(seed, s) * 24) * 8, lit: true, glimpse });
    else w.quad(u0, u1, 6, 32, mix(A.cyan, A.boards, 0.35), 0.01, FINISH.glow);
    const n = Math.max(1, Math.round((u1 - u0) / 0.6));
    for (let i = 1; i < n; i++) w.quad(u0 + ((u1 - u0) * i) / n - 0.015, u0 + ((u1 - u0) * i) / n + 0.015, 6, 32, A.trim, 0.03);
    w.box(u0 - 0.04, u1 + 0.04, 32, 34, 0.04, A.trim);
    w.box(u0 - 0.04, u1 + 0.04, 4, 6, 0.06, A.trim);
    awning(w, u0 - 0.06, u1 + 0.06, 50, 40, 0.4, A.canvas[0], A.canvas[1], true, 0.18);
  }
  bulbs(w, [[doorAt - 0.72, 0], [doorAt - 0.72, 56], [doorAt + 0.72, 56], [doorAt + 0.72, 0]], 0.05, 0.14);
}

// The big wheel on the roof, turned to the street, with its cars, its spokes and bulbs round the rim.
function bigWheel(g: G, x: number, y: number, z0: number, seed: number): void {
  const A = ARCADE;
  const { radius, axle, spokes, cars } = A.wheel;
  const at = (a: number, k: number, dy: number): readonly [number, number, number] => [x + Math.cos(a) * radius * k, y + dy, axle + Math.sin(a) * radius * k * ROUND];
  for (const dy of [-0.18, 0.18]) {
    for (const s of [-1, 1] as const) sheet(g, 0xe8e2f0, [[x + s * 0.06, y + dy, axle], [x + s * radius * 0.62 + s * 0.06, y + dy, z0], [x + s * radius * 0.62 - s * 0.06, y + dy, z0], [x - s * 0.04, y + dy, axle]], FINISH.metal);
    const n = 24;
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      sheet(g, A.trim, [at(a0, 1, dy), at(a1, 1, dy), at(a1, 0.95, dy), at(a0, 0.95, dy)], FINISH.metal);
    }
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      sheet(g, 0xd9d2e8, [[x, y + dy, axle], at(a - 0.012, 0.96, dy), at(a + 0.012, 0.96, dy)], FINISH.metal);
    }
  }
  mass(g, { x0: x - 0.06, x1: x + 0.06, y0: y - 0.22, y1: y + 0.22 }, axle - 3, axle + 3, coat(0x4a4250, 'metal'));
  for (let i = 0; i < cars; i++) {
    const a = ((i + 0.25) / cars) * Math.PI * 2;
    const [cx, , cz] = at(a, 1, 0);
    const color = of(A.cars, i + seed);
    mass(g, { x0: cx - 0.003, x1: cx + 0.003, y0: y - 0.003, y1: y + 0.003 }, cz - 6, cz, coat(0x4a4250, 'metal'));
    mass(g, { x0: cx - 0.16, x1: cx + 0.16, y0: y - 0.15, y1: y + 0.15 }, cz - 15, cz - 6, coat(color, 'paint'), lit(color, 0.2));
    mass(g, { x0: cx - 0.18, x1: cx + 0.18, y0: y - 0.17, y1: y + 0.17 }, cz - 6.5, cz - 5, coat(A.trim, 'paint'));
  }
  if (inRound(g)) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    tuft(g, at(a, 1.02, 0.2), 0.04, A.bulb, FINISH.glow);
  }
}

// Pennants on a line between two points.
function bunting(g: G, from: readonly [number, number, number], to: readonly [number, number, number], n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 0.8) / n;
    const sag = (t: number): number => -Math.sin(t * Math.PI) * 10;
    const p = (t: number, drop = 0): readonly [number, number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t + sag(t) - drop];
    sheet(g, of(ARCADE.cars, i + seed), [p(t0), p(t1), p((t0 + t1) / 2, 7)]);
  }
}

/** Pixel Pier Arcade: dark boards with neon stripes, a shaped front lit with bulbs, glowing windows and a big wheel on the roof. */
const arcade: Style = ({ g, b, r, door }) => {
  const A = ARCADE;
  const mid = (r.x0 + r.x1) / 2;
  const cy = (r.y0 + r.y1) / 2;
  const c = coat(A.boards, 'boards');
  const glimpse = glimpseOf(b) ?? 'arcade';
  mass(g, r, 0, A.wall, c, undefined, ['top']);
  band(g, r, 0, 4, 0.03, A.trim);
  for (const w of wallsOf(g, r, c)) {
    if (w.side === 'south' || w.side === 'north') continue;
    for (const [z, color] of [[36, A.pink], [56, A.cyan], [92, A.gold]] as const) w.box(w.a, w.b, z, z + 2.2, 0.03, color);
    const n = Math.max(2, Math.round(w.long / 1.6));
    for (let i = 0; i < n; i++) {
      const u = w.a + ((i + 0.5) * w.long) / n;
      w.poly(disc(u, 74, 0.3, 14), A.trim, 0.02);
      if (w.round) w.poly(disc(u, 74, 0.24, 14), mix(A.cyan, 0xffffff, 0.2), 0.025, { made: 'shop', left: u - 3, floor: 54 / ROUND, cell: i * 8, lit: true, glimpse });
      else w.poly(disc(u, 74, 0.24, 14), mix(A.cyan, A.boards, 0.3), 0.025, FINISH.glow);
      if (i < n - 1) invader(w, u + w.long / n / 2, 24, 0.045, of([A.pink, A.cyan, A.gold], i + b.seed));
    }
  }
  parapet(g, r, A.wall, 6, c, A.pink, 0x2a1a3a);
  bigWheel(g, mid, cy, A.wall, b.seed);
  for (const side of inRound(g) ? (['north', 'south'] as const) : (['south'] as const)) arcadeFront(g, r, side, b.seed, mid, glimpse);
  door();
  bunting(g, [r.x0 + 0.3, r.y1 - 0.3, A.front - 10], [mid - 1.7, cy, A.wheel.axle - 10], 7, b.seed);
  bunting(g, [r.x1 - 0.3, r.y1 - 0.3, A.front - 10], [mid + 1.7, cy, A.wheel.axle - 10], 7, b.seed + 3);
};

// ---------- Saltmarket Fish Hall ----------

/** The fish hall, in tiles and art pixels: its long walls stand in from the edge so its stalls keep to its own ground. */
export const FISH_HALL = {
  inset: 0.42,
  wall: 90,
  rise: 52,
  brick: 0xa65a44,
  dressing: 0xeadcc0,
  slate: 0x4f5c66,
  shutter: 0x8a949a,
  canvas: [0x2f7f9a, 0xf4efe2] as const,
  ice: 0xe6f2f4,
  fish: [0xb8c4cc, 0x9aa8b4, 0xe8a08a, 0xd8dde0] as const,
  crate: 0xb98a58,
  gilt: 0xe0b54a,
} as const;

// A stall at one of the open bays: a sloping counter of ice with the catch on it, and crates beside.
function fishStall(w: Wall, a: number, b: number, seed: number): void {
  const F = FISH_HALL;
  const out = F.inset - 0.06;
  w.box(a, b, 0, 15, out * 0.7, coat(0x5a6670, 'metal'), { from: 0.02 });
  sheet(w.g, F.ice, [w.spot(a, 15, out * 0.7), w.spot(b, 15, out * 0.7), w.spot(b, 22, 0.04), w.spot(a, 22, 0.04)]);
  const n = Math.max(2, Math.round((b - a) / (w.round ? 0.1 : 0.2)));
  for (let i = 0; i < n; i++) {
    const u = a + ((i + 0.5) * (b - a)) / n;
    const roll = dice(seed, i, 41);
    for (const k of [0.25, 0.65]) {
      const color = of(F.fish, Math.floor(roll * 4) + (k > 0.5 ? 1 : 0));
      // A fish lying across the ice, nose to the street, its tail a fan behind it.
      const on = (t: number, side: number): readonly [number, number, number] => {
        const kk = k - 0.18 + t * 0.32;
        const [d, z] = [out * 0.7 * (1 - kk) + 0.04 * kk, 15.4 + 7 * kk];
        return w.spot(u + side, z, d);
      };
      if (w.round) {
        sheet(w.g, color, [on(0, 0), on(0.2, 0.028), on(0.62, 0.022), on(0.8, 0), on(0.62, -0.022), on(0.2, -0.028)], FINISH.metal);
        sheet(w.g, shade(color, 0.18), [on(0.78, 0), on(1, 0.03), on(1, -0.03)], FINISH.metal);
      } else w.quad(u - 0.03, u + 0.03, 15 + 7 * k, 17 + 7 * k, color, out * 0.7 * (1 - k));
    }
    if (roll > 0.8) w.tuft(u, 23, out * 0.4, 0.025, 0xf2d04a);
  }
}

// Crates stacked by a wall, some holding fish, some crabs.
function crates(w: Wall, u: number, seed: number): void {
  const F = FISH_HALL;
  for (let i = 0; i < 3; i++) {
    const roll = dice(seed, u, i);
    const [a, z] = [u + (i === 2 ? 0.1 : i * 0.22), i === 2 ? 10 : 0];
    const color = mix(F.crate, 0x7a5a3a, roll * 0.5);
    w.box(a, a + 0.2, z, z + 10, FISH_HALL.inset - 0.08, color, { from: FISH_HALL.inset - 0.3, top: shade(color, 0.3) });
    if (w.round) for (const k of [3.5, 7]) w.quad(a, a + 0.2, z + k - 0.4, z + k + 0.4, shade(color, 0.25), FISH_HALL.inset - 0.075);
    if (i < 2 && w.round) w.tuft(a + 0.1, z + 10.5, FISH_HALL.inset - 0.19, 0.05, roll < 0.4 ? 0xd2503c : of(F.fish, i));
  }
}

/** Saltmarket Fish Hall: brick under a slate roof with a louvred lantern, open bays down its sides with ice, crates and awnings. */
const fishHall: Style = ({ g, b, r, door }) => {
  const F = FISH_HALL;
  const hall: Rect = { x0: r.x0 + F.inset, x1: r.x1 - F.inset, y0: r.y0, y1: r.y1 };
  const mid = (r.x0 + r.x1) / 2;
  const c = coat(F.brick, 'brick');
  const glimpse = glimpseOf(b) ?? 'fishStalls';
  mass(g, hall, 0, F.wall, c, undefined, ['top']);
  band(g, hall, 0, 8, 0.03, shade(F.dressing, 0.2), 'ashlar');
  for (const w of wallsOf(g, hall, c)) {
    const front = w.side === 'south' || w.side === 'north';
    if (front) {
      for (const u of [w.a + 0.1, w.b - 0.1]) w.box(u - 0.1, u + 0.1, 0, F.wall, 0.06, c);
      w.box(w.a, w.b, 50, 53, 0.05, F.dressing);
      continue;
    }
    const n = Math.max(2, Math.round((w.long - 0.6) / 2.3));
    const step = (w.long - 0.6) / n;
    for (let i = 0; i < n; i++) {
      const u = w.a + 0.3 + (i + 0.5) * step;
      const [a, bb] = [u - step * 0.36, u + step * 0.36];
      w.poly(arched(a - 0.08, bb + 0.08, 0, 44, 12), F.dressing, 0.012);
      if (w.round) w.poly(arched(a, bb, 0, 44, 10), 0xd8e8ea, 0.016, { made: 'shop', left: a - 1, floor: 0, cell: (b.seed + i) * 8, lit: true, glimpse });
      else w.poly(arched(a, bb, 0, 44, 10), 0x3a4a52, 0.016);
      w.quad(a, bb, 34, 44, F.shutter, 0.02, { made: 'seams' });
      fishStall(w, a + 0.05, bb - 0.05, b.seed + i * 7 + w.side.length);
      awning(w, a - 0.1, bb + 0.1, 62, 48, F.inset - 0.04, F.canvas[0], F.canvas[1], false, 0.2);
      crates(w, bb + 0.12, b.seed + i);
      w.quad(a + 0.06, bb - 0.06, 68, 84, F.dressing, 0.01);
      if (w.round) w.quad(a + 0.1, bb - 0.1, 70, 82, 0xb8d4dc, 0.012, { made: 'shop', left: a - 1, floor: 56 / ROUND, cell: (b.seed + i) * 8 + 3, lit: true, glimpse });
      else w.quad(a + 0.1, bb - 0.1, 70, 82, 0x557a8e, 0.012);
      if (w.round) for (let k = 1; k < 4; k++) w.quad(a + 0.1 + ((bb - a - 0.2) * k) / 4 - 0.01, a + 0.1 + ((bb - a - 0.2) * k) / 4 + 0.01, 70, 82, 0x3a3440, 0.014);
    }
    w.box(w.a, w.b, F.wall - 4, F.wall, 0.06, F.dressing);
  }
  door();
  gableRoof(g, hall, F.wall, F.rise, 'y', coat(F.slate, 'slates'), c, 0.18, F.dressing);
  // The gable end over the door: a half-round window of the hall's lit inside.
  for (const side of inRound(g) ? (['south', 'north'] as const) : (['south'] as const)) {
    const w = new Wall(g, hall, side, c);
    w.poly(arched(mid - 0.62, mid + 0.62, F.wall + 2, F.wall + 2, 22), F.dressing, 0.02);
    w.poly(arched(mid - 0.54, mid + 0.54, F.wall + 4, F.wall + 4, 18), 0xffd58f, 0.025, FINISH.glow);
    for (let k = 1; k < 5; k++) {
      const a = (k / 5) * Math.PI;
      w.poly([[mid - 0.01, F.wall + 4], [mid + 0.01, F.wall + 4], [mid + Math.cos(a) * 0.54 + 0.01, F.wall + 4 + Math.sin(a) * 18], [mid + Math.cos(a) * 0.54 - 0.01, F.wall + 4 + Math.sin(a) * 18]], F.dressing, 0.03);
    }
  }
  // The louvred lantern along the ridge lets the smell out.
  const ridge = F.wall + F.rise;
  const lantern: Rect = { x0: mid - 0.36, x1: mid + 0.36, y0: hall.y0 + 1.2, y1: hall.y1 - 1.2 };
  mass(g, lantern, ridge - 10, ridge + 10, coat(F.dressing, 'paint'));
  for (const w of wallsOf(g, lantern, coat(F.dressing, 'paint'))) {
    if (w.side === 'south' || w.side === 'north') continue;
    for (let z = ridge - 6; z < ridge + 9; z += 3.4) w.box(w.a + 0.1, w.b - 0.1, z, z + 1.6, 0.04, shade(F.dressing, 0.3), { hidden: ['ends'] });
  }
  gableRoof(g, grown(lantern, 0.04), ridge + 10, 12, 'y', coat(F.slate, 'slates'), coat(F.dressing, 'paint'), 0.1, F.dressing);
  // A gilt fish turning in the wind over the front.
  const top = ridge + 4;
  const y = hall.y1 - 0.3;
  post(g, mid, y, top, top + 34, 0.014, F.gilt, 'metal');
  sheet(g, F.gilt, [[mid - 0.3, y, top + 26], [mid - 0.1, y, top + 31], [mid + 0.18, y, top + 28], [mid + 0.32, y, top + 32], [mid + 0.3, y, top + 23], [mid + 0.18, y, top + 27], [mid - 0.1, y, top + 21]], FINISH.metal);
};

// ---------- The Gate Tower ----------

/** The old Gate Tower in tiles and art pixels: its stone keep with the great oak door, and where the exchange's glass starts over it. */
export const GATE_TOWER = {
  keepIn: 0.3,
  keep: 172,
  battlement: 14,
  arch: { half: 1.05, spring: 72, rise: 40 },
  drum: { radius: 0.75, top: 214 },
  bartizan: 0.42,
  glassInset: 1.35,
  floor: 11,
  stone: 0xbcae96,
  dressing: 0xd8ccb4,
  slate: 0x4f5a68,
  oak: 0x6a4428,
  iron: 0x2a2530,
  glass: 0x2e3a4e,
  steel: 0x4a5668,
  lobby: 0x1d2633,
  screen: 0x6fd0ff,
  paused: 0xe0574b,
  lamp: 0xffd27a,
  slitDark: 0x1a1620,
  lobbyHalf: 0.62,
  banner: { field: 0x7a2a2a, stripe: 0xe8b84a },
} as const;

// A narrow slit in a dressed surround, crossed for a crossbow.
function arrowSlit(w: Wall, u: number, z: number): void {
  const { slitDark, dressing } = GATE_TOWER;
  w.quad(u - 0.07, u + 0.07, z - 3, z + 25, shade(dressing, 0.06), 0.012);
  w.quad(u - 0.022, u + 0.022, z, z + 22, slitDark, 0.016);
  w.quad(u - 0.1, u + 0.1, z + 12, z + 14.5, slitDark, 0.016);
}

// Merlons along the top of a wall, with gaps between them.
function crenels(w: Wall, z: number, high: number, every: number): void {
  const n = Math.max(2, Math.round(w.long / every));
  for (let i = 0; i < n; i++) {
    const [a, b] = [w.a + (i * w.long) / n, w.a + ((i + 0.55) * w.long) / n];
    w.box(a, b, z, z + high, 0, w.coat, { from: -0.2, top: lit(w.coat.color, 0.18) });
  }
}

// A round tower at a front corner of the keep: arrow slits round it, corbels and a crenellated top.
function drumTower(g: G, x: number, y: number, seed: number): void {
  const T = GATE_TOWER;
  const { radius, top } = T.drum;
  round(g, x, y, 0, 12, radius + 0.06, radius + 0.02, shade(T.stone, 0.1));
  round(g, x, y, 12, top - 24, radius, radius * 0.96, T.stone);
  round(g, x, y, top - 12, 4, radius * 0.96, radius + 0.1, T.dressing);
  round(g, x, y, top - 8, 8, radius + 0.1, radius + 0.1, T.stone);
  const ring = radius + 0.1;
  if (!inRound(g)) {
    round(g, x, y, top, 6, ring, ring, T.stone);
    return;
  }
  const slit = (a: number, z: number): void => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (k: number, up: number): readonly [number, number, number] => [x + c * (radius + 0.005) - s * k, y + s * (radius + 0.005) + c * k, up];
    sheet(g, T.slitDark, [at(-0.022, z), at(0.022, z), at(0.022, z + 22), at(-0.022, z + 22)]);
    sheet(g, T.slitDark, [at(-0.09, z + 12), at(0.09, z + 12), at(0.09, z + 14.5), at(-0.09, z + 14.5)]);
  };
  for (let i = 0; i < 5; i++) slit(((i + 0.5) / 5) * Math.PI * 2 + seed, 60 + (i % 2) * 50);
  const n = 10;
  for (let i = 0; i < n; i += 2) {
    const [a0, a1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const p = (a: number, k: number): readonly [number, number] => [x + Math.cos(a) * ring * k, y + Math.sin(a) * ring * k];
    const [o0, o1, i0, i1] = [p(a0, 1), p(a1, 1), p(a0, 0.78), p(a1, 0.78)];
    for (const [pa, pb] of [[o0, o1], [i1, i0], [o0, i0], [o1, i1]] as const) sheet(g, T.stone, [[pa[0], pa[1], top], [pb[0], pb[1], top], [pb[0], pb[1], top + 12], [pa[0], pa[1], top + 12]], { made: 'ashlar' });
    sheet(g, lit(T.stone, 0.18), [[o0[0], o0[1], top + 12], [o1[0], o1[1], top + 12], [i1[0], i1[1], top + 12], [i0[0], i0[1], top + 12]]);
  }
}

// A little turret corbelled out from a back corner of the keep, under a pointed slate cap.
function bartizan(g: G, x: number, y: number): void {
  const T = GATE_TOWER;
  const r = T.bartizan;
  round(g, x, y, T.keep - 46, 22, 0.06, r, T.stone);
  round(g, x, y, T.keep - 24, 40, r, r, T.stone);
  round(g, x, y, T.keep + 16, 3, r + 0.04, r + 0.04, T.dressing);
  round(g, x, y, T.keep + 19, 34, r + 0.06, 0, T.slate);
  tuft(g, [x, y, T.keep + 54], 0.03, T.banner.stripe);
}

// The great arched gate, its oak door with iron straps and studs, and the small door cut in it.
function gate(w: Wall): void {
  const T = GATE_TOWER;
  const { half, spring, rise } = T.arch;
  const u = w.mid;
  w.poly(arched(u - half - 0.22, u + half + 0.22, 0, spring, rise + 9), T.dressing, 0.02, { made: 'ashlar' });
  for (let i = 0; i < 9; i++) {
    const [a0, a1] = [(i / 9) * Math.PI, ((i + 0.86) / 9) * Math.PI];
    const p = (a: number, k: number): Pt => [u + Math.cos(a) * (half + 0.22 * k), spring + Math.sin(a) * (rise + 9 * k)];
    w.poly([p(a0, 0), p(a0, 1), p(a1, 1), p(a1, 0)], i === 4 ? lit(T.dressing, 0.12) : shade(T.dressing, (i % 2) * 0.08), 0.03);
  }
  w.poly(arched(u - half, u + half, 0, spring, rise), T.oak, 0.035, { made: 'planks' });
  w.quad(u - 0.012, u + 0.012, 0, spring + rise, shade(T.oak, 0.4), 0.04);
  for (const z of [14, 44, spring + 8]) {
    w.quad(u - half + 0.04, u + half - 0.04, z, z + 3, T.iron, 0.045, FINISH.metal);
    if (w.round) for (let k = -4; k <= 4; k++) if (k !== 0) w.tuft(u + (k * (half - 0.1)) / 4.4, z + 1.5, 0.06, 0.018, 0x4a4250, FINISH.metal);
  }
  w.quad(u + 0.16, u + 0.64, 0, 46, shade(T.oak, 0.12), 0.042, { made: 'planks' });
  w.quad(u + 0.16, u + 0.64, 46, 48, T.iron, 0.046);
  w.tuft(u + 0.56, 24, 0.07, 0.035, 0xb8893a, FINISH.metal);
  for (const s of [-1, 1] as const) wallLamp(w, u + s * (half + 0.45), 56, T.iron);
}

// The exchange's dead glass rising from the keep, thirty-one floors with a light left on here and there.
function exchange(g: G, b: CityBuilding, r: Rect): void {
  const T = GATE_TOWER;
  const glass = grown(r, -T.glassInset);
  const c = coat(T.glass, 'curtain');
  mass(g, glass, T.keep, b.height, c, lit(T.glass, 0.1), ['under']);
  for (const w of wallsOf(g, glass, c)) {
    for (let z = T.keep + T.floor, f = 0; z < b.height - 6; z += T.floor, f++) {
      if (w.round || f % 3 === 0) w.quad(w.a, w.b, z - 0.6, z + 0.6, T.steel, 0.01, FINISH.metal);
      if (dice(b.seed, f, w.side.length) < 0.12) {
        const u = w.a + 0.3 + dice(b.seed, f, 3) * (w.long - 0.9);
        w.quad(u, u + 0.42, z + 1.5, z + T.floor - 1.5, T.lamp, 0.012, FINISH.glow);
      }
    }
    const n = Math.max(3, Math.round(w.long / (w.round ? 0.55 : 1.1)));
    for (let i = 0; i <= n; i++) w.box(Math.max(w.a, w.a + (i * w.long) / n - 0.015), Math.min(w.b, w.a + (i * w.long) / n + 0.015), T.keep, b.height - 6, 0.04, coat(T.steel, 'metal'), { hidden: ['top', 'under'] });
    if (w.side === 'east' || w.side === 'west') {
      w.quad(w.mid - 1.2, w.mid + 1.2, b.height - 40, b.height - 18, T.paused, 0.05, FINISH.glow);
      w.quad(w.mid - 1.12, w.mid + 1.12, b.height - 32, b.height - 26, lit(T.paused, 0.4), 0.055, FINISH.glow);
    }
  }
  band(g, glass, b.height - 6, b.height, 0.05, T.steel, 'metal');
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  post(g, cx, cy, b.height, b.height + 90, 0.06, 0x9a9aa0, 'metal');
  tuft(g, [cx, cy, b.height + 92], 0.08, T.paused, FINISH.glow);
}

// Lobby windows the exchange cut into the old stone, where its terminals still glow.
function lobby(w: Wall, u: number): void {
  const T = GATE_TOWER;
  const sill = 16;
  w.poly(arched(u - T.lobbyHalf, u + T.lobbyHalf, sill - 2, 60, 24), T.dressing, 0.012, { made: 'ashlar' });
  w.poly(arched(u - 0.52, u + 0.52, sill, 60, 20), T.lobby, 0.016);
  for (const k of [-0.25, 0.25]) {
    w.box(u + k - 0.12, u + k + 0.12, sill, sill + 16, 0.03, coat(0x3a4250, 'metal'), { from: 0.017 });
    w.quad(u + k - 0.1, u + k + 0.1, sill + 18, sill + 32, T.screen, 0.024, FINISH.glow);
    w.quad(u + k - 0.08, u + k + 0.08, sill + 23, sill + 26, T.paused, 0.026, FINISH.glow);
  }
  w.poly(arched(u - 0.52, u + 0.52, sill, 60, 20), 0xa9d0d4, 0.04, FINISH.glass, 0.28);
  for (const k of [-0.18, 0.18]) w.quad(u + k - 0.012, u + k + 0.012, sill, 74, T.iron, 0.045);
  w.box(u - 0.6, u + 0.6, sill - 3, sill, 0.07, T.dressing);
}

/** The Gate Tower: the old stone keep with round towers, arrow slits and battlements round a great oak door, and the dead exchange's glass over it. */
const gateTower: Style = ({ g, b, r }) => {
  const T = GATE_TOWER;
  const c = coat(T.stone, 'ashlar');
  const keep = grown(r, -T.keepIn);
  const { radius } = T.drum;
  mass(g, keep, 0, T.keep, c, shade(T.stone, 0.05));
  band(g, keep, 0, 14, 0.06, shade(T.stone, 0.14), 'ashlar');
  for (const w of wallsOf(g, keep, c)) {
    if (!w.round) for (let z = 18; z < 44; z += 9) w.quad(w.a, w.b, z, z + 1.2, shade(T.stone, 0.24), 0.004);
    if (w.side === 'south' || w.side === 'north') {
      if (w.side === 'south' || w.round) gate(w);
      for (const s of [-1, 1] as const) arrowSlit(w, w.mid + s * 2.05, 104);
    } else {
      const clear = r.y1 - radius * 2 - T.lobbyHalf - 0.05;
      const lobbies = TERMINALS.filter((t) => t.east === (w.side === 'east')).map((t) => Math.min(t.at.y, clear));
      for (const y of lobbies) lobby(w, y);
      for (const u of [w.mid - 1.2, w.mid + 1.2]) arrowSlit(w, u, 66);
      for (const u of [...lobbies, w.mid]) arrowSlit(w, u, 110);
    }
    const n = Math.max(4, Math.round(w.long / (w.round ? 0.42 : 0.84)));
    for (let i = 0; i < n; i++) {
      const u = w.a + ((i + 0.5) * w.long) / n;
      if (w.round) w.box(u - 0.07, u + 0.07, T.keep - 18, T.keep - 6, 0.16, c, { hidden: ['top'] });
      else w.quad(u - 0.07, u + 0.07, T.keep - 18, T.keep - 6, shade(T.stone, 0.18), 0.01);
    }
    w.box(w.a - 0.17, w.b + 0.17, T.keep - 6, T.keep, 0.17, c, { top: lit(T.stone, 0.14) });
  }
  const corners = inRound(g) ? [keep.x0 + 0.12, keep.x1 - 0.12] : [keep.x1 - 0.12];
  for (const x of corners) bartizan(g, x, keep.y0 + 0.12);
  exchange(g, b, r);
  for (const w of wallsOf(g, grown(keep, 0.17), c)) crenels(w, T.keep, T.battlement, 0.55);
  for (const x of [r.x0 + radius, r.x1 - radius]) drumTower(g, x, r.y1 - radius, b.seed + x);
  // A banner on a pole over the gate.
  const mid = (r.x0 + r.x1) / 2;
  post(g, mid, keep.y1 - 0.08, T.keep, T.keep + 56, 0.016, 0x8a8478, 'metal');
  flag(g, mid + 0.02, keep.y1 - 0.08, T.keep + 54, 0.8, 18, T.banner.field, T.banner.stripe);
};

const STYLES: Readonly<Partial<Record<CityBuilding['kind'], Style>>> = { mintHall, hospital: drawHospital, cityHall, chapel, arcade, fishMarket: fishHall, gateTower };

// How high over the ground each landmark's drawing reaches, in art pixels: a flag, a cross, a vane or a mast.
const TOPS: Readonly<Partial<Record<CityBuilding['kind'], (b: CityBuilding) => number>>> = {
  mintHall: mintTop,
  hospital: hospitalTop,
  cityHall: () => CITY_HALL.clock.top + CITY_HALL.cupola.high + 8 + CITY_HALL.cupola.ring * ROUND * CITY_HALL.cupola.dome + CITY_HALL.flag.pole + 2,
  chapel: () => CHAPEL.tower.belfry + 4 + CHAPEL.tower.spire + 36,
  arcade: () => ARCADE.wheel.axle + ARCADE.wheel.radius * ROUND * 1.06,
  fishMarket: () => FISH_HALL.wall + FISH_HALL.rise + 40,
  gateTower: (b) => b.height + 94,
};

/** The height in art pixels the highest part of a landmark's drawing reaches; null for a building without a style here. */
export const landmarkTop = (b: CityBuilding): number | null => TOPS[b.kind]?.(b) ?? null;

/** Whether a landmark is built in a style of its own here, all the way round. */
export const hasLandmarkStyle = (b: CityBuilding): boolean => STYLES[b.kind] !== undefined;

/** Draws a landmark in its own style; false if it has none here. */
export function drawLandmark(job: LandmarkJob): boolean {
  const style = STYLES[job.b.kind];
  if (style === undefined) return false;
  style(job);
  return true;
}
