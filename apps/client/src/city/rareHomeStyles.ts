// Homes of which the city has only one each: they stand where a modern block, a terrace or a clay cube would repeat.
import { lit, mix, shade } from '../game/palette.js';
import type { Spot } from '../game/solid.js';
import {
  FINISH, ROUND, Wall, band, brackets, chimney, cornice, dice, dormer, flowerBox, gableRoof, grown, hipRoof, inRound, isFront, mansard, mass, parapet, parasol, planter, quoins, railing, round, sheet,
  solarPanels, tuft, wallLamp, wallsOf, windowAt, windowRow, type Coat, type G, type Rect, type WindowLook,
} from './facadeKit.js';
import { STOREY, beds, byDoor, coat, doorway, floorOfWindows, hood, of, turretWindows, type Style } from './homeStyles.js';

/** A mid-century house of stone and cedar under a roof with its wings up like a butterfly's. */
const butterfly: Style = (job) => {
  const { g, r, seed } = job;
  const stone = coat(0xb3a48e, 'ashlar');
  const cedar = coat(0xa8683f, 'planks');
  const white = 0xf6f1e4;
  const frame = 0x3a3430;
  const teal = 0x3f8088;
  const pane: WindowLook = { kind: 'plain', trim: frame, cloth: 'none', lamps: 0.55 };
  const ground = 41;
  mass(g, r, 0, ground, stone, 0xc6bba6);
  for (const f of wallsOf(g, r, stone)) {
    const skip = isFront(f) ? byDoor(job, 0.24, 0.54) : undefined;
    windowRow(f, { a: f.a + 0.16, b: f.b - 0.16, every: isFront(f) ? 0.56 : 1.15, wide: isFront(f) ? 0.44 : 0.9, sill: 8, head: 33, look: { ...pane, kind: 'casement' }, seed, floor: 0, ...(skip === undefined ? {} : { skip }) });
    if (isFront(f)) continue;
    // A screen of pierced blocks hides the washing yard.
    const a = f.b - 1.5;
    for (let row = 0; row < 5; row++) for (let i = 0; i < (f.round ? 7 : 4); i++) {
      const wide = 1.2 / (f.round ? 7 : 4);
      f.box(a + i * wide, a + (i + 0.72) * wide, 4 + row * 7, 9.4 + row * 7, 0.1, i % 2 === row % 2 ? white : shade(white, 0.08), { from: 0.05 });
    }
  }
  job.door();
  doorway(job, r, stone, teal);
  // The upper floor slides out over the street on a white beam.
  const upper: Rect = { x0: r.x0 - 0.04, x1: r.x1 + 0.04, y0: r.y0 + 0.02, y1: r.y1 - 0.02 };
  mass(g, grown(upper, 0.1), ground, ground + 4, coat(white, 'paint'), 0xcfc6b2);
  const [low, tall] = [ground + 34, ground + 56];
  const mid = r.x0 + (r.x1 - r.x0) * 0.4;
  const roofAt = (x: number): number => (x < mid ? low + ((mid - x) / (mid - upper.x0)) * (tall - low) * 0.62 : low + ((x - mid) / (upper.x1 - mid)) * (tall - low));
  for (const f of wallsOf(g, upper, cedar)) {
    if (isFront(f)) {
      f.poly([[f.a, ground + 4], [f.b, ground + 4], [f.b, roofAt(f.b)], [mid, low], [f.a, roofAt(f.a)]], cedar.color, 0, { made: 'planks' });
      const n = 5;
      const [a, b] = [f.a + 0.14, f.b - 0.14];
      // Glass follows the roof right up into its wings.
      for (let i = 0; i < n; i++) {
        const [p, q] = [a + (i * (b - a)) / n + 0.03, a + ((i + 1) * (b - a)) / n - 0.03];
        windowAt(f, (p + q) / 2, q - p, ground + 9, ground + 31, { ...pane, cloth: i === 0 ? 'curtains' : 'none' }, seed + 4 + i, ground + 4);
        const top = Math.min(roofAt(p), roofAt(q));
        if (top - low > 5) f.poly([[p, ground + 34], [q, ground + 34], [q, roofAt(q) - 4], [p, roofAt(p) - 4]], 0x9fc4c8, 0.02, FINISH.glass);
      }
      railing(f, f.a, f.b, ground + 4, 0.09, 'iron', frame, false, 12);
      continue;
    }
    const top = roofAt(f.side === 'west' ? upper.x0 : upper.x1);
    f.quad(f.a, f.b, ground + 4, top, cedar.color, 0, { made: 'planks' });
    windowRow(f, { a: f.a + 0.3, b: f.b - 0.3, every: 1.3, wide: 0.7, sill: ground + 14, head: ground + 32, look: { ...pane, kind: 'casement', cloths: [0xf0e2c4, 0xd98a5a] }, seed: seed + 8, floor: ground + 4 });
  }
  const out = 0.22;
  const [x0, x1, y0, y1] = [upper.x0 - out, upper.x1 + out, upper.y0 - 0.26, upper.y1 + 0.26];
  const [hw, he] = [roofAt(x0), roofAt(x1)];
  const thick = 3.6;
  if (inRound(g)) for (const [a, b, za, zb] of [[x0, mid, hw, low], [mid, x1, low, he]] as const) sheet(g, shade(cedar.color, 0.1), [[a, y0, za - 0.2], [b, y0, zb - 0.2], [b, y1, zb - 0.2], [a, y1, za - 0.2]], { made: 'planks' });
  sheet(g, 0xc9c6bc, [[x0, y0, hw + thick], [mid, y0, low + thick], [mid, y1, low + thick], [x0, y1, hw + thick]], { made: 'seams' });
  sheet(g, 0xdedbd0, [[mid, y0, low + thick], [x1, y0, he + thick], [x1, y1, he + thick], [mid, y1, low + thick]], { made: 'seams' });
  for (const [y, tone] of [[y0, shade(white, 0.18)], [y1, white]] as const) {
    if (y === y0 && !inRound(g)) continue;
    sheet(g, tone, [[x0, y, hw - 0.6], [mid, y, low - 0.6], [mid, y, low + thick + 0.8], [x0, y, hw + thick + 0.8]]);
    sheet(g, tone, [[mid, y, low - 0.6], [x1, y, he - 0.6], [x1, y, he + thick + 0.8], [mid, y, low + thick + 0.8]]);
  }
  sheet(g, shade(white, 0.3), [[x1, y0, he - 0.6], [x1, y1, he - 0.6], [x1, y1, he + thick + 0.8], [x1, y0, he + thick + 0.8]]);
  if (inRound(g)) sheet(g, white, [[x0, y0, hw - 0.6], [x0, y1, hw - 0.6], [x0, y1, hw + thick + 0.8], [x0, y0, hw + thick + 0.8]]);
  // The gutter in the fold runs out over a chain at the front.
  mass(g, { x0: mid - 0.07, x1: mid + 0.07, y0, y1: y1 + 0.08 }, low + thick - 1, low + thick + 1.4, coat(0x6f7a7c, 'metal'));
  chimney(g, r.x0 + 0.42, r.y0 + (r.y1 - r.y0) * 0.36, low, tall + 26, coat(0x9c8d78, 'ashlar'), 1, 0.5);
  beds(job, r, stone);
};

