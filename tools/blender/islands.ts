// Writes the explorer islands' layout and main buildings to files that tools/blender/islands.py renders:
//   npx tsx --conditions=source --import ./tools/blender/noPhaser.ts tools/blender/islands.ts FOLDER [island ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROUND, Wall, arched, band, brackets, chimney, cornice, dormer, grown, hipRoof, mass, pilaster, quoins, railing, round, sheet, wallLamp, wallsOf, windowAt, windowRow,
  type Coat, type G, type Rect, type WindowLook,
} from '../../apps/client/src/city/facadeKit.js';
import { SolidPen } from '../../apps/client/src/drive/solidPen.js';
import { BANK, ISLAND_COURTS, ISLAND_PIER, ISLAND_THEMES, LIGHTHOUSE_LAMP, WALKS, grassScale, propPieces, seaBehind } from '../../apps/client/src/explore/islandArt.js';
import { COUNCIL_CIRCLE, REEF_LAGOON, coastScale, inSea, islandProps, lagoonStones } from '../../apps/client/src/explore/islandLayout.js';
import { PREVIEW_ISLAND, type PreviewIslandId } from '../../apps/client/src/explore/islandObjectives.js';
import { solidsOf } from './solids.js';

const ISLANDS: readonly PreviewIslandId[] = ['mint', 'signing', 'council', 'watchtower', 'reef'];
const TURNS = 720;
const PLINTH = 9;

const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });

// A stone plinth and walls with corner stones and a cornice; the parts every hall shares.
function shell(g: G, r: Rect, high: number, coat: Coat, trim: number, plinth: number): readonly Wall[] {
  mass(g, grown(r, 0.2), 0, PLINTH - 3, { color: plinth, made: 'ashlar' });
  mass(g, grown(r, 0.09), PLINTH - 3, PLINTH + 2, { color: plinth, made: 'ashlar' });
  mass(g, r, PLINTH + 2, high, coat);
  const walls = wallsOf(g, r, coat);
  for (const w of walls) quoins(w, PLINTH + 3, high - 8, trim, 7);
  cornice(g, r, high, trim, 1.5);
  return walls;
}

// A tall double door under a round arch, in a deep stone surround, with steps up to it.
function portal(g: G, w: Wall, u: number, high: number, trim: number, leaf: number, accent: number): void {
  for (let i = 0; i < 3; i++) w.box(u - 1.05 + i * 0.12, u + 1.05 - i * 0.12, 0, 3 * (i + 1), 0.36 - i * 0.1, { color: 0xd8c9b2, made: 'ashlar' });
  const foot = PLINTH;
  for (const s of [-1, 1]) {
    pilaster(w, u + s * 0.72, 0.2, foot, high + 6, 0.16, trim);
    w.box(u + s * 0.72 - 0.05, u + s * 0.72 + 0.05, foot + 6, high, 0.19, trim);
  }
  w.box(u - 0.9, u + 0.9, high + 6, high + 11, 0.2, trim);
  w.box(u - 0.98, u + 0.98, high + 11, high + 13.5, 0.27, trim);
  sheet(g, trim, [w.spot(u - 0.98, high + 13.5, 0.2), w.spot(u + 0.98, high + 13.5, 0.2), w.spot(u, high + 27, 0.2)], { made: 'stucco' });
  const spring = high - 14;
  w.poly(arched(u - 0.6, u + 0.6, foot, spring, 17), trim, 0.03, { made: 'ashlar' });
  w.poly(arched(u - 0.5, u + 0.5, foot, spring, 14), 0x2c1f1c, 0.035);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [u - 0.47, u - 0.015] : [u + 0.015, u + 0.47];
    w.box(a, b, foot, spring - 1, 0.055, { color: leaf, made: 'planks' }, { from: 0.03 });
    for (const [z0, z1] of [[0.06, 0.34], [0.4, 0.66], [0.72, 0.96]] as const) w.box(a + 0.06, b - 0.06, foot + (spring - foot) * z0, foot + (spring - foot) * z1, 0.075, leaf, { from: 0.05 });
    w.box(u + s * 0.07 - 0.015, u + s * 0.07 + 0.015, foot + 14, foot + 20, 0.1, { color: 0xd9a441, made: 'metal' }, { from: 0.05 });
    wallLamp(w, u + s * 0.98, high - 12);
  }
  w.poly(arched(u - 0.46, u + 0.46, spring, spring, 13), 0xffd9a0, 0.045, { made: 'glow' });
  for (const k of [-0.24, 0, 0.24]) w.quad(u + k - 0.012, u + k + 0.012, spring, spring + 12 - Math.abs(k) * 18, 0x2c1f1c, 0.05);
  w.poly(Array.from({ length: 20 }, (_, i): readonly [number, number] => [u + Math.cos((i / 20) * Math.PI * 2) * 0.13, high + 18 + Math.sin((i / 20) * Math.PI * 2) * 0.13 * ROUND]), accent, 0.215, { made: 'metal' });
}

