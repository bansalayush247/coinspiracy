// The explorer islands drawn from above: low islands in the open sea with a sand beach, their landmark, paths and
// trees, and the props that make each one itself. The island scene and the ferry crossing both draw from here.
import Phaser from 'phaser';
import { drawPalm, drawPalmShadow } from '../beach/beachArt.js';
import { boardLabel, drawDepartureBoard, drawPierDeck, drawPierKit, type PierSpec } from '../ferry/ferryDock.js';
import { ART_SCALE, TILE_H, TILE_W, worldToScreen } from '../game/iso.js';
import { mix } from '../game/palette.js';
import { ISLAND_JETTY, PREVIEW_ISLAND, type PreviewIslandId } from './islandObjectives.js';

type G = Phaser.GameObjects.Graphics;

/** A point in the island's screen space. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

const { center: CENTER, drawRadius: DRAW_RADIUS } = PREVIEW_ISLAND;
const SEGMENTS = 128;
const GRASS_LINE = 0.93;
const S = ART_SCALE;
/** How far the island's sand bank drops to the waterline, in art units. */
export const BANK = 12;
/** Land props nearer the back than this (x + y) stand behind the landmark. */
export const LAND_BACK = 34;
/** Sea props nearer the back than this (x + y) lie behind the island, under its ground. */
export const SEA_BACK = 40;
/** The island jetty as a pier: boards out to the ferry berthed along its east side. */
export const ISLAND_PIER: PierSpec = { ...ISLAND_JETTY.pier, berth: 'east', water: BANK };

/** A world point in the island's screen space, `z` art units up. */
export function p(x: number, y: number, z = 0): Point {
  return { x: (x - y) * (TILE_W / 2), y: (x + y) * (TILE_H / 2) - z * ART_SCALE };
}

/** Fills a convex shape given by its corners. */
export function fan(g: G, color: number, points: readonly Point[], alpha = 1): void {
  const [first] = points;
  if (first === undefined) return;
  g.fillStyle(color, alpha);
  for (let i = 1; i < points.length - 1; i++) {
    const b = points[i];
    const c = points[i + 1];
    if (b !== undefined && c !== undefined) g.fillTriangle(first.x, first.y, b.x, b.y, c.x, c.y);
  }
}

/** A colour darkened by a percentage. */
export function darken(color: number, amount: number): number {
  return Phaser.Display.Color.IntegerToColor(color).darken(amount).color;
}

/** A colour lightened by a percentage. */
export function lighten(color: number, amount: number): number {
  return Phaser.Display.Color.IntegerToColor(color).lighten(amount).color;
}

/** A box in world tiles, `height` art units tall from `z`, with shaded camera-facing sides. */
export function prism(g: G, x0: number, y0: number, x1: number, y1: number, z: number, height: number, color: number, top = color): void {
  const high = z + height;
  fan(g, darken(color, 22), [p(x0, y1, z), p(x1, y1, z), p(x1, y1, high), p(x0, y1, high)]);
  fan(g, darken(color, 34), [p(x1, y1, z), p(x1, y0, z), p(x1, y0, high), p(x1, y1, high)]);
  fan(g, top, [p(x0, y0, high), p(x1, y0, high), p(x1, y1, high), p(x0, y1, high)]);
}

/** A straight stroke between two screen points, `width` in art units. */
export function line(g: G, a: Point, b: Point, color: number, width = 3, alpha = 1): void {
  g.lineStyle(width * ART_SCALE, color, alpha);
  g.lineBetween(a.x, a.y, b.x, b.y);
}

/** A repeatable pseudo-random number in [0, 1) for an index and a salt. */
export function hash(i: number, k: number): number {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** One island's colours: its sea and shallows, beach sand, ground, cliff edge and accent. */
export interface IslandTheme {
  readonly sea: number;
  readonly shallows: number;
  readonly sand: number;
  readonly grass: number;
  readonly edge: number;
  readonly accent: number;
}

/** Each explorer island's colours. */
export const ISLAND_THEMES: Readonly<Record<PreviewIslandId, IslandTheme>> = {
  mint: { sea: 0x1e6184, shallows: 0x4cbcc6, sand: 0xf1dcaa, grass: 0x5fd3b0, edge: 0x846277, accent: 0xffd27a },
  signing: { sea: 0x1f5d82, shallows: 0x4fb6c2, sand: 0xf4e1b4, grass: 0xe5bd68, edge: 0x8b635c, accent: 0xffe0a0 },
  council: { sea: 0x23557f, shallows: 0x4aa9c2, sand: 0xecd8b0, grass: 0xa983ff, edge: 0x67506f, accent: 0xffd27a },
  watchtower: { sea: 0x184766, shallows: 0x3d8fac, sand: 0xd6cfbf, grass: 0x70badf, edge: 0x4d6075, accent: 0xff8b68 },
  reef: { sea: 0x157394, shallows: 0x55d2d0, sand: 0xf6e4b4, grass: 0x42b5bd, edge: 0x416579, accent: 0xffe36a },
};

/** How far out the shore reaches at angle `a`, as a share of the island's radius: gentle bays and points. */
export function coastScale(a: number): number {
  return 1 + 0.02 * Math.sin(3 * a + 0.7) + 0.012 * Math.sin(7 * a + 2.1) + 0.007 * Math.sin(13 * a + 0.4);
}

// Where the grass gives way to the beach sand, with its own gentle wobble.
const grassScale = (a: number): number => GRASS_LINE * coastScale(a) * (1 + 0.016 * Math.sin(5 * a + 1.3) + 0.01 * Math.sin(11 * a + 0.2));

/** The world point at angle `a` on the island, `k` times its radius out. */
export function islandSpot(a: number, k: number): { x: number; y: number } {
  return { x: CENTER.x + Math.cos(a) * DRAW_RADIUS.x * k, y: CENTER.y + Math.sin(a) * DRAW_RADIUS.y * k };
}

/** The screen point on the shore at angle `a`, `out` times as far as the coast, at the waterline. */
export function shorePoint(a: number, out: number, z = -BANK): Point {
  const w = islandSpot(a, coastScale(a) * out);
  return p(w.x, w.y, z);
}

/** Whether the shore at angle `a` faces the camera, so its waterline shows below the bank. */
export function facesCamera(a: number): boolean {
  return Math.cos(a) / DRAW_RADIUS.x + Math.sin(a) / DRAW_RADIUS.y > 0;
}

function outline(scale: (a: number) => number, z = 0): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const w = islandSpot(a, scale(a));
    out.push(p(w.x, w.y, z));
  }
  return out;
}

