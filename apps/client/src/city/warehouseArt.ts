// The Reef Docks' warehouses, no two alike: the terminal's transit shed, the harbour office, a cannery under a sawtooth
// roof, a twin-gabled bond store, a tarred net loft, the ice works, the boatwright's, a lorry depot, the ropeworks and the
// old store somebody films in.
import type { CityBuilding } from '@byzantine-council/shared/city';
import { P, prism } from '../game/isoShapes.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { outOf, solidOf, type Material } from '../game/solid.js';
import { TALL, at, drum, fill, rod, slab, toned, type G } from './scrapShapes.js';
import {
  archedWindow, archway, bayDoors, brickwork, canopy, casement, corrugated, covered, downpipe, footing, hoist, nameBand, panels, rollerDoor, rooflight, roundel, sheeting, sideDoor,
  slates, slope, wallsOf, weatherboard, type Face, type Plan,
} from './shedKit.js';

const S = ART_SCALE;
const CREAM = 0xf1e8d4;
const SLATE = 0x66707c;

type Build = (g: G, plan: Plan, high: number, seed: number) => void;

// The triangle of wall under a gable, filled course by course so it matches the wall below.
function gable(f: Face, a: number, e: number, z: number, rise: number, color: number, made: Material): void {
  outOf(made, () => { f.poly([[a, z], [e, z], [(a + e) / 2, z + rise]], color); });
}

// A course of pale stone right round the walls.
function stringCourse(f: Face, z0: number, z1: number, color: number): void {
  outOf('stone', () => { f.quad(f.from, f.to, z0, z1, color, 1, 0.018); });
}

/** A roof whose ridge runs north and south, so its gable faces the street. */
function gabledNorthSouth(g: G, { x0, y0, x1, y1 }: Plan, z: number, rise: number, color: number, over = 0.12): { readonly west: ReturnType<typeof slope>; readonly east: ReturnType<typeof slope> } {
  const mid = (x0 + x1) / 2;
  const [n, s] = [y0 - over, y1 + over];
  const lip = (rise * over) / (mid - x0);
  const west = slope(g, [mid, s, z + rise], [mid, n, z + rise], [x0 - over, n, z - lip], [x0 - over, s, z - lip], lit(color, 0.14));
  const east = slope(g, [mid, s, z + rise], [mid, n, z + rise], [x1 + over, n, z - lip], [x1 + over, s, z - lip], shade(color, 0.2));
  return { west, east };
}

/** A roof whose ridge runs west and east, showing the viewer its long south side. */
function gabledEastWest(g: G, { x0, y0, x1, y1 }: Plan, z: number, rise: number, color: number, over = 0.12): { readonly north: ReturnType<typeof slope>; readonly south: ReturnType<typeof slope> } {
  const mid = (y0 + y1) / 2;
  const [w, e] = [x0 - over, x1 + over];
  const lip = (rise * over) / (mid - y0);
  const north = slope(g, [w, mid, z + rise], [e, mid, z + rise], [e, y0 - over, z - lip], [w, y0 - over, z - lip], shade(color, 0.14));
  const south = slope(g, [w, mid, z + rise], [e, mid, z + rise], [e, y1 + over, z - lip], [w, y1 + over, z - lip], lit(color, 0.12));
  return { north, south };
}

// A spinning-top ventilator on a roof.
function ventilator(g: G, x: number, y: number, z: number): void {
  outOf('steel', () => {
    drum(g, x, y, z / TALL, 0.1, 0.12, 0x8b9299);
    drum(g, x, y, z / TALL + 0.12, 0.17, 0.12, 0xb4bac0, 0xd2d6da);
    drum(g, x, y, z / TALL + 0.24, 0.1, 0.05, 0x8b9299, 0xc2c7cc);
  });
}

// A refrigeration unit with two fans on top.
function condenser(g: G, x: number, y: number, z: number, long = 0.9): void {
  slab(g, { at: [x, y, z / TALL], size: [long, 0.56, 0.4] }, 0xc7ccd0, ({ side, quad, disc }) => {
    if (side === 'top') for (const u of [0.27, 0.73]) {
      disc(u, 0.5, 0.19, 0.36, 0x6b7278);
      disc(u, 0.5, 0.15, 0.28, 0x2f353b);
      disc(u, 0.5, 0.04, 0.08, 0x9aa0a6);
    }
    else for (const v of [0.2, 0.36, 0.52, 0.68]) quad(0.08, v, 0.92, v + 0.07, 0x7d858c);
  });
}

