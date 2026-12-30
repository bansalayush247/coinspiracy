// The explorer islands drawn from above: low islands in the open sea with a sand beach, their landmark, paths and
// trees, and the props that make each one itself. The island scene and the ferry crossing both draw from here.
import Phaser from 'phaser';
import { drawPalm, drawPalmShadow } from '../beach/beachArt.js';
import { boardLabel, departureBoard, pierDeck, pierKit, type PierSpec } from '../ferry/ferryDock.js';
import { ART_SCALE, TILE_H, TILE_W, worldToScreen } from '../game/iso.js';
import { mix } from '../game/palette.js';
import { COUNCIL_CIRCLE, GATE_PIER, beyondBuilding, coastScale, gatePiers, inSea, islandProps, islandSpot, lagoonStones, type IslandProp, type Spot } from './islandLayout.js';
import { ISLAND_JETTY, PREVIEW_ISLAND, type PreviewIslandId } from './islandObjectives.js';
import { BUILDING_PIECE, groundImage, pieceImage, propImage, withIslandPictures, type IslandPictures } from './islandPictures.js';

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
const DUSK = 0x3b2752;
const EARTH = 0x8a5f3a;
/** How far the island's sand bank drops to the waterline, in art units. */
export const BANK = 12;
const FOAM = { steps: 260, flecks: 5 } as const;
/** Sea props nearer the back than this (x + y) lie behind the island, under its ground. */
export const SEA_BACK = 40;
/** The island jetty as a pier: boards out to the ferry berthed along its east side. */
export const ISLAND_PIER: PierSpec = { ...ISLAND_JETTY.pier, berth: 'east', water: BANK, picture: 'island' };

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
  fan(g, mix(color, DUSK, 0.2), [p(x0, y1, z), p(x1, y1, z), p(x1, y1, high), p(x0, y1, high)]);
  fan(g, mix(color, DUSK, 0.42), [p(x1, y1, z), p(x1, y0, z), p(x1, y0, high), p(x1, y1, high)]);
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
  mint: { sea: 0x1e6184, shallows: 0x4cbcc6, sand: 0xf1dcaa, grass: 0x86c98a, edge: 0x846277, accent: 0xffd27a },
  signing: { sea: 0x1f5d82, shallows: 0x4fb6c2, sand: 0xf4e1b4, grass: 0xbcc46f, edge: 0x8b635c, accent: 0xffe0a0 },
  council: { sea: 0x23557f, shallows: 0x4aa9c2, sand: 0xecd8b0, grass: 0x9dbd8e, edge: 0x67506f, accent: 0xffd27a },
  watchtower: { sea: 0x184766, shallows: 0x3d8fac, sand: 0xd6cfbf, grass: 0x86ad92, edge: 0x4d6075, accent: 0xff8b68 },
  reef: { sea: 0x157394, shallows: 0x55d2d0, sand: 0xf6e4b4, grass: 0x8fd08a, edge: 0x416579, accent: 0xffe36a },
};

/** How far out the grass reaches at angle `a` before it gives way to the beach sand, with its own gentle wobble. */
export const grassScale = (a: number): number => GRASS_LINE * coastScale(a) * (1 + 0.016 * Math.sin(5 * a + 1.3) + 0.01 * Math.sin(11 * a + 0.2));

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
  for (const [z, amount] of [[-BANK, 62], [-BANK * 0.75, 48], [-BANK * 0.5, 34], [-BANK * 0.25, 18]] as const) poly(g, outline(coastScale, z), mix(theme.sand, EARTH, amount / 100));
  poly(g, outline(coastScale), theme.sand);
  poly(g, outline((a) => coastScale(a) * 0.978), lighten(theme.sand, 5));
  sandDetails(g, theme);
  const grass = outline(grassScale);
  poly(g, outline((a) => grassScale(a) * 1.012), darken(theme.sand, 10), 0.5);
  poly(g, grass, theme.grass);
  grassTexture(g, theme);
  g.lineStyle(2.4 * S, lighten(theme.grass, 12), 0.55);
  g.strokePoints(grass.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
  drawPaths(g, theme);
}

// How far the wash's edge strays from an even curve, and how wide its lip of froth is (nothing in places), as shares of the coast.
const ragged = (a: number): number => 0.0016 * Math.sin(a * 61) + 0.0012 * Math.sin(a * 137 + 1.7) + 0.0008 * Math.sin(a * 263 + 0.4);
const lip = (a: number, surge: number): number => 0.0004 + 0.0034 * Math.max(0, 0.35 + 0.4 * Math.sin(a * 23 + surge * 2) + 0.35 * Math.sin(a * 71 - surge)) ** 1.5;