function poly(g: G, points: Point[], color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillPoints(points.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
}

// A spot on the beach ring at an angle in degrees, following the coast's wobble.
const ring = (deg: number, k = 0.965): { x: number; y: number } => {
  const a = (deg * Math.PI) / 180;
  return islandSpot(a, k * coastScale(a));
};
/** Soft depth in the open sea: a bright sun path up and to the right, deeper water down and to the left. */
export function drawSeaGlow(g: G, theme: IslandTheme): void {
  const c = p(CENTER.x, CENTER.y);
  for (let i = 0; i < 6; i++) {
    const k = 1 - i * 0.14;
    g.fillStyle(lighten(theme.sea, 12 + i * 2), 0.07);
    g.fillEllipse(c.x + 1600, c.y - 1200, 3600 * k, 1700 * k);
    g.fillStyle(darken(theme.sea, 4 + i), 0.07);
    g.fillEllipse(c.x - 2000, c.y + 1700, 4000 * k, 1800 * k);
  }
}

/** The pale shallows around the island at the waterline, fading out to the open sea, and the sandy shelf at its foot. */
export function drawShallows(g: G, theme: IslandTheme): void {
  for (let i = 0; i < 12; i++) poly(g, outline((a) => coastScale(a) * (1.52 - i * 0.042), -BANK), theme.shallows, 0.045);
  poly(g, outline((a) => coastScale(a) * 1.035, -BANK), mix(theme.sand, theme.shallows, 0.7), 0.35);
  poly(g, outline((a) => coastScale(a) * 1.02, -BANK), mix(theme.sand, theme.shallows, 0.55), 0.45);
}

/** The island itself: the sand bank down to the water, the beach, the grass with its texture, and the paths. */
export function drawIslandGround(g: G, island: PreviewIslandId): void {
  const theme = ISLAND_THEMES[island];
  for (const [z, amount] of [[-BANK, 34], [-BANK * 0.66, 24], [-BANK * 0.33, 14]] as const) poly(g, outline(coastScale, z), darken(theme.sand, amount));
  poly(g, outline(coastScale), theme.sand);
  poly(g, outline((a) => coastScale(a) * 0.978), lighten(theme.sand, 5));
  sandDetails(g, theme);
  const grass = outline(grassScale);
  poly(g, outline((a) => grassScale(a) * 1.012), darken(theme.sand, 10), 0.5);
  poly(g, grass, theme.grass);
  grassTexture(g, theme);
  g.lineStyle(2.4 * S, lighten(theme.grass, 12), 0.55);
  g.strokePoints(grass.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
  path(g, [[20, 29.8], [20, 26], [20, 22], [20, 17.5]]);
  path(g, [[20, 23.6], [15.4, 22.0], [10.4, 20.6]], true);
  path(g, [[20, 23.6], [24.6, 22.0], [29.8, 20.6]], true);
  path(g, [[10.4, 20.6], [12.4, 14.5], [20, 11.4], [27.6, 14.5], [29.8, 20.6]], true);
  path(g, [[20, 29.8], [20, 31.6]]);
}

/** A still line of foam along the camera-facing shore, for the island seen from the ferry. */
export function drawShoreFoam(g: G, surge = 0.5): void {
  for (let i = 0; i < SEGMENTS; i++) {
    const a0 = (i / SEGMENTS) * Math.PI * 2;
    const a1 = ((i + 1) / SEGMENTS) * Math.PI * 2;
    if (!facesCamera((a0 + a1) / 2)) continue;
    const k = 1.006 + 0.014 * surge;
    const b0 = shorePoint(a0, k + 0.016);
    const b1 = shorePoint(a1, k + 0.016);
    g.lineStyle(5 * S, 0xdff5f5, 0.22);
    g.lineBetween(b0.x, b0.y, b1.x, b1.y);
    const f0 = shorePoint(a0, k);
    const f1 = shorePoint(a1, k);
    g.lineStyle(2.6 * S, 0xf6fcfc, 0.75);
    g.lineBetween(f0.x, f0.y, f1.x, f1.y);
  }
}

// Pebbles, shells and footprint dimples scattered on the beach ring.
function sandDetails(g: G, theme: IslandTheme): void {
  for (let i = 0; i < 90; i++) {
    const a = hash(i, 11) * Math.PI * 2;
    const w = islandSpot(a, coastScale(a) * (0.94 + hash(i, 12) * 0.05));
    const at = p(w.x, w.y);
    if (i % 5 === 0) {
      g.fillStyle(0xfffaf0, 0.9);
      g.fillEllipse(at.x, at.y, 5 * S, 3.2 * S);
      g.lineStyle(0.8 * S, darken(theme.sand, 25), 0.7);
      g.lineBetween(at.x - 1.5 * S, at.y + 1 * S, at.x, at.y - 1.4 * S);
      g.lineBetween(at.x + 1.5 * S, at.y + 1 * S, at.x, at.y - 1.4 * S);
    } else {
      g.fillStyle(darken(theme.sand, 14 + hash(i, 13) * 18), 0.55);
      g.fillEllipse(at.x, at.y, (2.5 + hash(i, 14) * 3) * S, (1.6 + hash(i, 15) * 1.6) * S);
    }
  }
}

// Soft lighter and darker patches, grass tufts and tiny flowers across the island's ground.
function grassTexture(g: G, theme: IslandTheme): void {
  for (let i = 0; i < 80; i++) {
    const a = hash(i, 1) * Math.PI * 2;
    const w = islandSpot(a, Math.sqrt(hash(i, 2)) * 0.82);
    const at = p(w.x, w.y);
    const size = (90 + hash(i, 3) * 130) * S;
    g.fillStyle(hash(i, 4) > 0.5 ? lighten(theme.grass, 6) : darken(theme.grass, 6), 0.15);
    g.fillEllipse(at.x, at.y, size, size * 0.48);
  }
  const tuft = darken(theme.grass, 22);
  for (let i = 0; i < 220; i++) {
    const a = hash(i, 5) * Math.PI * 2;
    const w = islandSpot(a, Math.sqrt(hash(i, 6)) * 0.86);
    const at = p(w.x, w.y);
    const h = (4 + hash(i, 7) * 4) * S;
    g.lineStyle(1.3 * S, tuft, 0.45);
    g.lineBetween(at.x - 2 * S, at.y, at.x - 3.4 * S, at.y - h * 0.8);
    g.lineBetween(at.x, at.y, at.x + 0.3 * S, at.y - h);
    g.lineBetween(at.x + 2 * S, at.y, at.x + 3.6 * S, at.y - h * 0.75);
  }
  const blooms = [0xfffaf0, 0xfff0a0, theme.accent, 0xff9ab8];
  for (let i = 0; i < 70; i++) {
    const a = hash(i, 8) * Math.PI * 2;
    const w = islandSpot(a, 0.2 + Math.sqrt(hash(i, 9)) * 0.66);
    const at = p(w.x, w.y);
    g.fillStyle(blooms[i % blooms.length] ?? 0xffffff, 0.95);
    for (let k = 0; k < 3; k++) g.fillCircle(at.x + (hash(i, 20 + k) - 0.5) * 10 * S, at.y + (hash(i, 30 + k) - 0.5) * 4 * S, 1.6 * S);
  }
}

function path(g: G, points: readonly (readonly [number, number])[], branch = false): void {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a === undefined || b === undefined) continue;
    line(g, p(a[0], a[1], 1), p(b[0], b[1], 1), 0xffedc7, branch ? 10 : 17, branch ? 0.22 : 0.3);
    line(g, p(a[0], a[1], 2), p(b[0], b[1], 2), 0x9d765c, branch ? 1 : 1.5, 0.22);
  }
}
function surface(g: G, x: number, y: number, width: number, height: number, color: number, alpha = 1): void {
  const at = p(x, y, 2);
  g.fillStyle(color, alpha);
  g.fillEllipse(at.x, at.y, width, height);
  g.lineStyle(2 * S, 0xfff0cf, Math.min(alpha, 0.55));
  g.strokeEllipse(at.x, at.y, width, height);
}

function door(g: G, x: number, y: number, height: number, accent: number): void {
  fan(g, 0x3c2949, [p(x - 0.55, y, 0), p(x + 0.55, y, 0), p(x + 0.55, y, height), p(x - 0.55, y, height)]);
  const at = p(x, y, height * 0.6);
  g.fillStyle(accent, 1);
  g.fillCircle(at.x, at.y, 7 * S);
  g.lineStyle(2 * S, 0xfff3cf, 0.8);
  g.strokeCircle(at.x, at.y, 11 * S);
}

function beacon(g: G, x: number, y: number, height: number, color: number): void {
  prism(g, x - 0.11, y - 0.11, x + 0.11, y + 0.11, 0, height, 0x584161, 0x8e72a2);
  const at = p(x, y, height + 6);
  g.fillStyle(color, 0.18);
  g.fillCircle(at.x, at.y, 27 * S);
  g.fillStyle(color, 1);
  g.fillCircle(at.x, at.y, 8 * S);
}

function arch(g: G, x: number, y: number, width: number, height: number, color: number, accent: number): void {
  const half = width / 2;
  prism(g, x - half, y - 0.18, x - half + 0.3, y + 0.18, 0, height, color, accent);
  prism(g, x + half - 0.3, y - 0.18, x + half, y + 0.18, 0, height, color, accent);
  prism(g, x - half, y - 0.2, x + half, y + 0.2, height - 12, 14, color, accent);
}

function coin(g: G, x: number, y: number, size: number, color: number): void {
  const at = p(x, y, 5);
  g.fillStyle(0x6d4d62, 0.9);
  g.fillEllipse(at.x + 5, at.y + 8, size, size * 0.34);
  g.fillStyle(color, 1);
  g.fillEllipse(at.x, at.y, size, size * 0.34);
  g.lineStyle(2 * S, 0xfff1cc, 0.8);
  g.strokeEllipse(at.x, at.y, size * 0.68, size * 0.2);
}

