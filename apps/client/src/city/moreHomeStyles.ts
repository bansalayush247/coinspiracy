// Homes that stand where a style of homeStyles.ts would come round again, so no two of the city's houses share a shape.
import { lit, shade } from '../game/palette.js';
import {
  FINISH, ROUND, Wall, band, brackets, chimney, cornice, dormer, downpipe, flowerBox, gableRoof, grown, hipRoof, inRound, isFront, mansard, mass, parapet, pergola, pilaster, planter, railing,
  round, sheet, slope, tuft, vent, wallLamp, wallsOf, washing, windowAt, windowRow, type Rect, type WindowLook,
} from './facadeKit.js';
import { FIRST, STOREY, beds, coat, creeper, doorway, floorOfWindows, hood, of, turretWindows, type Style } from './homeStyles.js';

// ---------- Low Tide ----------

/** A shingled saltbox: its roof sweeps from a high ridge at the back down to a deep porch over the street. */
const saltbox: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x8c9a94, 'tiles');
  const trim = 0xfbf6ea;
  const roof = coat(0x6b5a4c, 'slates');
  const [low, back, top] = [47, 74, 112];
  const ridge = r.y0 + (r.y1 - r.y0) * 0.3;
  const look: WindowLook = { kind: 'sash', trim, head: 'ledge', flowers: 0.6, cloths: [0xfdf3e0, 0x9ac0c8] };
  mass(g, r, 0, low, wall, undefined, ['top']);
  band(g, r, 0, 6, 0.025, 0x9a9088, 'ashlar');
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.3, sill: 13, head: 32 });
  for (const w of wallsOf(g, r, wall)) {
    if (w.side === 'north') w.quad(w.a, w.b, low, back, wall.color, 0, { made: wall.made });
    if (isFront(w)) continue;
    w.poly([[r.y0, low], [r.y1, low], [ridge, top], [r.y0, back]], wall.color, 0, { made: wall.made });
    for (const u of [r.y0, r.y1 - 0.06]) w.box(u, u + 0.06, 6, u === r.y0 ? back - 4 : low, 0.02, trim, { hidden: ['top'] });
    windowAt(w, ridge + 0.05, 0.32, 62, 84, look, seed + 2, FIRST);
    windowAt(w, ridge + 0.85, 0.26, 58, 74, { ...look, flowers: 0 }, seed + 3, FIRST);
  }
  job.door();
  doorway(job, r, wall, trim);
  const [x0, x1, out] = [r.x0 - 0.14, r.x1 + 0.14, 0.3];
  const dip = ((top - low) / (r.y1 - ridge)) * out;
  slope(g, 'north', [[x0, r.y0 - 0.12, back - 5], [x1, r.y0 - 0.12, back - 5], [x1, ridge, top + 1.6], [x0, ridge, top + 1.6]], roof);
  slope(g, 'south', [[x0, r.y1 + out, low - dip + 1.6], [x1, r.y1 + out, low - dip + 1.6], [x1, ridge, top + 1.6], [x0, ridge, top + 1.6]], roof);
  const front = new Wall(g, r, 'south', wall);
  front.box(x0, x1, low - dip - 1.4, low - dip + 1.4, out + 0.01, trim, { from: out - 0.04 });
  for (const w of wallsOf(g, r, wall)) {
    if (isFront(w)) continue;
    w.poly([[r.y1 + out, low - dip - 1.6], [r.y1 + out, low - dip + 1.6], [ridge, top + 1.6], [ridge, top - 1.8]], trim, 0.142);
    w.poly([[ridge, top - 1.8], [ridge, top + 1.6], [r.y0 - 0.12, back - 5], [r.y0 - 0.12, back - 8]], trim, 0.142);
  }
  mass(g, { x0, x1, y0: ridge - 0.04, y1: ridge + 0.04 }, top, top + 2.6, coat(shade(roof.color, 0.16), 'paint'));
  // One long dormer with a lean-to roof lights the loft.
  const box: Rect = { x0: r.x0 + 0.55, x1: r.x1 - 0.55, y0: ridge + 0.35, y1: r.y1 - 0.55 };
  const foot = low + ((r.y1 - box.y1) / (r.y1 - ridge)) * (top - low) - 2;
  mass(g, box, foot, foot + 24, wall, undefined, ['top', 'under']);
  for (const w of wallsOf(g, box, wall)) if (w.side === 'south') windowRow(w, { a: w.a + 0.05, b: w.b - 0.05, every: 0.5, wide: 0.36, sill: foot + 5, head: foot + 20, look: { ...look, flowers: 0 }, seed: seed + 5, floor: foot - 6 });
  slope(g, 'south', [[box.x0 - 0.1, box.y1 + 0.12, foot + 23], [box.x1 + 0.1, box.y1 + 0.12, foot + 23], [box.x1 + 0.1, box.y0 - 0.1, foot + 34], [box.x0 - 0.1, box.y0 - 0.1, foot + 34]], roof);
  new Wall(g, box, 'south', wall).box(box.x0 - 0.1, box.x1 + 0.1, foot + 21, foot + 23, 0.12, trim);
  chimney(g, r.x0 + 0.5, ridge, top - 6, top + 20, coat(0x8f8880, 'ashlar'), 2, 0.34);
  beds(job, r, wall);
};

