// Gullmoor's ground: churned earth and lorry ruts on the working tip, heather and footpaths on the moor, oily gravel in the
// breaker's yard and worn concrete behind the gatehouse, all spilling a little over the pavements around them.
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CHUNK, CITY_MAP, PATROL, TIP_GROUND, TIP_PARTS, VOLUNTEER_ROUTES, tipPartAt, type TipPart } from '@byzantine-council/shared/city';
import { hex, rng, type Ctx } from '../game/groundPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { ROUND, at, fill, mound, type G } from './scrapShapes.js';

const S = ART_SCALE;
// The painted field covers Gullmoor and its pavements, in tiles, at so many samples a tile.
const FIELD = { x0: 8, y0: 2, x1: 46, y1: 30, res: 8 };
// How far each block's ground spills over the pavement round it, in tiles.
const SPILL: Readonly<Record<TipPart, number>> = { tip: 0.55, moor: 0.5, yard: 0.5, gate: 0 };

// Where wheels and feet have worn the ground. The lorries follow Ivor's rounds; the footpaths, the volunteers' beats.
const TRACKS: Readonly<Record<TipPart, readonly (readonly Vec2[])[]>> = {
  tip: [[...PATROL, ...PATROL.slice(0, 1)], [{ x: 27.5, y: 19.5 }, { x: 29.6, y: 19.5 }], [{ x: 21.5, y: 25.5 }, { x: 21.5, y: 29.4 }]],
  moor: [VOLUNTEER_ROUTES[1] ?? [], VOLUNTEER_ROUTES[2] ?? [], [...(VOLUNTEER_ROUTES[3] ?? []), { x: 21.5, y: 13.4 }], [{ x: 15.4, y: 6.4 }, { x: 13.9, y: 5.2 }, { x: 13.4, y: 3.7 }]],
  yard: [[{ x: 32.5, y: 9.5 }, { x: 34.4, y: 9.5 }, { x: 38.4, y: 9.4 }], [{ x: 42, y: 13.4 }, { x: 42, y: 11.2 }, { x: 43, y: 8.8 }], [{ x: 34, y: 4.2 }, { x: 34, y: 13.4 }], [{ x: 34, y: 11.4 }, { x: 42, y: 11.5 }]],
  gate: [[{ x: 41.7, y: 18.4 }, { x: 41.7, y: 27 }]],
};

const PUDDLES: readonly (readonly [x: number, y: number, rx: number, ry: number])[] = [
  [24.4, 19.6, 0.5, 0.3], [15.8, 22.5, 0.62, 0.3], [18.6, 19.5, 0.36, 0.2], [24.6, 25.6, 0.44, 0.24], [27.4, 22.6, 0.26, 0.42], [13.3, 25.4, 0.4, 0.26],
  [34.3, 7.4, 0.32, 0.5], [40.6, 10.4, 0.3, 0.2], [42.3, 10.4, 0.34, 0.26], [16.2, 9.6, 0.36, 0.2], [24.6, 6.6, 0.3, 0.16],
];

const tileOf = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
// 0 at `from`, 1 at `to`, smooth between; either may be the larger.
const ramp = (from: number, to: number, v: number): number => {
  const k = clamp01((v - from) / (to - from));
  return k * k * (3 - 2 * k);
};

function lattice(i: number, j: number, seed: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth value noise between 0 and 1, and three octaves of it.
function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ramp(0, 1, x - i), ramp(0, 1, y - j)];
  const top = lattice(i, j, seed) + (lattice(i + 1, j, seed) - lattice(i, j, seed)) * u;
  const low = lattice(i, j + 1, seed) + (lattice(i + 1, j + 1, seed) - lattice(i, j + 1, seed)) * u;
  return top + (low - top) * v;
}
const clouds = (x: number, y: number, seed: number): number => (noise(x, y, seed) * 4 + noise(x * 2.1, y * 2.1, seed + 1) * 2 + noise(x * 4.3, y * 4.3, seed + 2)) / 7;

function trackDistance(part: TipPart, x: number, y: number): number {
  let best = 99;
  for (const line of TRACKS[part]) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      if (a === undefined || b === undefined) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const u = clamp01(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1));
      best = Math.min(best, Math.hypot(x - a.x - u * dx, y - a.y - u * dy));
    }
  }
  return best;
}

/** Whether a point lies where wheels or feet have worn the ground. */
export const onTrack = (part: TipPart, x: number, y: number): boolean => trackDistance(part, x, y) < (part === 'moor' ? 0.35 : 0.5);

