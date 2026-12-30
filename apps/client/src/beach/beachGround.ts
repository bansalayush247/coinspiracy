// The ground of Beach Town, painted from its map: the lagoon, wind-blown sand, the gardens' grass, paved paths and timber
// piers, with the city's rendered sheets of grit and grain laid over them. The ferry's view of the town uses the same paint.
import type Phaser from 'phaser';
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { BEACH_HEIGHT, BEACH_MAP, BEACH_WIDTH } from '@byzantine-council/shared/hub';
import { hasGroundSheets, layGroundSheets, loadGroundSheets, type GroundSheet } from '../city/groundSheets.js';
import { tiltToWorld } from '../ferry/shelfWater.js';
import { paintBridgeDeck, paintBridgeWaterShadow } from '../game/bridgeArt.js';
import { hex, rng, type Ctx } from '../game/groundPaint.js';
import { TILE_H, mapScreenBounds } from '../game/iso.js';
import { mix } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { BEACH_SAND, coastalCaustic, coastalWaterColor, paintBeachSandDetails, paintCoastalSwash, sampleShore, seabedRipple, type ShoreSample } from '../game/shorePaint.js';
import { extractBeachOutlines } from './beachArt.js';

/** The rendered sheets Beach Town's ground is laid with. */
export const BEACH_SHEETS: readonly GroundSheet[] = ['sand', 'turf', 'paving', 'planks', 'water'];

const KEY = 'beach-ground-';
// How many tiles of sea are painted round the map, and into how many pieces side by side, so none is too large for a phone.
const MARGIN = 5;
const PIECES = 2;
const SHARPNESS = { high: 0.8, low: 0.5 };
const TURF = 0x93b063;
const PAVED = 0xd9c4a6;
const BLADES = [0x6f9447, 0x86a955, 0xa4bf6a, 0x5c7f3e] as const;
// How far the edge of the grass strays from an even curve, in tiles, and how many blades grow out of each step along it.
const RAGGED = 0.1;
const EDGE_BLADES = 5;
const BLOTCHES_A_TILE = 3;

const at = (c: number, r: number): string => {
  const t = tileAt(BEACH_MAP, c, r);
  return t === '#' ? '~' : t;
};
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const;
const near = (c: number, r: number, what: string): number => SIDES.filter(([dc, dr]) => at(c + dc, r + dr) === what).length;

/** Whether a tile lies in the gardens' grass, whatever stands on it. */
export const isTurf = (c: number, r: number): boolean => at(c, r) === ',' || ('TUL'.includes(at(c, r)) && near(c, r, ',') > 1) || (at(c, r) === 'H' && near(c, r, ',') > 0);
/** Whether a tile is part of a paved path, whatever stands on it. */
export const isPaved = (c: number, r: number): boolean => at(c, r) === 'd' || ('TUL'.includes(at(c, r)) && near(c, r, 'd') > 1);

/** How far out to sea a point is, in tiles from the nearest sand; it stops counting at 6. */
export function beachDistance(x: number, y: number): number {
  let best = 6;
  const c0 = Math.floor(x);
  const r0 = Math.floor(y);
  for (let r = r0 - 5; r <= r0 + 5; r++) {
    for (let c = c0 - 5; c <= c0 + 5; c++) {
      const t = at(c, r);
      if (t === '~' || t === '=') continue;
      best = Math.min(best, Math.hypot(Math.max(c - x, 0, x - (c + 1)), Math.max(r - y, 0, y - (r + 1))));
    }
  }
  return best;
}

const nearPier = (x: number, y: number): boolean => [-0.55, 0.55].some((dy) => [-0.55, 0.55].some((dx) => at(Math.floor(x + dx), Math.floor(y + dy)) === '='));

let outlines: readonly Vec2[][] | null = null;
const shoreOutlines = (): readonly Vec2[][] => (outlines ??= extractBeachOutlines(BEACH_MAP, at));

/** The shorelines of Beach Town, with the stretches under its piers marked to be skipped. */
export const beachShores = (): readonly ShoreSample[][] => shoreOutlines().map((poly) => sampleShore(poly, { closed: true, skipAt: nearPier }));

function pathRound(loops: readonly (readonly Vec2[])[]): Path2D {
  const path = new Path2D();
  for (const [first, ...rest] of loops) {
    if (first === undefined) continue;
    path.moveTo(first.x, first.y);
    for (const p of rest) path.lineTo(p.x, p.y);
    path.closePath();
  }
  return path;
}

// A small picture of soft patches, `per` pixels to a tile, stretched smoothly over the map from `from` tiles before its corner.
function wash(ctx: Ctx, from: number, per: number, colorAt: (x: number, y: number) => number): void {
  const [w, h] = [(BEACH_WIDTH + from * 2) * per, (BEACH_HEIGHT + from * 2) * per];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const small = canvas.getContext('2d');
  if (small === null) return;
  const image = small.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const color = colorAt(((i % w) + 0.5) / per - from, (Math.floor(i / w) + 0.5) / per - from);
    image.data.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], i * 4);
  }
  small.putImageData(image, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, -from, -from, w / per, h / per);
  ctx.restore();
}