/** A barn-red house under a gambrel roof, its hayloft doors now a window over the lane. */
const gambrel: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xa84a40, 'planks');
  const trim = 0xfaf4e6;
  const roof = coat(0x5a6468, 'seams');
  const [eave, knee, top] = [FIRST - 2, FIRST + 32, FIRST + 48];
  const [mid, inset] = [(r.x0 + r.x1) / 2, 0.42];
  const look: WindowLook = { kind: 'grid', trim, head: 'lintel', flowers: 0.5, cloths: [0xfdf3e0, 0xe8c070] };
  mass(g, r, 0, eave, wall, undefined, ['top']);
  band(g, r, 0, 9, 0.03, 0xa39a8e, 'ashlar');
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.34, sill: 14, head: 32 });
  job.door();
  doorway(job, r, wall, trim);
  const over = 0.16;
  const [y0, y1] = [r.y0 - over, r.y1 + over];
  for (const [side, edge, k] of [['west', r.x0, 1], ['east', r.x1, -1]] as const) {
    const [e, n] = [edge - k * 0.14, edge + k * inset];
    slope(g, side, [[n, y0, knee + 1.4], [n, y1, knee + 1.4], [mid, y1, top + 1.4], [mid, y0, top + 1.4]], roof);
    slope(g, side, [[e, y0, eave - 4], [e, y1, eave - 4], [n, y1, knee + 1.4], [n, y0, knee + 1.4]], { ...roof, color: shade(roof.color, 0.08) });
  }
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) {
      for (const k of [0.27, 0.73]) dormer(w, w.a + w.long * k, eave + 8, -0.04, 0.6, { kind: 'grid', trim }, roof, seed, 0.32, 18);
      for (const u of [w.a, w.b - 0.07]) w.box(u, u + 0.07, 9, eave, 0.02, trim, { hidden: ['top'] });
      continue;
    }
    const line = [[r.x0, eave], [r.x0 + inset, knee], [mid, top], [r.x1 - inset, knee], [r.x1, eave]] as const;
    w.poly([[r.x0, eave], [r.x1, eave], [r.x1 - inset, knee], [mid, top], [r.x0 + inset, knee]], wall.color, 0, { made: wall.made });
    for (const [i, [u, z]] of line.entries()) {
      const next = line[i + 1];
      if (next !== undefined) w.poly([[u, z - 3.4], [next[0], next[1] - 3.4], [next[0], next[1] + 1.4], [u, z + 1.4]], trim, over);
    }
    for (const u of [w.a, w.b - 0.07]) w.box(u, u + 0.07, 9, eave, 0.02, trim, { hidden: ['top'] });
    w.box(w.a, w.b, eave - 1.5, eave + 1, 0.035, trim);
    for (const s of [-1, 1]) windowAt(w, mid + s * 0.21, 0.36, eave + 6, eave + 27, { ...look, flowers: 0 }, seed + s, FIRST);
    // The old loft doors stand open beside the panes, under the beam that once lifted hay.
    for (const s of [-1, 1]) {
      const [a, b] = [mid + s * 0.43, mid + s * 0.73];
      w.box(Math.min(a, b), Math.max(a, b), eave + 5, eave + 27, 0.035, coat(shade(wall.color, 0.12), 'planks'));
      w.poly([[a, eave + 6], [a + s * 0.05, eave + 6], [b, eave + 26], [b - s * 0.05, eave + 26]], trim, 0.04);
    }
    w.box(mid - 0.035, mid + 0.035, top - 12, top - 8, 0.36, 0x5a4034);
  }
  // A louvred turret with a weather vane on the ridge.
  const cap: Rect = { x0: mid - 0.24, x1: mid + 0.24, y0: (r.y0 + r.y1) / 2 - 0.24, y1: (r.y0 + r.y1) / 2 + 0.24 };
  mass(g, cap, top - 6, top + 12, coat(trim, 'boards'), undefined, ['top']);
  for (const w of wallsOf(g, cap, coat(trim, 'paint'))) for (let z = top + 3; z < top + 10; z += 2.2) w.quad(w.a + 0.08, w.b - 0.08, z, z + 1.2, 0x5a5f60);
  hipRoof(g, cap, top + 12, 11, roof, 0.07, trim);
  round(g, mid, (cap.y0 + cap.y1) / 2, top + 22, 10, 0.014, 0.014, 0x3a3436);
  tuft(g, [mid, (cap.y0 + cap.y1) / 2, top + 32], 0.05, 0xd9a440);
  beds(job, r, wall);
};

/** A round upper storey under a wide cone of tiles, sitting on a square stone base. */
const roundhouse: Style = (job) => {
  const { g, r, seed } = job;
  const base = coat(0xc9b698, 'ashlar');
  const drum = 0xf0dfc4;
  const trim = 0x5a4334;
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  const wide = 1.24;
  mass(g, r, 0, FIRST - 8, base, 0xd8cdb8);
  floorOfWindows(job, r, base, 0, { kind: 'cross', trim, head: 'arch', flowers: 0.5, cloths: [0xf4e4c4, 0xc87a54] }, { every: 0.95, wide: 0.32, sill: 12, head: 33 });
  job.door();
  doorway(job, r, base, trim);
  band(g, r, FIRST - 10, FIRST - 7, 0.06, 0xe4d8c2);
  // Herbs and pots fill the four corners the round room leaves.
  for (const [i, [x, y]] of ([[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]] as const).entries()) {
    const [px, py] = [x + (x < cx ? 0.24 : -0.24), y + (y < cy ? 0.24 : -0.24)];
    if (i < 3) round(g, px, py, FIRST - 7, 6, 0.09, 0.12, 0xb3603f);
    if (i < 3) tuft(g, [px, py, FIRST + 4], 0.15, i % 2 === 0 ? 0x5d8a52 : 0x86a35c);
  }
  round(g, cx, cy, FIRST - 7, 40, wide, wide, drum);
  for (const z of [FIRST - 7, FIRST + 1, FIRST + 28]) round(g, cx, cy, z, 2, wide + 0.03, wide + 0.03, trim);
  turretWindows(g, cx, cy, wide, FIRST + 6, 18, trim, seed, 14);
  round(g, cx, cy, FIRST + 32, 2.4, wide + 0.2, wide + 0.2, trim);
  const tile = 0xb8623f;
  round(g, cx, cy, FIRST + 34, 16, wide + 0.22, 0.86, tile);
  round(g, cx, cy, FIRST + 50, 14, 0.88, 0.36, lit(tile, 0.06));
  // A lantern of glass lets light down into the middle.
  round(g, cx, cy, FIRST + 64, 10, 0.27, 0.27, 0xbfd6d2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    round(g, cx + Math.cos(a) * 0.28, cy + Math.sin(a) * 0.28, FIRST + 64, 10, 0.02, 0.02, trim);
  }
  round(g, cx, cy, FIRST + 74, 9, 0.38, 0.01, tile);
  chimney(g, cx + 0.55, cy - 0.62, FIRST + 44, FIRST + 76, base, 1, 0.24);
  tuft(g, [r.x1 - 0.22, r.y1 - 0.22, FIRST + 1], 0.16, 0x6f9a58);
  beds(job, r, base);
};