function banner(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  const top = p(x, y, 105);
  line(g, foot, top, 0x4b354f, 2.5);
  fan(g, color, [top, { x: top.x + 58, y: top.y + 16 }, { x: top.x, y: top.y + 37 }]);
}

function relay(g: G, x: number, y: number, color: number): void {
  prism(g, x - 0.5, y - 0.5, x + 0.5, y + 0.5, 0, 32, 0x536b78, 0x9bbccb);
  const at = p(x, y, 70);
  line(g, p(x, y, 32), at, 0x344754, 3);
  g.fillStyle(color, 0.85);
  g.fillEllipse(at.x, at.y, 92, 36);
  g.fillStyle(0xdff8ff, 0.75);
  g.fillEllipse(at.x, at.y - 4, 58, 18);
}

function rock(g: G, x: number, y: number, size: number, color: number): void {
  const foot = p(x, y);
  fan(g, color, [{ x: foot.x - size, y: foot.y }, { x: foot.x + size, y: foot.y }, { x: foot.x + size * 0.45, y: foot.y - size * 0.9 }, { x: foot.x - size * 0.35, y: foot.y - size * 0.7 }]);
  fan(g, darken(color, 22), [{ x: foot.x + size, y: foot.y }, { x: foot.x + size * 0.45, y: foot.y - size * 0.9 }, { x: foot.x, y: foot.y - size * 0.5 }]);
}

function coral(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  line(g, foot, { x: foot.x - 8, y: foot.y - 72 }, color, 5);
  line(g, { x: foot.x - 5, y: foot.y - 38 }, { x: foot.x + 24, y: foot.y - 58 }, color, 4);
  line(g, { x: foot.x - 7, y: foot.y - 50 }, { x: foot.x - 32, y: foot.y - 65 }, color, 3.5);
  g.fillStyle(color, 0.2);
  g.fillCircle(foot.x - 8, foot.y - 48, 28);
}

function tree(g: G, x: number, y: number, scale: number, color: number): void {
  const at = p(x, y);
  g.fillStyle(0x2a1a33, 0.16);
  g.fillEllipse(at.x + 10 * scale, at.y + 2 * scale, 64 * scale, 18 * scale);
  g.fillStyle(0x704838, 1);
  g.fillRect(at.x - 4 * scale, at.y - 7 * scale, 8 * scale, 30 * scale);
  g.fillStyle(darken(color, 12), 1);
  g.fillTriangle(at.x, at.y - 86 * scale, at.x - 34 * scale, at.y - 8 * scale, at.x + 34 * scale, at.y - 8 * scale);
  g.fillStyle(color, 1);
  g.fillTriangle(at.x, at.y - 110 * scale, at.x - 26 * scale, at.y - 42 * scale, at.x + 26 * scale, at.y - 42 * scale);
}

function lamp(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  const top = { x: foot.x, y: foot.y - 48 };
  line(g, foot, top, 0x4f394e, 2);
  g.fillStyle(color, 0.12);
  g.fillCircle(top.x, top.y, 30);
  g.fillStyle(color, 1);
  g.fillCircle(top.x, top.y, 6);
}

function seal(g: G, x: number, y: number, color: number, radius = 78): void {
  const at = p(x, y, 4);
  g.fillStyle(0x4b3760, 0.7);
  g.fillEllipse(at.x, at.y, radius * 2, radius * 0.72);
  g.lineStyle(5 * S, color, 1);
  g.strokeEllipse(at.x, at.y, radius * 1.6, radius * 0.55);
  g.strokeEllipse(at.x, at.y, radius * 0.65, radius * 0.23);
}
/** The island's landmark: the building or place its lesson happens at. */
export function drawIslandLandmark(g: G, island: PreviewIslandId): void {
  const theme = ISLAND_THEMES[island];
  switch (island) {
    case 'mint':
      // The mint vault, with two seal towers, a south gate, and a blind-signing pavilion.
      prism(g, 16.2, 12.2, 23.8, 16.8, 0, 96, 0xf2d5ae, 0xffebc7);
      fan(g, 0x8d6bc8, [p(15.6, 11.6, 96), p(24.4, 11.6, 96), p(24.4, 17.4, 96), p(20, 14.5, 172)]);
      fan(g, 0x7150af, [p(24.4, 17.4, 96), p(15.6, 17.4, 96), p(20, 14.5, 172)]);
      door(g, 20, 16.82, 62, theme.accent);
      for (const x of [15.6, 24.4]) {
        prism(g, x - 0.65, 15.2, x + 0.65, 16.6, 0, 116, 0xe8c99f, 0xb18ddd);
        beacon(g, x, 15.9, 124, theme.accent);
      }
      arch(g, 10.2, 20.5, 3.2, 78, 0xf3d9b1, theme.accent);
      arch(g, 20, 29.2, 2.8, 66, 0xf3d9b1, theme.accent);
      for (const [x, y, size] of [[28.2, 19.2, 64], [29.5, 20.4, 52], [27.9, 21.3, 42], [29.0, 21.8, 36]] as const) coin(g, x, y, size, theme.accent);
      seal(g, 20, 20.8, theme.accent, 86);
      break;
    case 'signing':
      // A broad signing hall: four lit keys frame the shared threshold table between east and west gates.
      prism(g, 13.5, 12.6, 26.5, 17.2, 0, 68, 0xe8c58a, 0xffe6ae);
      fan(g, 0x6f507f, [p(13.0, 12.1, 68), p(27.0, 12.1, 68), p(27.0, 17.7, 68), p(20, 14.9, 138)]);
      fan(g, 0x513862, [p(27.0, 17.7, 68), p(13.0, 17.7, 68), p(20, 14.9, 138)]);
      for (const x of [14.6, 18.2, 21.8, 25.4]) beacon(g, x, 19.6, 78, x === 25.4 ? 0xff8a9a : theme.accent);
      prism(g, 16.5, 17.8, 23.5, 19.8, 0, 24, 0x7c5666, 0xf4d49c);
      line(g, p(17.5, 18.6, 40), p(24.8, 13.2, 195), theme.accent, 6);
      fan(g, 0xfff1c9, [p(24.8, 13.2, 195), p(24.1, 13.5, 168), p(25.5, 12.8, 178)]);
      arch(g, 9.6, 20.5, 2.8, 70, 0xe3c382, 0xffe0a0);
      arch(g, 30.4, 20.5, 2.8, 70, 0xe3c382, 0xffe0a0);
      break;
    case 'council':
      // A wide circular open-air council with nine seats, three banners, and the rotation seal.
      surface(g, 20, 18, 920, 340, 0x7656a5, 0.7);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const x = 20 + Math.cos(a) * 8.2;
        const y = 18 + Math.sin(a) * 6.0;
        prism(g, x - 0.48, y - 0.48, x + 0.48, y + 0.48, 0, 32, 0x4f385f, i % 3 === 0 ? 0xffd27a : 0xd2b2ff);
      }
      seal(g, 20, 18, theme.accent, 128);
      for (const [x, y, color] of [[9.6, 15.6, 0x5fd3b0], [30.4, 15.6, 0xff8a9a], [20, 10.0, 0xffd27a]] as const) banner(g, x, y, color);
      arch(g, 20, 26.8, 3.2, 74, 0x8062a0, theme.accent);
      break;
    case 'watchtower':
      // The central watchtower and two ridge relay outposts joined by overhead signal lines.
      prism(g, 18.2, 13.6, 21.8, 17.2, 0, 195, 0xd8c7b3, 0xbde7ff);
      prism(g, 17.4, 12.8, 22.6, 18.0, 195, 26, 0x456b89, 0x7fc8ff);
      fan(g, theme.accent, [p(17.1, 12.5, 221), p(22.9, 12.5, 221), p(20, 14.8, 290)]);
      line(g, p(20, 14.8, 290), p(20, 14.8, 355), 0xffe9b0, 3);
      relay(g, 10.2, 21.4, 0x5fd3b0);
      relay(g, 29.8, 21.4, 0xff8a9a);
      line(g, p(10.2, 21.4, 90), p(18.4, 16.0, 175), theme.accent, 3, 0.85);
      line(g, p(21.6, 16.0, 175), p(29.8, 21.4, 90), theme.accent, 3, 0.85);
      for (const [x, y] of [[13.4, 13.6], [27.5, 13.8], [14.2, 25.4], [26.4, 25.0], [9.2, 16.6], [31.2, 17.8]] as const) rock(g, x, y, 36, 0x65788a);
      break;
    case 'reef':
      // A broad shallow reef lagoon with coral routes and a Lightning gateway arch.
      surface(g, 20, 18.2, 1220, 440, 0x2388b3, 0.9);
      surface(g, 20, 18.2, 980, 320, 0x73d9d4, 0.45);
      arch(g, 17.2, 17.2, 4.2, 125, 0x3b6991, theme.accent);
      line(g, p(18.2, 17.2, 130), p(21.4, 15.6, 220), theme.accent, 7);
      line(g, p(21.4, 15.6, 220), p(20.1, 17.2, 220), theme.accent, 7);
      line(g, p(20.1, 17.2, 220), p(23.6, 15.8, 300), theme.accent, 7);
      for (const [x, y, color] of [[11.8, 16.4, 0xff718b], [28.2, 17.6, 0xffb15c], [14.2, 22.8, 0xa983ff], [26.2, 23.0, 0x5fd3b0], [20.4, 24.8, 0xff718b]] as const) coral(g, x, y, color);
      for (const [x, y] of [[9.8, 24.6], [29.8, 24.4], [11.2, 13.2], [29.2, 13.4]] as const) rock(g, x, y, 30, 0x437a8c);
      break;
  }
}

