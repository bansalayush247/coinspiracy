// The Reef Docks underfoot: concrete hardstanding cast in bays and stained by fifty years of lorries, granite setts in the
// co-op's yard, crane rails let into the quay, and the paint that tells everyone where to stand.
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { APRON, CHUNK, CITY_BUILDINGS, CITY_MAP, CONTAINER_STACKS, COOP, LIGHT_ROCK, TERMINAL, dockDeckAt, inCoop, inTerminal, onDocks } from '@byzantine-council/shared/city';
import { rng, type Ctx } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { clouds, noise, ramp } from '../game/noise.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { coastWater } from './cityCoast.js';
import { pave, type Plot } from './deckArt.js';
import { BAYS } from './gantryCycle.js';
import { puddle } from './gullmoorGround.js';
import { at, fill, type G } from './scrapShapes.js';
import { letters, lettersAspect } from './strokeFont.js';

const S = ART_SCALE;
// The painted field covers the docks and a margin, in tiles, at so many samples a tile.
const FIELD = { x0: 1, y0: 29, x1: 47, y1: 85, res: 8 };
// The concrete was poured in bays this wide.
const BAY = 3;
const YELLOW = 0xe0b23c;
const WHITE = 0xdcd8cd;
const RAIL = 0x8d8a8c;

/** The crane's two rails, as the rows they lie on: the landside one and the one by the water. */
export const CRANE_RAILS = { land: 37.15, sea: 40.42 } as const;

const tile = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const inside = ({ c0, r0, c1, r1 }: { c0: number; r0: number; c1: number; r1: number }, c: number, r: number): boolean => c >= c0 && c <= c1 && r >= r0 && r <= r1;

/** Whether the docks lay a tile's ground themselves: all their land but the streets and the piers. */
export const dockFloorAt = (c: number, r: number): boolean => {
  const t = tile(c, r);
  return onDocks(c, r) && t !== ':' && t !== '=' && !coastWater(t);
};

// Where lorries and barrows go: along the lanes between the stacks, off the jetties and up to the warehouse doors.
const ROUTES: readonly (readonly Vec2[])[] = [
  [{ x: 24, y: 32 }, { x: 24, y: 46 }], [{ x: 24, y: 34.5 }, { x: 29, y: 34.5 }], [{ x: 24, y: 40.5 }, { x: 29, y: 40.5 }],
  [{ x: 32.5, y: 34.5 }, { x: 45, y: 34.5 }], [{ x: 32.5, y: 38.5 }, { x: 45, y: 38.5 }], [{ x: 40.5, y: 32.5 }, { x: 40.5, y: 45.5 }],
  [{ x: 22, y: 59 }, { x: 30, y: 59 }], [{ x: 22, y: 48.7 }, { x: 30, y: 48.7 }], [{ x: 24.6, y: 49 }, { x: 24.6, y: 61 }], [{ x: 27, y: 53.6 }, { x: 24.6, y: 54.4 }],
  [{ x: 24.5, y: 64 }, { x: 24.5, y: 77 }], [{ x: 22, y: 69 }, { x: 30, y: 69 }], [{ x: 40.5, y: 64.5 }, { x: 40.5, y: 72.5 }], [{ x: 12, y: 76.6 }, { x: 29, y: 76.6 }],
  [{ x: 10.6, y: 38.7 }, { x: 17, y: 38.7 }],
];

function routeDistance(x: number, y: number): number {
  let best = 99;
  for (const line of ROUTES) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (a === undefined || b === undefined) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - a.x - u * dx, y - a.y - u * dy));
    }
  }
  return best;
}