/** A pilot's house: sage boards, a deck round the upper floor and a glazed lookout to watch the ships from. */
const lookout: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x9fb08a, 'boards');
  const trim = 0xfdf8ec;
  const roof = coat(0x4c5a66, 'slates');
  const look: WindowLook = { kind: 'sash', trim, head: 'gable', flowers: 0.3, cloths: [0xfdf3e0, 0x7f9fb0] };
  mass(g, r, 0, FIRST - 6, wall, 0xb59a78);
  band(g, r, 0, 6, 0.025, 0x9a6a54, 'brick');
  floorOfWindows(job, r, wall, 0, { ...look, head: 'ledge' }, { every: 0.95, wide: 0.32, sill: 13, head: 33 });
  for (const w of wallsOf(g, r, wall)) for (const u of [w.a, w.b - 0.06]) w.box(u, u + 0.06, 6, FIRST - 6, 0.02, trim, { hidden: ['top'] });
  job.door();
  doorway(job, r, wall, trim);
  const deck = FIRST - 3;
  mass(g, grown(r, 0.14), deck - 3, deck, coat(trim, 'paint'), 0xb08f68);
  const upper: Rect = { x0: r.x0 + 0.06, x1: r.x1 - 0.62, y0: r.y0 + 0.06, y1: r.y1 - 0.62 };
  const top = deck + 31;
  mass(g, upper, deck, top, wall, undefined, ['top']);
  for (const w of wallsOf(g, upper, wall)) {
    windowRow(w, { a: w.a + 0.1, b: w.b - 0.1, every: 0.78, wide: 0.34, sill: deck + (isFront(w) ? 2 : 9), head: deck + 25, look: { ...look, flowers: 0, head: 'ledge' }, seed: seed + 1, floor: deck });
    w.box(w.b - 0.05, w.b, deck, top, 0.02, trim, { hidden: ['top'] });
  }
  hipRoof(g, upper, top, 18, roof, 0.2, trim);
  const [cx, cy] = [(upper.x0 + upper.x1) / 2, (upper.y0 + upper.y1) / 2];
  const cabin: Rect = { x0: cx - 0.5, x1: cx + 0.5, y0: cy - 0.5, y1: cy + 0.5 };
  mass(g, cabin, top + 4, top + 34, coat(trim, 'boards'), undefined, ['top']);
  for (const w of wallsOf(g, cabin, coat(trim, 'paint'))) windowRow(w, { a: w.a + 0.05, b: w.b - 0.05, every: 0.3, wide: 0.24, sill: top + 17, head: top + 32, look: { kind: 'plain', trim, cloth: 'none', head: 'none', lamps: 0.7 }, seed: seed + 4, floor: top + 8 });
  hipRoof(g, cabin, top + 34, 13, roof, 0.16, trim);
  round(g, cx, cy, top + 46, 26, 0.016, 0.016, 0xf4efe2);
  // Signal flags fly from the mast.
  for (const [i, c] of [0xd9534a, 0xf6d36e, 0x3f6f9a].entries()) sheet(g, c, [[cx, cy, top + 70 - i * 7], [cx + 0.3, cy, top + 68.6 - i * 7], [cx + 0.3, cy, top + 65 - i * 7], [cx, cy, top + 64 - i * 7]]);
  for (const side of ['east', 'south'] as const) {
    const w = new Wall(g, r, side, wall);
    railing(w, w.a - 0.12, w.b + 0.12, deck, 0.11, 'timber', trim, false, 12);
  }
  for (const side of inRound(g) ? (['north', 'west'] as const) : []) {
    const w = new Wall(g, r, side, wall);
    railing(w, w.a - 0.12, w.b + 0.12, deck, 0.11, 'timber', trim, false, 12);
  }
  // A spyglass on its stand at the corner of the deck.
  const [sx, sy] = [r.x1 - 0.28, r.y1 - 0.28];
  round(g, sx, sy, deck, 12, 0.05, 0.015, 0x5a4438);
  mass(g, { x0: sx - 0.05, x1: sx + 0.22, y0: sy - 0.035, y1: sy + 0.035 }, deck + 12, deck + 15, coat(0xc9973f, 'metal'));
  beds(job, r, wall);
};

/** A brown sandstone town house with two bays up its front and a green mansard. */
const brownstone: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x8d6652, 'ashlar');
  const trim = 0xc9a88c;
  const roof = coat(0x587a6c, 'slates');
  const top = FIRST + 32;
  const look: WindowLook = { kind: 'sash', trim: 0x4a3a34, head: 'ledge', lamps: 0.5, cloths: [0xf4e8d0, 0x9a4a4a] };
  mass(g, r, 0, top, wall, undefined, ['top']);
  for (const z of [0, 8, 16]) band(g, r, z, z + 6.6, 0.03, shade(wall.color, 0.1), 'ashlar');
  floorOfWindows(job, r, wall, 0, { ...look, head: 'keystone' }, { every: 0.95, wide: 0.34, sill: 14, head: 34 });
  job.door();
  doorway(job, r, wall, trim);
  band(g, r, FIRST - 9, FIRST - 6, 0.05, trim);
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) {
      windowRow(w, { a: w.a + 0.12, b: w.b - 0.12, every: 0.85, wide: 0.32, sill: FIRST + 7, head: FIRST + 27, look, seed: seed + 1, floor: FIRST });
      downpipe(w, w.b - 0.12, top);
      continue;
    }
    for (const k of [0.24, 0.76]) {
      const u = w.a + w.long * k;
      const [a, b, out] = [u - 0.46, u + 0.46, 0.28];
      // The bay rests on a corbel of three steps.
      for (const [i, z] of [FIRST - 6, FIRST - 3, FIRST].entries()) w.box(a + 0.2 - i * 0.08, b - 0.2 + i * 0.08, z, z + 3, 0.1 + i * 0.07, trim);
      w.box(a, b, FIRST + 3, top + 2, out, wall);
      const bay = new Wall(g, w.side === 'south' ? { ...r, y1: r.y1 + out } : { ...r, y0: r.y0 - out }, w.side, wall);
      for (const s of [-1, 1]) windowAt(bay, u + s * 0.21, 0.32, FIRST + 8, FIRST + 28, look, seed + s, FIRST);
      w.box(a - 0.04, b + 0.04, top + 2, top + 5, out + 0.05, trim);
      w.box(a, b, top + 5, top + 8, out, shade(roof.color, 0.1), { top: lit(roof.color, 0.1) });
    }
  }
  cornice(g, r, top, trim, 1.1);
  const cap = mansard(g, r, top, 24, roof, 0.3);
  for (const w of wallsOf(g, r, wall)) for (const k of [0.24, 0.76]) dormer(w, w.a + w.long * k, top + 4, -0.06, 0.34, { kind: 'sash', trim }, roof, seed, 0.3, 14);
  chimney(g, cap.top.x0 + 0.24, cap.top.y0 + 0.5, cap.z, cap.z + 18, coat(shade(wall.color, 0.1), 'brick'), 3, 0.34);
  // A small roof garden under a skylight.
  mass(g, { x0: cap.top.x1 - 0.95, x1: cap.top.x1 - 0.35, y0: cap.top.y0 + 0.4, y1: cap.top.y0 + 1.1 }, cap.z, cap.z + 5, coat(0x3f4a4a, 'metal'), 0x9cc4c8);
  planter(g, { x0: cap.top.x0 + 0.3, x1: cap.top.x1 - 0.3, y0: cap.top.y1 - 0.4, y1: cap.top.y1 - 0.18 }, cap.z, seed);
  beds(job, r, wall);
};