/** The island's trees and lamps along the paths, and the warm glow over its heart. */
export function drawIslandDetails(g: G, island: PreviewIslandId): void {
  const theme = ISLAND_THEMES[island];
  const treeColor = island === 'watchtower' ? 0x365e68 : island === 'reef' ? 0x287a69 : 0x4b744c;
  for (const [x, y, scale] of [[8.2, 18.0, 1.05], [10.6, 26.2, 0.85], [31.8, 23.8, 1.05], [31.0, 14.4, 0.9], [8.8, 13.4, 0.72], [24.8, 10.6, 0.8], [14.8, 10.6, 0.78], [29.2, 26.4, 0.9], [33.2, 22.0, 1.0], [6.8, 20.2, 0.7]] as const) tree(g, x, y, scale, treeColor);
  for (const [x, y] of [[16.6, 26.4], [23.4, 26.4], [13.8, 22.0], [26.2, 22.0], [8.8, 21.8], [31.2, 21.8], [15.2, 11.8], [24.8, 11.8]] as const) lamp(g, x, y, theme.accent);
  const glow = p(CENTER.x, CENTER.y - 1, 20);
  g.fillStyle(theme.accent, 0.1);
  g.fillCircle(glow.x, glow.y, 240);
}
/** The kinds of things that stand on and around an island. */
export type IslandPropKind =
  | 'palm' | 'pine' | 'cypress' | 'rock' | 'boulder' | 'crates' | 'flowers' | 'starfish' | 'buoy' | 'rowboat' | 'stack' | 'coral'
  | 'lighthouse' | 'kiosk' | 'fountain' | 'quill' | 'statue' | 'bell' | 'telescope' | 'semaphore' | 'umbrella' | 'hut';

/** One prop: what it is, where it stands in world tiles, and its colour, seed or size where it has one. */
export interface IslandProp {
  readonly kind: IslandPropKind;
  readonly x: number;
  readonly y: number;
  readonly color?: number;
  readonly seed?: number;
  readonly size?: number;
}

const SEA_KINDS: ReadonlySet<IslandPropKind> = new Set(['buoy', 'rowboat', 'stack', 'coral', 'hut']);

/** Whether a prop stands in the water rather than on the island. */
export function inSea(prop: IslandProp): boolean {
  return SEA_KINDS.has(prop.kind);
}

/** Height of a lighthouse's lamp above its foot, in art units. */
export const LIGHTHOUSE_LAMP = 128;

const at = (kind: IslandPropKind, spot: { x: number; y: number }, extra: Omit<IslandProp, 'kind' | 'x' | 'y'> = {}): IslandProp => ({ kind, ...spot, ...extra });
const palms = (degrees: readonly number[], salt: number): IslandProp[] => degrees.map((d, i) => at('palm', ring(d), { seed: salt + i * 7 }));

// The harbour every island shares: crates at the jetty's foot, a rowboat tied alongside, and buoys marking the channel.
const harbour = (accent: number): IslandProp[] => [
  at('crates', { x: 17.9, y: 30.9 }, { color: accent }),
  at('rowboat', { x: 18.6, y: 34.6 }),
  at('buoy', ring(62, 1.2), { color: 0xe0574b }),
  at('buoy', ring(118, 1.22), { color: 0x4fae72 }),
];

const PROPS: Readonly<Record<PreviewIslandId, readonly IslandProp[]>> = {
  mint: [
    ...palms([15, 40, 140, 165, 200, 255, 290, 335], 3),
    at('lighthouse', ring(318, 0.955), { color: 0x5fd3b0 }),
    at('kiosk', { x: 13, y: 28.8 }, { color: 0x3fbf98 }),
    at('fountain', { x: 25, y: 27.6 }, { color: 0xffd27a }),
    at('flowers', { x: 22.6, y: 29.8 }, { color: 0xffd27a }),
    at('flowers', { x: 16.2, y: 25 }, { color: 0xff9ab8 }),
    at('starfish', ring(55, 0.975), { color: 0xff8a5c }),
    at('starfish', ring(125, 0.975), { color: 0xffb35c }),
    at('boulder', ring(8, 0.985), { size: 34, color: 0x8a8296 }),
    at('rock', ring(178, 0.99), { size: 26, color: 0x7f7890 }),
    ...harbour(0x5fd3b0),
  ],
  signing: [
    ...palms([25, 150, 195, 245, 300, 340], 41),
    at('kiosk', { x: 13, y: 28.8 }, { color: 0xd8473f }),
    at('quill', { x: 25, y: 27.8 }, { color: 0xd8473f }),
    at('flowers', { x: 16.4, y: 25.2 }, { color: 0xff5a6e }),
    at('flowers', { x: 23, y: 29.9 }, { color: 0xffd27a }),
    at('flowers', { x: 27.6, y: 29.6 }, { color: 0xff5a6e }),
    at('stack', ring(38, 1.24), { size: 1 }),
    at('starfish', ring(112, 0.975), { color: 0xff8a5c }),
    at('rock', ring(172, 0.99), { size: 28, color: 0x8c7a70 }),
    ...harbour(0xd8473f),
  ],
  council: [
    ...[20, 45, 135, 160, 205, 235, 305, 335].map((d, i) => at('cypress', ring(d), { size: 0.9 + (i % 3) * 0.12 })),
    at('statue', { x: 13, y: 28.8 }, { color: 0xe6deec }),
    at('statue', { x: 24.8, y: 29.4 }, { color: 0xe6deec }),
    at('bell', { x: 28.4, y: 29.2 }, { color: 0xffd27a }),
    at('flowers', { x: 13.4, y: 26.2 }, { color: 0xd2b2ff }),
    at('flowers', { x: 26.6, y: 26.4 }, { color: 0xffd27a }),
    at('rock', ring(100, 0.99), { size: 24, color: 0x8a7a9a }),
    ...harbour(0xa983ff),
  ],
  watchtower: [
    ...[25, 120, 150, 200, 300, 340].map((d, i) => at('pine', ring(d), { size: 0.85 + (i % 3) * 0.12 })),
    ...[52, 138, 178, 6, 232, 318].map((d, i) => at('boulder', ring(d, 0.975), { size: 30 + (i % 3) * 8, color: 0x6c7d8c })),
    at('stack', ring(30, 1.24), { size: 1.1 }),
    at('stack', ring(158, 1.22), { size: 0.85 }),
    at('lighthouse', ring(212, 0.955), { color: 0xff8b68 }),
    at('telescope', { x: 13, y: 28.8 }),
    at('semaphore', { x: 24.6, y: 28.4 }, { color: 0xff8b68 }),
    ...harbour(0xff8b68),
  ],
  reef: [
    ...palms([15, 40, 140, 165, 200, 235, 300, 335], 77),
    at('umbrella', { x: 13, y: 28.8 }, { color: 0xff718b }),
    at('umbrella', { x: 24.8, y: 29 }, { color: 0xffb15c }),
    ...[60, 112, 128, 48].map((d, i) => at('starfish', ring(d, 0.978), { color: i % 2 === 0 ? 0xff8a5c : 0xff718b })),
    at('hut', ring(128, 1.27)),
    ...[35, 118, 15, 150].map((d, i) => at('coral', ring(d, 1.1), { color: [0xff718b, 0xffb15c, 0xa983ff, 0x5fd3b0][i] ?? 0xff718b })),
    ...harbour(0xffe36a),
  ],
};