function mintHall(g: G): void {
  const { accent } = ISLAND_THEMES.mint;
  const coat: Coat = { color: 0xf2c69c, made: 'stucco' };
  const [trim, plinth, roof] = [0xf6ead2, 0xcdbba4, { color: 0x71667f, made: 'slates' } as const];
  const r = rect(16.2, 12.2, 23.8, 16.8);
  const tall: WindowLook = { kind: 'cross', trim, head: 'arch', lamps: 0.5, cloth: 'none' };
  const small: WindowLook = { kind: 'casement', trim, head: 'ledge', lamps: 0.35 };
  for (const w of shell(g, r, 96, coat, trim, plinth)) {
    const front = w.side === 'south' || w.side === 'north';
    const count = front ? 7 : 4;
    const every = (w.long - (front ? 1.4 : 0.7)) / count;
    const a = w.a + (front ? 0.7 : 0.35);
    for (let i = 0; i < count; i++) {
      const u = a + every * (i + 0.5);
      if (w.side === 'south' && i === 3) continue;
      windowAt(w, u, 0.44, 22, 56, tall, 11 + i);
      windowAt(w, u, 0.4, 67, 83, small, 31 + i);
    }
    for (let i = 0; i <= count; i++) pilaster(w, a + every * i, 0.13, PLINTH + 2, 88, 0.06, trim);
    if (w.side === 'south') windowAt(w, 20, 0.5, 72, 86, { ...tall, head: 'none' }, 77);
    brackets(w, 87, 91, 0.12, 0.3, trim);
  }
  band(g, r, 60, 62.5, 0.05, trim);
  hipRoof(g, r, 97, 70, roof, 0.42, trim);
  const south = new Wall(g, r, 'south', coat);
  for (const u of [18, 22]) dormer(south, u, 109, 0.02, 1.1, { ...small, lamps: 0.9 }, roof, 5 + u, 0.36, 15);
  portal(g, south, 20, 56, trim, 0x5a3440, accent);
  chimney(g, 18.4, 13.4, 112, 158, { color: 0xb98a72, made: 'brick' }, 3, 0.4);
  chimney(g, 21.9, 13.4, 112, 158, { color: 0xb98a72, made: 'brick' }, 2, 0.32);
  for (const x of [15.6, 24.4]) {
    const t = rect(x - 0.7, 15.6, x + 0.7, 17);
    const stone: Coat = { color: 0xe8bf98, made: 'ashlar' };
    for (const w of shell(g, t, 122, stone, trim, plinth)) {
      windowAt(w, w.mid, 0.34, 26, 48, small, 51);
      windowAt(w, w.mid, 0.5, 80, 108, tall, 52);
      windowAt(w, w.mid, 0.26, 58, 70, { ...small, head: 'none' }, 53);
    }
    band(g, t, 72, 75, 0.06, trim);
    hipRoof(g, t, 123, 44, { color: 0x7f9c8c, made: 'seams' }, 0.22, trim);
    round(g, x, 16.3, 165, 9, 0.05, 0.02, 0xd9a441);
  }
}