/** A net loft made over for living: tall factory panes under a roof of three glazed teeth. */
const netLoft: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x9a5f4c, 'brick');
  const iron = 0x33403f;
  const pale = 0xd9cbb4;
  const top = FIRST + 32;
  const pane: WindowLook = { kind: 'grid', trim: iron, head: 'lintel', lamps: 0.55, cloth: 'none' };
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 8, 0.025, 0x6a625e, 'concrete');
  floorOfWindows(job, r, wall, 0, pane, { every: 1, wide: 0.44, sill: 12, head: 34 });
  job.door();
  doorway(job, r, wall, iron);
  for (const w of wallsOf(g, r, wall)) {
    const n = 3;
    for (let i = 0; i <= n; i++) pilaster(w, Math.min(w.b - 0.09, Math.max(w.a + 0.09, w.a + (i * w.long) / n)), 0.16, FIRST - 6, top, 0.05, shade(wall.color, 0.08));
    for (let i = 0; i < n; i++) windowAt(w, w.a + ((i + 0.5) * w.long) / n, 0.62, FIRST, FIRST + 27, pane, seed + i, FIRST - 6);
    w.box(w.a, w.b, FIRST - 9, FIRST - 6, 0.06, pale);
  }
  const deep = (r.y1 - r.y0) / 3;
  const roof = coat(0x7b8a8c, 'seams');
  for (let i = 0; i < 3; i++) {
    const [y0, y1] = [r.y0 + i * deep, r.y0 + (i + 1) * deep];
    const peak = top + 24;
    slope(g, 'north', [[r.x0 - 0.05, y0, top], [r.x1 + 0.05, y0, top], [r.x1 + 0.05, y1, peak], [r.x0 - 0.05, y1, peak]], roof);
    const tooth: Rect = { ...r, y0, y1 };
    for (const w of wallsOf(g, tooth, wall)) {
      if (w.side === 'south') {
        w.quad(w.a, w.b, top, peak, iron, 0, FINISH.metal);
        const m = 5;
        for (let k = 0; k < m; k++) windowAt(w, w.a + ((k + 0.5) * w.long) / m, w.long / m - 0.06, top + 3, peak - 3, { ...pane, kind: 'cross', head: 'none' }, seed + i * 7 + k, FIRST);
        w.box(w.a - 0.06, w.b + 0.06, peak - 1.5, peak + 1.5, 0.06, pale);
      } else if (!isFront(w)) {
        w.poly([[y0, top], [y1, top], [y1, peak]], wall.color, 0, { made: wall.made });
        w.poly([[y0, top - 1], [y0, top + 2], [y1, peak + 2], [y1, peak - 1]], pale, 0.055);
      }
    }
  }
  // The hoist that used to lift the nets, and one still hung out on its hook.
  const east = new Wall(g, r, 'east', wall);
  east.box(east.mid - 0.04, east.mid + 0.04, top - 2, top + 2, 0.5, iron);
  east.quad(east.mid - 0.008, east.mid + 0.008, FIRST + 14, top - 2, iron, 0.46);
  for (let i = 0; i < 5; i++) east.tuft(east.mid - 0.12 + i * 0.06, FIRST + 10 - (i % 2) * 4, 0.44, 0.07, i % 2 === 0 ? 0x4f8a8a : 0xe08a4a);
  vent(g, r.x0 + 0.4, r.y0 + 0.3, top + 6);
  beds(job, r, wall);
};