// The terminal's transit shed, three doors opening on the crane's apron.
const transitShed: Build = (g, plan, high, seed) => {
  const { south, east } = wallsOf(g, plan);
  const tin = 0x6b8a98;
  for (const f of [south, east]) {
    corrugated(f, 6, high, tin, seed);
    footing(f);
    f.quad(f.from, f.to, high - 21, high - 3, CREAM, 1, 0.016);
    f.quad(f.from, f.to, high - 22, high - 21, 0xc4593f, 1, 0.018);
  }
  for (const [i, mid] of [plan.x0 + 1.2, (plan.x0 + plan.x1) / 2, plan.x1 - 1.2].entries()) rollerDoor(south, mid, 0.72, 42, 0xc4593f, `1${'ABC'.charAt(i)}`);
  canopy(south, plan.x0 + 0.16, plan.x1 - 0.16, 51, 0.5, 0x4b5f6b);
  south.words('PORT CONCORD', (plan.x0 + plan.x1) / 2, high - 17.6, 11, 0x2f4756, 2);
  east.words('GOLDEN BOND', (east.from + east.to) / 2, high - 17.6, 11, 0x2f4756, 2);
  casement(east, 0.5, 1.5, 34, 50, seed);
  casement(east, 2, 3, 34, 50, seed + 1);
  casement(east, 5.2, 6.4, 34, 50, seed + 2);
  sideDoor(east, 4.1, 0xc4593f);
  for (const u of [0.14, 6.76]) downpipe(east, u, high - 2);
  const roof = 0x7f8a92;
  gable(east, 0, east.to, high, 34, mix(tin, CREAM, 0.2), 'ribbed');
  roundel(east, '1', east.to / 2, high + 13, 8, 0xc4593f, CREAM);
  const { north, south: near } = gabledEastWest(g, plan, high, 34, roof);
  sheeting(north, shade(roof, 0.14), 46);
  sheeting(near, lit(roof, 0.12), 46);
  for (const u of [0.12, 0.31, 0.5, 0.69, 0.88]) near.quad(u - 0.028, 0.08, u + 0.028, 0.9, 0xd9e4de, 0.78);
  near.quad(0, 0, 1, 0.04, lit(roof, 0.4));
  for (const k of [0.2, 0.5, 0.8]) ventilator(g, plan.x0 + (plan.x1 - plan.x0) * k, (plan.y0 + plan.y1) / 2, high + 33);
};

// The harbour office: whitewashed, two floors, with a lookout on the roof and the day's signal flags up.
const harbourOffice: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const [wash, navy] = [0xf0e9db, 0x2c4a66];
  for (const f of [south, east]) {
    brickwork(f, 0, high, wash, seed);
    outOf('brick', () => { f.quad(f.from, f.to, 0, 10, navy, 1, 0.016); });
    f.quad(f.from, f.to, 46, 49, navy, 1, 0.02);
    for (const u of [f.from, f.to - 0.1]) for (let z = 10; z < high; z += 8) outOf('stone', () => { f.quad(u, u + 0.1, z + 0.6, z + 5.4, shade(wash, 0.16), 1, 0.018); });
    for (const k of [0.17, 0.39, 0.61, 0.83]) {
      const mid = f.from + (f.to - f.from) * k;
      casement(f, mid - 0.2, mid + 0.2, 54, 71, seed + Math.round(k * 10), navy);
      if (f === south && (k === 0.39 || k === 0.61)) continue;
      casement(f, mid - 0.2, mid + 0.2, 18, 37, seed + Math.round(k * 10) + 3, navy);
    }
  }
  const mid = (x0 + x1) / 2;
  bayDoors(south, mid, 0.3, 2, 34, navy);
  south.jut(mid - 0.5, mid + 0.5, 0, 2, 0.3, 0xb9b0a0);
  canopy(south, mid - 0.56, mid + 0.56, 41, 0.28, navy);
  nameBand(east, 'HARBOUR OFFICE', 0.3, east.to - 0.3, 38, 10, navy, CREAM);
  const rise = 22;
  const tower = { x0: mid - 0.62, y0: (y0 + y1) / 2 - 0.62, x1: mid + 0.62, y1: (y0 + y1) / 2 + 0.62 };
  const over = 0.16;
  const ridge = high + rise;
  const color = SLATE;
  const [tl, tr, br, bl] = [[tower.x0, tower.y0, ridge], [tower.x1, tower.y0, ridge], [tower.x1, tower.y1, ridge], [tower.x0, tower.y1, ridge]] as const;
  slates(slope(g, tl, tr, [x1 + over, y0 - over, high], [x0 - over, y0 - over, high], shade(color, 0.14)), shade(color, 0.14), 1, 6);
  slates(slope(g, tl, bl, [x0 - over, y1 + over, high], [x0 - over, y0 - over, high], lit(color, 0.1)), lit(color, 0.1), 2, 6);
  slates(slope(g, tr, br, [x1 + over, y1 + over, high], [x1 + over, y0 - over, high], shade(color, 0.26)), shade(color, 0.26), 3, 6);
  slates(slope(g, bl, br, [x1 + over, y1 + over, high], [x0 - over, y1 + over, high], lit(color, 0.14)), lit(color, 0.14), 4, 6);
  // The lookout, glass on every side, with a clock under its eaves.
  prism(g, tower.x0, tower.y0, tower.x1, tower.y1, high + rise - 4, 8, wash, wash);
  const look = wallsOf(g, tower);
  for (const f of [look.south, look.east]) {
    f.quad(f.from, f.to, ridge + 4, ridge + 24, navy, 1, 0);
    for (let i = 0; i < 3; i++) f.quad(f.from + 0.05 + i * 0.39, f.from + 0.4 + i * 0.39, ridge + 7, ridge + 21, i === 1 ? 0xffe1a0 : 0x9fc4cd, 1, 0.012);
  }
  const cap: [number, number, number] = [mid, (y0 + y1) / 2, ridge + 42];
  const [w, n, e, s] = [tower.x0 - 0.12, tower.y0 - 0.12, tower.x1 + 0.12, tower.y1 + 0.12];
  const eave = ridge + 24;
  outOf('slates', () => {
    fill(g, lit(color, 0.06), [P(w, n, eave), P(w, s, eave), P(...cap)]);
    fill(g, shade(color, 0.24), [P(e, n, eave), P(e, s, eave), P(...cap)]);
    fill(g, lit(color, 0.18), [P(w, s, eave), P(e, s, eave), P(...cap)]);
  });
  // Signal flags on the mast: what the tide is doing, for those who can read them.
  const mast = (z: number): [number, number, number] => [x0 + 0.5, y1 - 0.5, z / TALL];
  rod(g, mast(high + 4), mast(high + 78), 2, 0xe9e4d8);
  rod(g, [x0 + 0.16, y1 - 0.5, (high + 58) / TALL], [x0 + 0.84, y1 - 0.5, (high + 58) / TALL], 1.5, 0xe9e4d8);
  const flag = (x: number, z: number, a: number, b: number): void => {
    const corner = (u: number, v: number): ReturnType<typeof P> => P(x + u * 0.24, y1 - 0.5, z + v * 10);
    fill(g, a, [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)]);
    fill(g, b, [corner(0, 0.34), corner(1, 0.34), corner(1, 0.68), corner(0, 0.68)]);
  };
  for (const [i, [a, b]] of [[0x2f6fa0, 0xf4efe4], [0xcf4a44, 0xe9c14a], [0xf4efe4, 0xcf4a44]].entries()) {
    flag(x0 + 0.22, high + 46 - i * 12, a ?? CREAM, b ?? CREAM);
    flag(x0 + 0.6, high + 46 - i * 12, b ?? CREAM, a ?? CREAM);
  }
  flag(x0 + 0.52, high + 67, 0xcf4a44, CREAM);
  outOf('brick', () => { prism(g, x1 - 0.75, y0 + 0.5, x1 - 0.45, y0 + 0.8, high + 4, 24, 0x9c5a44, 0x7a4636); });
};