/** A small château in cream stone, a pepper-pot tower at each front corner and a steep blue roof full of windows. */
const chateau: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xe8d9b8, 'ashlar');
  const pale = 0xfaf3e2;
  const slate = coat(0x4a5f7d, 'slates');
  const gold = 0xd9a440;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const top = STOREY * 2 + 6;
  const body: Rect = { x0: r.x0 + 0.24, x1: r.x1 - 0.24, y0: r.y0 + 0.06, y1: r.y1 - 0.02 };
  const look: WindowLook = { kind: 'cross', trim: pale, head: 'arch', cloths: [0xf7ecd2, 0x8fa4c0] };
  mass(g, body, 0, top, wall, undefined, ['top']);
  band(g, body, 0, 6, 0.04, 0xc4b594, 'ashlar');
  for (const f of wallsOf(g, body, wall)) {
    const [a, b] = isFront(f) ? [f.a + 0.8, f.b - 0.8] : [f.a + 0.5, f.b - 0.5];
    const skip = isFront(f) ? byDoor(job, 0.2, 0.7) : undefined;
    windowRow(f, { a, b, every: 0.82, wide: 0.38, sill: 9, head: 31, look, seed, floor: 0, ...(skip === undefined ? {} : { skip }) });
    windowRow(f, { a, b, every: 0.82, wide: 0.36, sill: STOREY + 10, head: STOREY + 32, look: { ...look, head: 'gable' }, seed: seed + 5, floor: STOREY + 2, ...(isFront(f) ? { skip: (u) => Math.abs(u - job.doorAt) < 0.72 } : {}) });
  }
  band(g, body, STOREY + 3, STOREY + 6, 0.04, pale);
  // The middle of the front stands forward and rises into a gable of its own.
  for (const f of wallsOf(g, body, wall)) {
    if (!isFront(f)) continue;
    const [a, b, m] = [job.doorAt - 0.74, job.doorAt + 0.74, job.doorAt];
    f.box(a, b, STOREY + 6, top + 8, 0.08, wall);
    const face = new Wall(g, { ...body, y0: body.y0 - 0.08, y1: body.y1 + 0.08 }, f.side, wall);
    windowAt(face, m, 0.56, STOREY + 11, top - 2, { ...look, kind: 'grid' }, seed + 9, STOREY + 2);
    face.poly([[a - 0.08, top + 8], [b + 0.08, top + 8], [m, top + 30]], wall.color, 0.01, { made: 'ashlar' });
    if (f.round) face.poly([[a - 0.08, top + 8], [b + 0.08, top + 8], [m, top + 30]], shade(wall.color, 0.2), -0.12);
    for (const [p, q] of [[[a - 0.1, top + 7], [m, top + 31]], [[m, top + 31], [b + 0.1, top + 7]]] as const) sheet(g, pale, [face.spot(p[0], p[1], 0.06), face.spot(q[0], q[1], 0.06), face.spot(q[0], q[1], -0.14), face.spot(p[0], p[1], -0.14)]);
    face.poly(Array.from({ length: 14 }, (_, i) => [m + Math.cos((i / 14) * Math.PI * 2) * 0.17, top + 16 + Math.sin((i / 14) * Math.PI * 2) * 0.17 * ROUND] as const), gold, 0.03, FINISH.metal);
    railing(f, a + 0.1, b - 0.1, STOREY + 9, 0.3, 'iron', 0x3f4a5a, true, 11);
    f.box(a + 0.06, b - 0.06, STOREY + 6, STOREY + 9, 0.32, pale);
    quoins(new Wall(g, { ...body, x0: a, x1: b, y0: body.y0 - 0.08, y1: body.y1 + 0.08 }, f.side, wall), STOREY + 10, top + 6, pale, 6);
  }
  job.door();
  doorway(job, r, wall, pale);
  cornice(g, body, top, pale, 1.1);
  const cap = mansard(g, body, top, 42, slate, Math.min(w, d) * 0.22);
  for (const f of wallsOf(g, body, wall)) {
    const n = isFront(f) ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const u = f.a + 0.9 + ((i + 0.5) * (f.long - 1.8)) / n;
      if (isFront(f) && Math.abs(u - job.doorAt) < 0.8) continue;
      dormer(f, u, top + 5, -0.12, 0.6, { ...look, head: 'none' }, slate, seed + i, 0.3, 18);
    }
  }
  mass(g, grown(cap.top, -0.04), cap.z, cap.z + 0.8, coat(0x8b9094, 'seams'), 0x9aa0a3);
  for (const f of wallsOf(g, cap.top, wall)) railing(f, f.a, f.b, cap.z, 0, 'iron', 0x3f4a5a, false, 7);
  for (const x of [body.x0 + w * 0.24, body.x1 - w * 0.24]) chimney(g, x, r.y0 + d * 0.4, top + 24, cap.z + 26, coat(0xd3c09a, 'ashlar'), 3, 0.42);
  // The pepper pots.
  for (const [i, x] of [r.x0 + 0.5, r.x1 - 0.5].entries()) {
    const ys = inRound(g) ? [r.y1 - 0.5, r.y0 + 0.5] : [r.y1 - 0.5];
    for (const y of ys) {
      const peak = top + 16;
      round(g, x, y, 0, peak, 0.56, 0.54, wall.color);
      for (const z of [5, STOREY + 3, top, peak - 3]) round(g, x, y, z, 3, 0.6, 0.6, pale);
      for (const z of [12, STOREY + 12]) turretWindows(g, x, y, 0.55, z, 17, pale, seed + i);
      turretWindows(g, x, y, 0.55, top + 5, 8, pale, seed + i + 3);
      round(g, x, y, peak, 2.6, 0.68, 0.68, pale);
      round(g, x, y, peak + 2.6, 50, 0.68, 0.02, slate.color);
      round(g, x, y, peak + 51, 9, 0.02, 0.01, gold);
      tuft(g, [x, y, peak + 54], 0.045, gold);
    }
  }
  // Clipped cones of box on both sides of the steps.
  for (const f of wallsOf(g, r, wall)) if (isFront(f)) for (const s of [-1, 1]) wallLamp(f, job.doorAt + s * 0.6, 32, 0x3f4a5a);
  beds(job, r, wall);
};

