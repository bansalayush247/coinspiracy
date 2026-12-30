// Towers that stand where a style of officeStyles.ts would come round again, so that Signet's skyline has no twins.
import { lit, mix, shade } from '../game/palette.js';
import type { Spot } from '../game/solid.js';
import { FINISH, Wall, aerial, airUnit, band, dice, grown, inRound, mass, parapet, parasol, pergola, planter, railing, round, sheet, solarPanels, tuft, wallsOf, type G, type Rect } from './facadeKit.js';
import { FLOOR, LAMP, PLATE, coat, floorsTo, of, plant, ribbon, streetBase, type OfficeDrawing } from './officeStyles.js';

const LEAVES = [0x4f7d4f, 0x8aad62] as const;
const leaf = (...from: readonly number[]): number => mix(LEAVES[0], LEAVES[1], dice(...from));

// A small tree in a pot: a trunk and three rounds of leaves.
function tree(g: G, x: number, y: number, z: number, seed: number): void {
  mass(g, { x0: x - 0.14, x1: x + 0.14, y0: y - 0.14, y1: y + 0.14 }, z, z + 6, coat(0x8f6a4c, 'planks'), 0x4a3a2c);
  mass(g, { x0: x - 0.02, x1: x + 0.02, y0: y - 0.02, y1: y + 0.02 }, z + 6, z + 17, coat(0x6a5040, 'paint'));
  for (const [dx, dy, up, size] of [[0, 0, 20, 0.2], [0.1, 0.05, 25, 0.16], [-0.07, 0.06, 28, 0.13]] as const) tuft(g, [x + dx, y + dy, z + up], size, leaf(seed, up));
}

/** Glass floors stepping back like a hillside, with a garden along the edge of every one. */
const terraced: OfficeDrawing = (job) => {
  const { g, r, seed, high } = job;
  const c = coat(0x8fb3a4, 'curtain');
  const white = 0xf3efe4;
  const timber = coat(0xa9784e, 'planks');
  const frame = 0x5c4a3c;
  streetBase(job, coat(0xcfc4b0, 'ashlar'), frame, white);
  const floors = floorsTo(PLATE, high - 8);
  const step = Math.min(0.46, (Math.min(r.x1 - r.x0, r.y1 - r.y0) - 2.2) / floors.length);
  const at = (f: number): Rect => ({ x0: r.x0 + 0.12, y0: r.y0 + 0.12, x1: r.x1 - 0.18 - f * step, y1: r.y1 - 0.18 - f * step });
  // The hedge, the rail and now and then a tree or a table on the ledge that floor `f` leaves.
  const garden = (f: number, z: number): void => {
    const edge = grown(at(f), 0.12);
    for (const w of wallsOf(g, edge, c)) {
      if (w.side === 'north' || w.side === 'west') continue;
      w.box(w.a + 0.1, w.b - 0.02, z, z + 6, 0, timber, { from: -0.2, top: 0x4a3a2c });
      const n = Math.round(w.long / (w.round ? 0.15 : 0.24));
      for (let i = 0; i < n; i++) {
        const u = w.a + 0.16 + ((i + 0.5) * (w.long - 0.2)) / n;
        const roll = dice(seed, f, i, w.side.length);
        w.tuft(u, z + 8 + roll * 4, -0.1, 0.095 + roll * 0.05, leaf(seed, f, i));
        // Creepers hang down over the edge of the floor.
        if (roll > 0.55) for (let k = 0; k < 3; k++) w.tuft(u + k * 0.02, z + 3 - k * 4.4, 0.03, 0.06 - k * 0.012, leaf(seed, i, k));
      }
      railing(w, w.a, w.b, z, 0.02, 'iron', frame, false, 14);
    }
  };
  for (const [f, z] of floors.entries()) {
    const part = at(f);
    mass(g, part, z, z + FLOOR, c, undefined, ['top']);
    for (const w of wallsOf(g, part, c)) {
      if (w.side === 'north' || w.side === 'west') {
        ribbon(w, w.a + 0.1, w.b - 0.1, z + 5, z + 25, { frame, every: 0.5, seed: seed + f, floor: z });
        // Timber slats keep the sun out of a few rooms on the sheer sides.
        const from = w.a + dice(seed, f, 5) * (w.long - 1.2);
        for (let i = 0; i < 9; i++) w.box(from + i * 0.12, from + i * 0.12 + 0.04, z + 3, z + 27, 0.07, timber.color, { hidden: ['top', 'under'] });
      } else ribbon(w, w.a + 0.06, w.b - 0.06, z + 1, z + 26, { frame, every: 0.42, seed: seed + f, floor: z });
    }
    const slab = grown(part, 0.12);
    mass(g, slab, z + FLOOR - 4, z + FLOOR, coat(white, 'concrete'), 0xc9bda6);
    if (f > 0) {
      garden(f - 1, z);
      if (step > 0.4 && f % 2 === 1) tree(g, part.x1 + step * 0.4, r.y0 + 0.9 + dice(seed, f) * 1.4, z, seed + f);
    }
  }
  const last = at(floors.length - 1);
  const top = PLATE + floors.length * FLOOR;
  garden(floors.length - 1, top);
  pergola(g, { x0: last.x0 + 0.5, x1: last.x0 + 1.7, y0: last.y1 - 1.5, y1: last.y1 - 0.6 }, top, 0x9a6a48);
  solarPanels(g, last.x0 + 0.3, last.y0 + 0.3, top, Math.max(2, Math.floor((last.x1 - last.x0 - 0.6) / 0.42)), 1);
  airUnit(g, last.x1 - 0.8, last.y0 + 1, top, 0.42);
  tree(g, last.x1 - 0.5, last.y1 - 0.6, top, seed + 3);
};