/** A shophouse from across the sea: painted shutters, tiled panels and a second little roof over the first. */
const shophouse: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x7fb8a4, 'stucco');
  const trim = 0xfdf6e6;
  const rose = 0xd97f86;
  const tiles = coat(0xa85a44, 'tiles');
  const top = FIRST + 34;
  mass(g, r, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 5, 0.02, 0x4f7f74);
  const plain: WindowLook = { kind: 'cross', trim, head: 'arch', cloth: 'none' };
  const look: WindowLook = { ...plain, shutters: rose };
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.28, sill: 13, head: 34 });
  job.door();
  doorway(job, r, wall, trim);
  for (const w of wallsOf(g, r, wall)) {
    if (!isFront(w)) {
      windowRow(w, { a: w.a + 0.12, b: w.b - 0.12, every: 1, wide: 0.28, sill: FIRST + 7, head: FIRST + 27, look, seed: seed + 1, floor: FIRST });
      w.box(w.a, w.b, FIRST - 4, FIRST - 1, 0.03, trim);
      continue;
    }
    // Between the floors runs a frieze of glazed tiles, each with a flower.
    w.quad(w.a, w.b, FIRST - 12, FIRST - 2, trim, 0.012);
    const n = 11;
    for (let i = 0; i < n; i++) {
      const u = w.a + ((i + 0.5) * w.long) / n;
      w.quad(u - 0.1, u + 0.1, FIRST - 11, FIRST - 3, of([0x5f9fb0, rose, 0xf0c46a], i), 0.018, { made: 'tiles' });
      w.poly([[u, FIRST - 10], [u + 0.06, FIRST - 7], [u, FIRST - 4], [u - 0.06, FIRST - 7]], trim, 0.024);
    }
    w.box(w.a - 0.03, w.b + 0.03, FIRST - 2, FIRST, 0.09, trim);
    for (let i = 0; i < 4; i++) pilaster(w, w.a + 0.1 + (i * (w.long - 0.2)) / 3, 0.13, FIRST, top - 2, 0.06, trim);
    for (let i = 0; i < 3; i++) {
      const u = w.a + 0.1 + ((i + 0.5) * (w.long - 0.2)) / 3;
      windowAt(w, u, 0.4, FIRST + 2, FIRST + 29, plain, seed + i, FIRST);
      for (const s of [-1, 1]) w.box(u + s * 0.29 - 0.075, u + s * 0.29 + 0.075, FIRST + 2, FIRST + 22, 0.04, coat(rose, 'planks'));
      railing(w, u - 0.24, u + 0.24, FIRST + 1, 0.07, 'timber', trim, false, 8);
    }
    for (const u of [w.a + 0.34, w.b - 0.34]) w.tuft(u, FIRST - 15, 0.22, 0.07, 0xf0503c, FINISH.glow);
  }
  gableRoof(g, r, top, 20, 'x', tiles, wall, 0.12, trim);
  // The jack roof: a slit of light and a smaller roof riding on the ridge.
  const jack: Rect = { x0: r.x0 + 0.55, x1: r.x1 - 0.55, y0: r.y0 + 0.85, y1: r.y1 - 0.85 };
  mass(g, jack, top + 8, top + 27, coat(trim, 'paint'), undefined, ['top']);
  for (const w of wallsOf(g, jack, coat(trim, 'paint'))) windowRow(w, { a: w.a + 0.05, b: w.b - 0.05, every: 0.32, wide: 0.25, sill: top + 17, head: top + 25, look: { kind: 'plain', trim: rose, head: 'none', cloth: 'none' }, seed: seed + 9, floor: top });
  gableRoof(g, jack, top + 27, 12, 'x', tiles, coat(trim, 'paint'), 0.16, rose);
  // The party walls rise past the roof in a curve, like a cat's back.
  for (const x of [r.x0, r.x1 - 0.1]) {
    const w = new Wall(g, { ...r, x0: x, x1: x + 0.1 }, 'east', wall);
    const [mid, half] = [w.mid, w.long / 2 + 0.03];
    const curve = Array.from({ length: 11 }, (_, i): readonly [number, number] => {
      const k = i / 5 - 1;
      return [mid + k * half, top + 4 + 25 * Math.cos((k * Math.PI) / 2) ** 0.75];
    });
    w.poly([[mid - half, top], [mid + half, top], ...curve.slice().reverse()], wall.color, 0, { made: wall.made });
    if (inRound(g)) new Wall(g, { ...r, x0: x, x1: x + 0.1 }, 'west', wall).poly([[mid - half, top], [mid + half, top], ...curve.slice().reverse()], wall.color, 0, { made: wall.made });
    for (const [i, [u, z]] of curve.entries()) {
      const next = curve[i + 1];
      if (next !== undefined) sheet(g, lit(trim, 0.05), [[x - 0.03, u, z], [x + 0.13, u, z], [x + 0.13, next[0], next[1]], [x - 0.03, next[0], next[1]]]);
    }
  }
  flowerBox(new Wall(g, r, 'south', wall), r.x0 + 0.12, r.x0 + 0.6, 9, seed);
};

/** A captain's house of blue plaster round a walled roof garden, with a tall chimney and an outside loggia. */
const loggia: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0x6f93b0, 'stucco');
  const trim = 0xfbf3e0;
  const clay = 0xc2714c;
  const top = FIRST + 30;
  mass(g, r, 0, FIRST - 4, wall, 0xcfa27c);
  band(g, r, 0, 7, 0.025, 0xb9a88e, 'ashlar');
  const look: WindowLook = { kind: 'casement', trim, head: 'arch', flowers: 0.8, cloths: [0xfdf3e0, 0xe0a058] };
  floorOfWindows(job, r, wall, 0, look, { every: 0.95, wide: 0.36, sill: 13, head: 34 });
  job.door();
  doorway(job, r, wall, trim);
  band(g, r, FIRST - 6, FIRST - 3, 0.05, trim);
  const z = FIRST - 3;
  const back: Rect = { ...r, y1: r.y1 - 0.8 };
  mass(g, back, z, top, wall, undefined, ['top']);
  for (const w of wallsOf(g, back, wall)) windowRow(w, { a: w.a + 0.12, b: w.b - 0.12, every: 0.85, wide: 0.36, sill: z + (w.side === 'south' ? 1 : 9), head: z + 26, look: { ...look, flowers: w.side === 'south' ? 0 : 0.6 }, seed: seed + 1, floor: z });
  // Five arches carry the roof out over the loggia.
  const front = new Wall(g, r, 'south', wall);
  const n = 4;
  const bay = front.long / n;
  for (let i = 0; i <= n; i++) {
    const x = Math.min(r.x1 - 0.07, Math.max(r.x0 + 0.07, r.x0 + i * bay));
    round(g, x, r.y1 - 0.07, z, 17, 0.055, 0.048, trim);
    mass(g, { x0: x - 0.075, x1: x + 0.075, y0: r.y1 - 0.145, y1: r.y1 + 0.005 }, z + 17, z + 19.5, coat(trim, 'paint'));
  }
  for (let i = 0; i < n; i++) {
    const mid = r.x0 + (i + 0.5) * bay;
    const arc = Array.from({ length: 9 }, (_, k): readonly [number, number] => [mid - Math.cos((k / 8) * Math.PI) * bay * 0.42, z + 19.5 + Math.sin((k / 8) * Math.PI) * 7]);
    for (const [k, p] of arc.entries()) {
      const q = arc[k + 1];
      if (q === undefined) continue;
      front.poly([p, q, [q[0], top], [p[0], top]], wall.color, 0, { made: wall.made });
    }
    for (const s of [-1, 1]) front.quad(Math.min(mid + s * bay * 0.42, mid + s * bay * 0.5), Math.max(mid + s * bay * 0.42, mid + s * bay * 0.5), z + 19.5, top, wall.color, 0, { made: wall.made });
  }
  const side = new Wall(g, { ...r, y0: r.y1 - 0.8 }, 'east', wall);
  side.quad(side.a, side.b, z + 24, top, wall.color, 0, { made: wall.made });
  railing(front, r.x0 + 0.05, r.x1 - 0.05, z, 0, 'stone', trim, false, 9);
  railing(side, side.a, side.b, z, 0, 'stone', trim, false, 9);
  hipRoof(g, r, top, 21, coat(clay, 'tiles'), 0.2, trim);
  chimney(g, r.x0 + 0.62, r.y0 + 0.7, top + 6, top + 36, wall, 1, 0.32);
  washing(front, front.mid, front.b - 0.2, z + 16, -0.2, seed, 8);
  beds(job, r, wall);
};