// How far inside a block a point lies; negative outside it.
function inset(part: TipPart, x: number, y: number): number {
  const { c0, r0, c1, r1 } = TIP_GROUND[part];
  return Math.min(x - c0, c1 + 1 - x, y - r0, r1 + 1 - y);
}

// The colour of one block's ground at a point.
function toneAt(part: TipPart, x: number, y: number): number {
  const broad = clouds(x * 0.5, y * 0.5, 3);
  const fine = clouds(x * 1.6, y * 1.6, 11);
  const grain = (noise(x * 5.5, y * 5.5, 19) - 0.5) * 0.16;
  const track = trackDistance(part, x, y);
  const rim = inset(part, x, y);
  let tone: number;
  if (part === 'tip') {
    tone = mix(0x7c6347, 0xa98c66, ramp(0.25, 0.75, broad));
    tone = mix(tone, 0x594737, ramp(0.54, 0.72, fine) * 0.5);
    const road = ramp(0.85, 0.5, track + (fine - 0.5) * 0.5);
    tone = mix(tone, 0xb9a07b, road * 0.78);
    tone = mix(tone, 0x6b5540, ramp(0.1, 0.02, Math.abs(track - 0.27)) * 0.5 * road);
    tone = mix(tone, mix(0x6f7a3c, 0x9a9656, fine), ramp(1.15, 0.1, rim + (broad - 0.5) * 2.4) * 0.85 * (1 - road));
  } else if (part === 'moor') {
    tone = mix(0x64743d, 0xa39f5a, ramp(0.25, 0.75, broad));
    tone = mix(tone, mix(0x70507a, 0xa07aa6, fine), ramp(0.49, 0.6, clouds(x * 0.42 + 40, y * 0.42 + 12, 23)) * 0.74);
    tone = mix(tone, 0x4c4a34, ramp(0.62, 0.74, clouds(x * 0.7 + 7, y * 0.7 + 3, 31)) * 0.55);
    tone = mix(tone, 0xab946d, ramp(0.46, 0.2, track + (fine - 0.5) * 0.34) * 0.88);
  } else if (part === 'yard') {
    tone = mix(0x7d7164, 0xa39581, ramp(0.25, 0.75, broad));
    tone = mix(tone, 0x8d5c3e, ramp(0.55, 0.72, fine) * 0.4);
    tone = mix(tone, 0x3f3941, ramp(0.63, 0.73, clouds(x * 0.9 + 50, y * 0.9, 41)) * 0.5);
    const drive = ramp(0.7, 0.36, track + (fine - 0.5) * 0.4);
    tone = mix(tone, 0xb7a991, drive * 0.7);
    tone = mix(tone, mix(0x727c42, 0x969455, fine), ramp(0.7, 0.05, rim + (broad - 0.5) * 2) * 0.7 * (1 - drive));
  } else {
    tone = mix(0xa39c8f, 0xbbb4a5, ramp(0.3, 0.7, broad));
    tone = mix(tone, 0x6a6460, ramp(0.6, 0.76, fine) * 0.35 + ramp(0.5, 0.1, track) * 0.2);
  }
  return grain > 0 ? lit(tone, grain) : shade(tone, -grain);
}

let field: HTMLCanvasElement | null = null;
let fieldPixels: ImageData | null = null;

// The whole of Gullmoor's ground as one soft picture, painted once: solid over the blocks, thinning out over the
// pavements, and solid again over the sea's edge so rounded corners of the shore fill in the same earth.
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
      const x = x0 + (i + 0.5) / res;
      const part = TIP_PARTS.find((p) => inset(p, x, y) > -0.95);
      if (part === undefined) continue;
      const rim = inset(part, x, y);
      const wet = tileOf(Math.floor(x), Math.floor(y)) === '~';
      const ragged = rim + (clouds(x * 2.2, y * 2.2, 53) - 0.5) * 0.7;
      const alpha = rim >= 0 || wet ? 1 : SPILL[part] === 0 ? 0 : ramp(-SPILL[part], 0, ragged) * 0.92;
      if (alpha <= 0) continue;
      const tone = toneAt(part, x, y);
      image.data.set([tone >> 16, (tone >> 8) & 255, tone & 255, Math.round(alpha * 255)], (j * canvas.width + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  field = canvas;
  fieldPixels = image;
  return canvas;
}

/** The painted ground at a point of Gullmoor as red, green and blue, for the driver's view; null off its blocks. */
export function tipGroundRgb(x: number, y: number): readonly [number, number, number] | null {
  if (tipPartAt(Math.floor(x), Math.floor(y)) === null) return null;
  groundField();
  const { x0, y0, res } = FIELD;
  const i = (Math.floor((y - y0) * res) * (fieldPixels?.width ?? 0) + Math.floor((x - x0) * res)) * 4;
  const [r, g, b] = [fieldPixels?.data[i], fieldPixels?.data[i + 1], fieldPixels?.data[i + 2]];
  return r === undefined || g === undefined || b === undefined ? null : [r, g, b];
}

/** Whether Gullmoor's own painter lays a tile's ground, or drifts over its paving. */
export function tipGroundAt(c: number, r: number): 'floor' | 'drift' | null {
  if (tipPartAt(c, r) !== null) return 'floor';
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
    const part = tipPartAt(c + dc, r + dr);
    if (part !== null && SPILL[part] > 0) return 'drift';
  }
  return null;
}