// The old cannery: brick, arched windows and a roof of teeth, each with its glass to the morning.
const cannery: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const brick = 0xa05a44;
  const wall = high - 22;
  for (const f of [south, east]) {
    brickwork(f, 0, wall, brick, seed);
    footing(f, 5);
    stringCourse(f, wall - 4, wall, 0xcdb79a);
  }
  for (const mid of [x0 + 0.72, x0 + 1.86, x1 - 1.86, x1 - 0.72]) archedWindow(south, mid, 0.36, 20, 42, seed);
  rollerDoor(south, (x0 + x1) / 2, 0.66, 44, 0x4f7f78, '79');
  for (const u of [0.7, 2, 3.2]) archedWindow(east, u, 0.36, 20, 42, seed + 3);
  downpipe(south, x0 + 0.14, wall - 4);
  downpipe(south, x1 - 0.14, wall - 4);
  const teeth = 4;
  const wide = (x1 - x0) / teeth;
  for (let i = 0; i < teeth; i++) {
    const [a, b] = [x0 + i * wide, x0 + (i + 1) * wide];
    // Each tooth climbs west to east and stops at a wall of glass.
    const climb = slope(g, [b, y1 + 0.06, wall + 24], [b, y0 - 0.06, wall + 24], [a, y0 - 0.06, wall], [a, y1 + 0.06, wall], lit(SLATE, 0.1));
    slates(climb, lit(SLATE, 0.1), seed + i, 6);
    climb.quad(0, 0, 1, 0.05, lit(SLATE, 0.4));
    outOf('brick', () => { south.poly([[a, wall], [b, wall], [b, wall + 24]], brick, 1, 0.012); });
    if (!south.real) south.poly([[a + 0.5, wall + 1], [b - 0.1, wall + 1], [b - 0.1, wall + 18]], shade(brick, 0.16), 0.5, 0.014);
    const glass = (v0: number, v1: number, z0: number, z1: number, color: number, alpha = 1): void => {
      fill(g, color, [P(b, v1, z0), P(b, v0, z0), P(b, v0, z1), P(b, v1, z1)], alpha);
    };
    glass(y0, y1, wall, wall + 24, 0x3c444c);
    const panes = 8;
    for (let k = 0; k < panes; k++) {
      const [v0, v1] = [y0 + ((y1 - y0) * k) / panes + 0.03, y0 + ((y1 - y0) * (k + 1)) / panes - 0.03];
      glass(v0, v1, wall + 4, wall + 12, mix(0x5d8797, 0x9cbfc6, ((k * 3 + i) % 5) / 5));
      glass(v0, v1, wall + 13, wall + 21, (k + i) % 4 === 0 ? 0xf1c98a : mix(0x6f9cad, 0xb6d2d4, ((k + i) % 3) / 3));
    }
  }
  south.words('HERON CANNERY', (x0 + x1) / 2, wall - 13, 7.4, mix(brick, CREAM, 0.84), 1.5);
  // The boiler chimney.
  const [cx, cy] = [x0 + 0.5, y0 + 0.5];
  outOf('brick', () => { drum(g, cx, cy, wall / TALL, 0.26, 2.1, brick, shade(brick, 0.3), 0.19); });
  outOf('stone', () => { for (const z of [0.5, 1.2, 1.9]) drum(g, cx, cy, wall / TALL + z, 0.265 - z * 0.033, 0.06, 0xcdb79a, 0xcdb79a); });
};

