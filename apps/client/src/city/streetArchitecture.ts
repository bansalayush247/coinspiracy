// Port Concord's hospital: wards behind deep sunshades over a glazed ground floor, a tiled lift tower that carries the red
// cross, a garden for patients on the terrace and a landing pad for the rescue helicopter on the roof.
import { lit, mix, shade } from '../game/palette.js';
import type { Glimpse } from '../game/solid.js';
import {
  FINISH, ROUND, airUnit, band, grown, inRound, isFront, mass, parapet, parasol, pergola, planter, railing, round, sheet, solarPanels, tuft, vent, wallLamp, wallsOf,
  type Coat, type G, type Rect, type Wall,
} from './facadeKit.js';
import type { LandmarkJob } from './landmarkStyles.js';
import { glimpseOf } from './windowGlimpses.js';

/** The hospital's parts, in art pixels up and tiles across; the name hangs over the canopy, whose foot is at `canopy`. */
export const HOSPITAL = {
  podium: 82,
  canopy: { z: 50, half: 2.2, out: 0.5 },
  ward: { west: 0.3, east: 1.5, south: 1.35, north: 0.3, first: 90, floor: 32, floors: 4 },
  tower: { wide: 1.35, out: 0.22, over: 40 },
  pad: { radius: 1.42, over: 16 },
  render: 0xf1eee4,
  tile: 0x2f7f8c,
  teal: 0x6fb0b4,
  steel: 0x3a4a56,
  cross: 0xd8433f,
  wood: 0xb98a5c,
} as const;

// How far along its ward each pane looks in, in tiles.
const WARD_IN = 3;
const GLASS = 0x9cc4c8;
const TOP = HOSPITAL.ward.first + HOSPITAL.ward.floor * HOSPITAL.ward.floors;

/** The height in art pixels of the lamp on top of the hospital's lift tower. */
export const hospitalTop = (): number => TOP + HOSPITAL.tower.over + 30;

const coat = (color: number, made: Coat['made']): Coat => ({ color, made });

// Panes between slim steel bars, with the ward behind each of them.
function glazing(w: Wall, a: number, b: number, sill: number, head: number, panes: number, glimpse: Glimpse): void {
  if (b - a < 0.2) return;
  const wide = (b - a) / panes;
  w.quad(a - 0.03, b + 0.03, sill - 1, head + 1, HOSPITAL.steel, 0.004);
  for (let i = 0; i < panes; i++) {
    const [left, right] = [a + i * wide + 0.018, a + (i + 1) * wide - 0.018];
    const tint = mix(GLASS, 0xffe7ba, (i % 3) * 0.05);
    if (w.round) {
      w.quad(left, right, sill, head, mix(tint, 0xffffff, 0.3), 0.01, { made: 'shop', left: left - WARD_IN, floor: (sill - 6) / ROUND, cell: (Math.floor(left * 8) * 8 + i) * 8, lit: 'some', glimpse });
      if (i > 0) w.box(a + i * wide - 0.014, a + i * wide + 0.014, sill, head, 0.035, HOSPITAL.steel, { hidden: ['top', 'under'] });
      continue;
    }
    w.quad(left, right, sill, head, tint, 0.01);
    w.poly([[left, head - 9], [right, head - 5], [right, head - 2], [left, head - 6]], 0xf3f6df, 0.011, FINISH.paint, 0.32);
  }
}

// A cross that shines at night, on a white disc.
function cross(w: Wall, u: number, z: number, size: number): void {
  const disc = Array.from({ length: 20 }, (_, i) => [u + Math.cos((i / 20) * Math.PI * 2) * size * 1.5, z + Math.sin((i / 20) * Math.PI * 2) * size * 1.5 * ROUND] as const);
  w.poly(disc, 0xf8f6ee, 0.02);
  const arm = size * 0.33;
  const c = coat(HOSPITAL.cross, 'glow');
  w.box(u - size, u + size, z - arm * ROUND, z + arm * ROUND, 0.07, c, { from: 0.02 });
  w.box(u - arm, u + arm, z - size * ROUND, z + size * ROUND, 0.074, c, { from: 0.02 });
}