/** The flat colour of Gullmoor's ground on a tile, for maps seen from far off. */
export function tipGroundColor(c: number, r: number): number | null {
  const part = tipPartAt(c, r);
  return part === null ? null : toneAt(part, c + 0.5, r + 0.5);
}

function drawField(ctx: Ctx): void {
  const { x0, y0, x1, y1 } = FIELD;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(groundField(), x0, y0, x1 - x0, y1 - y0);
}

/** Gullmoor's ground over one tile, for the rounded bits of shore that fill in from a neighbour. */
export function paintTipTile(ctx: Ctx, c: number, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(c - 0.01, r - 0.01, 1.02, 1.02);
  ctx.clip();
  drawField(ctx);
  ctx.restore();
}

/** Paints Gullmoor's ground over a chunk in one go, so no tile's edge shows: the blocks, then what has drifted over the paving. */
export function paintTipGround(ctx: Ctx, c0: number, r0: number): void {
  if (c0 > FIELD.x1 || r0 > FIELD.y1) return;
  const cover = new Path2D();
  const floors: [number, number][] = [];
  for (let r = r0 - 1; r <= r0 + CHUNK; r++) {
    for (let c = c0 - 1; c <= c0 + CHUNK; c++) {
      const ground = tileOf(c, r) === '~' || tileOf(c, r) === ':' ? null : tipGroundAt(c, r);
      if (ground === null) continue;
      cover.rect(c - 0.01, r - 0.01, 1.02, 1.02);
      if (ground === 'floor') floors.push([c, r]);
    }
  }
  if (floors.length === 0) return;
  ctx.save();
  ctx.clip(cover);
  drawField(ctx);
  ctx.restore();
  for (const [c, r] of floors) paintStones(ctx, c, r, rng(c * 7919 + r * 104729));
}