// The bond store: two great gables of brick to the street, hoists in both.
const bondStore: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const brick = 0xb06a4b;
  for (const f of [south, east]) {
    brickwork(f, 0, high, brick, seed);
    footing(f, 7, 0xa59c8e);
    stringCourse(f, 46, 49, 0xd8c4a4);
  }
  const mid = (x0 + x1) / 2;
  const halves = [{ x0, y0, x1: mid, y1 }, { x0: mid, y0, x1, y1 }];
  for (const [i, half] of halves.entries()) {
    const c = (half.x0 + half.x1) / 2;
    bayDoors(south, c, 0.52, 0, 38, 0x3f6656);
    for (const dx of [-1.1, 1.1]) archedWindow(south, c + dx, 0.28, 14, 32, seed + i);
    for (const dx of [-1.1, 1.1]) archedWindow(south, c + dx, 0.28, 56, 72, seed + i + 2);
    bayDoors(south, c, 0.34, 53, 26, 0x3f6656);
  }
  for (const u of [0.8, 2.1, 3.4, 4.7, 6]) {
    archedWindow(east, u, 0.3, 14, 32, seed + 5);
    archedWindow(east, u, 0.3, 56, 72, seed + 6);
  }
  for (const half of halves) {
    const rise = 42;
    const c = (half.x0 + half.x1) / 2;
    const color = 0x70635f;
    const { west, east: far } = gabledNorthSouth(g, half, high, rise, color, 0.1);
    slates(west, lit(color, 0.14), seed, 10);
    slates(far, shade(color, 0.2), seed + 1, 10);
    for (const u of [0.24, 0.6]) rooflight(far, u, u + 0.12, 0.3, 0.6);
    gable(south, half.x0, half.x1, high, rise - 3, brick, 'brick');
    for (let k = 1; k < 9 && !south.real; k++) {
      const inset = ((half.x1 - half.x0) / 2) * (k / 9);
      south.quad(half.x0 + inset, half.x1 - inset, high + k * 4.3 - 0.35, high + k * 4.3 + 0.35, shade(brick, 0.26), 0.55, 0.014);
    }
    for (const [a, e] of [[half.x0 - 0.1, c], [half.x1 + 0.1, c]] as const) south.line(a, high - 3, e, high + rise, 3.2, 0xd8c4a4, 1, 0.11);
    south.poly(archway(c, 0.17, high + 6, high + 12, 6), 0xd8c4a4, 1, 0.02);
    south.poly(archway(c, 0.12, high + 8, high + 12, 4.4), 0x2d3841, 1, 0.024);
    hoist(south, c, high + 22, 22, 0x5b4636);
  }
  nameBand(south, 'BEACON HILL BOND', x0 + 0.5, x1 - 0.5, high - 11, 10, 0x33454f, 0xf0dcae);
  roundel(south, '41', mid, 30, 7.4, CREAM, 0x33454f);
};