/** The wash along the camera-facing shore: a thin sheet of water with broken froth at its front, `surgeAt` (0-1) up the beach at an angle. */
export function drawShoreFoam(g: G, surgeAt: (a: number) => number = () => 0.5): void {
  const mid = Math.atan2(1 / DRAW_RADIUS.y, 1 / DRAW_RADIUS.x);
  let last: { foot: Point; front: Point; froth: Point; lip: Point; far: Point } | null = null;
  for (let i = 0; i <= FOAM.steps; i++) {
    const a = mid + (i / FOAM.steps - 0.5) * Math.PI;
    const surge = surgeAt(a);
    const taper = Phaser.Math.SmoothStep(Math.sin((i / FOAM.steps) * Math.PI), 0, 0.6);
    const out = 0.998 + (0.01 + 0.024 * surge + ragged(a)) * taper;
    const wide = lip(a, surge) * taper;
    const here = { foot: shorePoint(a, 0.998), front: shorePoint(a, out), froth: shorePoint(a, out - wide * 2.6), lip: shorePoint(a, out - wide), far: shorePoint(a, out + 0.03 * taper) };
    if (last !== null) {
      const strength = (0.45 + 0.55 * surge) * taper;
      fan(g, 0xe6f8f6, [last.foot, here.foot, here.front, last.front], 0.16 * taper);
      fan(g, 0xbfeaec, [last.front, here.front, here.far, last.far], 0.16 * taper);
      fan(g, 0xf4fbf9, [last.froth, here.froth, here.front, last.front], 0.3 * strength);
      fan(g, 0xffffff, [last.lip, here.lip, here.front, last.front], 0.8 * strength);
      for (let j = 0; j < FOAM.flecks; j++) {
        const n = i * FOAM.flecks + j;
        if (hash(n, 51) > 0.3 + 0.6 * strength) continue;
        const back = hash(n, 52) ** 1.8;
        const at = shorePoint(a + (hash(n, 53) * Math.PI) / FOAM.steps, out + (back * 0.05 - 0.004) * taper);
        const r = (0.5 + 1.2 * hash(n, 54) ** 2) * S;
        g.fillStyle(0xffffff, (0.25 + 0.5 * strength) * (1 - 0.75 * back));
        g.fillTriangle(at.x - r, at.y, at.x, at.y - r * 0.6, at.x + r, at.y);
        g.fillTriangle(at.x - r, at.y, at.x, at.y + r * 0.6, at.x + r, at.y);
      }
    }
    last = here;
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

/** The walks: a main avenue, its two wings and the north promenade, each a sandy track with worn edges; widths in art units. */
export const WALKS: readonly { readonly width: number; readonly points: readonly (readonly [number, number])[] }[] = [
  { width: 17, points: [[10.4, 20.6], [12.4, 14.5], [20, 11.4], [27.6, 14.5], [29.8, 20.6]] },
  { width: 17, points: [[20, 23.6], [15.4, 22.0], [10.4, 20.6]] },
  { width: 17, points: [[20, 23.6], [24.6, 22.0], [29.8, 20.6]] },
  { width: 25, points: [[20, 31.7], [20, 17.5]] },
];

function drawPaths(g: G, theme: IslandTheme): void {
  const track = mix(theme.sand, EARTH, 0.1);
  const layers = [
    { grow: 5, color: mix(theme.grass, EARTH, 0.3), alpha: 0.55 },
    { grow: 2, color: mix(theme.sand, EARTH, 0.36), alpha: 1 },
    { grow: 0, color: track, alpha: 1 },
  ];
  for (const layer of layers) {
    for (const walk of WALKS) {
      const width = (walk.width + layer.grow * 2) * S;
      for (const [i, [x, y]] of walk.points.entries()) {
        const at = p(x, y);
        g.fillStyle(layer.color, layer.alpha);
        if (layer.alpha === 1) g.fillEllipse(at.x, at.y, width, width * 0.9);
        const next = walk.points[i + 1];
        if (next === undefined) continue;
        const to = p(next[0], next[1]);
        g.lineStyle(width, layer.color, layer.alpha);
        g.lineBetween(at.x, at.y, to.x, to.y);
      }
    }
  }
  let k = 0;
  for (const walk of WALKS) {
    for (const [i, [x, y]] of walk.points.entries()) {
      const next = walk.points[i + 1];
      if (next === undefined) continue;
      const length = Math.hypot(next[0] - x, next[1] - y);
      for (let d = 0.3; d < length; d += 0.42) {
        k += 1;
        const at = p(x + ((next[0] - x) * d) / length, y + ((next[1] - y) * d) / length);
        const dx = (hash(k, 41) - 0.5) * walk.width * 0.62 * S;
        const dy = (hash(k, 42) - 0.5) * walk.width * 0.3 * S;
        const w = (8 + hash(k, 43) * 5) * S;
        g.fillStyle(mix(track, EARTH, 0.28), 0.6);
        g.fillEllipse(at.x + dx, at.y + dy + 1.1 * S, w, w * 0.5);
        g.fillStyle(mix(theme.sand, 0xffffff, 0.22 + hash(k, 44) * 0.2), 0.95);
        g.fillEllipse(at.x + dx, at.y + dy, w, w * 0.48);
      }
    }
  }
}

// A round paved court: stone rings with radial joints, lying flat on the ground.
function court(g: G, x: number, y: number, radius: number, stone: number): void {
  const c = p(x, y);
  const rx = radius * (TILE_W / 2) * Math.SQRT2;
  const ry = rx / 2;
  g.fillStyle(mix(stone, DUSK, 0.34), 1);
  g.fillEllipse(c.x, c.y + 4 * S, rx * 2 + 8 * S, ry * 2 + 6 * S, 96);
  const bands = Math.max(3, Math.round(radius * 1.2));
  for (let i = 0; i < bands; i++) {
    const k = 1 - i / bands;
    g.fillStyle(i % 2 === 0 ? stone : mix(stone, DUSK, 0.09), 1);
    g.fillEllipse(c.x, c.y, rx * 2 * k, ry * 2 * k, 96);
    g.lineStyle(1.1 * S, mix(stone, DUSK, 0.3), 0.5);
    g.strokeEllipse(c.x, c.y, rx * 2 * k, ry * 2 * k, 96);
    const joints = Math.round(26 * k * Math.min(2, radius / 3)) + 6;
    const inner = k - 1 / bands;
    for (let j = 0; j < joints; j++) {
      const a = ((j + (i % 2) / 2) / joints) * Math.PI * 2;
      g.lineBetween(c.x + Math.cos(a) * rx * k, c.y + Math.sin(a) * ry * k, c.x + Math.cos(a) * rx * inner, c.y + Math.sin(a) * ry * inner);
    }
  }
}
function surface(g: G, x: number, y: number, width: number, height: number, color: number, alpha = 1): void {
  const at = p(x, y);
  g.fillStyle(color, alpha);
  g.fillEllipse(at.x, at.y, width, height, 112);
}

// A panelled double door in a stone surround, with the island's seal above the handles.
function door(g: G, x: number, y: number, height: number, accent: number): void {
  const face = (x0: number, x1: number, z0: number, z1: number, color: number): void => { fan(g, color, [p(x0, y, z0), p(x1, y, z0), p(x1, y, z1), p(x0, y, z1)]); };
  face(x - 0.82, x + 0.82, 0, height + 8, 0xfff0d2);
  face(x - 0.62, x + 0.62, 0, height, 0x4a2f3f);
  for (const side of [-1, 1]) {
    for (const z of [0.1, 0.55]) face(x + side * 0.31 - 0.2, x + side * 0.31 + 0.2, height * z, height * (z + 0.35), 0x6b4557);
  }
  line(g, p(x, y, 0), p(x, y, height), 0x2e1c2b, 1.4);
  const at = p(x, y, height * 0.52);
  g.fillStyle(accent, 1);
  g.fillEllipse(at.x, at.y, 13 * S, 15 * S);
  g.lineStyle(1.6 * S, 0xfff3cf, 0.9);
  g.strokeEllipse(at.x, at.y, 8 * S, 9.5 * S);
}

// A row of arched windows, lit from inside, along a wall: the wall runs from `a` to `b` in world tiles.
function windows(g: G, a: readonly [number, number], b: readonly [number, number], count: number, z: number, height: number, skip: (i: number) => boolean = () => false): void {
  const at = (u: number, h: number): Point => p(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, h);
  const half = 0.24 / count;
  for (let i = 0; i < count; i++) {
    if (skip(i)) continue;
    const u = (i + 0.5) / count;
    const shape = (w: number, z0: number, z1: number): Point[] => [at(u - w, z0), at(u + w, z0), at(u + w, z1 - 6), at(u + w * 0.6, z1 - 1.5), at(u, z1), at(u - w * 0.6, z1 - 1.5), at(u - w, z1 - 6)];
    fan(g, 0xfff2d8, shape(half * 1.35, z - 3, z + height + 3));
    fan(g, 0x3d4a6b, shape(half, z, z + height));
    fan(g, 0xffd98a, [at(u - half, z), at(u + half, z), at(u + half, z + height * 0.42), at(u - half, z + height * 0.3)], 0.85);
    line(g, at(u, z), at(u, z + height), 0xfff2d8, 1.1);
    line(g, at(u - half, z + height * 0.5), at(u + half, z + height * 0.5), 0xfff2d8, 1.1);
    line(g, at(u - half * 1.6, z - 4), at(u + half * 1.6, z - 4), 0xd9bd96, 2);
  }
}

// A hipped roof over a footprint, its four slopes lined with courses of tiles.
function hipRoof(g: G, x0: number, y0: number, x1: number, y1: number, z: number, rise: number, color: number): void {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const ridge = Math.max(0, (x1 - x0 - (y1 - y0)) / 2);
  const r0 = p(cx - ridge, cy, z + rise);
  const r1 = p(cx + ridge, cy, z + rise);
  const nw = p(x0, y0, z);
  const ne = p(x1, y0, z);
  const se = p(x1, y1, z);
  const sw = p(x0, y1, z);
  const slope = (corners: readonly [Point, Point, Point, Point], shade: number): void => {
    fan(g, shade, corners);
    const [a, b, c, d] = corners;
    for (let i = 1; i < 8; i++) {
      const k = i / 8;
      line(g, { x: a.x + (d.x - a.x) * k, y: a.y + (d.y - a.y) * k }, { x: b.x + (c.x - b.x) * k, y: b.y + (c.y - b.y) * k }, mix(shade, DUSK, 0.3), 1, 0.55);
    }
  };
  slope([nw, ne, r1, r0], mix(color, 0xffffff, 0.18));
  slope([nw, sw, r0, r0], mix(color, 0xffffff, 0.1));
  slope([ne, se, r1, r1], mix(color, DUSK, 0.36));
  slope([sw, se, r1, r0], color);
  for (const [a, b] of [[sw, r0], [se, r1], [r0, r1]] as const) line(g, a, b, mix(color, 0xffffff, 0.35), 2.2);
  for (const [a, b] of [[sw, se], [se, ne]] as const) line(g, a, b, mix(color, DUSK, 0.45), 3);
}

// A stone building's shell: a plinth, plastered walls with corner stones, and a cornice under the eaves.
function hall(g: G, x0: number, y0: number, x1: number, y1: number, height: number, wall: number): void {
  for (const [reach, alpha] of [[1.5, 0.07], [1.1, 0.1]] as const) fan(g, 0x2a1a33, [p(x0 + 0.3, y1 + 0.6), p(x1 + reach, y1 + 0.6), p(x1 + reach, y0 + 0.9), p(x1, y0)], alpha);
  prism(g, x0 - 0.22, y0 - 0.22, x1 + 0.22, y1 + 0.22, 0, 9, 0xc9b6a6, 0xe3d4c4);
  prism(g, x0, y0, x1, y1, 9, height - 9, wall);
  for (let z = 12, i = 0; z < height - 12; z += 11, i++) {
    const w = i % 2 === 0 ? 0.42 : 0.28;
    for (const c of [x0, x1 - w]) fan(g, mix(wall, 0xffffff, 0.35), [p(c, y1 + 0.01, z), p(c + w, y1 + 0.01, z), p(c + w, y1 + 0.01, z + 9), p(c, y1 + 0.01, z + 9)], 0.85);
    fan(g, mix(wall, DUSK, 0.24), [p(x1 + 0.01, y1, z), p(x1 + 0.01, y1 - w, z), p(x1 + 0.01, y1 - w, z + 9), p(x1 + 0.01, y1, z + 9)], 0.85);
  }
  prism(g, x0 - 0.16, y0 - 0.16, x1 + 0.16, y1 + 0.16, height - 7, 7, 0xfff0d6);
}

// A carved council chair facing the middle of the circle, its tall back on the outer side.
function chair(g: G, x: number, y: number, outX: number, outY: number, cushion: number): void {
  const at = p(x, y);
  g.fillStyle(0x2a1a33, 0.2);
  g.fillEllipse(at.x + 4 * S, at.y, 58 * S, 24 * S);
  const along = Math.abs(outX) > Math.abs(outY);
  const side = Math.sign(along ? outX : outY);
  const back = (): void => {
    if (along) prism(g, x + side * 0.42 - 0.09, y - 0.44, x + side * 0.42 + 0.09, y + 0.44, 0, 46, 0x8a5f48, 0xb98863);
    else prism(g, x - 0.44, y + side * 0.42 - 0.09, x + 0.44, y + side * 0.42 + 0.09, 0, 46, 0x8a5f48, 0xb98863);
  };
  if (side < 0) back();
  prism(g, x - 0.42, y - 0.42, x + 0.42, y + 0.42, 0, 15, 0x9c6d50, 0xb98863);
  prism(g, x - 0.34, y - 0.34, x + 0.34, y + 0.34, 15, 4, cushion);
  if (side > 0) back();
}

// A cable sagging between two points.
function cable(g: G, a: Point, b: Point, sag: number, color: number): void {
  g.lineStyle(1.8 * S, color, 1);
  g.beginPath();
  for (let i = 0; i <= 18; i++) {
    const k = i / 18;
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * sag * S;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.strokePath();
}

function beacon(g: G, x: number, y: number, height: number, color: number): void {
  prism(g, x - 0.11, y - 0.11, x + 0.11, y + 0.11, 0, height, 0x584161, 0x8e72a2);
  const at = p(x, y, height + 6);
  g.fillStyle(color, 0.18);
  g.fillCircle(at.x, at.y, 27 * S);
  g.fillStyle(color, 1);
  g.fillCircle(at.x, at.y, 8 * S);
}

// One footed pier of a stone gate.
function gatePier(g: G, at: Spot, height: number, color: number): void {
  prism(g, at.x - 0.26, at.y - 0.26, at.x + 0.26, at.y + 0.26, 0, 8, mix(color, DUSK, 0.12), color);
  prism(g, at.x - GATE_PIER, at.y - 0.18, at.x + GATE_PIER, at.y + 0.18, 8, height - 20, color);
}

// A gate's lintel with its keystone and coloured top, and the Lightning bolt where it has one.
function gateBeam(g: G, gate: IslandProp, height: number, color: number, accent: number): void {
  const { x, y } = gate;
  const half = (gate.width ?? 3) / 2;
  prism(g, x - half - 0.1, y - 0.24, x + half + 0.1, y + 0.24, height - 12, 12, color);
  prism(g, x - half - 0.18, y - 0.3, x + half + 0.18, y + 0.3, height, 5, accent);
  fan(g, accent, [p(x - 0.16, y + 0.25, height - 14), p(x + 0.16, y + 0.25, height - 14), p(x + 0.24, y + 0.25, height), p(x - 0.24, y + 0.25, height)]);
  if (gate.bolt === true) bolt(g, x, y, height + 5, accent);
}

// A Lightning bolt standing upright on a gate's beam, its side in shade so it reads as a solid sign.
const BOLT = [[0.12, 1], [-0.5, 0.42], [-0.06, 0.42], [-0.24, 0], [0.52, 0.6], [0.08, 0.6], [0.42, 1]] as const;

function bolt(g: G, x: number, y: number, z: number, color: number): void {
  const shape = (grow: number, shift: number): Point[] => BOLT.map(([u, v]) => p(x + (u + shift) * grow, y - shift, z + 8 + (v - 0.5) * 78 * grow + 39));
  prism(g, x - 0.34, y - 0.2, x + 0.34, y + 0.2, z, 9, mix(color, DUSK, 0.3));
  poly(g, shape(1.14, 0), mix(color, DUSK, 0.62));
  poly(g, shape(1, 0), color);
  line(g, p(x + 0.12, y, z + 86), p(x - 0.42, y, z + 43), mix(color, 0xffffff, 0.6), 2);
}

// The signing hall's long table: the shared threshold papers on a red cloth.
function table(g: G): void {
  prism(g, 17.2, 18.6, 22.8, 20.0, 0, 5, 0xc9a77c, 0xdcbf95);
  prism(g, 17.5, 18.8, 22.5, 19.8, 5, 17, 0x8f5f4c, 0xb9805f);
  fan(g, 0xb8404a, [p(18.2, 18.8, 23), p(21.8, 18.8, 23), p(21.8, 19.8, 23), p(18.2, 19.8, 23)]);
  fan(g, 0x963440, [p(18.2, 19.81, 23), p(21.8, 19.81, 23), p(21.8, 19.81, 11), p(18.2, 19.81, 11)]);
  for (const x of [18.8, 20, 21.2]) fan(g, 0xfff6dc, [p(x - 0.3, 19.05, 24), p(x + 0.3, 19.05, 24), p(x + 0.3, 19.6, 24), p(x - 0.3, 19.6, 24)]);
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

// A tall swallow-tailed banner on a pole with a gold finial.
function banner(g: G, x: number, y: number, color: number): void {
  const foot = p(x, y);
  const top = p(x, y, 105);
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(foot.x + 5 * S, foot.y, 24 * S, 7 * S);
  line(g, foot, top, 0x6a4c5c, 3);
  g.fillStyle(0xffd27a, 1);
  g.fillCircle(top.x, top.y - 2 * S, 3.6 * S);
  const a = { x: top.x + 1.5 * S, y: top.y + 5 * S };
  const w = 25 * S;
  const h = 50 * S;
  fan(g, color, [a, { x: a.x + w / 2, y: a.y + 3 * S }, { x: a.x + w / 2, y: a.y + h - 9 * S }, { x: a.x, y: a.y + h }]);
  fan(g, mix(color, DUSK, 0.2), [{ x: a.x + w / 2, y: a.y + 3 * S }, { x: a.x + w, y: a.y }, { x: a.x + w, y: a.y + h }, { x: a.x + w / 2, y: a.y + h - 9 * S }]);
  g.lineStyle(2 * S, 0xfff3d6, 0.95);
  g.strokeEllipse(a.x + w / 2, a.y + 19 * S, 13 * S, 15 * S);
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
  const at = p(x, y);
  const q = (dx: number, dy: number): Point => ({ x: at.x + dx * size, y: at.y + dy * size });
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(at.x + size * 0.2, at.y, size * 2.4, size * 0.6);
  fan(g, color, [q(-1, 0), q(-0.8, -0.45), q(-0.35, -0.82), q(0.3, -0.95), q(0.1, 0.16)]);
  fan(g, mix(color, DUSK, 0.36), [q(0.1, 0.16), q(0.3, -0.95), q(0.8, -0.55), q(1, 0)]);
  fan(g, mix(color, 0xffffff, 0.3), [q(-0.8, -0.45), q(-0.35, -0.82), q(0.3, -0.95), q(-0.1, -0.5)]);
  fan(g, 0x7fa35f, [q(-1, 0), q(-0.7, -0.14), q(-0.3, 0), q(0.1, 0.16)], 0.8);
}

// A branching coral fan, tips lighter than its stem.
function coral(g: G, x: number, y: number, color: number): void {
  const at = p(x, y);
  g.fillStyle(0x2a1a33, 0.16);
  g.fillEllipse(at.x + 4 * S, at.y, 44 * S, 13 * S);
  const grow = (from: Point, angle: number, length: number, depth: number): void => {
    const to = { x: from.x + Math.sin(angle) * length * S, y: from.y - Math.cos(angle) * length * S };
    const shade = mix(mix(color, DUSK, 0.3), mix(color, 0xffffff, 0.4), 1 - depth / 4);
    line(g, from, to, shade, depth * 1.7);
    g.fillStyle(shade, 1);
    g.fillCircle(to.x, to.y, depth * 0.95 * S);
    if (depth === 1) return;
    for (const turn of [-0.52, 0.08, 0.56]) grow(to, angle + turn, length * 0.72, depth - 1);
  };
  for (const lean of [-0.55, 0, 0.5]) grow(at, lean, 15, 4);
}

// A layered pine, lit from the left.
function tree(g: G, x: number, y: number, scale: number, color: number): void {
  const at = p(x, y);
  const u = scale * 1.25;
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(at.x + 12 * u, at.y + 2 * u, 70 * u, 20 * u);
  g.fillStyle(0x7a5040, 1);
  g.fillRect(at.x - 5 * u, at.y - 18 * u, 5 * u, 19 * u);
  g.fillStyle(0x58382f, 1);
  g.fillRect(at.x, at.y - 18 * u, 5 * u, 19 * u);
  for (let i = 0; i < 4; i++) {
    const base = at.y - (14 + i * 23) * u;
    const half = (38 - i * 8) * u;
    const top = base - (42 - i * 2) * u;
    const lit = mix(color, 0xdff0b0, 0.1 + i * 0.07);
    g.fillStyle(lit, 1);
    g.fillTriangle(at.x, top, at.x - half, base, at.x, base + 7 * u);
    g.fillStyle(mix(color, DUSK, 0.32 - i * 0.04), 1);
    g.fillTriangle(at.x, top, at.x + half, base, at.x, base + 7 * u);
  }
}

// A round broadleaf tree: overlapping leaf clumps from shade to sun, dotted with blossom or fruit.
function leafy(g: G, x: number, y: number, scale: number, color: number, bloom: number): void {
  const at = p(x, y);
  const u = scale * 1.2;
  const seed = Math.round(x * 10 + y);
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(at.x + 14 * u, at.y + 2 * u, 92 * u, 26 * u);
  g.fillStyle(0x7a5040, 1);
  g.fillTriangle(at.x - 9 * u, at.y + 2 * u, at.x + 9 * u, at.y + 2 * u, at.x, at.y - 30 * u);
  g.fillRect(at.x - 4.5 * u, at.y - 52 * u, 9 * u, 52 * u);
  g.fillStyle(0x58382f, 1);
  g.fillRect(at.x + 1 * u, at.y - 52 * u, 3.5 * u, 53 * u);
  const clumps = [[-25, -56, 23], [25, -54, 23], [0, -50, 25], [-18, -80, 23], [19, -79, 22], [0, -94, 22], [-5, -70, 25]] as const;
  for (const [dx, dy, r] of clumps) {
    g.fillStyle(mix(color, DUSK, 0.34), 1);
    g.fillCircle(at.x + (dx + 3) * u, at.y + (dy + 5) * u, r * u);
  }
  for (const [dx, dy, r] of clumps) {
    g.fillStyle(color, 1);
    g.fillCircle(at.x + dx * u, at.y + dy * u, r * 0.94 * u);
  }
  for (const [dx, dy, r] of clumps) {
    g.fillStyle(mix(color, 0xe8f3a4, 0.32), 0.9);
    g.fillEllipse(at.x + (dx - 5) * u, at.y + (dy - 6) * u, r * 1.15 * u, r * 0.85 * u);
  }
  for (let i = 0; i < 13; i++) {
    g.fillStyle(bloom, 1);
    g.fillCircle(at.x + (hash(i, seed) - 0.5) * 78 * u, at.y - (44 + hash(i, seed + 1) * 60) * u, 3.1 * u);
  }
}

function lamp(g: G, x: number, y: number, color: number): void {
  const at = p(x, y);
  g.fillStyle(0x2a1a33, 0.18);
  g.fillEllipse(at.x + 5 * S, at.y, 20 * S, 6 * S);
  g.fillStyle(0x3d3144, 1);
  g.fillRect(at.x - 1.6 * S, at.y - 42 * S, 3.2 * S, 42 * S);
  g.fillRect(at.x - 4 * S, at.y - 4 * S, 8 * S, 4 * S);
  for (const [r, a] of [[26, 0.07], [18, 0.1], [12, 0.14]] as const) {
    g.fillStyle(color, a);
    g.fillCircle(at.x, at.y - 49 * S, r * S);
  }
  g.fillStyle(mix(color, 0xffffff, 0.45), 1);
  g.fillRect(at.x - 4 * S, at.y - 54 * S, 8 * S, 11 * S);
  g.lineStyle(1.2 * S, 0x3d3144, 1);
  g.strokeRect(at.x - 4 * S, at.y - 54 * S, 8 * S, 11 * S);
  g.fillStyle(0x3d3144, 1);
  g.fillTriangle(at.x - 7 * S, at.y - 54 * S, at.x + 7 * S, at.y - 54 * S, at.x, at.y - 61 * S);
}

// The federation's seal inlaid in a paved court: `ink` lines on a `field` that stands out from the stone around it.
function seal(g: G, x: number, y: number, radius: number, field: number, ink: number): void {
  const at = p(x, y);
  const ring = (k: number, width: number, c: number): void => {
    g.lineStyle(width * S, c, 1);
    g.strokeEllipse(at.x, at.y, radius * 2 * k, radius * k, 72);
  };
  g.fillStyle(mix(field, DUSK, 0.5), 1);
  g.fillEllipse(at.x, at.y, radius * 2 + 7 * S, radius + 4 * S, 72);
  g.fillStyle(field, 1);
  g.fillEllipse(at.x, at.y, radius * 2, radius, 72);
  ring(0.93, 3, ink);
  ring(0.62, 2, ink);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const c = Math.cos(a) * radius;
    const r = (Math.sin(a) * radius) / 2;
    line(g, { x: at.x + c * 0.68, y: at.y + r * 0.68 }, { x: at.x + c * 0.86, y: at.y + r * 0.86 }, ink, 2);
  }
  g.fillStyle(ink, 1);
  g.fillEllipse(at.x, at.y, radius * 0.66, radius * 0.33, 40);
  g.fillStyle(field, 1);
  g.fillEllipse(at.x, at.y, radius * 0.4, radius * 0.2, 40);
}

/** Each island's paved court: its middle and radius in tiles, and its stone; the reef has a lagoon instead. */
export const ISLAND_COURTS: Readonly<Record<PreviewIslandId, readonly [x: number, y: number, radius: number, stone: number] | null>> = {
  mint: [20, 20.8, 2.5, 0xe9dcc4],
  signing: [20, 19.4, 4.2, 0xeadfc0],
  council: [20, 18, 7.2, 0xd9cfe0],
  watchtower: [20, 16, 4.2, 0xc9cfd0],
  reef: null,
};

/** The paved court around the island's landmark, flat on the ground. */
export function drawIslandCourt(g: G, island: PreviewIslandId): void {
  const paved = ISLAND_COURTS[island];
  if (paved !== null) court(g, ...paved);
}

/** The island's main building, drawn apart so a guardian can pass behind it. */
export function drawIslandBuilding(g: G, island: PreviewIslandId): void {
  const { accent } = ISLAND_THEMES[island];
  if (island === 'mint') {
    hall(g, 16.2, 12.2, 23.8, 16.8, 96, 0xf2d5ae);
    windows(g, [16.9, 16.81], [23.1, 16.81], 7, 44, 30, (i) => i === 3);
    windows(g, [23.81, 16.2], [23.81, 12.8], 4, 44, 30);
    hipRoof(g, 15.7, 11.7, 24.3, 17.3, 96, 70, 0x8d6bc8);
    for (const x of [15.6, 24.4]) {
      hall(g, x - 0.7, 15.6, x + 0.7, 17, 122, 0xf0cfa2);
      windows(g, [x - 0.6, 17.01], [x + 0.6, 17.01], 1, 78, 26);
      hipRoof(g, x - 0.95, 15.35, x + 0.95, 17.25, 122, 44, 0x5fb89a);
      const tip = p(x, 16.3, 172);
      g.fillStyle(accent, 1);
      g.fillCircle(tip.x, tip.y, 6 * S);
    }
    door(g, 20, 16.83, 62, accent);
  } else if (island === 'signing') {
    hall(g, 13.5, 12.6, 26.5, 17.2, 74, 0xeccb92);
    windows(g, [14.1, 17.21], [25.9, 17.21], 11, 32, 26, (i) => i === 5);
    windows(g, [26.51, 16.7], [26.51, 13.1], 4, 32, 26);
    hipRoof(g, 13.0, 12.1, 27.0, 17.7, 74, 66, 0xa8566a);
    door(g, 20, 17.23, 52, accent);
  } else if (island === 'watchtower') {
    hall(g, 18.2, 13.6, 21.8, 17.2, 190, 0xd9ccb8);
    for (let z = 22; z < 178; z += 13) {
      line(g, p(18.2, 17.21, z), p(21.8, 17.21, z), 0x8f7f78, 0.9, 0.4);
      line(g, p(21.81, 17.2, z), p(21.81, 13.6, z), 0x5f4f5c, 0.9, 0.4);
    }
    for (const z of [78, 128]) {
      windows(g, [18.5, 17.22], [21.5, 17.22], 2, z, 28);
      windows(g, [21.82, 16.9], [21.82, 13.9], 2, z, 28);
    }
    door(g, 20, 17.23, 50, accent);
    prism(g, 17.5, 12.9, 22.5, 17.9, 190, 9, 0x7c6a66, 0xb7a493);
    prism(g, 18.5, 13.9, 21.5, 16.9, 199, 34, 0x5f86a3);
    windows(g, [18.6, 16.91], [21.4, 16.91], 3, 204, 22);
    windows(g, [21.51, 16.8], [21.51, 14.0], 3, 204, 22);
    for (let i = 0; i <= 8; i++) {
      const k = 17.5 + (i * 5) / 8;
      line(g, p(k, 17.9, 199), p(k, 17.9, 213), 0x4b3d48, 1.6);
      line(g, p(22.5, k - 4.6, 199), p(22.5, k - 4.6, 213), 0x3b2f3c, 1.6);
    }
    line(g, p(17.5, 17.9, 213), p(22.5, 17.9, 213), 0x4b3d48, 2.4);
    line(g, p(22.5, 17.9, 213), p(22.5, 12.9, 213), 0x3b2f3c, 2.4);
    hipRoof(g, 18.1, 13.5, 21.9, 17.3, 233, 52, 0xe0734f);
    line(g, p(20, 15.4, 285), p(20, 15.4, 330), 0x4b3d48, 2.2);
    const top = p(20, 15.4, 330);
    fan(g, accent, [top, { x: top.x + 34 * S, y: top.y + 8 * S }, { x: top.x, y: top.y + 18 * S }]);
    drawIslandCables(g, island);
  }
}

/** The cables from the watchtower's gallery down to its two relays; other islands have none. */
export function drawIslandCables(g: G, island: PreviewIslandId): void {
  if (island !== 'watchtower') return;
  cable(g, p(10.2, 21.4, 72), p(18.0, 17.0, 194), 40, 0x4b3d48);
  cable(g, p(29.8, 21.4, 72), p(22.4, 15.0, 194), 40, 0x4b3d48);
}

/** What lies flat at the heart of the island: its inlaid seal, or the reef's lagoon and stepping stones. */
export function drawIslandLandmark(g: G, island: PreviewIslandId): void {
  const theme = ISLAND_THEMES[island];
  switch (island) {
    case 'mint': seal(g, 20, 20.8, 104, 0x1f6b5a, 0xfff3d6); break;
    case 'council': seal(g, COUNCIL_CIRCLE.x, COUNCIL_CIRCLE.y, 136, 0x4d3a6e, 0xe9dcff); break;
    case 'signing':
    case 'watchtower': break;
    case 'reef': {
      // A broad shallow reef lagoon in a ring of sand, with coral routes and a Lightning gateway arch.
      surface(g, 20, 18.2, 1330, 520, mix(theme.sand, EARTH, 0.18));
      surface(g, 20, 18.2, 1300, 500, theme.sand);
      for (const [w, h, color] of [[1220, 446, 0x8fe3d8], [1150, 412, 0x66d3d2], [1010, 350, 0x45bccb], [780, 260, 0x2fa3c0], [500, 160, 0x2590b4]] as const) surface(g, 20, 18.2, w, h, color);
      const heart = p(20, 18.2);
      for (let i = 0; i < 46; i++) {
        const a = hash(i, 61) * Math.PI * 2;
        const r = Math.sqrt(hash(i, 62)) * 0.9;
        const at = { x: heart.x + Math.cos(a) * 560 * r, y: heart.y + Math.sin(a) * 200 * r };
        const w = (10 + hash(i, 63) * 16) * S;
        g.lineStyle(1.3 * S, 0xf2fffc, 0.34);
        g.beginPath();
        g.moveTo(at.x - w / 2, at.y);
        g.lineTo(at.x - w / 6, at.y - 2 * S);
        g.lineTo(at.x + w / 6, at.y);
        g.lineTo(at.x + w / 2, at.y - 2 * S);
        g.strokePath();
      }
      for (const [i, stone] of lagoonStones().entries()) {
        const at = p(stone.x + (hash(i, 64) - 0.5) * 0.24, stone.y);
        g.fillStyle(0x1f7c99, 0.5);
        g.fillEllipse(at.x, at.y + 4 * S, 44 * S, 20 * S);
        g.fillStyle(0xcdb894, 1);
        g.fillEllipse(at.x, at.y, 40 * S, 18 * S);
        g.fillStyle(0xf1dfba, 1);
        g.fillEllipse(at.x - 1 * S, at.y - 2 * S, 36 * S, 14 * S);
      }
      break;
    }
  }
}

/** Height of a lighthouse's lamp above its foot, in art units. */
export const LIGHTHOUSE_LAMP = 128;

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
    case 'tree': leafy(g, x, y, size, color, prop.accent ?? 0xffffff); break;
    case 'pine': tree(g, x, y, size, color); break;
    case 'lamp': lamp(g, x, y, color); break;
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
    case 'coins': for (let k = 0; k < 5; k++) coin(g, x - k * 0.11, y - k * 0.11, size, k % 2 === 0 ? color : 0xf0b95a); break;
    case 'table': table(g); break;
    case 'beacon': beacon(g, x, y, 62, color); break;
    case 'chair': chair(g, x, y, x - COUNCIL_CIRCLE.x, y - COUNCIL_CIRCLE.y, color); break;
    case 'banner': banner(g, x, y, color); break;
    case 'relay': relay(g, x, y, color); break;
    case 'coralFan': coral(g, x, y, color); break;
    case 'gate': for (const piece of propPieces(prop)) piece.draw(g); break;
  }
}

/** A part of a prop that sorts on its own against the guardian: where it stands and how to draw it. */
export interface PropPiece extends Spot {
  readonly draw: (g: G) => void;
}

/** A prop as the parts that sort on their own: a gate is two piers and a beam, so a guardian can pass between them. */
export function propPieces(prop: IslandProp): readonly PropPiece[] {
  if (prop.kind !== 'gate') return [{ x: prop.x, y: prop.y, draw: (g) => { drawIslandProp(g, prop); } }];
  const color = prop.color ?? 0xffd27a;
  const height = prop.height ?? 70;
  const [west, east] = gatePiers(prop);
  return [
    { ...west, draw: (g) => { gatePier(g, west, height, color); } },
    { ...east, draw: (g) => { gatePier(g, east, height, color); } },
    { x: east.x + 0.01, y: east.y, draw: (g) => { gateBeam(g, prop, height, color, prop.accent ?? 0xffd27a); } },
  ];
}

/** Whether a sea prop lies behind the island, so it is drawn under its ground. */
export function seaBehind(prop: IslandProp): boolean {
  return inSea(prop) && prop.x + prop.y < SEA_BACK;
}

// One layer of an island seen from the ferry: what the game draws, and the picture that replaces it, if one does; or a
// piece of the jetty, which sees to its own picture.
type CoastLayer =
  | { readonly draw: (g: G) => void; readonly image?: (pictures: IslandPictures) => Phaser.GameObjects.Image | null }
  | { readonly make: () => Phaser.GameObjects.Container };

// Everything on an island from back to front, as the ferry passes it.
function coastLayers(scene: Phaser.Scene, island: PreviewIslandId): readonly CoastLayer[] {
  const theme = ISLAND_THEMES[island];
  const props = islandProps(island).map((prop, i) => ({ prop, i }));
  const piece = (prop: IslandProp, i: number, k: number) => (pictures: IslandPictures) => propImage(scene, pictures, prop.kind, i, k);
  const standing = props
    .filter(({ prop }) => !seaBehind(prop))
    .flatMap(({ prop, i }) => propPieces(prop).map((part, k) => ({ part, layer: { draw: part.draw, image: piece(prop, i, k) } })))
    .sort((a, b) => a.part.x + a.part.y - (b.part.x + b.part.y));
  const sign = p(ISLAND_JETTY.sign.x, ISLAND_JETTY.sign.y);
  const flat = (): null => null;
  return [
    { draw: (g) => { drawShallows(g, theme); } },
    ...props.filter(({ prop }) => seaBehind(prop)).map(({ prop, i }) => ({ draw: (g: G) => { drawIslandProp(g, prop); }, image: piece(prop, i, 0) })),
    { draw: (g) => { drawIslandGround(g, island); }, image: (pictures) => groundImage(scene, pictures) },
    { draw: (g) => { drawShoreFoam(g); } },
    { draw: (g) => { drawIslandCourt(g, island); }, image: flat },
    ...standing.filter(({ part }) => beyondBuilding(island, part)).map(({ layer }) => layer),
    { draw: (g) => { drawIslandBuilding(g, island); }, image: (pictures) => pieceImage(scene, pictures, BUILDING_PIECE) },
    { draw: (g) => { drawIslandCables(g, island); } },
    { draw: (g) => { drawIslandLandmark(g, island); }, image: flat },
    { make: () => pierDeck(scene, ISLAND_PIER) },
    ...standing.filter(({ part }) => !beyondBuilding(island, part)).map(({ layer }) => layer),
    { make: () => pierKit(scene, ISLAND_PIER) },
    { make: () => departureBoard(scene).setPosition(sign.x, sign.y) },
  ];
}

/** The whole island as the ferry sees it, as one model whose origin is where the ferry ties up at its jetty. */
export function buildIslandCoast(scene: Phaser.Scene, island: PreviewIslandId): Phaser.GameObjects.Container {
  const origin = worldToScreen(ISLAND_JETTY.ship.x, ISLAND_JETTY.ship.y);
  const root = scene.add.container(0, 0);
  const model = new Phaser.GameObjects.Container(scene, -origin.x, -origin.y);
  const layers = coastLayers(scene, island);
  const sign = p(ISLAND_JETTY.sign.x, ISLAND_JETTY.sign.y);
  const fill = (pictures: IslandPictures | null): void => {
    model.removeAll(true);
    let g: G | null = null;
    for (const layer of layers) {
      if ('make' in layer) {
        model.add(layer.make());
        g = null;
        continue;
      }
      const { draw, image } = layer;
      if (pictures !== null && image !== undefined) {
        const picture = image(pictures);
        if (picture === null) continue;
        model.add(picture);
        g = null;
        continue;
      }
      if (g === null) {
        g = new Phaser.GameObjects.Graphics(scene);
        model.add(g);
      }
      draw(g);
    }
  };
  fill(null);
  withIslandPictures(scene, island, () => root.active, fill);
  root.add(model);
  root.add(boardLabel(scene, sign.x - origin.x, sign.y - origin.y));
  return root;
}