const PIPES = [0xc94f3d, 0x3f78a8, 0xe0a83a, 0x4f8f6a] as const;

/** A tower worn inside out: its pipes, stairs and lifts hang on the outside, and cranes were left on its roof. */
const services: OfficeDrawing = (job) => {
  const { g, r, seed, high } = job;
  const c = coat(0x4a5f69, 'curtain');
  const steel = 0xd3d8d8;
  const dark = 0x39434a;
  streetBase(job, coat(0xb9b7b0, 'concrete'), dark, 0xc94f3d);
  const core = grown(r, -0.52);
  const rise = 29;
  const floors = floorsTo(PLATE, high - 6, rise);
  const top = PLATE + floors.length * rise;
  mass(g, core, PLATE, top, c, undefined, ['top']);
  for (const z of floors) {
    for (const w of wallsOf(g, core, c)) ribbon(w, w.a + 0.04, w.b - 0.04, z + 5, z + 25, { frame: dark, every: 0.5, seed: seed + z, floor: z });
    band(g, core, z - 1.5, z + 1.5, 0.2, steel, 'metal');
  }
  for (const w of wallsOf(g, core, c)) {
    // Slim columns stand before the glass, tied by crossed rods two floors high.
    const n = 3;
    for (let i = 0; i <= n; i++) {
      const u = w.a + 0.1 + (i * (w.long - 0.2)) / n;
      w.box(u - 0.035, u + 0.035, PLATE, top + 4, 0.24, coat(steel, 'metal'), { from: 0.17, hidden: ['under'] });
    }
    for (let k = 0; k + 1 < floors.length; k += 2) {
      const [z0, z1] = [PLATE + k * rise, PLATE + (k + 2) * rise];
      const i = (k / 2 + w.side.length) % n;
      const [a, b] = [w.a + 0.1 + (i * (w.long - 0.2)) / n, w.a + 0.1 + ((i + 1) * (w.long - 0.2)) / n];
      for (const [p, q] of [[a, b], [b, a]] as const) w.poly([[p - 0.02, z0], [p + 0.02, z0], [q + 0.02, z1], [q - 0.02, z1]], lit(steel, 0.1), 0.2, FINISH.metal);
    }
  }
  // Fat pipes climb the east and west sides in bundles, each bending into the building at a floor of its own.
  for (const w of wallsOf(g, core, c)) {
    if (w.side === 'south' || w.side === 'north') continue;
    for (const [i, color] of PIPES.entries()) {
      const u = w.a + 0.75 + i * 0.27;
      const [x, y] = w.spot(u, 0, 0.36);
      const end = top - 14 - ((i * 2 + seed) % 5) * rise;
      round(g, x, y, PLATE, end - PLATE, 0.1, 0.1, color);
      for (let z = PLATE + 12; z < end - 6; z += rise * 2) round(g, x, y, z, 3, 0.125, 0.125, shade(color, 0.2));
      w.box(u - 0.1, u + 0.1, end, end + 8, 0.46, color);
    }
  }
  // A lift of glass runs up the front, with its red cars stopped where people got out.
  for (const w of wallsOf(g, core, c)) {
    if (w.side !== 'south' && w.side !== 'north') continue;
    const u = w.a + w.long * 0.68;
    for (const s of [-0.3, 0.3]) w.box(u + s - 0.03, u + s + 0.03, PLATE, top + 16, 0.48, 0xc94f3d, { from: 0.42, hidden: ['under'] });
    for (let z = PLATE + rise / 2; z < top + 8; z += rise) w.box(u - 0.3, u + 0.3, z, z + 1.6, 0.47, 0xc94f3d, { from: 0.43 });
    for (const k of [0.22, 0.71]) {
      const z = PLATE + Math.floor(k * floors.length) * rise + 3;
      w.box(u - 0.24, u + 0.24, z, z + 23, 0.42, coat(0xb8443a, 'metal'), { from: 0.12, top: 0x8a3a34 });
      w.quad(u - 0.2, u + 0.2, z + 4, z + 20, LAMP, 0.425, FINISH.glow);
    }
  }
  // Round stair towers of ribbed steel stand at two corners.
  for (const [x, y] of [[r.x0 + 0.42, r.y1 - 0.42], [r.x1 - 0.42, r.y0 + 0.42]] as const) {
    for (const z of floors) {
      round(g, x, y, z, rise - 5, 0.34, 0.34, 0xaab2b4);
      round(g, x, y, z + rise - 5, 5, 0.39, 0.39, steel);
    }
    round(g, x, y, top, 16, 0.36, 0.36, 0xaab2b4);
    round(g, x, y, top + 16, 8, 0.38, 0.1, PIPES[1]);
  }
  mass(g, grown(core, 0.2), top, top + 3, coat(steel, 'paint'), 0x9a9f9e);
  const roof = top + 3;
  for (const [i, x] of [core.x0 + 0.6, core.x0 + 1.25].entries()) {
    round(g, x, core.y0 + 0.8, roof, 16 + i * 5, 0.26, 0.26, 0xc3cacb);
    round(g, x, core.y0 + 0.8, roof + 16 + i * 5, 5, 0.26, 0.12, 0xdde2e2);
  }
  plant(g, core, roof, seed, c, ['air']);
  // Two blue cranes that hand the window cleaners' cradles down.
  for (const [x, y, reach] of [[core.x1 - 0.45, core.y0 + 0.5, 1.5], [core.x0 + 0.5, core.y1 - 0.5, 1.7]] as const) {
    mass(g, { x0: x - 0.07, x1: x + 0.07, y0: y - 0.07, y1: y + 0.07 }, roof, roof + 42, coat(PIPES[1], 'metal'));
    mass(g, { x0: x - 0.6, x1: x + reach, y0: y - 0.05, y1: y + 0.05 }, roof + 40, roof + 46, coat(PIPES[1], 'metal'));
    mass(g, { x0: x - 0.62, x1: x - 0.28, y0: y - 0.12, y1: y + 0.12 }, roof + 34, roof + 41, coat(0x6a7278, 'concrete'));
    mass(g, { x0: x - 0.015, x1: x + 0.015, y0: y - 0.015, y1: y + 0.015 }, roof + 46, roof + 62, coat(steel, 'metal'));
    for (const end of [-0.55, reach - 0.1]) sheet(g, steel, [[x, y - 0.012, roof + 62], [x, y + 0.012, roof + 62], [x + end, y + 0.012, roof + 46], [x + end, y - 0.012, roof + 46]], FINISH.metal);
  }
};