// The net loft: tarred boards, white windows, nets hung out of the upper door to dry.
const netLoft: Build = (g, plan, high, seed) => {
  const { x0, x1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const tar = 0x3b3a41;
  for (const f of [south, east]) {
    weatherboard(f, 4, high, tar);
    footing(f, 5);
  }
  const mid = (x0 + x1) / 2;
  bayDoors(south, mid, 0.56, 0, 42, 0xb5483a);
  for (const dx of [-1.28, 1.28]) casement(south, mid + dx - 0.26, mid + dx + 0.26, 18, 38, seed, CREAM);
  for (const dx of [-1.28, 1.28]) casement(south, mid + dx - 0.26, mid + dx + 0.26, 56, 74, seed + 1, CREAM);
  for (const u of [0.7, 2.1, 3.5, 4.9, 6.2]) {
    casement(east, u - 0.26, u + 0.26, 56, 74, seed + 2, CREAM);
    if (u !== 3.5) casement(east, u - 0.26, u + 0.26, 18, 38, seed + 3, CREAM);
  }
  sideDoor(east, 3.5, 0xb5483a);
  const rise = 50;
  const color = 0x6f4a3e;
  const { west, east: far } = gabledNorthSouth(g, plan, high, rise, color, 0.14);
  slates(west, lit(color, 0.14), seed, 12);
  slates(far, shade(color, 0.2), seed + 1, 12);
  rooflight(far, 0.2, 0.3, 0.3, 0.56);
  rooflight(far, 0.62, 0.72, 0.3, 0.56);
  gable(south, x0, x1, high, rise - 3, tar, 'boards');
  for (let z = high + 4.2; z < high + rise - 5 && !south.real; z += 4.2) {
    const inset = ((x1 - x0) / 2) * ((z - high) / (rise - 3));
    south.quad(x0 + inset, x1 - inset, z - 0.9, z, shade(tar, 0.42), 0.9, 0.014);
    south.quad(x0 + inset, x1 - inset, z, z + 0.6, lit(tar, 0.22), 0.7, 0.014);
  }
  for (const [a, e] of [[x0 - 0.14, mid], [x1 + 0.14, mid]] as const) south.line(a, high - 4, e, high + rise, 3.4, CREAM, 1, 0.15);
  bayDoors(south, mid, 0.34, high - 4, 24, 0xb5483a);
  hoist(south, mid, high + 26, 14, 0x55463f);
  // A brown net spilling out of the loft door, corks along its edge.
  const hang = (u: number): number => high - 8 - Math.abs(u) * 18 - 22 * (1 - Math.abs(u) * 0.9);
  for (let i = -4; i < 4; i++) {
    const [a, b] = [i / 4, (i + 1) / 4];
    south.poly([[mid + a * 0.62, hang(a)], [mid + b * 0.62, hang(b)], [mid + b * 0.36, high - 2], [mid + a * 0.36, high - 2]], i % 2 === 0 ? 0x6d7a52 : 0x7c8a5e, 0.86, 0.05);
  }
  for (let i = -4; i <= 4; i++) south.line(mid + (i / 4) * 0.62, hang(i / 4), mid + (i / 4) * 0.36, high - 2, 0.7, 0xb9c19a, 0.8, 0.055);
  for (let i = -4; i <= 4; i++) south.quad(mid + (i / 4) * 0.62 - 0.03, mid + (i / 4) * 0.62 + 0.03, hang(i / 4) - 2, hang(i / 4) + 1, 0xe07a3a, 1, 0.06);
  nameBand(south, 'SALTY BOND', x0 + 0.3, x1 - 0.3, 44.5, 9.4, CREAM, tar);
};

// The ice works: white panels, a snowflake, and cold air machines all over the roof.
const iceWorks: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const blue = 0x2f7fb0;
  for (const f of [south, east]) {
    panels(f, 0, high, 0xe9edec);
    footing(f, 5);
    f.quad(f.from, f.to, high - 9, high - 2, blue, 1, 0.016);
    f.quad(f.from, f.to, high - 12, high - 10.4, 0x8cc4dd, 1, 0.016);
  }
  for (const [i, mid] of [x0 + 1.4, x0 + 3.5].entries()) {
    // A padded dock seal round each door, with strips of clear plastic inside.
    south.quad(mid - 0.66, mid + 0.66, 10, 52, 0x27323b, 1, 0.03);
    south.quad(mid - 0.48, mid + 0.48, 10, 46, 0x9cc9da, 1, 0.034);
    for (let k = 0; k < 8; k++) south.quad(mid - 0.48 + k * 0.12 + 0.1, mid - 0.48 + k * 0.12 + 0.118, 10, 46, 0xe4f4f8, 0.8, 0.036);
    south.jut(mid - 0.6, mid + 0.6, 0, 10, 0.34, 0x9b958b, 0x6f7a80);
    for (const u of [-0.5, 0.5]) south.jut(mid + u - 0.07, mid + u + 0.07, 3, 9, 0.4, 0x2a282e);
    roundel(south, String(i + 1), mid, 59.5, 5, blue, 0xffffff);
  }
  south.words('ICE', x1 - 1.3, 22, 28, blue, 4.4);
  south.line(x1 - 2.06, 14, x1 - 0.52, 14, 2, 0x8cc4dd);
  sideDoor(east, 0.7, blue);
  casement(east, 1.6, 2.5, 22, 36, seed);
  // A snowflake on the end wall.
  const [fu, fz] = [2.9, 54];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const [du, dz] = [(Math.cos(a) * 11) / 39, Math.sin(a) * 11];
    east.line(fu - du, fz - dz, fu + du, fz + dz, 2.2, blue);
    for (const k of [-0.6, 0.6]) for (const turn of [0.7, -0.7]) {
      const b = a + turn + (k < 0 ? Math.PI : 0);
      east.line(fu + du * k, fz + dz * k, fu + du * k + (Math.cos(b) * 4) / 39, fz + dz * k + Math.sin(b) * 4, 1.6, blue);
    }
  }
  prism(g, x0, y0, x1, y1, high, 5, shade(0xe9edec, 0.06), 0xc3c9ca);
  prism(g, x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12, high + 2, 0.5, 0xa8b0b2, 0xa8b0b2);
  for (const [x, y] of [[x0 + 1, y0 + 0.9], [x0 + 2.3, y0 + 0.9], [x0 + 3.6, y0 + 0.9], [x0 + 1, y0 + 2], [x0 + 2.3, y0 + 2]] as const) condenser(g, x, y, high + 3);
  for (const y of [y0 + 1.45, y0 + 2.5]) rod(g, [x0 + 0.5, y, (high + 8) / TALL], [x1 - 1.6, y, (high + 8) / TALL], 2.2, 0xd2d8da);
  outOf('steel', () => {
    drum(g, x1 - 0.95, y0 + 1.3, (high + 3) / TALL, 0.5, 0.8, 0xdfe5e6);
    drum(g, x1 - 0.95, y0 + 1.3, (high + 3) / TALL + 0.8, 0.5, 0.12, 0xb9c2c5, 0xd2d8da, 0.2);
  });
  ventilator(g, x0 + 0.7, y1 - 0.6, high + 3);
};