function lagoonColor(x: number, y: number): number {
  const d = beachDistance(x, y);
  const ripple = seabedRipple(x, y);
  const clamp = (v: number): number => Math.max(0, Math.min(1, v));
  return coastalWaterColor(clamp((d - 0.15 + ripple * 0.45) / 5.2), clamp(1 - (d - 0.1 + ripple * 0.35) / 3.4), coastalCaustic(x, y));
}

// Sand is paler where the wind has dried it and darker in the hollows.
function sandColor(x: number, y: number): number {
  const tone = 0.5 + 0.28 * Math.sin(x * 0.71 + y * 0.43 + 1.2) * Math.cos(x * 0.37 - y * 0.88) + 0.22 * Math.sin(x * 1.63 - y * 1.21) * Math.sin(y * 1.94 + 0.6);
  return tone > 0.5 ? mix(BEACH_SAND, 0xf6e4bb, (tone - 0.5) * 0.9) : mix(BEACH_SAND, 0xd9b67c, (0.5 - tone) * 0.9);
}

const layIn = (ctx: Ctx, sheet: GroundSheet, wanted: (c: number, r: number) => boolean): void => {
  ctx.imageSmoothingQuality = 'high';
  layGroundSheets(ctx, -MARGIN, -MARGIN, BEACH_WIDTH + MARGIN * 2, (c, r) => (wanted(c, r) ? sheet : null));
};

// Blades growing out over the edge of the grass from a point, away along its normal.
function paintBlades(ctx: Ctx, { x, y, nx, ny }: Pick<ShoreSample, 'x' | 'y' | 'nx' | 'ny'>, rand: () => number): void {
  for (let i = 0; i < EDGE_BLADES; i++) {
    const [px, py] = [x + (rand() - 0.5) * 0.18, y + (rand() - 0.5) * 0.18];
    const long = 0.07 + rand() * 0.13;
    const [dx, dy] = [nx + (rand() - 0.5) * 1.4, ny + (rand() - 0.5) * 1.4];
    ctx.strokeStyle = hex(BLADES[Math.floor(rand() * BLADES.length)] ?? BLADES[0], 0.85);
    ctx.lineWidth = 0.018 + rand() * 0.014;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + dx * long * 0.5 + 0.02, py + dy * long * 0.5, px + dx * long, py + dy * long);
    ctx.stroke();
  }
}

function paintGardens(ctx: Ctx): void {
  const edges = extractBeachOutlines(BEACH_MAP, (c, r) => (isTurf(c, r) ? ',' : '~')).map((loop) => sampleShore(loop, { closed: true }));
  const lawn = pathRound(edges.map((edge) => edge.map((p) => {
    const out = RAGGED * (0.55 * Math.sin(p.s * 2.7) + 0.3 * Math.sin(p.s * 7.1 + 1.4) + 0.25 * Math.sin(p.s * 15.7));
    return { x: p.x + p.nx * out, y: p.y + p.ny * out };
  })));
  ctx.save();
  // Dark roots and shade at the foot of the grass, then the lawn itself.
  ctx.strokeStyle = 'rgba(104,92,48,0.34)';
  ctx.lineWidth = 0.13;
  ctx.lineJoin = 'round';
  ctx.stroke(lawn);
  ctx.fillStyle = hex(TURF);
  ctx.fill(lawn);
  ctx.clip(lawn);
  layIn(ctx, 'turf', (c, r) => c > 27 && c < 44 && r < 12);
  ctx.restore();
  ctx.lineCap = 'round';
  for (const [i, edge] of edges.entries()) for (const [j, p] of edge.entries()) paintBlades(ctx, p, rng(i * 7919 + j * 31));
}