// ---------- The Heights ----------

/** A half-timbered hall: brick below, dark oak and plaster above, two steep gables of different height. */
const timbered: Style = (job) => {
  const { g, r, seed } = job;
  const brick = coat(0x9c5b48, 'brick');
  const plaster = coat(0xf0e4ca, 'stucco');
  const oak = 0x4a3529;
  const roof = coat(0x6a4c40, 'tiles');
  const [ground, top] = [STOREY + 5, STOREY * 2 + 6];
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const look: WindowLook = { kind: 'grid', trim: oak, head: 'none', cloths: [0xf4e4c0, 0x9a4a42], lamps: 0.45 };
  mass(g, r, 0, ground, brick, undefined, ['top']);
  band(g, r, 0, 5, 0.03, 0xb0a48f, 'ashlar');
  floorOfWindows(job, r, brick, 0, { ...look, trim: 0xe6d9bf, head: 'lintel' }, { every: 1.05, wide: 0.5, sill: 11, head: 28 });
  job.door();
  doorway(job, r, brick, oak);
  const upper = grown(r, 0.1);
  band(g, r, ground - 3, ground, 0.12, oak, 'planks');
  mass(g, upper, ground, top, plaster, undefined, ['top']);
  for (const f of wallsOf(g, upper, plaster)) {
    const n = Math.round(f.long / 1.15);
    const step = f.long / n;
    for (let i = 0; i <= n; i++) f.box(Math.min(f.b - 0.07, f.a + i * step), Math.min(f.b, f.a + i * step + 0.07), ground, top, 0.022, oak, { hidden: ['top'] });
    for (const z of [ground, ground + 9, top - 3]) f.box(f.a, f.b, z, z + 2.4, 0.026, oak);
    for (let i = 0; i < n; i++) {
      const [a, b] = [f.a + i * step + 0.07, f.a + (i + 1) * step];
      windowAt(f, (a + b) / 2, 0.5, ground + 12, top - 5, look, seed + i, ground);
      for (const [p, q] of [[a, a + 0.24], [b, b - 0.24]] as const) f.poly([[p, ground + 2], [p + (q - p) * 0.25, ground + 2], [q, ground + 9], [q - (q - p) * 0.25, ground + 9]], oak, 0.02);
    }
  }
  const rise = Math.min(w, d) * 0.5 * ROUND * 0.62;
  for (const x of [r.x0 + w * 0.2, r.x1 - w * 0.46]) chimney(g, x, r.y0 + d * 0.42, top + rise * 0.5, top + rise + 24, brick, 3, 0.4);
  gableRoof(g, upper, top, rise, 'x', roof, plaster, 0.16, oak);
  // Two gables step out to the street, the greater on one side of the door and the lesser on the other.
  const left = seed % 2 === 0;
  const gables = [{ wide: w * 0.42, at: left ? 0.24 : 0.76, k: 0.62 }, { wide: w * 0.28, at: left ? 0.79 : 0.21, k: 0.62 }] as const;
  for (const [i, { wide, at, k }] of gables.entries()) {
    const mid = r.x0 + w * at;
    const [half, high] = [wide / 2, (wide / 2) * ROUND * (k * 2)];
    const body: Rect = { x0: mid - half, x1: mid + half, y0: r.y0 - 0.2, y1: r.y1 + 0.2 };
    gableRoof(g, body, top, high, 'y', roof, plaster, 0.13, oak);
    for (const f of wallsOf(g, body, plaster)) {
      if (!isFront(f)) continue;
      f.box(body.x0, body.x1, top - 4, top, 0.02, oak);
      windowAt(f, mid, Math.min(0.6, wide * 0.34), top + 5, top + 5 + Math.min(19, high * 0.42), look, seed + 20 + i, top - 6);
      const beam = (u0: number, z0: number, u1: number, z1: number): void => { f.poly([[u0 - 0.03, z0], [u0 + 0.03, z0], [u1 + 0.03, z1], [u1 - 0.03, z1]], oak, 0.012); };
      beam(mid, top + high * 0.56, mid, top + high * 0.9);
      for (const s of [-1, 1]) {
        beam(mid + s * half * 0.52, top + 1, mid + s * half * 0.52, top + high * 0.42);
        beam(mid + s * half * 0.88, top + 1, mid + s * half * 0.58, top + high * 0.34);
      }
      f.quad(mid - half * 0.46, mid + half * 0.46, top + high * 0.52, top + high * 0.57, oak, 0.014);
    }
  }
  hood(job, r, brick, 45, 0.6, 0.42, oak);
  for (const f of wallsOf(g, r, brick)) if (f.side === 'east' || f.side === 'north') creeper(f, f.a + 0.4, 34, 0.5, seed, 0x4f7a48);
  beds(job, r, brick);
};