function signingHall(g: G): void {
  const { accent } = ISLAND_THEMES.signing;
  const coat: Coat = { color: 0xc98a62, made: 'brick' };
  const [trim, plinth] = [0xf3e6cb, 0xbfa58a];
  const cover: Coat = { color: 0x965a46, made: 'tiles' };
  const r = rect(13.5, 12.6, 26.5, 17.2);
  const lattice: WindowLook = { kind: 'grid', trim, head: 'arch', lamps: 0.55, cloth: 'none' };
  for (const w of shell(g, r, 74, coat, trim, plinth)) {
    const front = w.side === 'south' || w.side === 'north';
    windowRow(w, { a: w.a + 0.5, b: w.b - 0.5, every: front ? 1.09 : 0.9, wide: 0.5, sill: 24, head: 58, look: lattice, seed: 91, skip: (u) => w.side === 'south' && Math.abs(u - 20) < 1.3 });
    brackets(w, 64, 69, 0.16, 0.24, 0xe2cfae);
  }
  band(g, r, 18, 20, 0.05, trim);
  // An arcade of stone piers along the front, open to the court.
  for (let i = 0; i < 12; i++) {
    const u = 14.05 + i * 1.082;
    if (Math.abs(u - 20) < 1.05) continue;
    mass(g, rect(u - 0.08, 17.35, u + 0.08, 17.49), 0, 44, { color: trim, made: 'ashlar' });
    mass(g, rect(u - 0.12, 17.32, u + 0.12, 17.52), 0, 4, { color: plinth, made: 'ashlar' });
    mass(g, rect(u - 0.12, 17.32, u + 0.12, 17.52), 41, 44, { color: trim, made: 'paint' });
  }
  for (const [a, b] of [[13.5, 18.75], [21.25, 26.5]] as const) {
    mass(g, rect(a, 17.35, b, 17.5), 44, 48, { color: 0x7a5238, made: 'planks' });
    sheet(g, cover.color, [[a - 0.08, 17.2, 58], [b + 0.08, 17.2, 58], [b + 0.08, 17.66, 47], [a - 0.08, 17.66, 47]], { made: 'tiles' });
  }
  hipRoof(g, r, 75, 66, cover, 0.45, trim);
  const south = new Wall(g, r, 'south', coat);
  portal(g, south, 20, 54, trim, 0x8a2f33, accent);
  // A clock turret astride the ridge.
  const t = rect(19.45, 14.35, 20.55, 15.45);
  mass(g, t, 118, 160, { color: trim, made: 'boards' });
  cornice(g, t, 160, trim);
  for (const w of wallsOf(g, t, { color: trim, made: 'boards' })) {
    const face = (k: number): (readonly [number, number])[] => Array.from({ length: 24 }, (_, i) => [w.mid + Math.cos((i / 24) * Math.PI * 2) * k, 147 + Math.sin((i / 24) * Math.PI * 2) * k * ROUND]);
    w.poly(face(0.34), 0x3a2f2c, 0.012, { made: 'metal' });
    w.poly(face(0.29), 0xfbf3df, 0.018);
    w.quad(w.mid - 0.012, w.mid + 0.012, 147, 155, 0x2b2320, 0.024);
    w.poly([[w.mid, 146.4], [w.mid + 0.16, 150], [w.mid + 0.16, 151], [w.mid, 147.6]], 0x2b2320, 0.026);
  }
  hipRoof(g, t, 161, 30, { color: 0x7f9688, made: 'seams' }, 0.16, trim);
  round(g, 20, 14.9, 190, 12, 0.03, 0.01, 0xd9a441);
  chimney(g, 15.6, 14.0, 90, 142, { color: 0xb0704f, made: 'brick' }, 2, 0.36);
  chimney(g, 24.4, 14.0, 90, 142, { color: 0xb0704f, made: 'brick' }, 3, 0.42);
}