/** The props that stand on and around an island. */
export function islandProps(island: PreviewIslandId): readonly IslandProp[] {
  return PROPS[island];
}
function palm(g: G, x: number, y: number, seed: number): void {
  const foot = p(x, y);
  g.save();
  g.translateCanvas(foot.x, foot.y);
  g.scaleCanvas(0.78, 0.78);
  drawPalmShadow(g, seed);
  drawPalm(g, seed);
  g.restore();
}

function cypress(g: G, x: number, y: number, size: number): void {
  const foot = p(x, y);
  const s = S * size;
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(foot.x + 9 * s, foot.y + 2 * s, 28 * s, 8 * s);
  g.fillStyle(0x5a3a2a, 1);
  g.fillRect(foot.x - 2 * s, foot.y - 9 * s, 4 * s, 10 * s);
  g.fillStyle(0x234d3b, 1);
  g.fillEllipse(foot.x, foot.y - 42 * s, 22 * s, 72 * s);
  g.fillStyle(0x2f6a4d, 1);
  g.fillEllipse(foot.x - 3 * s, foot.y - 46 * s, 14 * s, 60 * s);
  g.fillStyle(0x45885f, 0.8);
  g.fillEllipse(foot.x - 5 * s, foot.y - 52 * s, 5 * s, 34 * s);
}

function boulder(g: G, x: number, y: number, size: number, color: number): void {
  const foot = p(x, y);
  g.fillStyle(0x2a1a33, 0.16);
  g.fillEllipse(foot.x + size * 0.3, foot.y + 2 * S, size * 2.3, size * 0.5);
  rock(g, x, y, size, color);
  g.fillStyle(lighten(color, 16), 0.85);
  g.fillTriangle(foot.x - size * 0.35, foot.y - size * 0.7, foot.x + size * 0.45, foot.y - size * 0.9, foot.x - size * 0.05, foot.y - size * 0.55);
}

function crates(g: G, x: number, y: number, strap: number): void {
  prism(g, x - 0.34, y - 0.34, x + 0.06, y + 0.06, 0, 15, 0xa77a4f, 0xc99c6c);
  prism(g, x + 0.1, y - 0.22, x + 0.42, y + 0.1, 0, 12, 0x9a6e46, 0xbf9160);
  prism(g, x - 0.28, y - 0.28, x, y, 15, 11, 0xb3875a, 0xd4a878);
  line(g, p(x - 0.14, y + 0.06, 0), p(x - 0.14, y + 0.06, 15), strap, 2.2);
  line(g, p(x + 0.06, y - 0.14, 0), p(x + 0.06, y - 0.14, 15), strap, 2.2);
  const b = p(x + 0.3, y + 0.42);
  g.fillStyle(0x7a5236, 1);
  g.fillRect(b.x - 7 * S, b.y - 18 * S, 14 * S, 18 * S);
  g.fillEllipse(b.x, b.y, 14 * S, 5 * S);
  g.fillStyle(0x9a6a46, 1);
  g.fillEllipse(b.x, b.y - 18 * S, 14 * S, 5 * S);
  g.lineStyle(1.6 * S, 0x3f2c1d, 0.8);
  g.lineBetween(b.x - 7 * S, b.y - 5 * S, b.x + 7 * S, b.y - 5 * S);
  g.lineBetween(b.x - 7 * S, b.y - 13 * S, b.x + 7 * S, b.y - 13 * S);
}

function flowers(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  g.fillStyle(0x3d7a45, 0.9);
  g.fillEllipse(foot.x, foot.y, 56 * S, 21 * S);
  g.fillStyle(0x4f9455, 1);
  g.fillEllipse(foot.x - 3 * S, foot.y - 3 * S, 46 * S, 16 * S);
  for (let i = 0; i < 16; i++) {
    const fx = foot.x + (hash(i, x * 7 + y) - 0.5) * 44 * S;
    const fy = foot.y - 3 * S + (hash(i, x + y * 3) - 0.5) * 13 * S;
    g.fillStyle(i % 4 === 0 ? 0xfff6e6 : color, 1);
    g.fillCircle(fx, fy - 2 * S, 2.7 * S);
    g.fillStyle(0xfff1a8, 1);
    g.fillCircle(fx, fy - 2 * S, 0.9 * S);
  }
}

function starfish(g: G, x: number, y: number, color: number): void {
  const c = p(x, y);
  g.fillStyle(color, 1);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
    const tip = { x: c.x + Math.cos(a) * 8 * S, y: c.y + Math.sin(a) * 4 * S };
    g.fillTriangle(c.x + Math.cos(a + 1.3) * 2.2 * S, c.y + Math.sin(a + 1.3) * 1.1 * S, c.x + Math.cos(a - 1.3) * 2.2 * S, c.y + Math.sin(a - 1.3) * 1.1 * S, tip.x, tip.y);
  }
  g.fillCircle(c.x, c.y, 2.6 * S);
  g.fillStyle(lighten(color, 20), 0.9);
  g.fillCircle(c.x - 0.6 * S, c.y - 0.5 * S, 1.1 * S);
}

function buoy(g: G, x: number, y: number, color: number): void {
  const b = p(x, y, -BANK);
  g.fillStyle(0xe8f6f6, 0.45);
  g.fillEllipse(b.x, b.y + 1 * S, 28 * S, 8 * S);
  g.fillStyle(color, 1);
  g.fillTriangle(b.x - 8 * S, b.y, b.x + 8 * S, b.y, b.x, b.y - 24 * S);
  g.fillStyle(darken(color, 25), 1);
  g.fillTriangle(b.x, b.y, b.x + 8 * S, b.y, b.x, b.y - 24 * S);
  g.fillStyle(0xf6f2ea, 1);
  g.fillRect(b.x - 4 * S, b.y - 13 * S, 8 * S, 2.6 * S);
  g.fillStyle(0xfff1a8, 1);
  g.fillCircle(b.x, b.y - 26 * S, 2.6 * S);
}

function rowboat(g: G, x: number, y: number): void {
  const w = -BANK;
  const r = p(x, y, w);
  g.fillStyle(0xe8f6f6, 0.35);
  g.fillEllipse(r.x, r.y + 2 * S, 64 * S, 24 * S);
  const rim = [p(x, y - 0.62, w + 5), p(x + 0.25, y - 0.15, w + 5), p(x + 0.22, y + 0.5, w + 5), p(x - 0.22, y + 0.5, w + 5), p(x - 0.25, y - 0.15, w + 5)];
  fan(g, 0x2f6f8f, rim);
  fan(g, 0x245a75, [p(x + 0.25, y - 0.15, w + 5), p(x + 0.22, y + 0.5, w + 5), p(x + 0.2, y + 0.46, w), p(x + 0.22, y - 0.15, w)]);
  fan(g, 0x1d4a61, [p(x - 0.22, y + 0.5, w + 5), p(x + 0.22, y + 0.5, w + 5), p(x + 0.2, y + 0.46, w), p(x - 0.2, y + 0.46, w)]);
  fan(g, 0xa9805a, [p(x, y - 0.5, w + 3), p(x + 0.18, y - 0.12, w + 3), p(x + 0.16, y + 0.42, w + 3), p(x - 0.16, y + 0.42, w + 3), p(x - 0.18, y - 0.12, w + 3)]);
  for (const yy of [y - 0.05, y + 0.24]) line(g, p(x - 0.17, yy, w + 4), p(x + 0.17, yy, w + 4), 0x6e4e34, 2.4);
  line(g, p(x - 0.08, y - 0.3, w + 4), p(x + 0.06, y + 0.38, w + 4), 0xd8b98a, 1.6);
  line(g, p(x, y - 0.6, w + 5), p(ISLAND_PIER.left, y - 0.95, 0), 0xd9c8a0, 1.1, 0.85);
}

