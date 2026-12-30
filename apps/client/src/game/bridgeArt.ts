import type Phaser from 'phaser';
import { tileAt, type CitadelMap } from '@byzantine-council/shared';
import { P, fan, prism } from '../beach/beachArt.js';
import { bridgeKindAt, type BridgeKind } from './bridgeKind.js';
import { hex, jitter, type Ctx } from './groundPaint.js';
import { ART_SCALE, TILE_H } from './iso.js';
import { lit, shade } from './palette.js';
import { outOf } from './solid.js';

type G = Phaser.GameObjects.Graphics;

export type BridgeSide = 'n' | 's' | 'w' | 'e';

const WATER_LIKE = new Set(['~', '#']);
const ROAD_TILES = new Set([':']);

const isWater = (t: string): boolean => WATER_LIKE.has(t);

/** Sides of a `=` tile that open onto water along the span (never blocking a walking entry or pier tip). */
export function bridgeWaterSides(
  map: CitadelMap,
  c: number,
  r: number,
  exclude?: (c: number, r: number, side: BridgeSide) => boolean,
): BridgeSide[] {
  const at = (cc: number, rr: number): string => tileAt(map, cc, rr);
  if (at(c, r) !== '=') return [];
  const sides: BridgeSide[] = [];
  const check = (side: BridgeSide, dc: number, dr: number, perpX: number, perpY: number): void => {
    if (!isWater(at(c + dc, r + dr))) return;
    if (exclude?.(c, r, side)) return;
    // Only edge the sides of a bridge/pier (where planks sit side-by-side or run lengthwise), leaving pier tips open.
    const continuesAcross = at(c - dc, r - dr) === '=' || at(c + perpX, r + perpY) === '=' || at(c - perpX, r - perpY) === '=';
    const walksAlong = at(c + perpX, r + perpY) === '=' || at(c - perpX, r - perpY) === '=';
    if (continuesAcross && walksAlong) sides.push(side);
  };
  check('n', 0, -1, 1, 0);
  check('s', 0, 1, 1, 0);
  check('w', -1, 0, 0, 1);
  check('e', 1, 0, 0, 1);
  return sides;
}

/** Soft cast shadow and submerged piling ripples painted onto the water beside a bridge span. */
export function paintBridgeWaterShadow(
  ctx: Ctx,
  map: CitadelMap,
  c: number,
  r: number,
  isDeck = (cc: number, rr: number): boolean => tileAt(map, cc, rr) === '=',
): void {
  if (!isDeck(c, r)) return;
  const at = (cc: number, rr: number): string => tileAt(map, cc, rr);
  const road = bridgeKindAt(map, c, r) === 'road';
  const spread = road ? 0.72 : 0.56;
  const alpha = road ? 0.44 : 0.36;
  // Sun is from the west (-x, +y), so bridges cast shadow east/southeast onto water tiles.
  if (isWater(at(c + 1, r)) && !isDeck(c + 1, r)) {
    const g = ctx.createLinearGradient(c + 1, r, c + 1 + spread, r);
    g.addColorStop(0, `rgba(8,24,46,${String(alpha)})`);
    g.addColorStop(1, 'rgba(8,24,46,0)');
    ctx.fillStyle = g;
    ctx.fillRect(c + 1, r - 0.02, spread, 1.08);
  }
  if (isWater(at(c, r + 1)) && !isDeck(c, r + 1)) {
    const g = ctx.createLinearGradient(c, r + 1, c, r + 1 + spread * 0.9);
    g.addColorStop(0, `rgba(8,24,46,${String(alpha + 0.04)})`);
    g.addColorStop(1, 'rgba(8,24,46,0)');
    ctx.fillStyle = g;
    ctx.fillRect(c - 0.02, r + 1, 1.08, spread * 0.9);
  }
  if (isWater(at(c + 1, r + 1)) && !isDeck(c + 1, r + 1)) {
    ctx.fillStyle = `rgba(8,24,46,${String(alpha * 0.52)})`;
    ctx.fillRect(c + 1, r + 1, spread * 0.75, spread * 0.65);
  }
}