// The ground floor: a tiled foot, tall glass either side of the door and a canopy on columns before it.
function podium(g: G, r: Rect, beds: Glimpse): void {
  const H = HOSPITAL;
  const c = coat(H.render, 'stucco');
  mass(g, r, 0, H.podium, c, 0xb9b4a6);
  band(g, r, 0, 8, 0.03, H.tile, 'tiles');
  for (const w of wallsOf(g, r, c)) {
    if (isFront(w)) {
      for (const [a, b] of [[w.a + 0.3, w.mid - 1.02], [w.mid + 1.02, w.b - 0.3]] as const) glazing(w, a, b, 10, 48, 5, beds);
      for (const [a, b] of [[w.a + 0.3, w.mid - 2.35], [w.mid + 2.35, w.b - 0.3]] as const) glazing(w, a, b, 58, 74, 3, beds);
      for (const s of [-1, 1] as const) wallLamp(w, w.mid + s * 0.98, 34);
      continue;
    }
    const n = 6;
    const step = (w.long - 0.4) / n;
    for (let i = 0; i < n; i++) {
      const a = w.a + 0.2 + i * step;
      glazing(w, a + 0.12, a + step - 0.12, 12, 46, 2, beds);
      glazing(w, a + 0.12, a + step - 0.12, 58, 74, 2, beds);
      // Coloured fins between the bays, each a step on from the one before.
      w.box(a - 0.035, a + 0.035, 8, H.podium - 4, 0.16, mix(H.tile, 0xe8b86a, i / n), { hidden: ['under'] });
    }
    w.box(w.a, w.b, 50, 53, 0.14, H.render, { hidden: ['ends'] });
  }
  band(g, r, H.podium - 4, H.podium + 1, 0.08, lit(H.render, 0.1));
}

function canopy(g: G, r: Rect): void {
  const { z, half, out } = HOSPITAL.canopy;
  const mid = (r.x0 + r.x1) / 2;
  for (const south of inRound(g) ? [false, true] : [true]) {
    const edge = south ? r.y1 : r.y0;
    const place = (d0: number, d1: number): readonly [number, number] => (south ? [edge + d0, edge + d1] : [edge - d1, edge - d0]);
    const [y0, y1] = place(-0.02, out);
    const post = south ? edge + out - 0.1 : edge - out + 0.1;
    for (const s of [-1, 1] as const) for (const u of [half - 0.14, 1.12]) round(g, mid + s * u, post, 0, z, 0.045, 0.045, 0xe6eaea);
    mass(g, { x0: mid - half, x1: mid + half, y0, y1 }, z, z + 5, coat(HOSPITAL.tile, 'paint'), 0xb5d8d7);
    const [l0, l1] = place(out, out + 0.012);
    mass(g, { x0: mid - half, x1: mid + half, y0: l0, y1: l1 }, z + 1.6, z + 3, coat(0xfff0c8, 'glow'));
  }
}

// The wards: a band of glass on every floor under a deep white shade, with flower troughs here and there.
function wards(g: G, r: Rect, beds: Glimpse): void {
  const H = HOSPITAL;
  const { first, floor, floors } = H.ward;
  const c = coat(H.render, 'stucco');
  mass(g, r, H.podium, TOP, c, undefined, ['top', 'under']);
  for (const w of wallsOf(g, r, c)) {
    const bays = Math.round(w.long / 1.05);
    const step = w.long / bays;
    for (let f = 0; f < floors; f++) {
      const z = first + f * floor;
      for (let i = 0; i < bays; i++) {
        const a = w.a + i * step;
        // One bay in each row is a panel of warm wood instead of glass, a place further along on each floor.
        if ((i + f * 2) % 5 === 3) w.quad(a + 0.05, a + step - 0.05, z + 3, z + 25, H.wood, 0.012, { made: 'planks' });
        else glazing(w, a + 0.07, a + step - 0.07, z + 5, z + 23, 2, beds);
        if ((i * 3 + f) % 4 === 0) {
          w.box(a + 0.12, a + step - 0.12, z - 1, z + 3, 0.2, H.teal, { from: 0.04 });
          for (let k = 0; k < 5; k++) w.tuft(a + 0.2 + (k * (step - 0.4)) / 4, z + 5, 0.14, 0.065, mix(0x4f7d4f, 0x8aad62, ((k * 7 + i + f) % 5) / 5));
        }
      }
      w.box(w.a - 0.02, w.b + 0.02, z + 25, z + 27.4, 0.24, lit(H.render, 0.14), { hidden: ['ends'] });
    }
    for (let i = 1; i < bays; i++) w.box(w.a + i * step - 0.022, w.a + i * step + 0.022, H.podium + 4, TOP - 5, 0.13, H.render, { hidden: ['top', 'under'] });
  }
}