/** A mountain chalet: a stone foot, dark timber floors with carved balconies of geraniums, and one great low gable. */
const chalet: Style = (job) => {
  const { g, r, seed } = job;
  const lime = coat(0xf2ead8, 'stucco');
  const wood = coat(0x8a5634, 'planks');
  const carved = 0xb57a48;
  const pale = 0xf9efd9;
  const roof = coat(0x6a5548, 'tiles');
  const green = 0x3f6a4a;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const [ground, top] = [42, 78];
  const look: WindowLook = { kind: 'cross', trim: pale, shutters: green, cloths: [0xfdf6e6, 0xd9564a], flowers: 0.5 };
  mass(g, r, 0, ground, lime, undefined, ['top']);
  band(g, r, 0, 12, 0.035, 0xa39a8c, 'ashlar');
  floorOfWindows(job, r, lime, 0, { ...look, head: 'arch', flowers: 0 }, { every: 1.15, wide: 0.36, sill: 15, head: 32 });
  mass(g, r, ground, top, wood, undefined, ['top']);
  const eaves = 0.44;
  const rise = 46;
  job.door();
  doorway(job, r, lime, carved);
  const back: Rect = { ...r };
  gableRoof(g, back, top, rise, 'y', roof, wood, eaves, carved);
  const peak = (u: number): number => top + rise * (1 - Math.abs(u - (r.x0 + r.x1) / 2) / (w / 2));
  // A balcony of cut-out boards with a trough of geraniums along its rail.
  const gallery = (f: Wall, a: number, b: number, z: number, out: number): void => {
    f.box(a, b, z - 3, z, out, carved);
    const n = Math.round((b - a) / (f.round ? 0.15 : 0.28));
    const wide = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const u = a + i * wide;
      f.box(u + 0.012, u + wide - 0.012, z + 1, z + 12, out, i % 2 === 0 ? carved : lit(carved, 0.1), { from: out - 0.03 });
      if (f.round) f.poly([[u + wide / 2, z + 4], [u + wide / 2 + 0.028, z + 6.6], [u + wide / 2, z + 9.2], [u + wide / 2 - 0.028, z + 6.6]], shade(wood.color, 0.4), out + 0.004);
    }
    f.box(a - 0.02, b + 0.02, z + 12, z + 13.6, out + 0.02, wood.color, { from: out - 0.06 });
    if (f.round) for (const u of [a, b - 0.04]) f.box(u, u + 0.04, z, z + 13, out - 0.04, carved);
    flowerBox(new Wall(g, { x0: f.r.x0, x1: f.r.x1, y0: f.r.y0 - out, y1: f.r.y1 + out }, f.side, wood), a + 0.06, b - 0.06, z + 14, seed + z, 0.14);
    for (let u = a + 0.12; u < b; u += Math.max(0.9, (b - a) / 5)) f.box(u - 0.035, u + 0.035, z - 9, z - 3, out * 0.7, wood.color, { hidden: ['top'] });
  };
  for (const f of wallsOf(g, r, wood)) {
    for (let z = ground + 5; z < top; z += 6) if (f.round) f.box(f.a, f.b, z, z + 0.7, 0.012, shade(wood.color, 0.18), { hidden: ['ends', 'under'] });
    f.box(f.a - 0.03, f.b + 0.03, ground - 1.5, ground + 2, 0.06, carved);
    windowRow(f, { a: f.a + 0.3, b: f.b - 0.3, every: 1.1, wide: 0.34, sill: ground + 13, head: ground + 30, look: isFront(f) ? { ...look, flowers: 0 } : look, seed: seed + 2, floor: ground + 2 });
    if (!isFront(f)) {
      brackets(f, top - 10, top - 3, eaves * 0.8, 0.7, carved);
      continue;
    }
    const mid = f.mid;
    for (const s of [-1, 0, 1]) windowAt(f, mid + s * 0.8, 0.34, top + 9, top + 25, { ...look, flowers: 0 }, seed + 20 + s, top - 2);
    windowAt(f, mid, 0.26, top + 31, top + 39, { kind: 'cross', trim: pale, cloth: 'none' }, seed + 30, top + 20);
    // A painted garland runs under the point of the gable.
    for (let i = -6; i <= 6; i++) f.tuft(mid + i * 0.09, top + 28 - Math.abs(i) * 0.4 + (i % 2) * 0.7, 0.015, 0.03, i % 3 === 0 ? 0xd9564a : pale);
    // Beams carry the roof out over the balconies.
    for (const u of [f.a + 0.12, f.a + w * 0.25, f.b - w * 0.25, f.b - 0.12]) f.box(u - 0.05, u + 0.05, peak(u) - 8, peak(u) - 3, eaves - 0.05, carved);
    gallery(f, mid - 1.3, mid + 1.3, top + 2, 0.32);
    gallery(f, f.a + 0.06, f.b - 0.06, ground + 4, 0.4);
  }
  // Stones hold the shingles down against the wind, as they do in the high valleys.
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) for (const k of [0.22, 0.6]) {
    const [x, y] = [(r.x0 + r.x1) / 2 + side * (w / 2) * k, r.y0 + 0.2 + ((i + dice(seed, i, side, k) * 0.4) * d) / 7];
    round(g, x, y, top + rise * (1 - k) - 1, 4.4, 0.1, 0.06, mix(0x8f8a82, 0xb5afa4, dice(seed, i, k)));
  }
  const cx = r.x0 + w * 0.3;
  chimney(g, cx, r.y0 + d * 0.34, top + 14, top + rise + 22, coat(0xb8ae9e, 'ashlar'), 1, 0.44);
  mass(g, { x0: cx - 0.3, x1: cx + 0.3, y0: r.y0 + d * 0.34 - 0.2, y1: r.y0 + d * 0.34 + 0.2 }, top + rise + 28, top + rise + 30.4, coat(0x8f8778, 'slates'));
  // Logs for the winter are stacked along one side.
  for (const f of wallsOf(g, r, lime)) {
    if (f.side !== 'east') continue;
    for (let row = 0; row < 4; row++) for (let i = 0; i < 9; i++) {
      const u = f.a + 0.35 + i * 0.13 + (row % 2) * 0.06;
      f.poly(Array.from({ length: 7 }, (_, k) => [u + Math.cos((k / 7) * Math.PI * 2) * 0.058, 4 + row * 4.4 + Math.sin((k / 7) * Math.PI * 2) * 2.2] as const), mix(0xd9b07a, 0xb88850, dice(seed, row, i)), 0.16);
    }
    f.box(f.a + 0.26, f.a + 1.62, 1.6, 20.4, 0.15, shade(wood.color, 0.2));
  }
  beds(job, r, lime);
};