/**
 * Paints an illustrative bridge deck on a `=` tile:
 * - Timber footbridges: staggered weathered cedar planks running across the bridge axis, dark side stringers,
 *   brass/iron nails, and windblown sand drifting gently onto beach approaches.
 * - City road bridges: dressed-stone edge curbs, warm weathered asphalt/timber deck, and lane markings.
 */
export function paintBridgeDeck(
  ctx: Ctx,
  map: CitadelMap,
  c: number,
  r: number,
  rand: () => number,
  kind: BridgeKind,
  sandColor = 0xecd39e,
  isBeachLand = (t: string): boolean => t === '.' || t === ',',
): void {
  const at = (cc: number, rr: number): string => tileAt(map, cc, rr);
  const horizontal = (at(c - 1, r) === '=' || isBeachLand(at(c - 1, r)) || ROAD_TILES.has(at(c - 1, r)))
    && (at(c + 1, r) === '=' || isBeachLand(at(c + 1, r)) || ROAD_TILES.has(at(c + 1, r)))
    && (isWater(at(c, r - 1)) || isWater(at(c, r + 1)) || at(c, r - 1) === '=' || at(c, r + 1) === '=');

  if (kind === 'road') {
    // Dressed stone bridge deck with weathered granite apron, cobble shoulder gutters & asphalt carriage way.
    ctx.fillStyle = hex(jitter(0x55505d, rand, 0.02));
    ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(c + rand(), r + rand(), 0.02, 0.02);
    }
    // Stone bridge curbs + stone cobble gutter setts inside each kerb edge.
    const kerb = (x: number, y: number, w: number, h: number, horiz: boolean, innerOffset: number): void => {
      ctx.fillStyle = hex(0xb3a896);
      ctx.fillRect(
        horiz ? x : x + innerOffset * 0.08,
        horiz ? y + innerOffset * 0.08 : y,
        horiz ? w : w * 1.45,
        horiz ? h * 1.45 : h,
      );
      ctx.fillStyle = hex(0xcfc4b1);
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(66,56,48,0.48)';
      ctx.lineWidth = 0.016;
      ctx.strokeRect(x, y, w, h);
      for (let s = 0.25; s < 1; s += 0.25) {
        ctx.beginPath();
        if (horiz) {
          ctx.moveTo(x + s, y);
          ctx.lineTo(x + s, y + h);
        } else {
          ctx.moveTo(x, y + s);
          ctx.lineTo(x + w, y + s);
        }
        ctx.stroke();
      }
    };
    if (isWater(at(c, r - 1))) kerb(c, r, 1, 0.15, true, 1);
    if (isWater(at(c, r + 1))) kerb(c, r + 0.85, 1, 0.15, true, -1);
    if (isWater(at(c - 1, r))) kerb(c, r, 0.15, 1, false, 1);
    if (isWater(at(c + 1, r))) kerb(c + 0.85, r, 0.15, 1, false, -1);
    // Dressed ashlar threshold slabs at bridge approaches.
    if (ROAD_TILES.has(at(c - 1, r))) {
      ctx.fillStyle = hex(0xb6ab9a);
      ctx.fillRect(c, r, 0.16, 1);
      ctx.strokeStyle = 'rgba(62,54,48,0.4)';
      ctx.lineWidth = 0.015;
      for (let s = 0.25; s < 1; s += 0.25) ctx.strokeRect(c, r + s - 0.25, 0.16, 0.25);
    }
    if (ROAD_TILES.has(at(c + 1, r))) {
      ctx.fillStyle = hex(0xb6ab9a);
      ctx.fillRect(c + 0.84, r, 0.16, 1);
      ctx.strokeStyle = 'rgba(62,54,48,0.4)';
      ctx.lineWidth = 0.015;
      for (let s = 0.25; s < 1; s += 0.25) ctx.strokeRect(c + 0.84, r + s - 0.25, 0.16, 0.25);
    }
    if (ROAD_TILES.has(at(c, r - 1))) {
      ctx.fillStyle = hex(0xb6ab9a);
      ctx.fillRect(c, r, 1, 0.16);
    }
    if (ROAD_TILES.has(at(c, r + 1))) {
      ctx.fillStyle = hex(0xb6ab9a);
      ctx.fillRect(c, r + 0.84, 1, 0.16);
    }
    // Continue subtle dashed lane divider across the bridge.
    if (at(c, r + 1) === '=' && c % 2 === 0) {
      ctx.fillStyle = 'rgba(255,214,120,0.75)';
      ctx.fillRect(c + 0.12, r + 0.95, 0.6, 0.09);
    } else if (at(c + 1, r) === '=' && r % 2 === 0) {
      ctx.fillStyle = 'rgba(255,214,120,0.75)';
      ctx.fillRect(c + 0.95, r + 0.12, 0.09, 0.6);
    }
    return;
  }

  // Timber footbridge / pier: weathered driftwood & cedar planks perpendicular to walking direction.
  const overWater = isWater(at(c - 1, r)) || isWater(at(c + 1, r)) || isWater(at(c, r - 1)) || isWater(at(c, r + 1));
  ctx.fillStyle = overWater ? 'rgba(24,64,92,1)' : 'rgba(84,56,42,1)';
  ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);

  const boards = 4;
  const tones = [0xb98555, 0xc3905e, 0xad784b, 0xc99868];
  for (let i = 0; i < boards; i++) {
    const base = tones[Math.floor(rand() * tones.length)] ?? 0xb98555;
    const col = jitter(base, rand, 0.12);
    const u0 = i / boards + 0.014;
    const w = 1 / boards - 0.028;
    const split = 0.25 + rand() * 0.5;
    const drawBoard = (bx: number, by: number, bw: number, bh: number): void => {
      const grad = horizontal ? ctx.createLinearGradient(bx, by, bx, by + bh) : ctx.createLinearGradient(bx, by, bx + bw, by);
      grad.addColorStop(0, hex(lit(col, 0.05)));
      grad.addColorStop(1, hex(shade(col, 0.1)));
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
      // Fine weathered wood grain.
      ctx.strokeStyle = 'rgba(92,52,32,0.28)';
      ctx.lineWidth = 0.009;
      for (let g = 0; g < 2; g++) {
        ctx.beginPath();
        if (horizontal) {
          const gx = bx + (0.28 + g * 0.44) * bw;
          ctx.moveTo(gx, by + 0.02);
          ctx.bezierCurveTo(gx + 0.015, by + bh * 0.35, gx - 0.015, by + bh * 0.7, gx, by + bh - 0.02);
        } else {
          const gy = by + (0.28 + g * 0.44) * bh;
          ctx.moveTo(bx + 0.02, gy);
          ctx.bezierCurveTo(bx + bw * 0.35, gy + 0.015, bx + bw * 0.7, gy - 0.015, bx + bw - 0.02, gy);
        }
        ctx.stroke();
      }
      // Iron bolts near plank ends.
      ctx.fillStyle = 'rgba(56,42,40,0.65)';
      if (horizontal) {
        for (const ny of [by + 0.06, by + bh - 0.06]) {
          ctx.beginPath();
          ctx.arc(bx + bw * 0.5, ny, 0.012, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        for (const nx of [bx + 0.06, bx + bw - 0.06]) {
          ctx.beginPath();
          ctx.arc(nx, by + bh * 0.5, 0.012, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    if (horizontal) {
      drawBoard(c + u0, r + 0.02, w, split - 0.03);
      drawBoard(c + u0, r + split + 0.01, w, 0.97 - split);
    } else {
      drawBoard(c + 0.02, r + u0, split - 0.03, w);
      drawBoard(c + split + 0.01, r + u0, 0.97 - split, w);
    }
  }

  // Timber edge stringers / curb beams where planks overhang the water.
  const stringer = (x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = hex(0x8a5b3b);
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(48,28,20,0.45)';
    ctx.lineWidth = 0.014;
    ctx.strokeRect(x, y, w, h);
  };
  if (isWater(at(c, r - 1))) stringer(c, r, 1, 0.085);
  if (isWater(at(c, r + 1))) stringer(c, r + 0.915, 1, 0.085);
  if (isWater(at(c - 1, r))) stringer(c, r, 0.085, 1);
  if (isWater(at(c + 1, r))) stringer(c + 0.915, r, 0.085, 1);

  // Soft windblown sand & bevelled wooden threshold sleeper where planks meet sandy beach tiles.
  const thresholdBeam = (x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = hex(0x7c5035);
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = hex(0xaa7650);
    ctx.fillRect(x, y, w * (horizontal ? 1 : 0.55), h * (horizontal ? 0.55 : 1));
  };
  const fadeSand = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number): void => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, hex(sandColor, 0.95));
    g.addColorStop(0.38, hex(sandColor, 0.55));
    g.addColorStop(1, hex(sandColor, 0));
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  if (isBeachLand(at(c - 1, r))) {
    thresholdBeam(c, r, 0.09, 1);
    fadeSand(c, r, c + 0.52, r, c - 0.01, r - 0.01, 0.53, 1.02);
  }
  if (isBeachLand(at(c + 1, r))) {
    thresholdBeam(c + 0.91, r, 0.09, 1);
    fadeSand(c + 1, r, c + 0.48, r, c + 0.48, r - 0.01, 0.53, 1.02);
  }
  if (isBeachLand(at(c, r - 1))) {
    thresholdBeam(c, r, 1, 0.09);
    fadeSand(c, r, c, r + 0.52, c - 0.01, r - 0.01, 1.02, 0.53);
  }
  if (isBeachLand(at(c, r + 1))) {
    thresholdBeam(c, r + 0.91, 1, 0.09);
    fadeSand(c, r + 1, c, r + 0.48, c - 0.01, r + 0.48, 1.02, 0.53);
  }
}

/** Depth value in screen-pixels for one side of tile `(c, r)` so walkers sort between far and near rails. */
export function bridgeSideDepth(c: number, r: number, side: BridgeSide): number {
  switch (side) {
    case 'n':
      return (c + r + 0.25) * (TILE_H / 2);
    case 'w':
      return (c + r + 0.25) * (TILE_H / 2);
    case 's':
      return (c + r + 2.1) * (TILE_H / 2);
    case 'e':
      return (c + r + 2.1) * (TILE_H / 2);
  }
}

// A lamp's pointed hood, closed on all four sides, its far sides drawn first.
function lampHood(g: G, x: number, y: number, half: number, z: number, tall: number, col: number): void {
  const corners = [[x - half, y + half], [x - half, y - half], [x + half, y - half], [x + half, y + half]] as const;
  for (const i of [0, 1, 2, 3]) {
    const [a, b] = [corners[i], corners[(i + 1) % 4]];
    if (a !== undefined && b !== undefined) fan(g, i === 3 ? lit(col, 0.16) : col, [P(...a, z), P(...b, z), P(x, y, z + tall)]);
  }
}

const LANTERN_POST = 25;
const POST_CAP = 2.4;
/** How high the posts that lanterns stand on are, in art pixels above the deck: of stone on a road bridge, of timber elsewhere. */
export const LANTERN_FOOT = { road: 25, timber: LANTERN_POST + POST_CAP } as const;

/** Where a bridge or pier lantern's flame sits: `x`, `y` in tiles, `z` in art pixels above the deck, and whether it stands on a road bridge. */
export interface BridgeLantern {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly road: boolean;
}

const bridgeAlong = (c: number, r: number, side: BridgeSide, u: number, vOff = 0): [number, number] => {
  switch (side) {
    case 'n':
      return [c + u, r + 0.05 + vOff];
    case 's':
      return [c + u, r + 0.95 - vOff];
    case 'w':
      return [c + 0.05 + vOff, r + u];
    case 'e':
      return [c + 0.95 - vOff, r + u];
  }
};

// Lantern positions along one bridge or pier edge; shared by `drawBridgeEdge` and `bridgeLanterns`.
function edgeLanterns(c: number, r: number, side: BridgeSide, kind: BridgeKind, lantern: BridgeEdge['lantern']): readonly BridgeLantern[] {
  if (lantern === false) return [];
  if (kind === 'road') {
    const spots = lantern === true || lantern === 'start' ? [0.16] : lantern === 'end' ? [0.84] : [0.16, 0.84];
    return spots.map((u) => {
      const [x, y] = bridgeAlong(c, r, side, u, 0.07);
      return { x, y, z: 42, road: true };
    });
  }
  const [x, y] = bridgeAlong(c, r, side, 0.5, 0.02);
  return [{ x, y, z: 32, road: false }];
}

/**
 * Draws 3D bridge edge architecture: timber pilings in the water + wooden/rope rails or stone parapets. A timber rail
 * ends at a post of its own at the ends named by `stops`. Without `lamps` the posts that carry lanterns stay bare.
 */
export function drawBridgeEdge(
  g: G,
  c: number,
  r: number,
  side: BridgeSide,
  kind: BridgeKind,
  lantern: boolean | 'start' | 'end' | 'both',
  stops: false | 'start' | 'end' | 'both' = false,
  lamps = true,
): void {
  const s = ART_SCALE;
  const along = (u: number, vOff = 0): [number, number] => bridgeAlong(c, r, side, u, vOff);

  if (kind === 'road') {
    // Historic stone masonry bridge: cutwater piers, stone spandrel arch, segmented parapet blocks & corner harbor lamps.
    const horiz = side === 'n' || side === 's';
    const [ax, ay] = along(0, 0);
    const [bx, by] = along(1, 0.14);
    const x0 = Math.min(ax, bx);
    const y0 = Math.min(ay, by);
    const x1 = Math.max(ax, bx);
    const y1 = Math.max(ay, by);
    // Visible water-facing elevation: masonry bridge spandrel apron + cutwater stone pier in the river.
    if (side === 's' || side === 'e') {
      // Deck stone apron & deep arch soffit recess.
      outOf('ashlar', () => { prism(g, x0, y0, x1, y1, -6, 6, 0x8a8075, 0xa89d8e); });
      const archA = P(horiz ? x0 + 0.14 : x1, horiz ? y1 : y0 + 0.14, -6);
      const archB = P(horiz ? x1 - 0.14 : x1, horiz ? y1 : y1 - 0.14, -6);
      const archMid = P(horiz ? (x0 + x1) * 0.5 : x1, horiz ? y1 : (y0 + y1) * 0.5, -1.2);
      const soffit = P(horiz ? (x0 + x1) * 0.5 : x1, horiz ? y1 : (y0 + y1) * 0.5, -11);
      fan(g, 0x3b4852, [archA, archMid, archB, soffit]);
      // Cutwater stone pier at the corner down into water with moss line & current swirl.
      const [px, py] = along(0.06, 0.04);
      outOf('stone', () => { prism(g, px - 0.09, py - 0.09, px + 0.09, py + 0.09, -13, 13, 0x736b63, 0x988e82); });
      const wl0 = P(px - 0.09, py + 0.09, -9.5);
      const wl1 = P(px + 0.09, py + 0.09, -9.5);
      const wl2 = P(px + 0.09, py - 0.09, -9.5);
      g.lineStyle(2.2 * s, 0x3f5e48, 0.72);
      g.lineBetween(wl0.x, wl0.y, wl1.x, wl1.y);
      g.lineBetween(wl1.x, wl1.y, wl2.x, wl2.y);
      g.lineStyle(1.6 * s, 0xdff5f8, 0.52);
      g.strokeEllipse(P(px, py, -11.5).x, P(px, py, -11.5).y, 20 * s, 8 * s);
    }
    // Segmented sandstone parapet blocks (3 ashlar courses per tile) round a core of dark mortar.
    const [ma, na] = along(0, 0.03);
    const [mb, nb] = along(1, 0.11);
    outOf('stone', () => { prism(g, Math.min(ma, mb), Math.min(na, nb), Math.max(ma, mb), Math.max(na, nb), 0, 15, 0x7d7468, 0x8f8578); });
    for (let i = 0; i < 3; i++) {
      const [sa, sb] = [i / 3 + 0.015, (i + 1) / 3 - 0.015];
      const [pa, qa] = along(sa, 0.01);
      const [pb, qb] = along(sb, 0.13);
      const col = i % 2 === 0 ? 0xc6baa7 : 0xbdb19d;
      outOf('stone', () => { prism(g, Math.min(pa, pb), Math.min(qa, qb), Math.max(pa, pb), Math.max(qa, qb), 0, 15, col, 0xe4dac9); });
    }
    // Bevelled weathered granite coping cap running continuously along top of parapet.
    outOf('stone', () => { prism(g, x0 - 0.015, y0 - 0.015, x1 + 0.015, y1 + 0.015, 15, 3.8, 0xd9cfbd, 0xf1e9d9); });
    // Corner stone pilaster bollard(s) + wrought-iron harbour lamp on bridge approaches.
    for (const { x: lx, y: ly, z } of edgeLanterns(c, r, side, kind, lantern)) {
      outOf('stone', () => {
        prism(g, lx - 0.1, ly - 0.1, lx + 0.1, ly + 0.1, 0, 22, 0xb8ac99, 0xebe2d2);
        prism(g, lx - 0.115, ly - 0.115, lx + 0.115, ly + 0.115, 22, 3, 0xd6ccb9, 0xf5efe2);
      });
      if (!lamps) continue;
      prism(g, lx - 0.025, ly - 0.025, lx + 0.025, ly + 0.025, 25, 14, 0x38353b, 0x4b464f);
      const glowAt = P(lx, ly, z);
      g.fillStyle(0xffd27a, 0.24);
      g.fillCircle(glowAt.x, glowAt.y, 17 * s);
      prism(g, lx - 0.045, ly - 0.045, lx + 0.045, ly + 0.045, 39, 6.5, 0xffe49e, 0x453e42);
      lampHood(g, lx, ly, 0.065, 45.5, 5.5, 0x332e33);
    }
    return;
  }

  // Timber footbridge / pier: weathered pilings + under-deck cross bracing + double rail + rope sag.
  const [px, py] = along(0.5, 0.02);
  const foot = P(px, py, -11);
  if (side === 's' || side === 'e') {
    g.lineStyle(1.6 * s, 0xdcf4f7, 0.45);
    g.strokeEllipse(foot.x, foot.y, 14 * s, 6 * s);
    // Horizontal heavy pile-cap stringer & diagonal timber cross-brace between pilings.
    const [ba, ya] = along(0.02, 0.04);
    const [bb, yb] = along(0.98, 0.04);
    g.lineStyle(3.2 * s, 0x5c3c28, 0.92);
    g.lineBetween(P(ba, ya, -2.5).x, P(ba, ya, -2.5).y, P(bb, yb, -2.5).x, P(bb, yb, -2.5).y);
    g.lineStyle(2.1 * s, 0x6b4730, 0.78);
    g.lineBetween(P(ba, ya, -9).x, P(ba, ya, -9).y, P(px, py, -2.5).x, P(px, py, -2.5).y);
    g.lineBetween(P(bb, yb, -9).x, P(bb, yb, -9).y, P(px, py, -2.5).x, P(px, py, -2.5).y);
    // Submerged weathered timber piling with wet dark algae base.
    outOf('planks', () => { prism(g, px - 0.048, py - 0.048, px + 0.048, py + 0.048, -12, 12, 0x5c3c2a, 0x7a513a); });
    const wet0 = P(px - 0.05, py + 0.05, -10);
    const wet1 = P(px + 0.05, py + 0.05, -10);
    g.lineStyle(2.2 * s, 0x384d3a, 0.72);
    g.lineBetween(wet0.x, wet0.y, wet1.x, wet1.y);
  }

  // Timber rail post rising above the deck + bevel cap.
  const hasLantern = lantern !== false;
  const postH = hasLantern ? LANTERN_POST : 21;
  outOf('planks', () => {
    prism(g, px - 0.042, py - 0.042, px + 0.042, py + 0.042, 0, postH, 0x86573a, 0xb07c52);
    prism(g, px - 0.052, py - 0.052, px + 0.052, py + 0.052, postH, POST_CAP, 0x9b6845, 0xc79263);
  });

  // Horizontal wooden top rail & gentle catenary hemp rope across the tile span.
  const [ax, ay] = along(stops === 'start' || stops === 'both' ? 0.06 : 0, 0.02);
  const [bx, by] = along(stops === 'end' || stops === 'both' ? 0.94 : 1, 0.02);
  for (const [ex, ey, ends] of [[ax, ay, stops === 'start' || stops === 'both'], [bx, by, stops === 'end' || stops === 'both']] as const) {
    if (!ends) continue;
    outOf('planks', () => {
      prism(g, ex - 0.042, ey - 0.042, ex + 0.042, ey + 0.042, 0, 21, 0x86573a, 0xb07c52);
      prism(g, ex - 0.052, ey - 0.052, ex + 0.052, ey + 0.052, 21, 2.4, 0x9b6845, 0xc79263);
    });
  }
  const topA = P(ax, ay, 19);
  const topB = P(bx, by, 19);
  g.lineStyle(3.2 * s, 0x734930, 1);
  g.lineBetween(topA.x, topA.y, topB.x, topB.y);
  g.lineStyle(1.4 * s, 0xb78256, 0.9);
  g.lineBetween(topA.x, topA.y - 0.8 * s, topB.x, topB.y - 0.8 * s);

  // Mid rope sag linking neighbouring posts.
  const ropeA = P(ax, ay, 10.5);
  const ropeM = P((ax + bx) * 0.5, (ay + by) * 0.5, 8.2);
  const ropeB = P(bx, by, 10.5);
  g.lineStyle(1.8 * s, 0xb89668, 0.92);
  g.beginPath();
  g.moveTo(ropeA.x, ropeA.y);
  g.lineTo(ropeM.x, ropeM.y);
  g.lineTo(ropeB.x, ropeB.y);
  g.strokePath();

  if (hasLantern && lamps) {
    const glowAt = P(px, py, postH + 7);
    g.fillStyle(0xffd27a, 0.22);
    g.fillCircle(glowAt.x, glowAt.y, 15 * s);
    prism(g, px - 0.04, py - 0.04, px + 0.04, py + 0.04, postH + 2.4, 6, 0xffe096, 0x56463f);
    lampHood(g, px, py, 0.055, postH + 8.4, 4.6, 0x3e3536);
  }
}

/** One side of a bridge or pier tile that has water beside it: what its railing is made of, and where it carries a lantern and ends. */
export interface BridgeEdge {
  readonly side: BridgeSide;
  readonly kind: BridgeKind;
  readonly lantern: boolean | 'start' | 'end' | 'both';
  /** The ends where the railing stops instead of running on along the next tile. */
  readonly stops: false | 'start' | 'end' | 'both';
}

/** The railings a bridge or pier tile has, for `drawBridgeEdge`; `exclude` names sides something else already closes. */
export function bridgeEdges(map: CitadelMap, c: number, r: number, exclude?: (c: number, r: number, side: BridgeSide) => boolean): readonly BridgeEdge[] {
  const sides = bridgeWaterSides(map, c, r, exclude);
  if (sides.length === 0) return [];
  const kind = bridgeKindAt(map, c, r);
  const at = (cc: number, rr: number): string => tileAt(map, cc, rr);
  const endKind = (side: BridgeSide): false | 'start' | 'end' | 'both' => {
    const horiz = side === 'n' || side === 's';
    const startDry = horiz ? at(c - 1, r) !== '=' && at(c - 1, r) !== '~' : at(c, r - 1) !== '=' && at(c, r - 1) !== '~';
    const endDry = horiz ? at(c + 1, r) !== '=' && at(c + 1, r) !== '~' : at(c, r + 1) !== '=' && at(c, r + 1) !== '~';
    if (startDry && endDry) return 'both';
    if (startDry) return 'start';
    if (endDry) return 'end';
    return false;
  };
  // Where the next tile along has no rail on this side, this one's stops.
  const stopsAt = (side: BridgeSide): false | 'start' | 'end' | 'both' => {
    const goesOn = (k: number): boolean => bridgeWaterSides(map, side === 'n' || side === 's' ? c + k : c, side === 'n' || side === 's' ? r : r + k, exclude).includes(side);
    const [start, end] = [!goesOn(-1), !goesOn(1)];
    return start && end ? 'both' : start ? 'start' : end ? 'end' : false;
  };
  return sides.map((side) => {
    const ends = endKind(side);
    return { side, kind, lantern: ends !== false && (kind === 'road' || (c + r) % 2 === 0) ? ends : false, stops: stopsAt(side) };
  });
}

/** All bridge and pier lanterns standing on tile `(c, r)`, matching `drawBridgeEdge`. */
export function bridgeLanterns(map: CitadelMap, c: number, r: number, exclude?: (c: number, r: number, side: BridgeSide) => boolean): readonly BridgeLantern[] {
  return bridgeEdges(map, c, r, exclude).flatMap(({ side, kind, lantern }) => edgeLanterns(c, r, side, kind, lantern));
}