/** A white tower turning on its heel, every floor a little further round than the one under it. */
const twist: OfficeDrawing = (job) => {
  const { g, r, seed, high } = job;
  const c = coat(0xe6e4dd, 'concrete');
  const white = 0xf7f5ee;
  const glass = 0x7fa9b8;
  streetBase(job, coat(0xd8d2c6, 'ashlar'), 0x37424a, 0x6f9fae);
  parapet(g, r, PLATE, 4, c, white, 0xb9ad98);
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const half = (Math.min(r.x1 - r.x0, r.y1 - r.y0) / 2 - 0.06) / Math.SQRT2;
  const rise = 22;
  const n = Math.max(5, Math.round((high - PLATE - 8) / rise));
  const turn = Math.PI / 2 / n;
  const corner = (f: number, i: number, by = 0): readonly [number, number] => {
    const a = f * turn + Math.PI / 4 + (i * Math.PI) / 2;
    const k = (half + by) * Math.SQRT2;
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k];
  };
  const along = (p: readonly [number, number], q: readonly [number, number], k: number, z: number): Spot => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, z];
  // Sides that face away are only worth drawing in 3D; how bright one is follows the way it looks.
  const facing = (f: number, i: number): { readonly seen: boolean; readonly dim: number } => {
    const a = f * turn + (i * Math.PI) / 2 + Math.PI / 2;
    const sun = Math.sin(a) * 0.5 + 0.5;
    return { seen: inRound(g) || Math.cos(a) + Math.sin(a) > 0.02, dim: 0.34 * (1 - sun) };
  };
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) tuft(g, [(i % 2 === 0 ? r.x0 : r.x1) + (i % 2 === 0 ? 1 : -1) * (0.26 + (k % 2) * 0.3), (i > 1 ? r.y1 : r.y0) + (i > 1 ? -1 : 1) * (0.26 + (k > 1 ? 0.28 : 0)), PLATE + 7 + dice(seed, i, k) * 5], 0.16, leaf(seed, i, k));
  for (let f = 0; f < n; f++) {
    const z = PLATE + 1 + f * rise;
    const order = [0, 1, 2, 3].map((i) => ({ i, ...facing(f, i) })).filter((s) => s.seen).sort((a, b) => b.dim - a.dim);
    for (const { i, dim } of order) {
      const [p, q] = [corner(f, i, -0.07), corner(f, i + 1, -0.07)];
      const panes = 9;
      for (let k = 0; k < panes; k++) {
        const on = dice(seed, f, i, k) < 0.09;
        const color = on ? LAMP : shade(mix(glass, 0xc6dde2, dice(seed, f, i, k, 4) * 0.6), dim);
        const [a, b] = [(k + 0.04) / panes, (k + 0.96) / panes];
        sheet(g, color, [along(p, q, a, z), along(p, q, b, z), along(p, q, b, z + rise), along(p, q, a, z + rise)], on ? FINISH.glow : FINISH.glass);
      }
      const [s, t] = [corner(f, i), corner(f, i + 1)];
      const tone = shade(white, dim);
      sheet(g, tone, [along(s, t, 0, z + rise - 5), along(s, t, 1, z + rise - 5), along(s, t, 1, z + rise), along(s, t, 0, z + rise)], { made: 'concrete' });
      // A thin blade every other pane catches the sun as the tower turns.
      for (let k = 1; k < panes; k += 2) sheet(g, tone, [along(p, q, k / panes, z), along(s, t, k / panes, z), along(s, t, k / panes, z + rise - 5), along(p, q, k / panes, z + rise - 5)]);
    }
    sheet(g, f === n - 1 ? 0xa8a59c : lit(white, 0.2), [0, 1, 2, 3].map((i) => [...corner(f, i), z + rise] as const));
    if (inRound(g)) sheet(g, shade(white, 0.24), [3, 2, 1, 0].map((i) => [...corner(f, i), z + rise - 5] as const));
  }
  const top = PLATE + 1 + n * rise;
  // A ring of palms round a pool finishes the roof.
  round(g, cx, cy, top, 6, 1, 1, white);
  round(g, cx, cy, top + 6, 0.6, 0.86, 0.86, 0x5fb4c4);
  for (let i = 0; i < 9; i++) tuft(g, [cx + Math.cos((i / 9) * Math.PI * 2) * 1.32, cy + Math.sin((i / 9) * Math.PI * 2) * 1.32, top + 8 + (i % 3) * 2], 0.16, leaf(seed, i, 8));
  parasol(g, cx + 0.2, cy + 1.42, top, 0xe0a84a);
  aerial(g, cx - 1.2, cy - 0.7, top, 40);
};