// A dome of glass and white iron over a ring of windows, with palms growing under it.
function palmHouse(g: G, cx: number, cy: number, z: number, radius: number, seed: number): number {
  const iron = 0xf7f6ef;
  const wall = 18;
  const n = 16;
  const rings = 6;
  const at = (i: number, k: number): Spot => {
    // `k` from 0 to 1 climbs the ring of windows, and from 1 to 2 the dome over it.
    const a = (i / n) * Math.PI * 2;
    const [size, up] = k <= 1 ? [radius, wall * k] : [radius * Math.cos(((k - 1) * Math.PI) / 2), wall + Math.sin(((k - 1) * Math.PI) / 2) * radius * ROUND * 0.82];
    return [cx + Math.cos(a) * size, cy + Math.sin(a) * size, z + up];
  };
  round(g, cx, cy, z - 1, 4, radius + 0.1, radius + 0.1, iron);
  for (let i = 0; i < 14; i++) {
    const [a, far] = [dice(seed, i, 1) * Math.PI * 2, Math.sqrt(dice(seed, i, 2)) * radius * 0.66];
    tuft(g, [cx + Math.cos(a) * far, cy + Math.sin(a) * far, z + 8 + (1 - far / radius) * 34 * dice(seed, i, 3)], 0.2 + dice(seed, i, 4) * 0.12, mix(0x3f7046, 0x86b060, dice(seed, i, 5)));
  }
  const levels = [0, 1, ...Array.from({ length: rings }, (_, i) => 1 + ((i + 1) / rings) * 0.94)];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    if (!inRound(g) && Math.cos(a) + Math.sin(a) < -0.3) continue;
    const dim = 0.2 * (1 - (Math.sin(a) * 0.5 + 0.5));
    for (const [k, from] of levels.entries()) {
      const to = levels[k + 1];
      if (to === undefined) continue;
      sheet(g, shade(mix(0xb4dcd6, 0xe2f2ea, dice(seed, i, k)), dim), [at(i, from), at(i + 1, from), at(i + 1, to), at(i, to)], FINISH.glass, 0.42);
      // The iron between the panes: one bar up and one across.
      const bar = 0.06;
      sheet(g, shade(iron, dim), [at(i - bar, from), at(i + bar, from), at(i + bar, to), at(i - bar, to)]);
      const [low, high] = [at(i, from), at(i + 1, from)];
      sheet(g, shade(iron, dim), [low, high, [high[0], high[1], high[2] + 1.3], [low[0], low[1], low[2] + 1.3]]);
    }
  }
  const crown = z + wall + radius * ROUND * 0.82;
  round(g, cx, cy, crown - 3, 8, 0.2, 0.2, iron);
  round(g, cx, cy, crown + 5, 9, 0.24, 0.02, 0x6fa090);
  round(g, cx, cy, crown + 13, 10, 0.02, 0.01, 0xd9a440);
  return crown;
}