// The landing pad on its legs, with the letter it is known by and lamps round its rim.
function helipad(g: G, x: number, y: number, roof: number): void {
  const { radius, over } = HOSPITAL.pad;
  const z = roof + over;
  for (const [dx, dy] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) round(g, x + dx, y + dy, roof, over, 0.05, 0.05, HOSPITAL.steel);
  round(g, x, y, z, 3, radius + 0.1, radius + 0.1, 0xdfe4e2);
  round(g, x, y, z + 3, 1.2, radius, radius, 0x55606a);
  round(g, x, y, z + 4.2, 0.3, radius * 0.86, radius * 0.86, 0xf0c04a);
  round(g, x, y, z + 4.5, 0.3, radius * 0.78, radius * 0.78, 0x55606a);
  const paint = (x0: number, x1: number, y0: number, y1: number): void => { sheet(g, 0xf6f4ea, [[x + x0, y + y0, z + 5.2], [x + x1, y + y0, z + 5.2], [x + x1, y + y1, z + 5.2], [x + x0, y + y1, z + 5.2]]); };
  paint(-0.46, -0.26, -0.6, 0.6);
  paint(0.26, 0.46, -0.6, 0.6);
  paint(-0.26, 0.26, -0.1, 0.1);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    tuft(g, [x + Math.cos(a) * (radius + 0.05), y + Math.sin(a) * (radius + 0.05), z + 4.6], 0.03, 0xffe6a0, FINISH.glow);
  }
}

/** The hospital, all the way round. */
export function drawHospital({ g, b, r, door }: LandmarkJob): void {
  const H = HOSPITAL;
  const beds = glimpseOf(b) ?? 'ward';
  const block: Rect = { x0: r.x0 + H.ward.west, x1: r.x1 - H.ward.east, y0: r.y0 + H.ward.north, y1: r.y1 - H.ward.south };
  podium(g, r, beds);
  door();
  canopy(g, r);
  for (const w of wallsOf(g, r, coat(H.render, 'stucco'))) railing(w, w.a, w.b, H.podium, 0, 'glass', 0xd8e4e4, false, 9);
  wards(g, block, beds);
  parapet(g, block, TOP, 7, coat(H.render, 'stucco'), lit(H.render, 0.2), 0x9aa39c);
  solarPanels(g, block.x0 + 0.4, block.y0 + 0.5, TOP, 9, 2);
  for (let i = 0; i < 3; i++) airUnit(g, block.x0 + 0.4 + i * 0.62, block.y0 + 2.2, TOP, 0.48);
  vent(g, block.x1 - 0.5, block.y0 + 2.4, TOP, 14);
  helipad(g, block.x0 + 2, block.y1 - 1.75, TOP);

  // The lift tower on the corner that faces the crossing.
  const { wide, out, over } = H.tower;
  const lift: Rect = { x0: block.x1 - wide, x1: block.x1 + out, y0: block.y1 - wide, y1: block.y1 + out };
  const tiled = coat(H.tile, 'tiles');
  mass(g, lift, H.podium, TOP + over, tiled, shade(H.tile, 0.2));
  for (const w of wallsOf(g, lift, tiled)) {
    cross(w, w.mid, TOP + over - 26, 0.34);
    w.quad(w.mid - 0.13, w.mid + 0.13, H.podium + 8, TOP - 24, 0xffeec4, 0.012, FINISH.glow);
    for (let z = H.podium + 8; z < TOP - 24; z += 8) w.box(w.mid - 0.15, w.mid + 0.15, z - 0.7, z + 0.7, 0.03, H.steel);
  }
  band(g, lift, TOP + over, TOP + over + 4, 0.06, lit(H.render, 0.1));
  round(g, (lift.x0 + lift.x1) / 2, (lift.y0 + lift.y1) / 2, TOP + over + 4, 20, 0.02, 0.012, 0xc8ccd2);
  tuft(g, [(lift.x0 + lift.x1) / 2, (lift.y0 + lift.y1) / 2, TOP + over + 26], 0.05, H.cross, FINISH.glow);

  // The garden on the terrace round the wards.
  const terrace = grown(r, -0.18);
  planter(g, { x0: terrace.x1 - 0.36, x1: terrace.x1, y0: terrace.y0, y1: terrace.y0 + 3 }, H.podium, b.seed);
  pergola(g, { x0: terrace.x1 - 0.95, x1: terrace.x1 - 0.1, y0: terrace.y0 + 3.5, y1: terrace.y0 + 5 }, H.podium, H.wood);
  planter(g, { x0: terrace.x0, x1: terrace.x0 + 2.4, y0: terrace.y1 - 0.34, y1: terrace.y1 }, H.podium, b.seed + 1);
  parasol(g, terrace.x0 + 3.2, terrace.y1 - 0.5, H.podium, 0xe8b04a);
  parasol(g, terrace.x0 + 4.4, terrace.y1 - 0.5, H.podium, H.teal);
  planter(g, { x0: terrace.x1 - 2.2, x1: terrace.x1, y0: terrace.y1 - 0.34, y1: terrace.y1 }, H.podium, b.seed + 2);
}