/** Long low roofs one above the other, banded windows and wide terraces of thin brick, close to the ground. */
const prairie: Style = (job) => {
  const { g, r, seed } = job;
  const brick = coat(0xb67c55, 'brick');
  const plaster = coat(0xe6d3ac, 'stucco');
  const cap = 0xddd0b8;
  const wood = 0x5a3d2c;
  const roof = coat(0x7a4b3a, 'slates');
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const ground = 42;
  // Leaded panes stand shoulder to shoulder with a touch of gold and green in them.
  const look: WindowLook = { kind: 'cross', trim: wood, head: 'none', cloths: [0xf0d9a0, 0x9fae70], lamps: 0.6 };
  mass(g, r, 0, ground, brick, 0xcbbd9f);
  band(g, r, 0, 4, 0.05, cap, 'concrete');
  floorOfWindows(job, r, brick, 0, look, { every: 0.62, wide: 0.42, sill: 14, head: 34 });
  job.door();
  doorway(job, r, brick, wood);
  band(g, r, ground - 4, ground, 0.09, cap, 'concrete');
  const middle: Rect = { x0: r.x0 + w * 0.16, x1: r.x1 - w * 0.06, y0: r.y0 + 0.1, y1: r.y1 - d * 0.24 };
  const up = ground + 30;
  // The terrace in front of the upper floor, behind a solid wall with urns at its ends.
  parapet(g, r, ground, 9, brick, cap, 0xb9a88c);
  mass(g, middle, ground, up, plaster, undefined, ['top']);
  for (const f of wallsOf(g, middle, plaster)) {
    const n = Math.round((f.long - 0.3) / 0.46);
    for (let i = 0; i < n; i++) windowAt(f, f.a + 0.15 + ((i + 0.5) * (f.long - 0.3)) / n, (f.long - 0.3) / n - 0.07, ground + 11, up - 4, look, seed + i, ground);
    for (const z of [ground + 8, up - 3]) f.box(f.a, f.b, z, z + 2, 0.04, wood);
  }
  hipRoof(g, middle, up, 12, roof, 0.42, wood);
  const crown: Rect = { x0: r.x0 + w * 0.36, x1: r.x1 - w * 0.3, y0: r.y0 + d * 0.14, y1: r.y0 + d * 0.56 };
  const peak = up + 30;
  // A broad hearth goes up through the middle of it all.
  mass(g, { x0: crown.x0 - 0.62, x1: crown.x0 - 0.05, y0: crown.y0 + 0.2, y1: crown.y0 + 1.1 }, up, peak + 16, brick);
  mass(g, { x0: crown.x0 - 0.7, x1: crown.x0 + 0.03, y0: crown.y0 + 0.12, y1: crown.y0 + 1.18 }, peak + 16, peak + 19, coat(cap, 'concrete'));
  mass(g, crown, up + 2, peak, plaster, undefined, ['top']);
  for (const f of wallsOf(g, crown, plaster)) windowRow(f, { a: f.a + 0.08, b: f.b - 0.08, every: 0.42, wide: 0.34, sill: up + 13, head: peak - 3, look, seed: seed + 30, floor: up + 2 });
  hipRoof(g, crown, peak, 11, roof, 0.38, wood);
  for (const [x, y] of [[r.x0 + 0.24, r.y1 - 0.24], [r.x1 - 0.24, r.y1 - 0.24], [r.x1 - 0.24, r.y1 - d * 0.5]] as const) {
    round(g, x, y, ground + 11, 5, 0.09, 0.2, cap);
    tuft(g, [x, y, ground + 19], 0.2, 0x6a8f4e);
    tuft(g, [x + 0.07, y + 0.05, ground + 22], 0.1, 0xd9643f);
  }
  planter(g, { x0: r.x0 + 0.6, x1: r.x1 - 0.6, y0: r.y1 - 0.42, y1: r.y1 - 0.16 }, ground, seed, 0xb67c55);
  hood(job, r, brick, 45, 1, 0.46, cap);
  for (const f of wallsOf(g, r, brick)) if (isFront(f)) for (const s of [-1, 1]) wallLamp(f, job.doorAt + s * 0.86, 30, wood);
  beds(job, r, brick);
};

/** A pink riad: horseshoe arches, battlements like steps and a ribbed green dome over its hall. */
const riad: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xdc9c84, 'stucco');
  const pale = 0xf9ecd6;
  const blue = 0x3f7f8c;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const top = STOREY * 2 + 4;
  const look: WindowLook = { kind: 'cross', trim: pale, head: 'arch', cloths: [0xf4e0b8, 0x5f9f9a], lamps: 0.5 };
  mass(g, r, 0, top, wall, undefined, ['top']);
  for (const [z, c] of [[0, blue], [4, 0xf0c46a], [6, pale]] as const) band(g, r, z, z + (z === 0 ? 4 : 1.6), 0.025, c, z === 0 ? 'tiles' : 'paint');
  floorOfWindows(job, r, wall, 0, look, { every: 1.1, wide: 0.42, sill: 11, head: 31 });
  job.door();
  doorway(job, r, wall, blue);
  for (const f of wallsOf(g, r, wall)) {
    f.quad(f.a, f.b, STOREY + 1, STOREY + 7, blue, 0.01, { made: 'tiles' });
    for (const z of [STOREY, STOREY + 7]) f.box(f.a, f.b, z, z + 1.4, 0.035, pale);
    const n = Math.round(f.long / 0.8);
    for (let i = 0; i < n; i++) {
      const u = f.a + ((i + 0.5) * f.long) / n;
      windowAt(f, u, 0.36, STOREY + 11, top - 7, look, seed + i, STOREY + 4);
    }
  }
  // Battlements cut like steps along every edge.
  parapet(g, r, top, 4, wall, pale, 0xd9b494);
  for (const f of wallsOf(g, r, wall)) {
    const n = Math.round(f.long / 0.4);
    for (let i = 0; i < n; i++) {
      const u = f.a + ((i + 0.5) * f.long) / n;
      f.box(u - 0.13, u + 0.13, top + 6, top + 10, 0, wall.color, { from: -0.1 });
      f.box(u - 0.07, u + 0.07, top + 10, top + 14, 0, pale, { from: -0.1 });
    }
  }
  const [cx, cy] = [r.x0 + w * 0.38, r.y0 + d * 0.42];
  const hall: Rect = { x0: cx - 1.15, x1: cx + 1.15, y0: cy - 1.15, y1: cy + 1.15 };
  const base = top + 20;
  mass(g, hall, top, base, wall, 0xeac0a4);
  for (const f of wallsOf(g, hall, wall)) {
    windowRow(f, { a: f.a + 0.15, b: f.b - 0.15, every: 0.5, wide: 0.24, sill: top + 5, head: base - 3, look, seed: seed + 8, floor: top - 4 });
    f.box(f.a - 0.04, f.b + 0.04, base - 1.5, base + 1, 0.05, pale);
  }
  round(g, cx, cy, base, 9, 1, 1, pale);
  turretWindows(g, cx, cy, 1, base + 1.5, 6, pale, seed, 12);
  const green = 0x3f8a78;
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const [p, q] = [i / steps, (i + 1) / steps].map((k) => k * (Math.PI / 2)) as [number, number];
    round(g, cx, cy, base + 9 + Math.sin(p) * 36, (Math.sin(q) - Math.sin(p)) * 36, Math.cos(p) * 1.02, Math.max(0.002, Math.cos(q) * 1.02), i % 2 === 0 ? green : lit(green, 0.1));
  }
  round(g, cx, cy, base + 44, 12, 0.03, 0.01, 0xd9a440);
  for (const z of [47, 51]) tuft(g, [cx, cy, base + z], z === 47 ? 0.07 : 0.045, 0xd9a440);
  // A shaded corner of the roof to sit in, with palms in jars.
  const terrace: Rect = { x0: hall.x1 + 0.35, x1: r.x1 - 0.25, y0: r.y0 + 0.4, y1: r.y0 + d * 0.5 };
  if (terrace.x1 - terrace.x0 > 0.7) pergola(g, terrace, top, 0x8a5a3c);
  for (const [x, y] of [[r.x1 - 0.42, r.y1 - 0.42], [r.x0 + 0.42, r.y1 - 0.42], [(hall.x1 + r.x1) / 2, r.y1 - 0.42]] as const) {
    round(g, x, y, top, 9, 0.09, 0.14, blue);
    tuft(g, [x, y, top + 14], 0.2, 0x5d8a52);
    tuft(g, [x + 0.08, y - 0.05, top + 19], 0.14, 0x79a35c);
  }
  // A great frame of tiles round the door.
  for (const f of wallsOf(g, r, wall)) {
    if (!isFront(f)) continue;
    for (const s of [-1, 1]) f.box(job.doorAt + s * 0.62 - 0.06, job.doorAt + s * 0.62 + 0.06, 0, 58, 0.09, coat(blue, 'tiles'));
    f.box(job.doorAt - 0.68, job.doorAt + 0.68, 58, 62, 0.11, pale);
    f.quad(job.doorAt - 0.56, job.doorAt + 0.56, 50, 58, 0xf0c46a, 0.05, { made: 'tiles' });
    wallLamp(f, job.doorAt + 0.84, 32);
  }
  beds(job, r, wall);
};