function seaStack(g: G, x: number, y: number, size: number): void {
  const b = p(x, y, -BANK);
  const s = S * size;
  g.fillStyle(0xf4fbfb, 0.5);
  g.fillEllipse(b.x, b.y, 72 * s, 18 * s);
  fan(g, 0x726c7c, [{ x: b.x - 26 * s, y: b.y }, { x: b.x + 24 * s, y: b.y }, { x: b.x + 18 * s, y: b.y - 70 * s }, { x: b.x + 4 * s, y: b.y - 96 * s }, { x: b.x - 14 * s, y: b.y - 88 * s }, { x: b.x - 22 * s, y: b.y - 50 * s }]);
  fan(g, 0x57515f, [{ x: b.x + 2 * s, y: b.y }, { x: b.x + 24 * s, y: b.y }, { x: b.x + 18 * s, y: b.y - 70 * s }, { x: b.x + 4 * s, y: b.y - 96 * s }]);
  for (const k of [0.3, 0.55, 0.78]) line(g, { x: b.x - 20 * s, y: b.y - k * 90 * s + 6 * s }, { x: b.x + 18 * s, y: b.y - k * 90 * s }, 0x4a4553, 1.2, 0.6);
  g.fillStyle(0x5f9a55, 1);
  g.fillEllipse(b.x - 5 * s, b.y - 90 * s, 24 * s, 9 * s);
  g.fillStyle(0xf6f2ea, 1);
  g.fillEllipse(b.x + 2 * s, b.y - 96 * s, 5 * s, 3 * s);
}

function coralHead(g: G, x: number, y: number, color: number): void {
  const c = p(x, y, -BANK - 1);
  for (let k = 0; k < 6; k++) {
    g.fillStyle(k % 2 === 0 ? color : lighten(color, 12), 0.5);
    g.fillCircle(c.x + (hash(k, x) - 0.5) * 30 * S, c.y + (hash(k, y) - 0.5) * 12 * S, (5 + hash(k, x + y) * 6) * S);
  }
}
function lighthouse(g: G, x: number, y: number, stripe: number): void {
  prism(g, x - 0.45, y - 0.45, x + 0.45, y + 0.45, 0, 8, 0x8c8698, 0xb4aec0);
  const b = p(x, y, 8);
  const t = p(x, y, LIGHTHOUSE_LAMP - 10);
  const band = (z0: number, z1: number, color: number, shadeColor: number): void => {
    const k0 = (z0 - 8) / (LIGHTHOUSE_LAMP - 18);
    const k1 = (z1 - 8) / (LIGHTHOUSE_LAMP - 18);
    const w0 = 13 - 4 * k0;
    const w1 = 13 - 4 * k1;
    const y0 = b.y - (z0 - 8) * S;
    const y1 = b.y - (z1 - 8) * S;
    fan(g, color, [{ x: b.x - w0 * S, y: y0 }, { x: b.x + w0 * S, y: y0 }, { x: b.x + w1 * S, y: y1 }, { x: b.x - w1 * S, y: y1 }]);
    fan(g, shadeColor, [{ x: b.x + w0 * 0.3 * S, y: y0 }, { x: b.x + w0 * S, y: y0 }, { x: b.x + w1 * S, y: y1 }, { x: b.x + w1 * 0.3 * S, y: y1 }]);
  };
  band(8, LIGHTHOUSE_LAMP - 10, 0xf6f2ea, 0xd7d0dc);
  band(30, 50, stripe, darken(stripe, 22));
  band(74, 94, stripe, darken(stripe, 22));
  g.fillStyle(0x3a3346, 1);
  g.fillEllipse(t.x, t.y, 30 * S, 9 * S);
  g.fillStyle(0xfff1a8, 1);
  g.fillRect(t.x - 7 * S, t.y - 17 * S, 14 * S, 15 * S);
  g.lineStyle(1.4 * S, 0x3a3346, 1);
  g.lineBetween(t.x, t.y - 17 * S, t.x, t.y - 2 * S);
  g.strokeRect(t.x - 7 * S, t.y - 17 * S, 14 * S, 15 * S);
  g.fillStyle(darken(stripe, 18), 1);
  g.fillTriangle(t.x - 10 * S, t.y - 17 * S, t.x + 10 * S, t.y - 17 * S, t.x, t.y - 31 * S);
  g.fillStyle(0x3a3346, 1);
  g.fillCircle(t.x, t.y - 32 * S, 2.2 * S);
  g.fillRoundedRect(b.x - 4 * S, b.y - 14 * S, 8 * S, 14 * S, { tl: 4 * S, tr: 4 * S, bl: 0, br: 0 });
}

function kiosk(g: G, x: number, y: number, awning: number): void {
  const x0 = x - 0.55;
  const x1 = x + 0.55;
  const y0 = y - 0.45;
  const y1 = y + 0.45;
  g.fillStyle(0x2a1a33, 0.16);
  const shadow = p(x + 0.3, y + 0.3);
  g.fillEllipse(shadow.x, shadow.y, 150 * S, 44 * S);
  prism(g, x0, y0, x1, y1, 0, 30, 0xf3e6cc, 0xe9dcc0);
  fan(g, 0x3c2949, [p(x0 + 0.15, y1, 12), p(x1 - 0.15, y1, 12), p(x1 - 0.15, y1, 26), p(x0 + 0.15, y1, 26)]);
  fan(g, 0xc9a46c, [p(x0 + 0.1, y1 + 0.14, 12), p(x1 - 0.1, y1 + 0.14, 12), p(x1 - 0.1, y1, 12), p(x0 + 0.1, y1, 12)]);
  const stripes = 6;
  const width = (x1 - x0 + 0.1) / stripes;
  for (let i = 0; i < stripes; i++) {
    const xa = x0 - 0.05 + i * width;
    const xb = xa + width;
    const color = i % 2 === 0 ? awning : 0xfff6e6;
    fan(g, color, [p(xa, y0 - 0.05, 42), p(xb, y0 - 0.05, 42), p(xb, y1 + 0.28, 30), p(xa, y1 + 0.28, 30)]);
    fan(g, darken(color, 12), [p(xa, y1 + 0.28, 30), p(xb, y1 + 0.28, 30), p(xb, y1 + 0.28, 25), p(xa, y1 + 0.28, 25)]);
  }
  const sign = p(x1, y, 19);
  g.fillStyle(awning, 1);
  g.fillCircle(sign.x, sign.y, 6 * S);
  g.fillStyle(0xfff6e6, 1);
  g.fillCircle(sign.x, sign.y, 2.6 * S);
}

function fountain(g: G, x: number, y: number, coinColor: number): void {
  const c = p(x, y);
  const w = 0.8 * TILE_W * Math.SQRT2;
  const h = w / 2;
  g.fillStyle(0x2a1a33, 0.15);
  g.fillEllipse(c.x + 4 * S, c.y + 3 * S, w * 1.08, h * 1.08);
  g.fillStyle(0x8d8599, 1);
  g.fillEllipse(c.x, c.y, w, h);
  g.fillRect(c.x - w / 2, c.y - 9 * S, w, 9 * S);
  g.fillStyle(0xcfc7d9, 1);
  g.fillEllipse(c.x, c.y - 9 * S, w, h);
  g.fillStyle(0x5fbfd6, 1);
  g.fillEllipse(c.x, c.y - 9 * S, w * 0.82, h * 0.82);
  g.fillStyle(0x9ee3ee, 0.6);
  g.fillEllipse(c.x - w * 0.12, c.y - 12 * S, w * 0.4, h * 0.3);
  for (let k = 0; k < 7; k++) {
    g.fillStyle(coinColor, 0.9);
    g.fillEllipse(c.x + (hash(k, 3) - 0.5) * w * 0.6, c.y - 9 * S + (hash(k, 4) - 0.5) * h * 0.5, 5 * S, 2.2 * S);
  }
  g.fillStyle(0xcfc7d9, 1);
  g.fillRect(c.x - 5 * S, c.y - 38 * S, 10 * S, 29 * S);
  g.fillStyle(0xa8a0b4, 1);
  g.fillRect(c.x + 1 * S, c.y - 38 * S, 4 * S, 29 * S);
  g.fillStyle(0xdcd4e4, 1);
  g.fillEllipse(c.x, c.y - 38 * S, 42 * S, 13 * S);
  g.fillStyle(0x7fd3e3, 1);
  g.fillEllipse(c.x, c.y - 39 * S, 32 * S, 9 * S);
  g.fillStyle(coinColor, 1);
  g.fillCircle(c.x, c.y - 50 * S, 6 * S);
  g.fillStyle(lighten(coinColor, 18), 1);
  g.fillCircle(c.x - 1.5 * S, c.y - 51.5 * S, 2.4 * S);
  for (const side of [-1, 1]) {
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      g.fillStyle(0xd6f4fa, 0.85 - u * 0.4);
      g.fillCircle(c.x + side * u * 34 * S, c.y - 46 * S + (u * u * 40 - u * 12) * S, (2.4 - u) * S);
    }
  }
}