/** A long low garden house of honey stone, all arched windows, with a palm house of glass and iron in its middle. */
const orangery: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xe6cfa0, 'ashlar');
  const pale = 0xfbf5e4;
  const verdigris = 0x6fa090;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const top = 56;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 6, 0.04, 0xc9b387, 'ashlar');
  const look: WindowLook = { kind: 'grid', trim: pale, head: 'arch', cloth: 'none', lamps: 0.6 };
  for (const f of wallsOf(g, r, wall)) {
    const n = Math.round((f.long - 0.2) / 0.82);
    const step = (f.long - 0.2) / n;
    for (let i = 0; i < n; i++) {
      const u = f.a + 0.1 + (i + 0.5) * step;
      if (isFront(f) && byDoor(job, 0.24, 0.6)(u)) continue;
      windowAt(f, u, 0.5, 8, 45, look, seed + i, 0);
    }
    for (let i = 0; i <= n; i++) {
      const u = Math.min(f.b - 0.09, Math.max(f.a + 0.09, f.a + 0.1 + i * step));
      if (isFront(f) && byDoor(job, 0.08, 0.42)(u)) continue;
      f.box(u - 0.075, u + 0.075, 6, top - 5, 0.055, lit(wall.color, 0.12));
      f.box(u - 0.1, u + 0.1, top - 8, top - 5, 0.08, pale);
    }
  }
  job.door();
  doorway(job, r, wall, pale);
  hood(job, r, wall, 45, 0.58, 0.3, pale);
  cornice(g, r, top, pale, 1.2);
  parapet(g, r, top, 2, wall, pale, 0xd3c4a2);
  for (const f of wallsOf(g, r, wall)) railing(f, f.a, f.b, top + 3, 0, 'stone', pale, false, 10);
  for (const [x, y] of [[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]] as const) {
    const [ux, uy] = [x + (x === r.x0 ? 0.12 : -0.12), y + (y === r.y0 ? 0.12 : -0.12)];
    mass(g, { x0: ux - 0.13, x1: ux + 0.13, y0: uy - 0.13, y1: uy + 0.13 }, top + 2, top + 15, coat(pale, 'ashlar'));
    round(g, ux, uy, top + 15, 8, 0.06, 0.15, 0xc9b387);
    tuft(g, [ux, uy, top + 26], 0.16, 0x5d8a52);
  }
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  // A little copper-roofed pavilion stands at each end of the roof.
  const ends = [r.x0 + 0.82, r.x1 - 0.82] as const;
  for (const [i, x] of ends.entries()) {
    const part: Rect = { x0: x - 0.42, x1: x + 0.42, y0: cy - 0.62, y1: cy + 0.62 };
    mass(g, part, top, top + 22, wall, undefined, ['top']);
    for (const f of wallsOf(g, part, wall)) windowRow(f, { a: f.a + 0.06, b: f.b - 0.06, every: 0.4, wide: 0.26, sill: top + 5, head: top + 19, look: { ...look, kind: 'cross' }, seed: seed + 11 + i, floor: top });
    hipRoof(g, part, top + 22, 15, coat(verdigris, 'seams'), 0.1, pale);
    if (i === 0) palmHouse(g, cx, cy, top + 2, Math.min(d / 2 - 0.5, w / 2 - 1.4), seed);
  }
  for (const [x, y] of [[cx - 1.55, r.y1 - 0.4], [cx + 1.55, r.y1 - 0.4], [cx, r.y1 - 0.34]] as const) {
    round(g, x, y, top + 1, 7, 0.1, 0.16, 0xb3603f);
    tuft(g, [x, y, top + 14], 0.17, 0x5d8a52);
    for (const [dx, dz] of [[0.07, 15], [-0.08, 12], [0.02, 18]] as const) tuft(g, [x + dx, y + 0.09, top + dz], 0.035, 0xf08a2e);
  }
  beds(job, r, wall);
};