function paintStones(ctx: Ctx, c: number, r: number, rand: () => number): void {
  const part = tipPartAt(c, r);
  if (part === null || part === 'gate') return;
  const stones = part === 'moor' ? 5 : part === 'yard' ? 26 : 16;
  for (let i = 0; i < stones; i++) {
    const [x, y, k] = [c + rand(), r + rand(), 0.012 + rand() * 0.022];
    ctx.fillStyle = 'rgba(44,32,30,0.34)';
    ctx.beginPath();
    ctx.ellipse(x + k * 0.5, y + k * 0.5, k * 1.1, k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hex(rand() > 0.5 ? 0xd8c8ac : 0xa99a86, 0.85);
    ctx.beginPath();
    ctx.ellipse(x, y, k, k * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Ruts and the gatehouse yard's slabs over one chunk's ground. */
export function paintTipDetail(ctx: Ctx, c0: number, r0: number): void {
  if (c0 > FIELD.x1 || r0 > FIELD.y1) return;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  for (const part of ['tip', 'yard'] as const) {
    for (const line of TRACKS[part]) {
      for (const side of [-0.27, 0.27]) {
        const path = offsetPath(line, side);
        ctx.strokeStyle = 'rgba(58,42,32,0.13)';
        ctx.setLineDash([]);
        ctx.lineWidth = 0.19;
        ctx.stroke(path);
        ctx.lineWidth = 0.12;
        ctx.stroke(path);
        ctx.strokeStyle = 'rgba(50,36,30,0.17)';
        ctx.lineWidth = 0.11;
        ctx.setLineDash([0.03, 0.045]);
        ctx.stroke(path);
      }
    }
  }
  ctx.setLineDash([]);
  const { gate } = TIP_GROUND;
  if (gate.c1 >= c0 - 1 && gate.c0 <= c0 + CHUNK && gate.r1 >= r0 - 1 && gate.r0 <= r0 + CHUNK) {
    ctx.strokeStyle = 'rgba(70,62,58,0.4)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    for (let x = gate.c0 + 1.5; x < gate.c1 + 1; x += 1.5) {
      ctx.moveTo(x, gate.r0);
      ctx.lineTo(x, gate.r1 + 1);
    }
    for (let y = gate.r0 + 1.5; y < gate.r1 + 1; y += 1.5) {
      ctx.moveTo(gate.c0, y);
      ctx.lineTo(gate.c1 + 1, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// A track moved sideways by `side` tiles, wandering a little as wheels do, its corners eased.
function offsetPath(route: readonly Vec2[], side: number): Path2D {
  const path = new Path2D();
  const line = route.flatMap((p, i) => {
    const next = route[i + 1];
    if (next === undefined) return [p];
    const length = Math.hypot(next.x - p.x, next.y - p.y);
    const steps = Math.max(1, Math.round(length / 1.6));
    const [nx, ny] = [-(next.y - p.y) / (length || 1), (next.x - p.x) / (length || 1)];
    return Array.from({ length: steps }, (_, k) => {
      const x = p.x + ((next.x - p.x) * k) / steps;
      const y = p.y + ((next.y - p.y) * k) / steps;
      const sway = k === 0 ? 0 : (noise(x * 0.8, y * 0.8, 67) - 0.5) * 0.34;
      return { x: x + nx * sway, y: y + ny * sway };
    });
  });
  const moved = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)] ?? p;
    const b = line[Math.min(line.length - 1, i + 1)] ?? p;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const before = Math.hypot(p.x - a.x, p.y - a.y) || 1;
    const bend = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (before * len);
    const corner = i > 0 && i < line.length - 1 ? 1 / Math.max(0.6, bend) : 1;
    return { x: p.x + (-(b.y - a.y) / len) * side * corner, y: p.y + ((b.x - a.x) / len) * side * corner };
  });
  moved.forEach((p, i) => {
    const prev = moved[i - 1];
    const next = moved[i + 1];
    if (prev === undefined) path.moveTo(p.x, p.y);
    else if (next === undefined) path.lineTo(p.x, p.y);
    else {
      const toward = (q: Vec2): Vec2 => {
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const k = Math.min(0.75, len / 2) / len;
        return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
      };
      const [from, to] = [toward(prev), toward(next)];
      path.lineTo(from.x, from.y);
      path.quadraticCurveTo(p.x, p.y, to.x, to.y);
    }
  });
  return path;
}

const TUFT = [0x6f7f3d, 0x8d9449, 0xb0a65c, 0x58692f] as const;

function tuft(g: G, x: number, y: number, rand: () => number, size = 1): void {
  const p = at(x, y);
  const blades = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < blades; i++) {
    const dx = (i - blades / 2 + rand() * 0.6) * 2.3 * size * S;
    const h = (4.5 + rand() * 5) * size * S;
    g.fillStyle(TUFT[Math.floor(rand() * TUFT.length)] ?? 0x6f7f3d, 1);
    g.fillTriangle(p.x + dx - 1.1 * S, p.y, p.x + dx + 1.1 * S, p.y, p.x + dx * 1.5 + 2.4 * S, p.y - h);
  }
}

// Cotton grass: a white puff on each thin stem, all leaning with the wind.
function cottonGrass(g: G, x: number, y: number, rand: () => number): void {
  tuft(g, x, y, rand, 0.8);
  const p = at(x, y);
  for (let i = 0; i < 4; i++) {
    const dx = (rand() - 0.5) * 10 * S;
    const h = (8 + rand() * 6) * S;
    const tip = { x: p.x + dx + 3 * S, y: p.y - h };
    g.lineStyle(0.8 * S, 0x7d8046, 1);
    g.lineBetween(p.x + dx, p.y, tip.x, tip.y);
    g.fillStyle(0xfdfaf0, 1);
    g.fillEllipse(tip.x + 0.8 * S, tip.y, 4 * S, 3 * S);
  }
}

// A low patch of heather, its sprigs brushed east.
function lowHeather(g: G, x: number, y: number, rand: () => number): void {
  for (let i = 0; i < 9; i++) {
    const p = at(x + (rand() - 0.5) * 0.5, y + (rand() - 0.5) * 0.5);
    const color = [0x8a5f94, 0xa67aae, 0x6f4f78, 0x68743c][Math.floor(rand() * 4)] ?? 0x8a5f94;
    g.fillStyle(color, 1);
    g.fillTriangle(p.x - 1.8 * S, p.y, p.x + 1.8 * S, p.y, p.x + 1.8 * S, p.y - (4 + rand() * 3.5) * S);
  }
}

function pebble(g: G, x: number, y: number, rand: () => number): void {
  const p = at(x, y);
  const w = (2.4 + rand() * 3) * S;
  g.fillStyle(0x2a2028, 0.2);
  g.fillEllipse(p.x + 1.4 * S, p.y + 0.6 * S, w * 2.2, w * 1.1);
  g.fillStyle(0x8f877e, 1);
  g.fillEllipse(p.x, p.y - w * 0.3, w * 2, w * 1.2);
  g.fillStyle(0xbdb5a8, 1);
  g.fillEllipse(p.x - w * 0.2, p.y - w * 0.5, w * 1.2, w * 0.6);
}

const SCRAPS = [0xe9e2d2, 0xdfe0de, 0xd8cdb6, 0x6c8fb4, 0xb9604f, 0xc9ae62, 0x7f9f84, 0xe9e2d2] as const;

// Something light that has blown off a heap: a sheet of paper, a flattened can or a bottle.
function blownScrap(g: G, x: number, y: number, rand: () => number): void {
  const a = rand() * Math.PI;
  const [w, d] = [0.05 + rand() * 0.07, 0.04 + rand() * 0.04];
  const corner = (u: number, v: number): ReturnType<typeof at> => at(x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v);
  const color = SCRAPS[Math.floor(rand() * SCRAPS.length)] ?? 0xe9e2d2;
  fill(g, 0x2a2028, [corner(-w, -d), corner(w, -d), corner(w, d), corner(-w, d)].map((p) => ({ x: p.x + 1 * S, y: p.y + 1 * S })), 0.2);
  fill(g, color, [corner(-w, -d), corner(w, -d), corner(w, d), corner(-w, d)]);
  fill(g, shade(color, 0.16), [corner(0, -d), corner(w, -d), corner(w, d)]);
}

function hubcap(g: G, x: number, y: number): void {
  const p = at(x, y);
  for (const [k, color] of [[0.17, 0x6d747e], [0.15, 0xc4cbd3], [0.09, 0x98a1ab], [0.04, 0xe6ebef]] as const) {
    g.fillStyle(color, 1);
    g.fillEllipse(p.x, p.y - (k === 0.17 ? -1 : 1) * S, k * ROUND * 2, k * ROUND);
  }
}

// A puddle with a muddy rim, holding a bit of the golden sky.
function puddle(g: G, x: number, y: number, rx: number, ry: number): void {
  const turn = rng(Math.round(x * 100 + y * 10))() * Math.PI;
  const blob = (grow: number, dx = 0, dy = 0): ReturnType<typeof at>[] => Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2;
    const k = grow * (1 + 0.16 * Math.sin(a * 3 + turn) + 0.09 * Math.sin(a * 5 - turn));
    return at(x + dx + Math.cos(a) * rx * k, y + dy + Math.sin(a) * ry * k);
  });
  const layers = [[0x4a382c, 0.22, 1.26, 0, 0], [0x3f3029, 0.5, 1.09, 0, 0], [0x5d8198, 1, 1, 0, 0], [0x8fb4c2, 1, 0.8, -0.05, -0.03], [0xd9d6c6, 0.75, 0.46, -0.11, -0.06]] as const;
  for (const [color, alpha, grow, dx, dy] of layers) fill(g, color, blob(grow, dx * rx * 2, dy * ry * 2), alpha);
  const glint = at(x + rx * 0.3, y + ry * 0.2);
  g.fillStyle(0xfffaf0, 0.55);
  g.fillEllipse(glint.x, glint.y, rx * 34 * S * 0.5, rx * 4 * S * 0.5);
}