// The boatwright's: a green tin arch of a shed, one wide door open on a hull in the blocks.
const boatwright: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const tin = 0x5f7f68;
  const wall = high - 24;
  for (const f of [south, east]) {
    corrugated(f, 5, wall, tin, seed);
    footing(f, 5);
  }
  const mid = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const rise = 34;
  const steps = 12;
  const arc = (i: number): readonly [number, number] => {
    const a = Math.PI - (i / steps) * Math.PI;
    return [mid + Math.cos(a) * (half + 0.08), wall + Math.sin(a) * rise];
  };
  outOf('ribbed', () => { south.poly([...Array.from({ length: steps + 1 }, (_, i) => arc(i))], tin, 1, 0.008); });
  for (let i = 0; i < steps; i++) {
    const [a, b] = [arc(i), arc(i + 1)];
    const tilt = Math.PI - ((i + 0.5) / steps) * Math.PI;
    const color = toned(tin, [Math.cos(tilt) * 0.8, 0, Math.sin(tilt)]);
    const strip = slope(g, [a[0], y1 + 0.1, a[1]], [a[0], y0 - 0.1, a[1]], [b[0], y0 - 0.1, b[1]], [b[0], y1 + 0.1, b[1]], color);
    if (!covered(strip, 'seams', color)) for (let k = 1; k < 20; k++) strip.quad(k / 20 - 0.006, 0, k / 20 + 0.006, 1, shade(color, 0.2), 0.8);
    if (i === 7 || i === 8) for (const k of [0.16, 0.44, 0.72]) strip.quad(k, 0.06, k + 0.12, 0.94, 0xd9e4de, 0.8);
  }
  // Inside: warm light, the planked hull, a stage and the flare of somebody welding.
  const [a, e] = [mid - 1.3, mid + 1.3];
  south.quad(a - 0.08, e + 0.08, 0, 60, 0x39433d, 1, 0.02);
  south.quad(a, e, 0, 56, 0x3a2c28, 1, 0.025);
  south.quad(a, e, 0, 30, 0x6a4a36, 0.7, 0.027);
  south.poly([[mid - 0.95, 40], [mid + 1.02, 44], [mid + 0.8, 18], [mid + 0.1, 11], [mid - 0.62, 16]], 0x9c3f34, 1, 0.03);
  south.poly([[mid - 0.95, 40], [mid + 1.02, 44], [mid + 0.93, 34], [mid - 0.84, 31]], 0xe9e0cc, 1, 0.032);
  for (const k of [0.2, 0.42, 0.64]) south.line(mid - 0.9 + k * 0.2, 40 - k * 24, mid + 0.98 - k * 0.2, 44 - k * 26, 0.8, 0x5c221c, 0.8, 0.034);
  for (const u of [-0.5, 0.1, 0.66]) south.line(mid + u, 0, mid + u * 0.9, 15, 3, 0x8f6a45, 1, 0.036);
  for (const z of [22]) south.quad(a, a + 0.5, z, z + 2, 0xb08a5a, 1, 0.038);
  for (const u of [a + 0.08, a + 0.42]) south.line(u, 0, u, 22, 1.4, 0xb08a5a, 1, 0.038);
  const spark = south.at(mid + 0.62, 20, 0.05);
  for (const [k, c, alpha] of [[17, 0xbfe6ff, 0.16], [9, 0xe6f6ff, 0.36], [3.4, 0xffffff, 1]] as const) {
    g.fillStyle(c, alpha);
    g.fillCircle(spark.x, spark.y, k * S);
  }
  nameBand(south, 'BOATWRIGHT', mid - 1.32, mid + 1.32, 60.6, 10.5, 0xe9c46a, 0x33403a);
  roundel(east, '98', 1.86, 31, 6.4, CREAM, 0x33403a);
  casement(east, 0.6, 1.4, 22, 38, seed);
  casement(east, 2.3, 3.1, 22, 38, seed + 1);
  drum(g, x1 - 0.6, y0 + 0.7, (wall + 8) / TALL, 0.1, 1.06, 0x7d8288);
  drum(g, x1 - 0.6, y0 + 0.7, (wall + 8) / TALL + 1.06, 0.16, 0.07, 0x5b6066, 0x7d8288);
};

// The lorry depot: pale sheeting, a huge number, three docks and a roof of sun panels.
const depot: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const orange = 0xd9722f;
  for (const f of [south, east]) {
    corrugated(f, 5, high, 0xc9cdcb, seed, 0.11);
    footing(f);
    f.quad(f.from, f.to, high - 14, high, 0x3f4d57, 1, 0.016);
    f.quad(f.from, f.to, high - 17.4, high - 14, orange, 1, 0.018);
  }
  for (const [i, mid] of [x0 + 2.9, x0 + 4.5, x0 + 6.1].entries()) {
    rollerDoor(south, mid, 0.52, 40, i === 1 ? 0x8d9499 : orange, String(i + 1));
    south.jut(mid - 0.5, mid + 0.5, 46, 49, 0.36, 0x3f4d57);
  }
  south.words('4', x0 + 1, 12, 46, orange, 7);
  south.words('ROPEWALK FREIGHT', (x0 + x1) / 2, high - 11, 7.6, 0xf1ede3, 1.7);
  casement(east, 0.4, 2.8, 20, 34, seed, 0x3f4d57);
  casement(east, 0.4, 2.8, 42, 56, seed + 1, 0x3f4d57);
  sideDoor(east, 3.4, orange);
  roundel(east, '4', 5.2, 38, 15, 0xf1ede3, orange);
  prism(g, x0, y0, x1, y1, high, 5, 0x3f4d57, 0xb9bfbe);
  prism(g, x0 + 0.14, y0 + 0.14, x1 - 0.14, y1 - 0.14, high + 2.5, 0.5, 0x9fa7a7, 0x9fa7a7);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const [x, y] = [x0 + 0.5 + i * 1.05, y0 + 0.6 + j * 1.5];
      fill(g, 0x24183c, [P(x + 0.06, y + 1.12, high + 3), P(x + 0.98, y + 1.12, high + 3), P(x + 0.98, y + 1.24, high + 3), P(x + 0.06, y + 1.24, high + 3)], 0.28);
      const sun = slope(g, [x, y, high + 15], [x + 0.92, y, high + 15], [x + 0.92, y + 1.1, high + 4], [x, y + 1.1, high + 4], 0x2d4a68);
      for (const k of [0.25, 0.5, 0.75]) sun.quad(k - 0.012, 0, k + 0.012, 1, 0x7f9db4, 0.7);
      for (const k of [0.33, 0.66]) sun.quad(0, k - 0.012, 1, k + 0.012, 0x7f9db4, 0.7);
      sun.quad(0.06, 0.06, 0.2, 0.94, 0xa9c8da, 0.22);
    }
  }
  for (const [x, y] of [[x0 + 5.3, y0 + 1], [x0 + 5.3, y0 + 2.6], [x0 + 5.3, y0 + 4.2], [x0 + 1.1, y0 + 4.9], [x0 + 2.8, y0 + 4.9]] as const) {
    prism(g, x - 0.42, y - 0.36, x + 0.42, y + 0.36, high + 3, 4, 0xd7dbd9, 0xd7dbd9);
    prism(g, x - 0.36, y - 0.3, x + 0.36, y + 0.3, high + 7, 2.4, 0xa9cbd0, 0xd6ebe9);
  }
  condenser(g, x1 - 1, y1 - 0.9, high + 3, 1.1);
};