// The colour of the docks' ground at a point.
function toneAt(x: number, y: number): number {
  const broad = clouds(x * 0.34, y * 0.34, 71);
  const fine = clouds(x * 1.5, y * 1.5, 79);
  const grain = (noise(x * 5.5, y * 5.5, 83) - 0.5) * 0.1;
  const worn = routeDistance(x, y);
  const [c, r] = [Math.floor(x), Math.floor(y)];
  let tone: number;
  if (inCoop(c, r)) {
    tone = mix(0x958b80, 0xada294, ramp(0.25, 0.75, broad));
    tone = mix(tone, 0xc0b6a6, ramp(0.8, 0.2, worn + (fine - 0.5) * 0.4) * 0.55);
    tone = mix(tone, 0x5f6652, ramp(0.6, 0.74, fine) * 0.3);
  } else if (inside(LIGHT_ROCK, c, r)) {
    tone = mix(0x8f897e, 0xb0a898, ramp(0.25, 0.75, broad));
    tone = mix(tone, 0x6d7458, ramp(0.56, 0.72, fine) * 0.5);
  } else {
    // Each bay of concrete cured to its own shade.
    const slab = rng(Math.floor(x / BAY) * 131 + Math.floor(y / BAY) * 57 + 9)();
    tone = mix(0xa09b92, 0xb9b4a9, ramp(0.2, 0.8, broad) * 0.6 + slab * 0.4);
    tone = mix(tone, 0x7d766f, ramp(0.62, 0.26, worn + (fine - 0.5) * 0.5) * 0.34);
    tone = mix(tone, 0x5d5654, ramp(0.1, 0.02, Math.abs(worn - 0.3)) * 0.22);
    tone = mix(tone, 0x8f8069, ramp(0.6, 0.78, clouds(x * 0.8 + 30, y * 0.8, 89)) * 0.3);
    // Oil, where something stood and dripped.
    tone = mix(tone, 0x4f484b, ramp(0.71, 0.8, clouds(x * 1.7 + 5, y * 1.7 + 60, 97)) * 0.42);
  }
  return grain > 0 ? lit(tone, grain) : shade(tone, -grain);
}

let field: HTMLCanvasElement | null = null;