/** The puddles, low growth and stray litter lying on one chunk of Gullmoor, all of it underfoot; false if it has none. */
export function drawTipVerge(g: G, cx: number, cy: number): boolean {
  let any = false;
  for (const [x, y, rx, ry] of PUDDLES) {
    if (Math.floor(x / CHUNK) !== cx || Math.floor(y / CHUNK) !== cy) continue;
    puddle(g, x, y, rx, ry);
    any = true;
  }
  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
      const part = tipPartAt(c, r);
      if (part === null || part === 'gate' || tileOf(c, r) !== 'd') continue;
      const rand = rng(c * 1543 + r * 389);
      const spot = (): Vec2 => ({ x: c + 0.1 + rand() * 0.8, y: r + 0.1 + rand() * 0.8 });
      const worn = (p: Vec2): boolean => onTrack(part, p.x, p.y);
      any = true;
      if (part === 'moor') {
        const heathery = clouds((c + 0.5) * 0.42 + 40, (r + 0.5) * 0.42 + 12, 23) > 0.53;
        for (let i = 0; i < 3; i++) {
          const p = spot();
          if (worn(p)) continue;
          const pickOne = rand();
          if (heathery && pickOne < 0.62) lowHeather(g, p.x, p.y, rand);
          else if (pickOne < 0.16) cottonGrass(g, p.x, p.y, rand);
          else if (pickOne > 0.93) pebble(g, p.x, p.y, rand);
          else if (pickOne < 0.7) tuft(g, p.x, p.y, rand);
        }
        continue;
      }
      const rim = inset(part, c + 0.5, r + 0.5);
      if (rim < 1.4) {
        for (let i = 0; i < 2; i++) {
          const p = spot();
          if (!worn(p)) tuft(g, p.x, p.y, rand, 0.9);
        }
      }
      const p = spot();
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc = 0, dr = 0]) => 'MCS'.includes(tileOf(c + dc, r + dr)));
      if (near && rand() < 0.6) for (let i = 0; i < 2; i++) blownScrap(g, c + rand(), r + rand(), rand);
      else if (rand() < 0.2) pebble(g, p.x, p.y, rand);
      if (part === 'yard' && rand() < 0.12 && !worn(p)) hubcap(g, p.x, p.y);
    }
  }
  return any;
}