function quill(g: G, x: number, y: number, tip: number): void {
  const c = p(x, y);
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(c.x + 10 * S, c.y + 3 * S, 70 * S, 20 * S);
  g.fillStyle(0x2c2a44, 1);
  g.fillEllipse(c.x, c.y, 46 * S, 18 * S);
  g.fillRect(c.x - 23 * S, c.y - 22 * S, 46 * S, 22 * S);
  g.fillStyle(0x45436a, 1);
  g.fillEllipse(c.x, c.y - 22 * S, 46 * S, 18 * S);
  g.fillStyle(0x111022, 1);
  g.fillEllipse(c.x, c.y - 23 * S, 26 * S, 9 * S);
  g.fillStyle(0xffffff, 0.22);
  g.fillRect(c.x - 18 * S, c.y - 19 * S, 4 * S, 15 * S);
  const nib = { x: c.x + 2 * S, y: c.y - 24 * S };
  const ctrl = { x: c.x - 8 * S, y: c.y - 104 * S };
  const top = { x: c.x + 42 * S, y: c.y - 168 * S };
  const at = (u: number): Point => ({ x: (1 - u) ** 2 * nib.x + 2 * (1 - u) * u * ctrl.x + u * u * top.x, y: (1 - u) ** 2 * nib.y + 2 * (1 - u) * u * ctrl.y + u * u * top.y });
  const left: Point[] = [];
  const right: Point[] = [];
  for (let k = 0; k <= 20; k++) {
    const u = k / 20;
    const a = at(Math.max(0, u - 0.01));
    const b = at(Math.min(1, u + 0.01));
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const width = u < 0.18 ? 0 : 17 * S * Math.sin(Math.PI * ((u - 0.18) / 0.82) ** 0.8);
    const spine = at(u);
    left.push({ x: spine.x - nx * width, y: spine.y - ny * width });
    right.push({ x: spine.x + nx * width * 0.7, y: spine.y + ny * width * 0.7 });
  }
  poly(g, [...left, ...[...right].reverse()], 0xfff6e6);
  poly(g, [...left.slice(14), ...right.slice(14).reverse()], tip, 0.92);
  g.lineStyle(1.6 * S, 0xc9b48f, 1);
  for (let k = 1; k <= 20; k++) {
    const a = at((k - 1) / 20);
    const b = at(k / 20);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}
function statue(g: G, x: number, y: number, stone: number): void {
  const shadow = p(x + 0.3, y + 0.2);
  g.fillStyle(0x2a1a33, 0.16);
  g.fillEllipse(shadow.x, shadow.y, 90 * S, 26 * S);
  prism(g, x - 0.38, y - 0.38, x + 0.38, y + 0.38, 0, 18, 0xb8afc4, 0xd8d0e2);
  const t = p(x, y, 18);
  fan(g, stone, [{ x: t.x - 15 * S, y: t.y + 2 * S }, { x: t.x + 15 * S, y: t.y + 2 * S }, { x: t.x + 10 * S, y: t.y - 40 * S }, { x: t.x, y: t.y - 58 * S }, { x: t.x - 10 * S, y: t.y - 40 * S }]);
  fan(g, darken(stone, 16), [{ x: t.x, y: t.y + 2 * S }, { x: t.x + 15 * S, y: t.y + 2 * S }, { x: t.x + 10 * S, y: t.y - 40 * S }, { x: t.x, y: t.y - 58 * S }]);
  g.fillStyle(0x6c6478, 1);
  g.fillEllipse(t.x, t.y - 40 * S, 11 * S, 9 * S);
  line(g, { x: t.x - 12 * S, y: t.y - 16 * S }, { x: t.x + 12 * S, y: t.y - 16 * S }, darken(stone, 26), 1.5);
  line(g, { x: t.x + 18 * S, y: t.y + 1 * S }, { x: t.x + 18 * S, y: t.y - 66 * S }, darken(stone, 22), 2.2);
  g.fillStyle(0xffd27a, 1);
  g.fillCircle(t.x + 18 * S, t.y - 68 * S, 3.6 * S);
}

function bellTower(g: G, x: number, y: number, bellColor: number): void {
  prism(g, x - 0.5, y - 0.5, x + 0.5, y + 0.5, 0, 10, 0x9d8ab0, 0xc4b4d6);
  const post = (cx: number, cy: number): void => {
    prism(g, cx - 0.07, cy - 0.07, cx + 0.07, cy + 0.07, 10, 66, 0xa792bd, 0xc6b6da);
  };
  post(x - 0.42, y - 0.42);
  post(x + 0.42, y - 0.42);
  post(x - 0.42, y + 0.42);
  const b = p(x, y, 62);
  g.fillStyle(bellColor, 1);
  fan(g, bellColor, [{ x: b.x - 11 * S, y: b.y + 6 * S }, { x: b.x + 11 * S, y: b.y + 6 * S }, { x: b.x + 7 * S, y: b.y - 9 * S }, { x: b.x, y: b.y - 14 * S }, { x: b.x - 7 * S, y: b.y - 9 * S }]);
  g.fillStyle(darken(bellColor, 24), 1);
  g.fillEllipse(b.x, b.y + 6 * S, 22 * S, 5 * S);
  g.fillCircle(b.x, b.y + 9 * S, 2.4 * S);
  post(x + 0.42, y + 0.42);
  prism(g, x - 0.55, y - 0.55, x + 0.55, y + 0.55, 76, 5, 0x6a5878, 0x8a789a);
  fan(g, 0x6f4f92, [p(x - 0.64, y + 0.64, 81), p(x + 0.64, y + 0.64, 81), p(x, y, 112)]);
  fan(g, 0x553a74, [p(x + 0.64, y + 0.64, 81), p(x + 0.64, y - 0.64, 81), p(x, y, 112)]);
  const top = p(x, y, 112);
  g.fillStyle(bellColor, 1);
  g.fillCircle(top.x, top.y - 2 * S, 3 * S);
}

function telescope(g: G, x: number, y: number): void {
  const foot = p(x, y);
  const head = { x: foot.x, y: foot.y - 36 * S };
  g.fillStyle(0x2a1a33, 0.15);
  g.fillEllipse(foot.x + 6 * S, foot.y + 1 * S, 40 * S, 10 * S);
  for (const [dx, dy] of [[-13, 2], [13, 1], [2, -5]] as const) line(g, head, { x: foot.x + dx * S, y: foot.y + dy * S }, 0x5a4636, 2);
  line(g, { x: head.x - 20 * S, y: head.y + 9 * S }, { x: head.x + 26 * S, y: head.y - 13 * S }, 0xb8913c, 7);
  line(g, { x: head.x - 4 * S, y: head.y + 1.5 * S }, { x: head.x + 26 * S, y: head.y - 13 * S }, 0xd9b45a, 4);
  g.fillStyle(0xe6d38a, 1);
  g.fillCircle(head.x + 27 * S, head.y - 13.5 * S, 4.6 * S);
  g.fillStyle(0x2c3a52, 1);
  g.fillCircle(head.x + 27.5 * S, head.y - 14 * S, 2.6 * S);
  g.fillStyle(0x3a3346, 1);
  g.fillCircle(head.x - 21 * S, head.y + 9.5 * S, 2.6 * S);
}

function semaphore(g: G, x: number, y: number, pennant: number): void {
  const foot = p(x, y);
  g.fillStyle(0x2a1a33, 0.15);
  g.fillEllipse(foot.x + 14 * S, foot.y + 2 * S, 50 * S, 10 * S);
  line(g, foot, { x: foot.x, y: foot.y - 104 * S }, 0xe9e1d2, 3);
  line(g, { x: foot.x - 24 * S, y: foot.y - 86 * S }, { x: foot.x + 24 * S, y: foot.y - 86 * S }, 0xd8cfbf, 2.4);
  for (const side of [-1, 1]) {
    const x0 = foot.x + side * 24 * S - (side > 0 ? 0 : 14 * S);
    const y0 = foot.y - 84 * S;
    g.fillStyle(0xffd23f, 1);
    g.fillRect(x0, y0, 14 * S, 14 * S);
    g.fillStyle(0xe0453a, 1);
    g.fillTriangle(x0, y0, x0, y0 + 14 * S, x0 + 14 * S, y0 + 14 * S);
  }
  fan(g, pennant, [{ x: foot.x, y: foot.y - 104 * S }, { x: foot.x + 26 * S, y: foot.y - 98 * S }, { x: foot.x, y: foot.y - 92 * S }]);
}

function umbrella(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  fan(g, 0xfff6e6, [p(x - 0.4, y + 0.08), p(x + 0.22, y + 0.08), p(x + 0.22, y + 0.46), p(x - 0.4, y + 0.46)]);
  fan(g, color, [p(x - 0.4, y + 0.2), p(x + 0.22, y + 0.2), p(x + 0.22, y + 0.32), p(x - 0.4, y + 0.32)], 0.85);
  g.fillStyle(0x2a1a33, 0.15);
  g.fillEllipse(foot.x + 12 * S, foot.y + 2 * S, 64 * S, 22 * S);
  line(g, foot, { x: foot.x, y: foot.y - 54 * S }, 0xe9e1d2, 2);
  const top = { x: foot.x, y: foot.y - 56 * S };
  const wedges = 8;
  const order = Array.from({ length: wedges }, (_, k) => k).sort((a, b) => Math.sin(((a + 0.5) / wedges) * Math.PI * 2) - Math.sin(((b + 0.5) / wedges) * Math.PI * 2));
  for (const k of order) {
    const a0 = (k / wedges) * Math.PI * 2;
    const a1 = ((k + 1) / wedges) * Math.PI * 2;
    g.fillStyle(k % 2 === 0 ? color : 0xfff6e6, 1);
    g.fillTriangle(top.x, top.y - 8 * S, top.x + Math.cos(a0) * 32 * S, top.y + Math.sin(a0) * 12 * S, top.x + Math.cos(a1) * 32 * S, top.y + Math.sin(a1) * 12 * S);
  }
}

function stiltHut(g: G, x: number, y: number): void {
  const w = -BANK;
  for (const [cx, cy] of [[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x - 0.5, y + 0.5], [x + 0.5, y + 0.5]] as const) {
    const foot = p(cx, cy, w);
    g.fillStyle(0xe8f6f6, 0.4);
    g.fillEllipse(foot.x, foot.y, 16 * S, 5 * S);
    line(g, foot, p(cx, cy, 12), 0x5a3e2a, 3);
  }
  prism(g, x - 0.68, y - 0.68, x + 0.68, y + 0.68, 10, 4, 0x8a6446, 0xa9805a);
  prism(g, x - 0.45, y - 0.45, x + 0.45, y + 0.45, 14, 26, 0xd9b98a, 0xc9a77a);
  fan(g, 0x3c2949, [p(x - 0.12, y + 0.45, 14), p(x + 0.14, y + 0.45, 14), p(x + 0.14, y + 0.45, 32), p(x - 0.12, y + 0.45, 32)]);
  fan(g, 0xd2ad5c, [p(x - 0.62, y + 0.62, 40), p(x + 0.62, y + 0.62, 40), p(x, y, 72)]);
  fan(g, 0xae8c45, [p(x + 0.62, y + 0.62, 40), p(x + 0.62, y - 0.62, 40), p(x, y, 72)]);
  for (const k of [0.25, 0.5, 0.75]) line(g, p(x - 0.62 + k * 0.62, y + 0.62 - k * 0.62, 40 + k * 32), p(x + 0.62 - k * 0.62, y + 0.62 - k * 0.62, 40 + k * 32), 0x9a7a3a, 1, 0.7);
  for (let k = 0; k < 4; k++) line(g, p(x - 0.1, y + 0.68 + k * 0.12, 10 - k * 6), p(x + 0.12, y + 0.68 + k * 0.12, 10 - k * 6), 0x6e4e34, 1.6);
}
/** Draws one prop in world space. */
export function drawIslandProp(g: G, prop: IslandProp): void {
  const { x, y } = prop;
  const color = prop.color ?? 0xffd27a;
  const size = prop.size ?? 1;
  switch (prop.kind) {
    case 'palm': palm(g, x, y, prop.seed ?? 1); break;
    case 'pine': tree(g, x, y, size, 0x365e68); break;
    case 'cypress': cypress(g, x, y, size); break;
    case 'rock': rock(g, x, y, size, color); break;
    case 'boulder': boulder(g, x, y, size, color); break;
    case 'crates': crates(g, x, y, color); break;
    case 'flowers': flowers(g, x, y, color); break;
    case 'starfish': starfish(g, x, y, color); break;
    case 'buoy': buoy(g, x, y, color); break;
    case 'rowboat': rowboat(g, x, y); break;
    case 'stack': seaStack(g, x, y, size); break;
    case 'coral': coralHead(g, x, y, color); break;
    case 'lighthouse': lighthouse(g, x, y, color); break;
    case 'kiosk': kiosk(g, x, y, color); break;
    case 'fountain': fountain(g, x, y, color); break;
    case 'quill': quill(g, x, y, color); break;
    case 'statue': statue(g, x, y, color); break;
    case 'bell': bellTower(g, x, y, color); break;
    case 'telescope': telescope(g, x, y); break;
    case 'semaphore': semaphore(g, x, y, color); break;
    case 'umbrella': umbrella(g, x, y, color); break;
    case 'hut': stiltHut(g, x, y); break;
  }
}

/** Whether a prop stands far enough back to be drawn behind the island's landmark, or under its ground if at sea. */
export function propAtBack(prop: IslandProp): boolean {
  return prop.x + prop.y < (inSea(prop) ? SEA_BACK : LAND_BACK);
}

/** The whole island as the ferry sees it, as one model whose origin is where the ferry ties up at its jetty. */
export function buildIslandCoast(scene: Phaser.Scene, island: PreviewIslandId): Phaser.GameObjects.Container {
  const origin = worldToScreen(ISLAND_JETTY.ship.x, ISLAND_JETTY.ship.y);
  const theme = ISLAND_THEMES[island];
  const root = scene.add.container(0, 0);
  const g = scene.add.graphics().setPosition(-origin.x, -origin.y);
  const props = islandProps(island);
  drawShallows(g, theme);
  for (const prop of props) if (inSea(prop) && propAtBack(prop)) drawIslandProp(g, prop);
  drawIslandGround(g, island);
  drawShoreFoam(g);
  for (const prop of props) if (!inSea(prop) && propAtBack(prop)) drawIslandProp(g, prop);
  drawIslandLandmark(g, island);
  drawIslandDetails(g, island);
  drawPierDeck(g, ISLAND_PIER);
  for (const prop of [...props].filter((q) => !propAtBack(q)).sort((a, b) => a.x + a.y - (b.x + b.y))) drawIslandProp(g, prop);
  drawPierKit(g, ISLAND_PIER);
  const sign = p(ISLAND_JETTY.sign.x, ISLAND_JETTY.sign.y);
  g.save();
  g.translateCanvas(sign.x, sign.y);
  drawDepartureBoard(g);
  g.restore();
  root.add(g);
  root.add(boardLabel(scene, sign.x - origin.x, sign.y - origin.y));
  return root;
}