// The ribs, the frame and the stencilled marks of a shipping container's side.
function corrugated(w: Wall, z0: number, z1: number, paint: Coat, seed: number, gaps: readonly (readonly [number, number])[] = []): void {
  const free = (u: number): boolean => gaps.every(([a, b]) => u < a - 0.05 || u > b + 0.05);
  const n = Math.round(w.long / (w.round ? 0.13 : 0.24));
  for (let i = 1; i < n; i++) {
    const u = w.a + (i * w.long) / n;
    if (free(u)) w.box(u - 0.03, u + 0.03, z0 + 3, z1 - 3, 0.022, lit(paint.color, 0.05), { hidden: ['top', 'under'] });
  }
  const dark = shade(paint.color, 0.22);
  for (const z of [z0, z1 - 3]) w.box(w.a - 0.01, w.b + 0.01, z, z + 3, 0.04, dark);
  for (const u of [w.a - 0.01, w.b - 0.06]) w.box(u, u + 0.07, z0, z1, 0.045, dark);
  for (const u of [w.a - 0.02, w.b - 0.08]) for (const z of [z0 - 0.2, z1 - 3.6]) w.box(u, u + 0.1, z, z + 3.8, 0.055, 0x4a4e50);
  const from = w.b - 0.9;
  if (w.long > 1.8 && free(from) && free(w.b - 0.3)) for (let i = 0; i < 6; i++) if (dice(seed, i, 71) > 0.2) w.quad(from + i * 0.11, from + i * 0.11 + 0.07, z1 - 10, z1 - 6, 0xf4efe2, 0.03);
}