/** One boulder of the shore's rock armour: its middle and radius in tiles. */
export interface ShoreRock extends Vec2 {
  readonly size: number;
  readonly seed: number;
}

/** The boulders along one chunk of Gullmoor's sea edge, back to front. */
export function shoreRocks(cx: number, cy: number): readonly ShoreRock[] {
  const rocks: ShoreRock[] = [];
  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
      const part = tipPartAt(c, r);
      if (part === null || part === 'gate' || tileOf(c, r) === '~') continue;
      const rand = rng(c * 2221 + r * 911);
      for (const [dc, dr] of [[0, -1], [-1, 0]] as const) {
        if (tileOf(c + dc, r + dr) !== '~') continue;
        for (let i = 0; i < 4; i++) {
          const along = (i + 0.1 + rand() * 0.8) / 4;
          const far = i % 2 === 1;
          const out = far ? 0.24 + rand() * 0.26 : 0.02 + rand() * 0.14;
          if (far && rand() < 0.3) continue;
          rocks.push({ x: dr !== 0 ? c + along : c - out, y: dr !== 0 ? r - out : r + along, size: far ? 0.09 + rand() * 0.13 : 0.15 + rand() * 0.15, seed: Math.floor(rand() * 1e6) });
        }
      }
    }
  }
  return rocks.sort((a, b) => a.x + a.y - b.x - b.y);
}

/** Rock armour along one chunk of Gullmoor's sea edge, out in the water where nobody walks; false if it has none. */
export function drawShoreRocks(g: G, cx: number, cy: number): boolean {
  const rocks = shoreRocks(cx, cy);
  for (const { x, y, size } of rocks) {
    const p = at(x, y);
    g.fillStyle(0xe9f6f4, 0.34);
    g.fillEllipse(p.x - 1 * S, p.y + 1 * S, size * ROUND * 2.7, size * ROUND * 1.4);
  }
  for (const { x, y, size, seed } of rocks) {
    const rand = rng(seed);
    const stone = [0x86838a, 0x9a938b, 0x777a86, 0xa1988d][seed % 4] ?? 0x86838a;
    mound(g, x, y, size * 1.05, size * 0.3, mix(0x3b4a42, stone, 0.22), rand, 7, 0, 'boulder');
    mound(g, x, y, size, size * (0.5 + rand() * 0.5), stone, rand, 5 + (seed % 3), size * 0.08, 'boulder');
  }
  return rocks.length > 0;
}