// The ropeworks: a long brick hall under a bowed roof, its end wall one great half-round window.
const ropeworks: Build = (g, plan, high, seed) => {
  const { x0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const brick = 0x9a6a50;
  const wall = high - 26;
  for (const f of [south, east]) {
    brickwork(f, 0, wall, brick, seed);
    footing(f, 5);
    stringCourse(f, wall - 3.4, wall, 0xcdb79a);
  }
  outOf('brick', () => { for (let u = x0 + 0.06; u < x1 - 0.1; u += 1.14) south.jut(u, u + 0.12, 5, wall - 3.4, 0.07, shade(brick, 0.06), 0xcdb79a); });
  for (const i of [0, 1, 4, 5]) casement(south, x0 + 0.34 + i * 1.14, x0 + 1.02 + i * 1.14, 18, 44, seed + i);
  rollerDoor(south, x0 + 3.5, 0.86, 44, 0x6d5a78, '14');
  const mid = east.to / 2;
  const [half, rise, steps] = [mid + 0.06, 34, 12];
  const arc = (i: number): readonly [number, number] => {
    const a = (i / steps) * Math.PI;
    return [mid - Math.cos(a) * half, wall + Math.sin(a) * rise];
  };
  const roof = 0x8b5d4a;
  for (let i = steps - 1; i >= 0; i--) {
    const [a, b] = [arc(i), arc(i + 1)];
    const tilt = ((i + 0.5) / steps) * Math.PI;
    const color = toned(roof, [0, Math.cos(tilt), Math.sin(tilt)]);
    const [ya, yb] = [y1 - a[0], y1 - b[0]];
    const strip = slope(g, [x0 - 0.12, yb, b[1]], [x1 + 0.12, yb, b[1]], [x1 + 0.12, ya, a[1]], [x0 - 0.12, ya, a[1]], color);
    if (!covered(strip, 'seams', color)) for (let k = 1; k < 36; k++) strip.quad(k / 36 - 0.0025, 0, k / 36 + 0.0025, 1, shade(color, 0.24), 0.8);
    if (i === 3 || i === 4) for (const k of [0.1, 0.34, 0.58, 0.82]) strip.quad(k, 0.06, k + 0.09, 0.94, 0xd9e4de, 0.8);
  }
  outOf('brick', () => { east.poly(Array.from({ length: steps + 1 }, (_, i) => arc(i)), mix(brick, 0xcdb79a, 0.14), 1, 0.13); });
  // The window: spokes and rings of glass, half a wheel.
  const wheel = (k: number, i: number): readonly [number, number] => {
    const a = (i / 10) * Math.PI;
    return [mid - Math.cos(a) * half * k, wall + Math.sin(a) * rise * k];
  };
  east.poly(Array.from({ length: 11 }, (_, i) => wheel(0.84, i)), 0x2d3841, 1, 0.135);
  for (let i = 0; i < 10; i++) {
    for (const [k0, k1] of [[0.08, 0.44], [0.47, 0.8]] as const) {
      east.poly([wheel(k0, i + 0.08), wheel(k0, i + 0.92), wheel(k1, i + 0.92), wheel(k1, i + 0.08)], (i * 3 + (k0 > 0.2 ? 1 : 0)) % 7 === 0 ? 0xffcf82 : mix(0x6f9cad, 0xb0ced2, ((i * 2) % 5) / 5), 1, 0.14);
    }
  }
  nameBand(east, 'MARLINSPIKE ROPES', 0.14, east.to - 0.14, wall - 13, 10, 0x33454f, 0xf0dcae);
  for (const u of [0.8, 2.9]) archedWindow(east, u, 0.3, 16, 34, seed + 9);
};

// The old store: shutters rusted shut, boards on the windows, and a studio door round the side with its red light on.
const oldStore: Build = (g, plan, high, seed) => {
  const { x0, y0, x1, y1 } = plan;
  const { south, east } = wallsOf(g, plan);
  const brick = 0x8f5f4e;
  for (const f of [south, east]) {
    brickwork(f, 0, high, brick, seed);
    footing(f, 5);
    stringCourse(f, high - 5, high - 1.6, 0xb7a488);
  }
  const mid = (x0 + x1) / 2;
  south.words('LINDQVIST', mid, high - 20, 12, mix(brick, CREAM, 0.36), 2.2);
  rollerDoor(south, mid, 0.74, 44, 0x7a6a62);
  // What the kids painted over it one night.
  for (const [color, width, dx, dz] of [[0x2a2430, 5.4, 0.03, -1.4], [0x46c0b4, 4.4, 0, 0], [0xf6f0dc, 1, -0.01, 0.8]] as const) south.words('HODL', mid + dx, 14 + dz, 17, color, width);
  for (const dx of [-1.42, 1.42]) {
    south.poly(archway(mid + dx, 0.28, 18, 36, 8), 0x2d2a2e, 1, 0.02);
    for (const z of [20, 27, 34]) outOf('wood', () => { south.poly([[mid + dx - 0.32, z], [mid + dx + 0.32, z + 2], [mid + dx + 0.32, z + 6], [mid + dx - 0.32, z + 4]], 0xa98254, 1, 0.026); });
  }
  // Round the side: the studio door faces the road, a camera over it and the light that says keep out.
  const door = east.to / 2 + 0.05;
  sideDoor(east, door, 0x7a4fb0, 36);
  nameBand(east, 'ON AIR', door - 0.42, door + 0.42, 47, 9, 0xd03a34, 0xfff2e2);
  const glow = east.at(door, 51, 0.1);
  g.fillStyle(0xff5a48, 0.16);
  g.fillCircle(glow.x, glow.y, 25 * S);
  for (const [a, c] of [[0.4, 0xf2b63c], [2.85, 0xe0568a]] as const) {
    east.quad(a, a + 0.62, 18, 44, shade(c, 0.5), 1, 0.02);
    east.quad(a + 0.03, a + 0.59, 19.4, 42.6, c, 1, 0.025);
    east.poly(Array.from({ length: 14 }, (_, i) => [a + 0.31 + (Math.cos((i / 14) * Math.PI * 2) * 7.4) / 39, 33 + Math.sin((i / 14) * Math.PI * 2) * 7.4] as const), CREAM, 1, 0.03);
    east.quad(a + 0.08, a + 0.54, 21.6, 24, 0x2a2430, 1, 0.03);
  }
  east.words('B', 0.71, 29.4, 7.4, 0xb9701c, 1.6);
  east.words('B', 3.16, 29.4, 7.4, 0x8a2a58, 1.6);
  const roof = 0x6d6058;
  outOf('brick', () => { prism(g, x0, y0, x1, y1, high, 6, 0x9c8a74, roof); });
  prism(g, x0 + 0.12, y0 + 0.12, x1 - 0.12, y1 - 0.12, high + 3, 0.5, roof, shade(roof, 0.14));
  for (const [x, y, w, d, c] of [[x0 + 0.5, y0 + 0.5, 1, 0.8, 0x7c8a66], [x0 + 1.9, y0 + 1.8, 1.3, 0.9, 0x5d524c], [x0 + 0.7, y0 + 2.4, 0.8, 0.7, 0x86785f]] as const) fill(g, c, [P(x, y, high + 3.6), P(x + w, y, high + 3.6), P(x + w, y + d, high + 3.6), P(x, y + d, high + 3.6)], 0.6);
  // A dish and a mast, for the livestream.
  const dish: [number, number, number] = [x1 - 0.9, y0 + 1.2, (high + 22) / TALL];
  rod(g, [dish[0], dish[1], (high + 4) / TALL], dish, 2.2, 0x6b6f76);
  const p = at(...dish);
  for (const [k, c, dx] of [[13, 0x8d9298, 1.6], [12, 0xe9e7e0, 0], [8.6, 0xcfcdc6, 1]] as const) {
    g.fillStyle(c, 1);
    g.fillEllipse(p.x + dx * S, p.y + dx * 0.6 * S, k * 1.5 * S, k * 1.9 * S);
  }
  rod(g, dish, [dish[0] - 0.2, dish[1] + 0.32, dish[2] + 0.06], 1.2, 0x4a4e55);
  rod(g, [x0 + 0.7, y0 + 0.8, (high + 4) / TALL], [x0 + 0.7, y0 + 0.8, (high + 58) / TALL], 1.8, 0x6b6f76);
  for (const z of [36, 44, 52]) rod(g, [x0 + 0.42, y0 + 0.8, (high + z) / TALL], [x0 + 0.98, y0 + 0.8, (high + z) / TALL], 1.1, 0x8b9096);
  prism(g, x0 + 1.5, y0 + 0.5, x0 + 2.2, y0 + 1.1, high + 3, 11, 0xa9adb0, 0xc7cacc);
};

const BUILDS: Readonly<Record<number, Build>> = { 1: transitShed, 2: harbourOffice, 4: cannery, 5: bondStore, 6: netLoft, 7: iceWorks, 8: boatwright, 9: depot, 10: ropeworks, 11: oldStore };
// What each is made of under its paint, and how far its walls stop short of its full height, in art pixels.
const CORES: Readonly<Record<number, readonly [color: number, short: number, made: Material]>> = {
  1: [0x6b8a98, 0, 'ribbed'], 2: [0xf0e9db, 0, 'brick'], 4: [0xa05a44, 22, 'brick'], 5: [0xb06a4b, 0, 'brick'], 6: [0x3b3a41, 0, 'boards'], 7: [0xe9edec, 0, 'steel'],
  8: [0x5f7f68, 24, 'ribbed'], 9: [0xc9cdcb, 0, 'ribbed'], 10: [0x9a6a50, 26, 'brick'], 11: [0x8f5f4e, 0, 'brick'],
};

/** Draws one of the docks' warehouses by its number. */
export function drawDockWarehouse(g: G, b: CityBuilding, plan: Plan): void {
  const [color, short, made] = CORES[b.seed] ?? [0xc9cdcb, 0, 'ribbed'];
  // In 3D its walls are painted on something solid, so no light shows through where two of them meet.
  outOf(made, () => { solidOf(g)?.box(plan.x0, plan.y0, plan.x1, plan.y1, 0, b.height - short, color, shade(color, 0.3)); });
  (BUILDS[b.seed] ?? depot)(g, plan, b.height, b.seed);
}