// The docks' whole ground as one soft picture, painted once.
function groundField(): HTMLCanvasElement {
  if (field !== null) return field;
  const { x0, y0, x1, y1, res } = FIELD;
  const canvas = document.createElement('canvas');
  canvas.width = (x1 - x0) * res;
  canvas.height = (y1 - y0) * res;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let j = 0; j < canvas.height; j++) {
    const y = y0 + (j + 0.5) / res;
    for (let i = 0; i < canvas.width; i++) {
      const tone = toneAt(x0 + (i + 0.5) / res, y);
      image.data.set([tone >> 16, (tone >> 8) & 255, tone & 255, 255], (j * canvas.width + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  field = canvas;
  return canvas;
}

/** The flat colour of the docks' ground on a tile, for maps seen from far off; null off their own floor. */
export const dockGroundColor = (c: number, r: number): number | null => (dockFloorAt(c, r) ? toneAt(c + 0.5, r + 0.5) : null);

/** Paints the docks' ground over a square of tiles in one go, so no tile's edge shows. */
export function paintDockGround(ctx: Ctx, c0: number, r0: number, size: number): void {
  if (c0 > FIELD.x1 || r0 > FIELD.y1 || r0 + size < FIELD.y0) return;
  const cover = new Path2D();
  let any = false;
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) {
      if (!dockFloorAt(c, r)) continue;
      cover.rect(c - 0.01, r - 0.01, 1.02, 1.02);
      any = true;
    }
  }
  if (!any) return;
  const { x0, y0, x1, y1 } = FIELD;
  ctx.save();
  ctx.clip(cover);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(groundField(), x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}

// Paint that has been driven over: a stripe broken where the tyres took it.
function worn(g: G, plot: Plot, color: number, seed: number, alpha = 0.85): void {
  const rand = rng(seed);
  const along = plot.x1 - plot.x0 >= plot.y1 - plot.y0;
  const length = along ? plot.x1 - plot.x0 : plot.y1 - plot.y0;
  const bits = Math.max(1, Math.round(length * 3));
  for (let i = 0; i < bits; i++) {
    const wear = rand();
    if (wear < 0.1) continue;
    const [a, b] = [i / bits, (i + (wear < 0.25 ? 0.6 : 1)) / bits];
    const part = along ? { ...plot, x0: plot.x0 + length * a, x1: plot.x0 + length * b } : { ...plot, y0: plot.y0 + length * a, y1: plot.y0 + length * b };
    pave(g, part, color, alpha * (0.62 + wear * 0.38));
  }
}

function outline(g: G, { x0, y0, x1, y1 }: Plot, wide: number, color: number, seed: number): void {
  worn(g, { x0, x1, y0, y1: y0 + wide }, color, seed);
  worn(g, { x0, x1, y0: y1 - wide, y1 }, color, seed + 1);
  worn(g, { x0, x1: x0 + wide, y0, y1 }, color, seed + 2);
  worn(g, { x0: x1 - wide, x1, y0, y1 }, color, seed + 3);
}

// Words on the ground, read from the south.
function groundWords(g: G, text: string, x: number, y: number, high: number, color: number, width = 1.6): void {
  const wide = high * lettersAspect(text);
  letters(g, text, (u, v) => at(x + u * wide, y + (1 - v) * high), width, color);
}

// A box of slanted yellow lines that nobody may stop on.
function hatch(g: G, plot: Plot, seed: number): void {
  const { x0, y0, x1, y1 } = plot;
  outline(g, plot, 0.05, YELLOW, seed);
  const deep = y1 - y0;
  for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.34) {
    const [a, b] = [x, Math.min(x1 - 0.05, x + deep * 0.7)];
    const reach = (b - a) / (deep * 0.7);
    fill(g, YELLOW, [at(a, y1 - 0.05), at(a + 0.06, y1 - 0.05), at(Math.min(x1 - 0.05, b + 0.06), y1 - 0.05 - (deep - 0.1) * reach), at(b, y1 - 0.05 - (deep - 0.1) * reach)], 0.66);
  }
}

const COURSES = 5;
const SETT = 0.25;

// Granite setts: a few stones paler or darker than the rest, each course starting half a stone off the last.
function setts(g: G, c: number, r: number): void {
  const fine = quality.current !== 'low';
  const rand = rng(c * 383 + r * 127);
  for (let j = 0; j < COURSES; j++) {
    const [y0, y1] = [r + j / COURSES, r + (j + 1) / COURSES];
    const slip = ((j + (r % 2) * COURSES) % 2) * (SETT / 2);
    for (let i = 0; i < 4; i++) {
      if (rand() < (fine ? 0.58 : 0.8)) continue;
      const a = c + i * SETT + slip;
      const tone = [0x8d857c, 0xb5aca0, 0x9c8f86, 0xc2b8a8, 0x7f7a77][Math.floor(rand() * 5)] ?? 0x9c8f86;
      pave(g, { x0: a, x1: Math.min(c + 1, a + SETT), y0, y1 }, tone, 0.55);
    }
    if (!fine) continue;
    g.lineStyle(1 * S, 0x4e4743, 0.42);
    for (let i = 0; i < 4; i++) {
      const [p, q] = [at(c + i * SETT + slip, y0), at(c + i * SETT + slip, y1)];
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
  }
}

// The joints between courses, each drawn right across its block of the yard in one line.
function courseLines(g: G, cx: number, cy: number, size: number): void {
  const [x0, x1] = [Math.max(COOP.c0, cx * size), Math.min(COOP.c1 + 1, (cx + 1) * size)];
  const [r0, r1] = [Math.max(COOP.r0, cy * size), Math.min(COOP.r1 + 1, (cy + 1) * size)];
  if (x0 >= x1) return;
  for (let j = 0; r0 + j / COURSES < r1; j++) pave(g, { x0, x1, y0: r0 + j / COURSES - 0.011, y1: r0 + j / COURSES + 0.011 }, 0x4e4743, 0.5);
}

const PUDDLES: readonly (readonly [x: number, y: number, rx: number, ry: number])[] = [
  [24.3, 37.4, 0.42, 0.26], [40.5, 36.4, 0.36, 0.22], [35.4, 40.4, 0.44, 0.2], [24.4, 70.3, 0.4, 0.24], [20.6, 76.4, 0.46, 0.22], [24.4, 60.5, 0.26, 0.16], [40.4, 68.4, 0.3, 0.2],
];

// An iron grate over a drain, in its frame.
function grate(g: G, x: number, y: number): void {
  pave(g, { x0: x - 0.2, x1: x + 0.2, y0: y - 0.12, y1: y + 0.12 }, 0x57535a);
  for (let i = 0; i < 6; i++) pave(g, { x0: x - 0.17 + i * 0.06, x1: x - 0.14 + i * 0.06, y0: y - 0.09, y1: y + 0.09 }, 0x26232b);
}

const inChunk = (x: number, y: number, cx: number, cy: number): boolean => Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy;

// The warehouse doors that open south onto the yards and want their approach kept clear.
const LOADING = CITY_BUILDINGS.filter((b) => b.district === 'docks' && b.kind === 'warehouse' && b.box.c0 > 30);

/** Joints, setts, grates and the yellow edge line on one block of the docks' ground, `size` tiles wide; false if it has none. */
export function drawDockMarkings(g: G, cx: number, cy: number, size = CHUNK): boolean {
  let any = false;
  for (let r = cy * size; r < (cy + 1) * size; r++) {
    for (let c = cx * size; c < (cx + 1) * size; c++) {
      if (!dockFloorAt(c, r) || tile(c, r) === 'B') continue;
      any = true;
      if (inCoop(c, r)) {
        setts(g, c, r);
        continue;
      }
      if (inside(LIGHT_ROCK, c, r)) continue;
      if (c % BAY === 0) pave(g, { x0: c - 0.014, x1: c + 0.014, y0: r, y1: r + 1 }, 0x5c5650, 0.6);
      if (r % BAY === 0) pave(g, { x0: c, x1: c + 1, y0: r - 0.014, y1: r + 0.014 }, 0x5c5650, 0.6);
      const rand = rng(c * 1543 + r * 389);
      if (quality.current !== 'low') {
        for (let i = 0; i < 2; i++) {
          const [x, y, k] = [c + rand() * 0.95, r + rand() * 0.95, 0.012 + rand() * 0.024];
          pave(g, { x0: x, y0: y, x1: x + k * 1.6, y1: y + k }, rand() > 0.5 ? 0x6b645e : 0xd2ccc0, 0.55);
        }
      }
      if (rand() < 0.018 && !inTerminal(c, r)) grate(g, c + 0.5, r + 0.5);
    }
  }
  courseLines(g, cx, cy, size);
  // A worn yellow line keeps everyone a step back from the edge.
  for (let r = cy * size; r < (cy + 1) * size; r++) {
    for (let c = cx * size; c < (cx + 1) * size; c++) {
      const mole = dockDeckAt(c, r) === 'mole';
      if ((!dockFloorAt(c, r) && !mole) || inside(LIGHT_ROCK, c, r) || tile(c, r) === 'B') continue;
      any = true;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (!coastWater(tile(c + dc, r + dr))) continue;
        const [from, to] = [0.4, 0.47];
        // Two lines meeting at a corner of the quay stop where they meet.
        const [west, east, north, south] = [coastWater(tile(c - 1, r)) ? from : 0, coastWater(tile(c + 1, r)) ? from : 0, coastWater(tile(c, r - 1)) ? from : 0, coastWater(tile(c, r + 1)) ? from : 0];
        const across = { x0: c + west, x1: c + 1 - east };
        const down = { y0: r + north, y1: r + 1 - south };
        worn(g, dc > 0 ? { ...down, x0: c + 1 - to, x1: c + 1 - from } : dc < 0 ? { ...down, x0: c + from, x1: c + to } : dr > 0 ? { ...across, y0: r + 1 - to, y1: r + 1 - from } : { ...across, y0: r + from, y1: r + to }, YELLOW, c * 17 + r * 31 + dc);
      }
    }
  }
  return any;
}

/** What is painted on or thrown over one chunk of the docks' ground: bays, words, the crane's rails, shadows and puddles; false if nothing is. */
export const drawDockPaint = (g: G, cx: number, cy: number): boolean => paintDocks(g, cx, cy, true);

/** The same, with its buildings' shadows only if `thrown` is true. */
export function paintDocks(g: G, cx: number, cy: number, thrown: boolean): boolean {
  let any = false;
  for (const [i, { box }] of CONTAINER_STACKS.entries()) {
    if (!inChunk(box.c0, box.r0, cx, cy)) continue;
    any = true;
    outline(g, { x0: box.c0 - 0.03, x1: box.c1 + 1.03, y0: box.r0 + 0.02, y1: box.r1 + 1.02 }, 0.035, WHITE, i * 13);
    if (i % 2 === 0 && box.c0 > 20) groundWords(g, `${'ABCDEF'.charAt(Math.floor(i / 6))}${String((i % 9) + 1)}`, box.c0 + 0.05, box.r1 + 1.14, 0.26, WHITE, 1.4);
  }
  for (const { box, seed } of LOADING) {
    const mid = (box.c0 + box.c1 + 1) / 2;
    if (inChunk(mid, box.r1 + 1, cx, cy) && tile(Math.floor(mid), box.r1 + 1) === '.') hatch(g, { x0: mid - 1.05, x1: mid + 1.05, y0: box.r1 + 1.1, y1: box.r1 + 1.86 }, seed * 7);
  }
  if (inChunk(TERMINAL.c0 + 2, TERMINAL.r0 + 2, cx, cy)) {
    terminalPaint(g);
    any = true;
  }
  for (const b of CITY_BUILDINGS) {
    if (!thrown || b.district !== 'docks' || b.kind === 'lighthouse' || !inChunk(b.box.c1, b.box.r1, cx, cy)) continue;
    buildingShadow(g, b);
    any = true;
  }
  for (const [x, y, rx, ry] of PUDDLES) {
    if (!inChunk(x, y, cx, cy)) continue;
    puddle(g, x, y, rx, ry);
    any = true;
  }
  if (inChunk(COOP.c0 + 3, COOP.r0 + 9, cx, cy)) groundWords(g, 'KEEP CLEAR', COOP.c0 + 2.1, COOP.r0 + 9.28, 0.42, WHITE, 2);
  return any;
}

// What a building throws over the ground to its east, and the dark seam where its walls meet the concrete.
function buildingShadow(g: G, { box, height }: (typeof CITY_BUILDINGS)[number]): void {
  const [x0, y0, x1, y1] = [box.c0 + 0.05, box.r0 + 0.05, box.c1 + 0.95, box.r1 + 0.95];
  const reach = Math.min(5, height / 110);
  const drop = reach * 0.18;
  fill(g, 0x241840, [at(x1, y0), at(x1 + reach, y0 + drop), at(x1 + reach, y1 + drop), at(x1, y1)], 0.24);
  fill(g, 0x241840, [at(x0, y1), at(x1, y1), at(x1 + reach, y1 + drop), at(x0 + reach, y1 + drop)], 0.24);
  for (const [out, alpha] of [[0.2, 0.1], [0.09, 0.16]] as const) {
    pave(g, { x0, x1: x1 + out, y0: y1, y1: y1 + out }, 0x241840, alpha);
    pave(g, { x0: x1, x1: x1 + out, y0, y1 }, 0x241840, alpha);
  }
}

// The terminal's floor: two rails let into the concrete, the slots the crane sets boxes down in, and stripes by the water.
function terminalPaint(g: G): void {
  const [x0, x1] = [TERMINAL.c0 + 1.1, APRON.c1 + 0.9];
  for (const [y, end] of [[CRANE_RAILS.land, TERMINAL.c1 + 0.98], [CRANE_RAILS.sea, x1]] as const) {
    pave(g, { x0, x1: end, y0: y - 0.09, y1: y + 0.09 }, 0x4c474b);
    pave(g, { x0, x1: end, y0: y - 0.03, y1: y + 0.03 }, RAIL);
    pave(g, { x0, x1: end, y0: y - 0.03, y1: y - 0.012 }, 0xd5d2cf);
  }
  for (const [i, { shore: { x, y } }] of BAYS.entries()) outline(g, { x0: x - 1.04, x1: x + 1.04, y0: y - 0.46, y1: y + 0.46 }, 0.04, WHITE, 900 + i * 4);
  groundWords(g, 'TERMINAL 1', 11.5, 38.2, 0.38, WHITE, 1.8);
  for (let x = x0; x < x1 - 0.3; x += 0.5) fill(g, YELLOW, [at(x, 40.1), at(x + 0.2, 40.1), at(x + 0.34, 39.86), at(x + 0.14, 39.86)], 0.7);
  const p = at(16.2, 38.6);
  g.fillStyle(0x3b353b, 0.2);
  g.fillEllipse(p.x, p.y, 40 * S, 18 * S);
}