/** Flats behind long white balconies that swell and sink from floor to floor like water. */
const waves: OfficeDrawing = (job) => {
  const { g, r, seed, high } = job;
  const c = coat(0x4f7480, 'curtain');
  const white = 0xf5f3ec;
  const frame = 0x33424a;
  streetBase(job, coat(0xc9d2d0, 'ashlar'), frame, 0x4f8f9a);
  const core = grown(r, -0.5);
  const rise = 28;
  const floors = floorsTo(PLATE, high - 4, rise);
  const top = PLATE + floors.length * rise;
  mass(g, core, PLATE, top, c, undefined, ['top']);
  const parts = 13;
  // How far a balcony reaches out at `k` along a side; whole sides join because the corners all reach the same.
  const reach = (f: number, side: number, k: number): number => {
    const swell = Math.sin(k * Math.PI) * (0.5 + 0.5 * Math.sin(k * Math.PI * 3 + f * 0.62 + side * 1.9 + (seed % 7)));
    return 0.14 + 0.44 * swell;
  };
  const edges = wallsOf(g, core, c);
  for (const [f, z] of [...floors, top].entries()) {
    for (const w of edges) {
      const side = ['north', 'east', 'south', 'west'].indexOf(w.side);
      if (z < top) {
        ribbon(w, w.a + 0.05, w.b - 0.05, z + 3, z + 23, { frame, every: 0.42, seed: seed + f + side, floor: z });
      }
      const [a, b] = [w.a - 0.14, w.b + 0.14];
      const point = (i: number): readonly [number, number] => [a + (i * (b - a)) / parts, reach(f, side, i / parts)];
      for (let i = 0; i < parts; i++) {
        const [[u0, d0], [u1, d1]] = [point(i), point(i + 1)];
        if (w.round) sheet(g, shade(white, 0.26), [w.spot(u0, z - 4, 0), w.spot(u1, z - 4, 0), w.spot(u1, z - 4, d1), w.spot(u0, z - 4, d0)]);
        sheet(g, lit(white, 0.1), [w.spot(u0, z, 0), w.spot(u1, z, 0), w.spot(u1, z, d1), w.spot(u0, z, d0)]);
        const dim = w.side === 'south' ? 0 : w.side === 'west' ? 0.04 : w.side === 'north' ? 0.18 : 0.28;
        sheet(g, shade(white, dim), [w.spot(u0, z - 4, d0), w.spot(u1, z - 4, d1), w.spot(u1, z, d1), w.spot(u0, z, d0)], { made: 'concrete' });
        if (z >= top) continue;
        const [p0, p1] = [Math.max(0.05, d0 - 0.03), Math.max(0.05, d1 - 0.03)];
        sheet(g, 0xa9d0d4, [w.spot(u0, z + 0.6, p0), w.spot(u1, z + 0.6, p1), w.spot(u1, z + 11, p1), w.spot(u0, z + 11, p0)], FINISH.glass, 0.4);
        sheet(g, 0xdfe5e5, [w.spot(u0, z + 11, p0), w.spot(u1, z + 11, p1), w.spot(u1, z + 12.2, p1), w.spot(u0, z + 12.2, p0)], FINISH.metal);
        // Whoever has the deepest part of a balcony keeps a pot, or a chair and a table, on it.
        const roll = dice(seed, f, i, side);
        if ((d0 + d1) / 2 > 0.36 && roll > 0.4) {
          const u = (u0 + u1) / 2;
          if (roll > 0.72) {
            w.box(u - 0.06, u + 0.06, z, z + 5, 0.24, 0xb0643f, { from: 0.12 });
            w.tuft(u, z + 9, 0.18, 0.12, leaf(seed, f, i));
            w.tuft(u + 0.05, z + 13, 0.18, 0.085, leaf(seed, i, f, 3));
          } else w.box(u - 0.08, u + 0.08, z + 4, z + 5.4, 0.26, of([0xd9685a, 0xe8c06a, 0x4f8a94], i), { from: 0.1 });
        }
      }
    }
  }
  const roof: Rect = grown(core, -0.02);
  mass(g, roof, top, top + 1, coat(0xb7b3a8, 'paint'));
  // The lift house wears the same white lid as the balconies, and shades a long pool.
  const house: Rect = { x0: roof.x0 + 0.4, x1: roof.x0 + 1.9, y0: roof.y0 + 0.4, y1: roof.y0 + 1.6 };
  mass(g, house, top + 1, top + 24, coat(0x4f8f9a, 'tiles'), undefined, ['top']);
  for (const w of wallsOf(g, house, c)) ribbon(w, w.a + 0.2, w.b - 0.2, top + 6, top + 20, { frame, every: 0.4, seed: seed + 91, floor: top + 1 });
  mass(g, grown(house, 0.22), top + 24, top + 28, coat(white, 'concrete'));
  const pool: Rect = { x0: roof.x1 - 1.3, x1: roof.x1 - 0.35, y0: roof.y0 + 0.5, y1: roof.y1 - 0.5 };
  mass(g, pool, top + 1, top + 5, coat(white, 'tiles'), white);
  mass(g, grown(pool, -0.09), top + 5, top + 5.4, coat(0x4fb0c4, 'paint'), 0x62c0d0);
  for (const y of [roof.y1 - 0.5, roof.y1 - 1.15]) mass(g, { x0: roof.x0 + 1.1, x1: roof.x0 + 1.7, y0: y - 0.1, y1: y + 0.1 }, top + 1, top + 5, coat(0xe9dcc0, 'paint'), 0xf6efe0);
  parasol(g, roof.x0 + 0.6, roof.y1 - 0.75, top + 1, 0x4f8f9a);
  planter(g, { x0: roof.x0 + 0.2, x1: roof.x1 - 0.2, y0: roof.y1 - 0.26, y1: roof.y1 - 0.06 }, top + 1, seed);
  const lip = new Wall(g, roof, 'south', c);
  railing(lip, lip.a, lip.b, top + 1, 0.1, 'glass', 0xd9dcdc, false, 13);
  airUnit(g, house.x0 + 0.3, house.y0 + 0.3, top + 28, 0.46);
};

/** What is built instead when a style of tower comes round a second and a third time. */
export const LATER_OFFICES = {
  glass: ['glass', 'terraced'],
  lattice: ['services', 'twist'],
  fins: ['waves'],
} as const;

/** The towers above, by name. */
export const MORE_OFFICE_STYLES = { terraced, services, twist, waves } as const;
