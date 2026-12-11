import type Phaser from 'phaser';
import { shopTradeOf, type CityBuilding, type ShopTrade } from '@byzantine-council/shared/city';
import { P, fan, prism } from '../beach/beachArt.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';

type Graphics = Phaser.GameObjects.Graphics;

interface Footprint {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

type Face = (along: number, height: number) => ReturnType<typeof P>;

const STEEL = 0x334452;
const GLASS = 0x78adb3;
const STONE = 0xf1e3cd;
const TIMBER = 0xa76d51;
const CREAM = 0xfaf1df;
const FLOWERS = [0xf2708a, 0xffd36e, 0xf6f0e4, 0xe0525a] as const;
const SHOP_TRIM: Readonly<Record<ShopTrade, number>> = {
  tailor: 0x814459,
  barber: 0x46608a,
  hats: 0x4e7659,
  surf: 0x458a91,
  cafe: 0xaa654c,
};

function plane(g: Graphics, face: Face, a: number, b: number, sill: number, head: number, color: number): void {
  fan(g, color, [face(a, sill), face(b, sill), face(b, head), face(a, head)]);
}

function front(rect: Footprint): Face {
  return (u, z) => P(u, rect.y1 + 0.009, z);
}

function side(rect: Footprint): Face {
  return (u, z) => P(rect.x1 + 0.009, u, z);
}

// Projected glazing with dark frames, individually shaded bays and a shared reflection across them.
function glazing(g: Graphics, face: Face, a: number, b: number, sill: number, head: number, tint: number, panes: number): void {
  if (b - a < 0.22 || head - sill < 9) return;
  const width = (b - a) / panes;
  plane(g, face, a, b, sill, head, STEEL);
  for (let i = 0; i < panes; i++) {
    const left = a + i * width + 0.025;
    const right = a + (i + 1) * width - 0.025;
    const color = mix(tint, 0xffe7ba, (i % 3) * 0.045);
    plane(g, face, left, right, sill + 2, head - 2, color);
    fan(g, 0xf3f6df, [face(left, head - 10), face(right, head - 6), face(right, head - 3), face(left, head - 7)], 0.35);
    plane(g, face, left, right, sill + 2, sill + 5, shade(color, 0.24));
  }
}

// Upper-floor windows set into the wall: a cream surround, glass with a glint, a sill, louvred shutters and the odd flower box.
function punchedWindows(g: Graphics, face: Face, a: number, b: number, sill: number, head: number, glass: number, shutter: number, seed: number, shaded: boolean): void {
  const span = b - a;
  if (span < 0.6 || head - sill < 12) return;
  const bays = Math.max(1, Math.floor(span / 0.7));
  const bay = span / bays;
  const half = Math.min(0.15, bay * 0.22);
  const dim = (color: number): number => (shaded ? shade(color, 0.14) : color);
  const frame = dim(CREAM);
  const louvre = dim(shutter);
  for (let i = 0; i < bays; i++) {
    const c = a + bay * (i + 0.5);
    plane(g, face, c - half - 0.03, c + half + 0.03, sill - 1, head + 3, frame);
    plane(g, face, c - half, c + half, sill + 1, head, dim(glass));
    plane(g, face, c - 0.012, c + 0.012, sill + 1, head, frame);
    fan(g, 0xf3f6df, [face(c - half, head - 9), face(c + half, head - 4), face(c + half, head - 1), face(c - half, head - 6)], 0.3);
    plane(g, face, c - half - 0.05, c + half + 0.05, sill - 3, sill, shade(frame, 0.2));
    for (const [l, r] of [[c - half - 0.13, c - half - 0.035], [c + half + 0.035, c + half + 0.13]] as const) {
      plane(g, face, l, r, sill + 1, head, louvre);
      for (let z = sill + 4; z < head - 2; z += 4) plane(g, face, l + 0.012, r - 0.012, z, z + 1.1, shade(louvre, 0.22));
    }
    if ((seed + i) % 2 !== 0) continue;
    plane(g, face, c - half - 0.02, c + half + 0.02, sill - 8, sill - 3, dim(0x7a5236));
    for (let k = 0; k < 4; k++) {
      const at = face(c - half + 0.04 + k * ((2 * half - 0.08) / 3), sill - 2 + (k % 2) * 1.5);
      g.fillStyle(dim(k % 2 === 0 ? 0x5d875d : (FLOWERS[(seed + i + k) % FLOWERS.length] ?? CREAM)), 1);
      g.fillCircle(at.x, at.y, 2.4 * ART_SCALE);
    }
  }
}

// Corner pilasters and a darker plinth frame the walls, so a shop reads as built rather than as a box.
function frameWalls(g: Graphics, rect: Footprint, height: number, wall: number): void {
  const trim = mix(wall, CREAM, 0.55);
  const f = front(rect);
  const s = side(rect);
  plane(g, f, rect.x0, rect.x1, 0, 4, shade(wall, 0.32));
  plane(g, s, rect.y0, rect.y1, 0, 4, shade(wall, 0.42));
  plane(g, f, rect.x0, rect.x0 + 0.09, 0, height, lit(trim, 0.04));
  plane(g, f, rect.x1 - 0.09, rect.x1, 0, height, lit(trim, 0.04));
  plane(g, s, rect.y1 - 0.09, rect.y1, 0, height, shade(trim, 0.18));
  plane(g, s, rect.y0, rect.y0 + 0.09, 0, height, shade(trim, 0.18));
}

// A projecting cornice under the roof edge, with the shadow it casts on the wall below.
function cornice(g: Graphics, rect: Footprint, z: number, wall: number): void {
  const trim = mix(wall, CREAM, 0.65);
  plane(g, front(rect), rect.x0, rect.x1, z - 10, z - 7, shade(wall, 0.28));
  plane(g, side(rect), rect.y0, rect.y1, z - 10, z - 7, shade(wall, 0.4));
  body(g, { x0: rect.x0 - 0.035, y0: rect.y0 - 0.035, x1: rect.x1 + 0.035, y1: rect.y1 + 0.035 }, z - 7, 7, trim, lit(trim, 0.12));
}

// Roof clutter on capped roofs: an air-conditioning unit with its fan and a vent stack.
function roofKit(g: Graphics, rect: Footprint, z: number, seed: number): void {
  const { x0, x1, y0 } = rect;
  if (x1 - x0 < 1.4) return;
  const ax = seed % 2 === 0 ? x0 + 0.35 : x1 - 0.85;
  body(g, { x0: ax, x1: ax + 0.5, y0: y0 + 0.3, y1: y0 + 0.72 }, z, 10, 0xb9bec4, 0xd8dce0);
  const fanAt = P(ax + 0.25, y0 + 0.51, z + 10);
  g.fillStyle(0x6a7078, 1);
  g.fillEllipse(fanAt.x, fanAt.y, 0.3 * 64 * ART_SCALE * 0.7, 0.3 * 32 * ART_SCALE * 0.7);
  const vx = seed % 2 === 0 ? x1 - 0.45 : x0 + 0.4;
  body(g, { x0: vx, x1: vx + 0.08, y0: y0 + 0.4, y1: y0 + 0.48 }, z, 15, 0x8f949c);
  body(g, { x0: vx - 0.03, x1: vx + 0.11, y0: y0 + 0.37, y1: y0 + 0.51 }, z + 15, 3, 0x6f747c);
}

function body(g: Graphics, rect: Footprint, z: number, height: number, color: number, top?: number): void {
  prism(g, rect.x0, rect.y0, rect.x1, rect.y1, z, height, color, top);
}

function roofSlab(g: Graphics, rect: Footprint, z: number, color: number): void {
  body(g, { x0: rect.x0 - 0.07, y0: rect.y0 - 0.07, x1: rect.x1 + 0.07, y1: rect.y1 + 0.07 }, z, 5, shade(color, 0.16), lit(color, 0.18));
}

function roofGarden(g: Graphics, rect: Footprint, z: number): void {
  const { x0, y0, x1 } = rect;
  const garden = { x0: x0 + 0.26, x1: x1 - 0.26, y0: y0 + 0.25, y1: y0 + 0.68 };
  body(g, garden, z, 5, 0xbea685, 0x7e9b6a);
  for (let x = garden.x0 + 0.16; x < garden.x1 - 0.1; x += 0.34) {
    body(g, { x0: x - 0.12, x1: x + 0.12, y0: garden.y0 + 0.07, y1: garden.y1 - 0.07 }, z + 5, 6, 0x5d875d, 0x91ab67);
  }
}

/** A shop with display glazing, a slim canopy and either a planted or a capped roof. */
export function drawStorefront(g: Graphics, b: CityBuilding, rect: Footprint, wall: number, roof: number): void {
  const { x0, x1, y0, y1 } = rect;
  const accent = SHOP_TRIM[shopTradeOf(b.seed)];
  const mid = (x0 + x1) / 2;
  const plaster = mix(wall, STONE, 0.23);
  body(g, rect, 0, b.height, plaster);
  const face = front(rect);
  const flank = side(rect);
  frameWalls(g, rect, b.height - 7, plaster);
  plane(g, face, x0 + 0.12, x1 - 0.12, 4, 52, shade(accent, 0.44));
  glazing(g, face, x0 + 0.18, mid - 0.57, 8, 46, mix(accent, 0xeec895, 0.72), 2);
  glazing(g, face, mid + 0.57, x1 - 0.18, 8, 46, mix(accent, 0xeec895, 0.72), 2);
  glazing(g, flank, y0 + 0.18, y1 - 0.18, 9, 46, mix(accent, 0xbdc4ae, 0.68), 3);
  // A string course marks the shop floor off from the rooms above.
  plane(g, flank, y0 + 0.09, y1 - 0.09, 52, 56, shade(mix(plaster, CREAM, 0.5), 0.18));
  const shutter = mix(accent, CREAM, 0.12);
  const upper = b.height - 17;
  const rows = upper - 62 >= 56 ? 2 : 1;
  for (let i = 0; i < rows; i++) {
    const sill = 64 + i * 30;
    punchedWindows(g, flank, y0 + 0.2, y1 - 0.2, sill, Math.min(sill + 24, upper), shade(GLASS, 0.15), shutter, b.seed + i, true);
  }
  if (b.height >= 101) punchedWindows(g, face, x0 + 0.2, x1 - 0.2, 88, Math.min(112, b.height - 13), GLASS, shutter, b.seed + 7, false);
  plane(g, face, x0 + 0.12, x1 - 0.12, 58, Math.min(82, b.height - 1), accent);
  cornice(g, rect, b.height, plaster);
  roofSlab(g, rect, b.height, mix(roof, STONE, 0.55));
  if (b.seed % 3 === 0) roofGarden(g, rect, b.height + 5);
  else roofKit(g, rect, b.height + 5, b.seed);
}

/** A striped fabric awning over the shop window in the trade's colour, drawn after the door so it hangs in front of it. */
export function drawShopAwning(g: Graphics, b: CityBuilding, rect: Footprint): void {
  const accent = SHOP_TRIM[shopTradeOf(b.seed)];
  const a0 = rect.x0 + 0.1;
  const a1 = rect.x1 - 0.1;
  const wall = rect.y1 + 0.012;
  const out = rect.y1 + 0.44;
  const top = 57;
  const low = 46;
  const stripes = Math.max(4, Math.round((a1 - a0) / 0.24));
  const width = (a1 - a0) / stripes;
  fan(g, 0x2a1a33, [P(a0, wall, low - 2), P(a1, wall, low - 2), P(a1, wall, low - 8), P(a0, wall, low - 8)], 0.18);
  for (let i = 0; i < stripes; i++) {
    const l = a0 + i * width;
    const r = l + width;
    const color = i % 2 === 0 ? accent : CREAM;
    fan(g, lit(color, 0.06), [P(l, wall, top), P(r, wall, top), P(r, out, low), P(l, out, low)]);
    fan(g, shade(color, 0.1), [P(l, out, low), P(r, out, low), P(r, out, low - 4), P(l, out, low - 4)]);
    fan(g, shade(color, 0.16), [P(l, out, low - 4), P(r, out, low - 4), P((l + r) / 2, out, low - 8)]);
  }
  fan(g, shade(accent, 0.3), [P(a1, wall, top), P(a1, out, low), P(a1, out, low - 4), P(a1, wall, low)]);
  plane(g, front(rect), a0 - 0.02, a1 + 0.02, top, top + 2, shade(accent, 0.35));
}

/** A timber-and-plaster home with offset upper floors and an open roof terrace. */
export function drawResidence(g: Graphics, b: CityBuilding, rect: Footprint, wall: number, roof: number): void {
  const { x0, x1, y0, y1 } = rect;
  const mid = (x0 + x1) / 2;
  const firstFloor = b.kind === 'mansion' ? 50 : 46;
  const leftWing = b.seed % 2 === 0;
  const upper = { x0: x0 + (leftWing ? 0.07 : 0.70), x1: x1 - (leftWing ? 0.67 : 0.07), y0: y0 + 0.09, y1: y1 - 0.58 };
  const frame = mix(roof, 0xd9c6a6, 0.40);
  body(g, rect, 0, firstFloor, mix(wall, STONE, 0.37));
  plane(g, front(rect), mid - 0.51, mid + 0.51, 0, firstFloor, mix(TIMBER, wall, 0.22));
  glazing(g, front(rect), x0 + 0.23, mid - 0.58, 11, firstFloor - 9, 0xbda78b, 2);
  glazing(g, front(rect), mid + 0.58, x1 - 0.23, 11, firstFloor - 9, 0xa5bdaf, 2);
  glazing(g, side(rect), y0 + 0.22, y1 - 0.22, 10, firstFloor - 9, shade(GLASS, 0.17), 3);
  roofSlab(g, rect, firstFloor, STONE);
  body(g, upper, firstFloor + 5, b.height - firstFloor - 5, mix(wall, frame, 0.22));
  glazing(g, front(upper), upper.x0 + 0.15, upper.x1 - 0.15, firstFloor + 9, b.height - 6, GLASS, 3);
  glazing(g, side(upper), upper.y0 + 0.18, upper.y1 - 0.18, firstFloor + 9, b.height - 6, shade(GLASS, 0.12), 2);
  body(g, { x0: x0 + 0.12, x1: x1 - 0.12, y0: y1 - 0.16, y1: y1 - 0.05 }, firstFloor + 5, 6, frame);
  roofSlab(g, upper, b.height, frame);
  if (b.kind === 'mansion') roofGarden(g, upper, b.height + 5);
}

/** Recessed glass offices and towers with a setback at the roof. */
export function drawOffice(g: Graphics, b: CityBuilding, rect: Footprint, wall: number, roof: number): void {
  const { x0, x1, y0, y1 } = rect;
  const mid = (x0 + x1) / 2;
  const frame = mix(wall, STEEL, 0.52);
  const tint = mix(GLASS, roof, 0.34);
  const cap = b.height - 26;
  const turret = { x0: x0 + 0.42, y0: y0 + 0.36, x1: x1 - 0.5, y1: y1 - 0.60 };
  body(g, rect, 0, cap, frame);
  glazing(g, front(rect), x0 + 0.17, mid - 0.60, 7, 44, 0xaabdb9, 3);
  glazing(g, front(rect), mid + 0.60, x1 - 0.17, 7, 44, 0xaabdb9, 3);
  glazing(g, side(rect), y0 + 0.18, y1 - 0.18, 7, 44, shade(tint, 0.14), 5);
  for (let z = 69; z < cap - 11; z += 28) {
    const head = Math.min(z + 24, cap - 3);
    glazing(g, front(rect), x0 + 0.17, x1 - 0.17, z, head, tint, 6);
    glazing(g, side(rect), y0 + 0.17, y1 - 0.17, z, head, shade(tint, 0.15), 5);
  }
  roofSlab(g, rect, cap, mix(roof, wall, 0.29));
  body(g, turret, cap + 5, b.height - cap - 5, frame);
  glazing(g, front(turret), turret.x0 + 0.12, turret.x1 - 0.12, cap + 7, b.height - 3, tint, 4);
  roofSlab(g, turret, b.height, roof);
}

/** The hospital's white wings, long ward windows and covered entrance. */
export function drawHospital(g: Graphics, b: CityBuilding, rect: Footprint): void {
  const { x0, x1, y0, y1 } = rect;
  const mid = (x0 + x1) / 2;
  const ward = { x0: x0 + 0.48, y0: y0 + 0.36, x1: x1 - 0.48, y1: y1 - 0.8 };
  body(g, rect, 0, 82, 0xe8eae1);
  glazing(g, front(rect), x0 + 0.32, mid - 0.94, 8, 51, 0xa4c7c6, 4);
  glazing(g, front(rect), mid + 0.94, x1 - 0.32, 8, 51, 0xa4c7c6, 4);
  glazing(g, side(rect), y0 + 0.36, y1 - 0.36, 12, 54, 0x8fb4b4, 8);
  body(g, { x0: mid - 2.2, x1: mid + 2.2, y0: y1 - 0.24, y1: y1 + 0.42 }, 50, 5, 0x527d88, 0xb5d8d7);
  roofSlab(g, rect, 82, 0xc9d3cf);
  body(g, ward, 87, b.height - 87, 0xf4eee0);
  for (let z = 100; z < b.height - 19; z += 32) {
    glazing(g, front(ward), ward.x0 + 0.35, ward.x1 - 0.35, z, z + 17, 0x96bcc0, 8);
    glazing(g, side(ward), ward.y0 + 0.35, ward.y1 - 0.35, z, z + 17, 0x80a9b0, 8);
  }
  plane(g, front(ward), mid - 0.30, mid + 0.30, 158, 172, 0xe9e8db);
  plane(g, front(ward), mid - 0.28, mid + 0.28, 163, 167, 0xc4484c);
  plane(g, front(ward), mid - 0.09, mid + 0.09, 158, 172, 0xc4484c);
  roofSlab(g, ward, b.height, 0x7c939a);
}