function watchtower(g: G): void {
  const { accent } = ISLAND_THEMES.watchtower;
  const coat: Coat = { color: 0xbaa898, made: 'ashlar' };
  const [trim, iron] = [0xd6cdbf, 0x3b3640];
  const r = rect(18.2, 13.6, 21.8, 17.2);
  const slit: WindowLook = { kind: 'casement', trim, head: 'arch', lamps: 0.6, cloth: 'none' };
  const walls = shell(g, r, 188, coat, trim, 0x8d8a88);
  for (const w of walls) {
    for (const z of [78, 128]) for (const u of [w.mid - 0.85, w.mid + 0.85]) windowAt(w, u, 0.42, z, z + 28, slit, 7 + z);
    if (w.side !== 'south') windowAt(w, w.mid, 0.36, 34, 56, slit, 3);
    // Buttresses up the corners, stepping back as they rise.
    for (const u of [w.a + 0.2, w.b - 0.2]) for (const [z0, z1, out] of [[0, 46, 0.3], [46, 96, 0.2], [96, 150, 0.11]] as const) {
      w.box(u - 0.19, u + 0.19, z0, z1, out, coat);
      w.box(u - 0.22, u + 0.22, z1 - 1.5, z1 + 1.5, out + 0.03, { color: trim, made: 'ashlar' });
    }
    brackets(w, 176, 189, 0.62, 0.4, 0xa39a90);
  }
  for (const z of [66, 118, 166]) band(g, r, z, z + 3.4, 0.05, trim);
  portal(g, new Wall(g, r, 'south', coat), 20, 50, trim, 0x37505c, accent);
  const deck = rect(17.5, 12.9, 22.5, 17.9);
  mass(g, deck, 190, 199, { color: 0x9a8f86, made: 'ashlar' });
  const lantern = rect(18.5, 13.9, 21.5, 16.9);
  mass(g, lantern, 199, 206, { color: 0x6d6f74, made: 'ashlar' });
  mass(g, grown(lantern, -0.05), 206, 230, { color: 0x4b7590, made: 'curtain' });
  for (const w of wallsOf(g, lantern, { color: iron, made: 'metal' })) {
    for (let i = 0; i <= 6; i++) w.box(w.a + (w.long * i) / 6 - 0.03, w.a + (w.long * i) / 6 + 0.03, 206, 231, 0.02, { color: iron, made: 'metal' }, { from: -0.05 });
    w.box(w.a, w.b, 217, 218.4, 0.02, { color: iron, made: 'metal' }, { from: -0.05 });
  }
  band(g, lantern, 229, 233, 0.06, trim);
  for (const w of wallsOf(g, grown(deck, -0.06), coat)) railing(w, w.a, w.b, 199, 0.03, 'iron', iron, false, 14);
  hipRoof(g, lantern, 233, 52, { color: 0x86604f, made: 'tiles' }, 0.4, trim);
  mass(g, rect(19.97, 15.37, 20.03, 15.43), 280, 330, { color: iron, made: 'metal' });
  chimney(g, 19.1, 14.5, 240, 276, { color: 0x8d8a88, made: 'ashlar' }, 1, 0.24);
}

// The ground each building's walls close off, which only shows when the building fades.
const FLOORS: Readonly<Partial<Record<PreviewIslandId, readonly Rect[]>>> = {
  mint: [rect(16.2, 12.2, 23.8, 16.8), rect(14.9, 15.6, 16.3, 17), rect(23.7, 15.6, 25.1, 17)], signing: [rect(13.5, 12.6, 26.5, 17.2)], watchtower: [rect(18.2, 13.6, 21.8, 17.2)],
};
const BUILDINGS: Readonly<Partial<Record<PreviewIslandId, (g: G) => void>>> = { mint: mintHall, signing: signingHall, watchtower };

const [folder, ...wanted] = process.argv.slice(2);
if (folder === undefined) throw new Error('usage: islands.ts FOLDER [island ...]');
mkdirSync(folder, { recursive: true });
const turn = (f: (a: number) => number): number[] => Array.from({ length: TURNS }, (_, i) => Math.round(f((i / TURNS) * Math.PI * 2) * 1e5) / 1e5);
for (const island of ISLANDS.filter((id) => wanted.length === 0 || wanted.includes(id))) {
  const building = BUILDINGS[island];
  writeFileSync(join(folder, `${island}.json`), JSON.stringify({
    island,
    theme: ISLAND_THEMES[island],
    middle: PREVIEW_ISLAND.center,
    radius: PREVIEW_ISLAND.drawRadius,
    bank: BANK,
    coast: turn(coastScale),
    grass: turn(grassScale),
    walks: WALKS,
    court: ISLAND_COURTS[island],
    circle: COUNCIL_CIRCLE,
    lagoon: island === 'reef' ? { ...REEF_LAGOON, stones: lagoonStones() } : null,
    pier: ISLAND_PIER,
    lampHeight: LIGHTHOUSE_LAMP,
    floors: FLOORS[island] ?? [],
    building: building === undefined ? null : solidsOf(new SolidPen().draw(building).shapes),
    props: islandProps(island).map((prop, i) => ({ ...prop, i, inSea: inSea(prop), behind: seaBehind(prop), pieces: propPieces(prop).map(({ x, y }) => ({ x, y })) })),
  }));
}