/** Three old shipping containers bolted into a harbour home, with a deck, a hammock's worth of shade and a wind pump. */
const containers: Style = (job) => {
  const { g, r, seed } = job;
  const [teal, rust, sand] = [coat(0x2f7a80, 'metal'), coat(0xb4512f, 'metal'), coat(0xdba544, 'metal')];
  const black = 0x2f3638;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const [ground, upper] = [43, 82];
  const pane: WindowLook = { kind: 'casement', trim: black, cloths: [0xf4ead2, 0xe08a5a], lamps: 0.5 };
  const left: Rect = { ...r, x1: r.x0 + w / 2 - 0.01 };
  const right: Rect = { ...r, x0: r.x0 + w / 2 + 0.01 };
  for (const [part, paint, k] of [[left, teal, 0], [right, sand, 1]] as const) {
    mass(g, part, 0, ground, paint, lit(paint.color, 0.12));
    for (const f of wallsOf(g, part, paint)) {
      if ((f.side === 'east' && k === 0) || (f.side === 'west' && k === 1)) continue;
      if (!isFront(f)) {
        const holes = [[f.a + 0.4, f.a + 1.1], [f.a + 1.5, f.a + 2]] as const;
        corrugated(f, 0, ground, paint, seed + k, holes);
        for (const [a, b] of holes) windowAt(f, (a + b) / 2, b - a, 13, 31, pane, seed + k, 0);
        for (const [a, b] of holes) f.box(a - 0.06, b + 0.06, 32.5, 34.5, 0.14, black);
        continue;
      }
      // The ends that face the street are glazed from floor to roof wherever the door and its plate leave room.
      const taken: (readonly [number, number])[] = [[job.doorAt - 0.54, job.doorAt + 0.54], ...(job.plate === null ? [] : [job.plate])];
      const holes = f.long > 1 ? [[f.a + 0.16, f.b - 0.16] as const].filter(([a, b]) => taken.every(([p, q]) => b < p || a > q)) : [];
      corrugated(f, 0, ground, paint, seed + k, [...taken, ...holes]);
      for (const [a, b] of holes) windowAt(f, (a + b) / 2, b - a, 5, 36, pane, seed + 7, 0);
    }
  }
  job.door();
  doorway(job, r, sand, black);
  hood(job, r, sand, 45, 0.5, 0.4, rust.color);
  // The third one lies across the two at the back, one end hanging out over the yard.
  const cross: Rect = { x0: r.x0 - 0.28, x1: r.x1 - 0.06, y0: r.y0 + 0.02, y1: r.y0 + d * 0.5 };
  mass(g, cross, ground, upper, rust, lit(rust.color, 0.1));
  for (const f of wallsOf(g, cross, rust)) {
    const [a, b] = f.side === 'south' ? [f.a + 0.5, f.b - 0.5] : isFront(f) ? [f.a + 0.7, f.a + 1.5] : [f.a + 0.14, f.b - 0.14];
    corrugated(f, ground, upper, rust, seed + 3, [[a, b]]);
    if (isFront(f)) {
      const n = f.side === 'south' ? 3 : 1;
      for (let i = 0; i < n; i++) windowAt(f, a + ((i + 0.5) * (b - a)) / n, (b - a) / n - 0.05, ground + (f.side === 'south' ? 3 : 12), upper - 6, pane, seed + 9 + i, ground);
    } else windowAt(f, f.mid, b - a, ground + 6, upper - 7, { ...pane, kind: 'plain' }, seed + 12, ground);
  }
  // Decking, a wire rail and everything that has collected on it.
  const deck: Rect = { x0: r.x0 + 0.03, x1: r.x1 - 0.03, y0: cross.y1, y1: r.y1 - 0.03 };
  mass(g, deck, ground, ground + 2, coat(0xb98a5c, 'planks'), 0xc99a68);
  for (let y = deck.y0 + 0.14; y < deck.y1; y += 0.14) mass(g, { x0: deck.x0, x1: deck.x1, y0: y - 0.008, y1: y + 0.008 }, ground + 2, ground + 2.2, coat(0x8a623e, 'paint'));
  parasol(g, deck.x1 - 0.72, (deck.y0 + deck.y1) / 2, ground + 2, 0x3f8a94);
  planter(g, { x0: deck.x0 + 0.1, x1: deck.x0 + 0.34, y0: deck.y0 + 0.16, y1: deck.y1 - 0.2 }, ground + 2, seed, 0x4a5a5c);
  for (const [i, color] of [0xd9564a, 0xf4efe2, 0x3f8a94].entries()) round(g, deck.x0 + 0.62 + i * 0.14, deck.y1 - 0.22, ground + 2, 5 + (i % 2) * 3, 0.06, 0.06, color);
  for (const f of wallsOf(g, deck, teal)) {
    if (f.side === 'north') continue;
    if (f.side === 'south') railing(f, f.a, f.b, ground + 2, 0, 'iron', black, false, 13);
    else if (f.side === 'east' || f.round) railing(f, f.a, f.b, ground + 2, 0, 'iron', black, false, 13);
  }
  // Lamps on a string from the upper box to a mast at the corner of the deck.
  const mast: Spot = [deck.x1 - 0.07, deck.y1 - 0.07, ground + 2];
  mass(g, { x0: mast[0] - 0.025, x1: mast[0] + 0.025, y0: mast[1] - 0.025, y1: mast[1] + 0.025 }, ground + 2, ground + 40, coat(black, 'metal'));
  for (let i = 1; i < 8; i++) {
    const k = i / 8;
    tuft(g, [cross.x0 + 0.5 + (mast[0] - cross.x0 - 0.5) * k, cross.y1 + (mast[1] - cross.y1) * k, upper - 2 + (ground + 39 - upper + 2) * k - Math.sin(k * Math.PI) * 7], 0.032, of([0xffd98a, 0xfff0c4], i), FINISH.glow);
  }
  solarPanels(g, cross.x0 + 0.3, cross.y0 + 0.4, upper, 4, 1);
  // A small wind pump turns over the roof.
  const [px, py] = [cross.x1 - 0.36, cross.y0 + 0.4];
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) sheet(g, 0x8f979a, [[px + dx * 0.16 - 0.014, py + dy * 0.16, upper], [px + dx * 0.16 + 0.014, py + dy * 0.16, upper], [px + 0.014, py, upper + 38], [px - 0.014, py, upper + 38]], FINISH.metal);
  round(g, px, py, upper + 38, 4, 0.04, 0.04, black);
  for (let i = 0; i < 10; i++) {
    const [p, q] = [(i / 10) * Math.PI * 2, ((i + 0.55) / 10) * Math.PI * 2];
    const blade = (a: number, k: number): Spot => [px + Math.cos(a) * k, py + 0.08, upper + 40 + Math.sin(a) * k * ROUND];
    sheet(g, i % 2 === 0 ? 0xd9564a : 0xf4efe2, [blade(p, 0.07), blade(q, 0.07), blade(q, 0.3), blade(p, 0.3)], FINISH.metal);
  }
  beds(job, r, teal);
};

/** The homes above, by name. */
export const RARE_HOME_STYLES = { butterfly, chateau, chalet, orangery, containers } as const;