/** A white seaside mansion with columns two floors high along its front and a widow's walk on the roof. */
const colonnade: Style = (job) => {
  const { g, r, seed } = job;
  const wall = coat(0xf4efe2, 'boards');
  const white = 0xfffdf6;
  const green = 0x3f5f52;
  const roof = coat(0x566069, 'slates');
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const top = STOREY * 2 + 8;
  const look: WindowLook = { kind: 'sash', trim: white, shutters: green, head: 'ledge', cloths: [0xfdf6e6, 0x9ab8a8] };
  const body: Rect = { ...r, y1: r.y1 - 0.02 };
  mass(g, body, 0, top, wall, undefined, ['top']);
  band(g, r, 0, 5, 0.03, 0xa35c48, 'brick');
  floorOfWindows(job, r, wall, 0, look, { every: 1.05, wide: 0.34, sill: 9, head: 29 });
  floorOfWindows(job, r, wall, STOREY + 4, look, { every: 1.05, wide: 0.34, sill: 9, head: 27 });
  job.door();
  doorway(job, r, wall, white);
  band(g, r, STOREY + 3, STOREY + 5.4, 0.03, white);
  const out = 0.46;
  for (const f of wallsOf(g, r, wall)) {
    if (!isFront(f)) continue;
    const y = f.spot(0, 0, out - 0.12)[1];
    const n = Math.max(4, Math.round(w / 1.15));
    f.box(f.a, f.b, top - 7, top - 1, out, white);
    for (let i = 0; i < n; i++) {
      const x = f.a + 0.12 + (i * (f.long - 0.24)) / (n - 1);
      if (Math.abs(x - job.doorAt) < 0.5) continue;
      mass(g, { x0: x - 0.13, x1: x + 0.13, y0: y - 0.11, y1: y + 0.11 }, 0, 4, coat(white, 'paint'));
      round(g, x, y, 4, top - 13, 0.095, 0.078, white);
      mass(g, { x0: x - 0.12, x1: x + 0.12, y0: y - 0.11, y1: y + 0.11 }, top - 10, top - 7, coat(white, 'paint'));
    }
    railing(f, job.doorAt - 0.7, job.doorAt + 0.7, STOREY + 8, 0.34, 'iron', green);
    f.box(job.doorAt - 0.72, job.doorAt + 0.72, STOREY + 5, STOREY + 8, 0.35, white);
  }
  cornice(g, r, top, white, 1.2);
  for (const f of wallsOf(g, r, wall)) if (!isFront(f)) brackets(f, top - 7, top - 2, 0.08, 0.3, white);
  const cap = mansard(g, grown(r, 0.16), top, 22, roof, Math.min(w, d) * 0.3);
  for (const f of wallsOf(g, cap.top, wall)) railing(f, f.a, f.b, cap.z, 0, 'timber', white, false, 11);
  const [cx, cy] = [(cap.top.x0 + cap.top.x1) / 2, (cap.top.y0 + cap.top.y1) / 2];
  // The glazed cupola in the middle of the walk.
  const cup: Rect = { x0: cx - 0.42, x1: cx + 0.42, y0: cy - 0.42, y1: cy + 0.42 };
  mass(g, cup, cap.z, cap.z + 24, wall, undefined, ['top']);
  for (const f of wallsOf(g, cup, wall)) windowRow(f, { a: f.a + 0.05, b: f.b - 0.05, every: 0.38, wide: 0.28, sill: cap.z + 6, head: cap.z + 21, look: { kind: 'cross', trim: white, head: 'arch', cloth: 'none', lamps: 0.8 }, seed: seed + 2, floor: cap.z });
  hipRoof(g, cup, cap.z + 24, 12, coat(0x6a9484, 'seams'), 0.12, white);
  round(g, cx, cy, cap.z + 35, 9, 0.018, 0.018, 0xd9a440);
  for (const x of [r.x0 + 0.7, r.x1 - 0.7]) chimney(g, x, r.y0 + d * 0.36, top + 8, top + 46, coat(0xa35c48, 'brick'), 3, 0.36);
  beds(job, r, wall);
};

/** What is built instead when a style comes round a second and a third time. */
export const LATER_HOMES = {
  cottage: ['saltbox', 'gambrel'],
  liner: ['roundhouse', 'lookout'],
  tenement: ['brownstone', 'netLoft'],
  gallery: ['shophouse'],
  cubes: ['containers', 'loggia'],
  villa: ['timbered', 'riad'],
  modern: ['butterfly', 'chateau'],
  terrace: ['chalet', 'orangery'],
  victorian: ['prairie'],
  manor: ['colonnade'],
} as const;

/** The homes above, by name. */
export const MORE_HOME_STYLES = { saltbox, gambrel, roundhouse, lookout, brownstone, netLoft, shophouse, loggia, timbered, prairie, riad, colonnade } as const;