function paintPaths(ctx: Ctx): void {
  const slabs: (readonly [number, number])[] = [];
  for (let r = 0; r < BEACH_HEIGHT; r++) for (let c = 0; c < BEACH_WIDTH; c++) if (isPaved(c, r)) slabs.push([c, r]);
  ctx.fillStyle = hex(PAVED);
  for (const [c, r] of slabs) ctx.fillRect(c - 0.005, r - 0.005, 1.01, 1.01);
  layIn(ctx, 'paving', isPaved);
  for (const [c, r] of slabs) {
    for (const [dc, dr] of SIDES) {
      if (isPaved(c + dc, r + dr) || at(c + dc, r + dr) === '=') continue;
      const rand = rng(c * 811 + r * 977 + dc * 13 + dr * 29);
      const along = (k: number, off: number): Vec2 => (dc === 0 ? { x: c + k, y: r + (dr + 1) / 2 + dr * off } : { x: c + (dc + 1) / 2 + dc * off, y: r + k });
      const [a, b] = [along(0, 0), along(1, 0)];
      ctx.strokeStyle = 'rgba(88,66,44,0.38)';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (isTurf(c + dc, r + dr)) {
        for (let k = 0; k < 6; k++) paintBlades(ctx, { ...along(k / 6, 0.03), nx: -dc, ny: -dr }, rand);
        continue;
      }
      // The wind has blown sand over the edge of the slabs, more of it in some places than in others.
      for (let k = 0; k < 9; k++) {
        const p = along(rand(), 0.02 - rand() ** 2 * 0.2);
        ctx.fillStyle = hex(BEACH_SAND, 0.35 + rand() * 0.45);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 0.05 + rand() * 0.16, 0.04 + rand() * 0.07, dc === 0 ? 0 : Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function paintPiers(ctx: Ctx): void {
  const boards: (readonly [number, number])[] = [];
  for (let r = 0; r < BEACH_HEIGHT; r++) for (let c = 0; c < BEACH_WIDTH; c++) if (at(c, r) === '=') boards.push([c, r]);
  for (const [c, r] of boards) paintBridgeWaterShadow(ctx, BEACH_MAP, c, r);
  for (const [c, r] of boards) paintBridgeDeck(ctx, BEACH_MAP, c, r, rng(c * 811 + r * 977), 'timber', BEACH_SAND, (t) => t === '.' || t === ',' || t === 'd');
  // Boards lie across the way a pier runs. The sheet's run down the map, so for most of the piers it is turned on its side.
  const sideways = (c: number, r: number): boolean => at(c, r) === '=' && (at(c, r - 1) === '=' || at(c, r + 1) === '=');
  layIn(ctx, 'planks', (c, r) => at(c, r) === '=' && !sideways(c, r));
  ctx.save();
  ctx.transform(0, 1, 1, 0, 0, 0);
  layIn(ctx, 'planks', (c, r) => sideways(r, c));
  ctx.restore();
}

/** Paints Beach Town's land and piers in tile space, over whatever sea is there; `foam` when no live surf breaks on it. */
export function paintBeachLand(ctx: Ctx, foam: boolean): void {
  ctx.save();
  ctx.clip(pathRound(shoreOutlines()));
  wash(ctx, 0, BLOTCHES_A_TILE, sandColor);
  layIn(ctx, 'sand', () => true);
  if (!hasGroundSheets(['sand'])) {
    for (let r = 0; r < BEACH_HEIGHT; r++) for (let c = 0; c < BEACH_WIDTH; c++) if (!'~='.includes(at(c, r))) paintBeachSandDetails(ctx, c, r, rng(c * 811 + r * 977));
  }
  paintGardens(ctx);
  paintPaths(ctx);
  ctx.restore();
  for (const poly of shoreOutlines()) paintCoastalSwash(ctx, poly, { closed: true, skipAt: nearPier, staticFoam: foam });
  paintPiers(ctx);
}

/** Lays Beach Town's ground in a scene, and paints it again once its texture has come; `foam` when no live surf breaks on it. */
export function layBeachGround(scene: Phaser.Scene, foam: boolean): void {
  const { x, width, height } = mapScreenBounds(BEACH_WIDTH + MARGIN * 2, BEACH_HEIGHT + MARGIN * 2);
  const top = -MARGIN * TILE_H;
  const scale = SHARPNESS[quality.current === 'low' ? 'low' : 'high'];
  const across = Math.ceil((width * scale) / PIECES);
  const pieces = Array.from({ length: PIECES }, (_, i) => {
    const [key, left] = [`${KEY}${String(i)}`, x + (i * across) / scale];
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = document.createElement('canvas');
    canvas.width = across;
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    const paint = (): void => {
      tiltToWorld(ctx, left, top, scale);
      wash(ctx, MARGIN, 1, lagoonColor);
      layIn(ctx, 'water', (c, r) => r < BEACH_HEIGHT + MARGIN && (at(c, r) === '~' || at(c, r) === '='));
      paintBeachLand(ctx, foam);
    };
    paint();
    const texture = scene.textures.addCanvas(key, canvas);
    scene.add.image(left, top, key).setOrigin(0).setScale(1 / scale).setDepth(0);
    return { key, paint, texture };
  });
  let gone = false;
  scene.events.once('shutdown', () => {
    gone = true;
    for (const { key } of pieces) scene.textures.remove(key);
  });
  if (hasGroundSheets(BEACH_SHEETS)) return;
  void loadGroundSheets(BEACH_SHEETS).then((came) => {
    if (!came || gone) return;
    for (const { paint, texture } of pieces) {
      paint();
      texture?.refresh();
    }
  });
}
