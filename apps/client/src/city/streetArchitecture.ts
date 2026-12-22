import type Phaser from 'phaser';
import type { CityBuilding } from '@byzantine-council/shared/city';
import { P, fan, prism } from '../beach/beachArt.js';
import { lit, mix, shade } from '../game/palette.js';
import { solidOf, type Glimpse, type Spot } from '../game/solid.js';
import { ROUND } from './facadeKit.js';
import { glimpseOf } from './windowGlimpses.js';

type Graphics = Phaser.GameObjects.Graphics;

interface Footprint {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

type Face = (along: number, height: number, out?: number) => Spot;

const STEEL = 0x334452;
// How far along its ward each pane of the hospital's glazing looks in, in tiles.
const WARD_IN = 3;

function plane(g: Graphics, face: Face, a: number, b: number, sill: number, head: number, color: number): void {
  fan(g, color, [face(a, sill), face(b, sill), face(b, head), face(a, head)].map((p) => P(...p)));
}

function front(rect: Footprint): Face {
  return (u, z, out = 0) => [u, rect.y1 + 0.009 + out, z];
}

function side(rect: Footprint): Face {
  return (u, z, out = 0) => [rect.x1 + 0.009 + out, u, z];
}

// Projected glazing with dark frames, individually shaded bays and a shared reflection across them.
function glazing(g: Graphics, face: Face, a: number, b: number, sill: number, head: number, tint: number, panes: number, glimpse: Glimpse): void {
  if (b - a < 0.22 || head - sill < 9) return;
  const width = (b - a) / panes;
  plane(g, face, a, b, sill, head, STEEL);
  const solid = solidOf(g);
  for (let i = 0; i < panes; i++) {
    const left = a + i * width + 0.025;
    const right = a + (i + 1) * width - 0.025;
    const color = mix(tint, 0xffe7ba, (i % 3) * 0.045);
    // Up close the glass shows the long wards behind it, some with their lights on.
    if (solid !== null) {
      solid.sheet(mix(tint, 0xffffff, 0.3), [face(left, sill + 2, 0.004), face(right, sill + 2, 0.004), face(right, head - 2, 0.004), face(left, head - 2, 0.004)], 1, { made: 'shop', left: left - WARD_IN, floor: (sill - 6) / ROUND, cell: (Math.floor(left * 8) * 8 + i) * 8, lit: 'some', glimpse });
      continue;
    }
    plane(g, face, left, right, sill + 2, head - 2, color);
    fan(g, 0xf3f6df, [face(left, head - 10), face(right, head - 6), face(right, head - 3), face(left, head - 7)].map((p) => P(...p)), 0.35);
    plane(g, face, left, right, sill + 2, sill + 5, shade(color, 0.24));
  }
}

function body(g: Graphics, rect: Footprint, z: number, height: number, color: number, top?: number): void {
  prism(g, rect.x0, rect.y0, rect.x1, rect.y1, z, height, color, top);
}

function roofSlab(g: Graphics, rect: Footprint, z: number, color: number): void {
  body(g, { x0: rect.x0 - 0.07, y0: rect.y0 - 0.07, x1: rect.x1 + 0.07, y1: rect.y1 + 0.07 }, z, 5, shade(color, 0.16), lit(color, 0.18));
}

/** The hospital's white wings, long ward windows and covered entrance. */
export function drawHospital(g: Graphics, b: CityBuilding, rect: Footprint): void {
  const { x0, x1, y0, y1 } = rect;
  const mid = (x0 + x1) / 2;
  const ward = { x0: x0 + 0.48, y0: y0 + 0.36, x1: x1 - 0.48, y1: y1 - 0.8 };
  const beds = glimpseOf(b) ?? 'ward';
  body(g, rect, 0, 82, 0xe8eae1);
  glazing(g, front(rect), x0 + 0.32, mid - 0.94, 8, 51, 0xa4c7c6, 4, beds);
  glazing(g, front(rect), mid + 0.94, x1 - 0.32, 8, 51, 0xa4c7c6, 4, beds);
  glazing(g, side(rect), y0 + 0.36, y1 - 0.36, 12, 54, 0x8fb4b4, 8, beds);
  body(g, { x0: mid - 2.2, x1: mid + 2.2, y0: y1 - 0.24, y1: y1 + 0.42 }, 50, 5, 0x527d88, 0xb5d8d7);
  roofSlab(g, rect, 82, 0xc9d3cf);
  body(g, ward, 87, b.height - 87, 0xf4eee0);
  for (let z = 100; z < b.height - 19; z += 32) {
    glazing(g, front(ward), ward.x0 + 0.35, ward.x1 - 0.35, z, z + 17, 0x96bcc0, 8, beds);
    glazing(g, side(ward), ward.y0 + 0.35, ward.y1 - 0.35, z, z + 17, 0x80a9b0, 8, beds);
  }
  plane(g, front(ward), mid - 0.30, mid + 0.30, 158, 172, 0xe9e8db);
  plane(g, front(ward), mid - 0.28, mid + 0.28, 163, 167, 0xc4484c);
  plane(g, front(ward), mid - 0.09, mid + 0.09, 158, 172, 0xc4484c);
  roofSlab(g, ward, b.height, 0x7c939a);
}
