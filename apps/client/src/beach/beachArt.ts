// Beach Town art: organic sandy coves, realistic coastal swash, luminous turquoise shallows,
// weathered timber piers, lush arched palms, coastal granite boulders and canvas umbrellas.
import Phaser from 'phaser';
import { tileAt, type CitadelMap, type Vec2 } from '@byzantine-council/shared';
import { SHOPS, colorNumber, getItem, isBeachShop, type BeachShopId } from '@byzantine-council/shared/economy';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { BEACH_LANDMARKS, BEACH_MAP, HOME_HUT, SHOP_BOOTHS } from '@byzantine-council/shared/hub';
import { addBridgePropsForTile, bridgeKindAt, paintBridgeDeck, paintBridgeWaterShadow } from '../game/bridgeArt.js';
import { hex, jitter, paintCliffs, paintPlanks, rng, softPatch, type Ctx } from '../game/groundPaint.js';
import { ART_SCALE, TILE_H, TILE_W, mapScreenBounds } from '../game/iso.js';
import { lit, mix, seatColors, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { drawGuardian } from '../game/guardianArt.js';
import type { Swaying } from '../game/mapArt.js';
import {
  BEACH_SAND,
  BEACH_WET_SAND,
  coastalCaustic,
  coastalWaterColor,
  paintBeachSandDetails,
  paintCoastalSwash,
  paintCoastalWaterTile,
  seabedRipple,
} from '../game/shorePaint.js';

export const BEACH_GROUND = 'beach-ground';
const PAD_TOP = 40;
const PAD_BOTTOM = 260;
export { BEACH_SEA } from '../game/shorePaint.js';

type G = Phaser.GameObjects.Graphics;
interface Pt {
  readonly x: number;
  readonly y: number;
}
export function P(x: number, y: number, z = 0): Pt {
  return { x: (x - y) * (TILE_W / 2), y: (x + y) * (TILE_H / 2) - z * ART_SCALE };
}
export function fan(g: G, color: number, pts: readonly Pt[], alpha = 1): void {
  const [a] = pts;
  if (a === undefined) return;
  g.fillStyle(color, alpha);
  for (let i = 1; i < pts.length - 1; i++) {
    const b = pts[i];
    const c = pts[i + 1];
    if (b !== undefined && c !== undefined) g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
}
export function prism(g: G, x0: number, y0: number, x1: number, y1: number, z0: number, h: number, col: number, top?: number): void {
  const z1 = z0 + h;
  fan(g, lit(col, 0.05), [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]);
  fan(g, shade(col), [P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)]);
  fan(g, top ?? lit(col, 0.3), [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]);
}

// How the painter shades a map: water depth per tile (0 shallow, 1 deep) and shadow-casting heights.
export interface ShoreStyle {
  readonly deep: (c: number, r: number) => number;
  // Sample depth on a 4 x 4 grid inside each water tile (deep takes fractional positions), so it shades smoothly.
  readonly smooth?: boolean;
  readonly heights: Readonly<Record<string, number>>;
  readonly key: string;
}

export function paintBeach(
  scene: Phaser.Scene,
  map: CitadelMap = BEACH_MAP,
  style: ShoreStyle = BEACH_STYLE,
): { key: string; x: number; y: number; scale: number } {
  const margin = style === BEACH_STYLE ? 5 : 0;
  const bounds = mapScreenBounds(map.width + margin * 2, map.height + margin * 2);
  const y = -PAD_TOP - margin * TILE_H;
  const w = bounds.width;
  const h = bounds.height + PAD_TOP + PAD_BOTTOM;
  const scale = Math.min(quality.current === 'low' ? 0.5 : 1, 4096 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const ox = -bounds.x;
  const at = (c: number, r: number): string => tileAt(map, c, r);
  ctx.setTransform(scale, 0, 0, scale, ox * scale, -y * scale);
  if (margin === 0) paintCliffs(ctx, map, at);
  ctx.setTransform(
    (TILE_W / 2) * scale,
    (TILE_H / 2) * scale,
    (-TILE_W / 2) * scale,
    (TILE_H / 2) * scale,
    ox * scale,
    -y * scale,
  );
  if (margin > 0) paintBeachLagoon(ctx, map, margin);
  else paintSandAndSea(ctx, map, at, style.deep, style.smooth === true, margin);
  paintBeachShadows(ctx, map, at, style.heights, margin > 0);
  if (scene.textures.exists(style.key)) scene.textures.remove(style.key);
  scene.textures.addCanvas(style.key, canvas);
  return { key: style.key, x: bounds.x, y, scale };
}

function nearWater(at: (c: number, r: number) => string, c: number, r: number): number {
  let best = 9;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (at(c + dc, r + dr) === '~') best = Math.min(best, Math.hypot(dc, dr));
    }
  }
  return best;
}

// Extracts closed smooth shoreline polygons around contiguous beach land tiles (not '=' piers).
export function extractBeachOutlines(map: CitadelMap, at: (c: number, r: number) => string): Vec2[][] {
  const isDryLand = (c: number, r: number): boolean => {
    const t = at(c, r);
    return t !== '~' && t !== '#' && t !== '=' && t !== '';
  };
  const key = (x: number, y: number): string => `${String(x)},${String(y)}`;
  interface Edge {
    readonly ax: number;
    readonly ay: number;
    readonly bx: number;
    readonly by: number;
  }
  const outgoing = new Map<string, Edge[]>();
  const addEdge = (ax: number, ay: number, bx: number, by: number): void => {
    const k = key(ax, ay);
    const list = outgoing.get(k);
    if (list === undefined) outgoing.set(k, [{ ax, ay, bx, by }]);
    else list.push({ ax, ay, bx, by });
  };
  // Clockwise boundary around dry land tiles (land sits to the right of ax->bx).
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      if (!isDryLand(c, r)) continue;
      if (!isDryLand(c, r - 1)) addEdge(c, r, c + 1, r);
      if (!isDryLand(c + 1, r)) addEdge(c + 1, r, c + 1, r + 1);
      if (!isDryLand(c, r + 1)) addEdge(c + 1, r + 1, c, r + 1);
      if (!isDryLand(c - 1, r)) addEdge(c, r + 1, c, r);
    }
  }
  const used = new Set<Edge>();
  const loops: Vec2[][] = [];
  for (const list of outgoing.values()) {
    for (const start of list) {
      if (used.has(start)) continue;
      const raw: Vec2[] = [];
      let cur: Edge | undefined = start;
      while (cur !== undefined && !used.has(cur)) {
        const edge: Edge = cur;
        used.add(edge);
        raw.push({ x: edge.ax, y: edge.ay });
        const nextList = outgoing.get(key(edge.bx, edge.by));
        const dx0 = edge.bx - edge.ax;
        const dy0 = edge.by - edge.ay;
        // Prefer turning right (staying tight around land) when two corners meet diagonally.
        cur = nextList
          ?.filter((e) => !used.has(e))
          .sort((a, b) => {
            const crossA = dx0 * (a.by - a.ay) - dy0 * (a.bx - a.ax);
            const crossB = dx0 * (b.by - b.ay) - dy0 * (b.bx - b.ax);
            return crossB - crossA;
          })[0];
      }
      if (raw.length >= 4) loops.push(smoothLoop(raw, at));
    }
  }
  return loops;
}

function smoothLoop(raw: readonly Vec2[], at: (c: number, r: number) => string): Vec2[] {
  // Collapse collinear vertices first so straight runs and 90-degree corners are explicit.
  const pts: Vec2[] = [];
  const n = raw.length;
  for (let i = 0; i < n; i++) {
    const prev = raw[(i - 1 + n) % n];
    const cur = raw[i];
    const next = raw[(i + 1) % n];
    if (!prev || !cur || !next) continue;
    const dx1 = Math.sign(cur.x - prev.x);
    const dy1 = Math.sign(cur.y - prev.y);
    const dx2 = Math.sign(next.x - cur.x);
    const dy2 = Math.sign(next.y - cur.y);
    if (dx1 !== dx2 || dy1 !== dy2) pts.push(cur);
  }
  const nearBridge = (x: number, y: number): boolean => {
    for (const dy of [-0.6, 0.6]) {
      for (const dx of [-0.6, 0.6]) {
        if (at(Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
      }
    }
    return false;
  };
  // Corner rounding with quadratic curves + subtle organic beach swells between corners.
  const out: Vec2[] = [];
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const prev = pts[(i - 1 + m) % m];
    const v = pts[i];
    const next = pts[(i + 1) % m];
    if (!prev || !v || !next) continue;
    const dIn = Math.hypot(v.x - prev.x, v.y - prev.y);
    const dOut = Math.hypot(next.x - v.x, next.y - v.y);
    const uxIn = (v.x - prev.x) / (dIn || 1);
    const uyIn = (v.y - prev.y) / (dIn || 1);
    const uxOut = (next.x - v.x) / (dOut || 1);
    const uyOut = (next.y - v.y) / (dOut || 1);
    const r = nearBridge(v.x, v.y) ? 0.12 : Math.min(0.47, dIn * 0.45, dOut * 0.45);
    const a = { x: v.x - uxIn * r, y: v.y - uyIn * r };
    const b = { x: v.x + uxOut * r, y: v.y + uyOut * r };
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const u = 1 - t;
      out.push({
        x: u * u * a.x + 2 * u * t * v.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * v.y + t * t * b.y,
      });
    }
  }
  return out;
}

// Smooth Beach Town lagoon: optical shallow-to-deep sea, organic curved beaches, lacy surf, and weathered piers.
function paintBeachLagoon(ctx: Ctx, map: CitadelMap, margin: number): void {
  const at = (c: number, r: number): string => beachTile(c, r);
  // 1. Continuous sea colour field sampled once per tile over the map + margin, then drawn smoothly.
  const seaCanvas = document.createElement('canvas');
  seaCanvas.width = map.width + margin * 2;
  seaCanvas.height = map.height + margin * 2;
  const sctx = seaCanvas.getContext('2d');
  if (sctx === null) throw new Error('no 2d canvas');
  for (let j = 0; j < seaCanvas.height; j++) {
    const y = j - margin + 0.5;
    for (let i = 0; i < seaCanvas.width; i++) {
      const x = i - margin + 0.5;
      const d = beachDistance(x, y);
      const ripple = seabedRipple(x, y);
      const depth = Math.max(0, Math.min(1, (d - 0.15 + ripple * 0.45) / 5.2));
      const shallow = Math.max(0, Math.min(1, 1 - (d - 0.1 + ripple * 0.35) / 3.4));
      sctx.fillStyle = hex(coastalWaterColor(depth, shallow, coastalCaustic(x, y)));
      sctx.fillRect(i, j, 1, 1);
    }
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(seaCanvas, -margin, -margin, seaCanvas.width, seaCanvas.height);
  ctx.restore();

  // Wave swells & sun glints over open water.
  for (let r = -margin; r < map.height + margin; r++) {
    for (let c = -margin; c < map.width + margin; c++) {
      if (at(c, r) !== '~') continue;
      const shallow = Math.max(0, 1 - beachDistance(c + 0.5, r + 0.5) / 3.2);
      paintCoastalWaterTile(ctx, c, r, rng(c * 811 + r * 977), shallow);
    }
  }

  // 2. Organic curved beach islands clipped cleanly to smooth outlines.
  const outlines = extractBeachOutlines(map, at);
  ctx.save();
  const beachMask = new Path2D();
  for (const poly of outlines) {
    const p0 = poly[0];
    if (!p0) continue;
    beachMask.moveTo(p0.x, p0.y);
    for (const pt of poly.slice(1)) beachMask.lineTo(pt.x, pt.y);
    beachMask.closePath();
  }
  ctx.clip(beachMask);
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      const t = at(c, r);
      if (t === '~' || t === '#' || t === '=') continue;
      const rand = rng(c * 811 + r * 977);
      const base = t === ',' ? 0x99b86b : t === 'd' ? 0xd9c2a4 : BEACH_SAND;
      ctx.fillStyle = hex(jitter(base, rand, 0.03));
      ctx.fillRect(c - 0.02, r - 0.02, 1.04, 1.04);
      if (t === 'd') {
        ctx.strokeStyle = 'rgba(120,88,70,0.2)';
        ctx.lineWidth = 0.018;
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) ctx.strokeRect(c + i / 3, r + j / 3, 1 / 3, 1 / 3);
        }
        continue;
      }
      if (t === ',') {
        for (let i = 0; i < 20; i++) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(65,105,48,0.26)' : 'rgba(215,235,170,0.22)';
          ctx.fillRect(c + rand(), r + rand(), 0.015, 0.04);
        }
        continue;
      }
      paintBeachSandDetails(ctx, c, r, rand);
    }
  }
  // Soft coastal grass patches around palms & gardens.
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      if (at(c, r) === 'T') softPatch(ctx, c + 0.5, r + 0.5, 1.25, 0x94b75c, 0.36);
    }
  }
  ctx.restore();

  // 3. Layered wet-sand swash, tide wrack, and lacy scalloped foam around each island.
  const nearPier = (x: number, y: number): boolean => {
    for (const dy of [-0.55, 0.55]) {
      for (const dx of [-0.55, 0.55]) {
        if (at(Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
      }
    }
    return false;
  };
  for (const poly of outlines) {
    paintCoastalSwash(ctx, poly, { closed: true, skipAt: nearPier });
  }

  // 4. Bridge water shadows and weathered timber piers on top of the shoreline.
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      if (at(c, r) === '=') paintBridgeWaterShadow(ctx, map, c, r);
    }
  }
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      if (at(c, r) === '=') {
        paintBridgeDeck(
          ctx,
          map,
          c,
          r,
          rng(c * 811 + r * 977),
          'timber',
          BEACH_SAND,
          (t) => t === '.' || t === ',' || t === 'd',
        );
      }
    }
  }
}

function paintSandAndSea(
  ctx: Ctx,
  map: CitadelMap,
  at: (c: number, r: number) => string,
  deep: (c: number, r: number) => number,
  smooth: boolean,
  margin: number,
): void {
  for (let r = -margin; r < map.height + margin; r++) {
    for (let c = -margin; c < map.width + margin; c++) {
      const t = at(c, r);
      if (t === '#') continue;
      const rand = rng(c * 811 + r * 977);
      if (t === '~') {
        const clamp = (v: number): number => Math.min(1, Math.max(0, v));
        if (margin === 0 && smooth) {
          for (let j = 0; j < 4; j++) {
            for (let i = 0; i < 4; i++) {
              const sx = c + (i + 0.5) / 4;
              const sy = r + (j + 0.5) / 4;
              const d = clamp(deep(sx, sy));
              ctx.fillStyle = hex(coastalWaterColor(d, 1 - d, coastalCaustic(sx, sy)));
              ctx.fillRect(c + i / 4 - 0.01, r + j / 4 - 0.01, 0.27, 0.27);
            }
          }
        } else if (margin === 0) {
          const d = clamp(deep(c, r));
          const g = ctx.createLinearGradient(c, r, c, r + 1);
          g.addColorStop(0, hex(coastalWaterColor(d, 1 - d)));
          g.addColorStop(1, hex(coastalWaterColor(Math.min(1, d + 0.16), Math.max(0, 1 - d - 0.16))));
          ctx.fillStyle = g;
          ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
        }
        const shallow = 1 - clamp(deep(c, r));
        paintCoastalWaterTile(ctx, c, r, rand, shallow);
        continue;
      }
      const wet = nearWater(at, c, r) <= 1.01;
      const base = t === ',' ? 0x99b86b : t === 'd' ? 0xd9c2a4 : wet ? BEACH_WET_SAND : BEACH_SAND;
      ctx.fillStyle = hex(jitter(base, rand, 0.03));
      ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
      if (t === '=') {
        paintPlanks(ctx, c, r, rand, at(c, r + 1) === '~' || at(c, r - 1) === '~');
        continue;
      }
      if (t === 'd') {
        ctx.strokeStyle = 'rgba(125,91,76,0.24)';
        ctx.lineWidth = 0.018;
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) ctx.strokeRect(c + i / 3, r + j / 3, 1 / 3, 1 / 3);
        }
        continue;
      }
      paintBeachSandDetails(ctx, c, r, rand);
    }
  }
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      if (at(c, r) === 'T') softPatch(ctx, c + 0.5, r + 0.5, 1.3, 0x94b75c, 0.42);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 0.045;
  for (let c = 0; c < map.width; c++) {
    for (let r = 0; r < map.height; r++) {
      if (at(c, r) !== '~') continue;
      const shore = (x: number, y: number): boolean => !['~', '=', '#'].includes(at(x, y));
      for (const [dc, dr] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        if (!shore(c + dc, r + dr) || (margin === 0 && dr !== -1)) continue;
        ctx.save();
        ctx.translate(c + 0.5, r + 0.5);
        ctx.rotate(Math.atan2(dc, -dr));
        ctx.beginPath();
        ctx.moveTo(-0.5, -0.4);
        ctx.bezierCurveTo(-0.2, -0.28, 0.1, -0.52, 0.5, -0.4);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

function beachTile(c: number, r: number): string {
  const t = tileAt(BEACH_MAP, c, r);
  return t === '#' ? '~' : t;
}

function beachDistance(x: number, y: number): number {
  let best = 6;
  const c0 = Math.floor(x);
  const r0 = Math.floor(y);
  for (let r = r0 - 5; r <= r0 + 5; r++) {
    for (let c = c0 - 5; c <= c0 + 5; c++) {
      const t = beachTile(c, r);
      if (t === '~' || t === '=') continue;
      const dx = Math.max(c - x, 0, x - (c + 1));
      const dy = Math.max(r - y, 0, y - (r + 1));
      best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best;
}

function beachDepth(c: number, r: number): number {
  return Math.max(0, (beachDistance(c + 0.5, r + 0.5) - 0.5) / 3);
}

const BEACH_STYLE: ShoreStyle = { deep: beachDepth, heights: { H: 96, T: 130, U: 70, R: 26 }, key: BEACH_GROUND };

function paintBeachShadows(
  ctx: Ctx,
  map: CitadelMap,
  at: (c: number, r: number) => string,
  heights: Readonly<Record<string, number>>,
  skipLowProps = false,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(56,36,72,0.16)';
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      const t = at(c, r);
      // Rocks & umbrellas paint their own grounded cast shadows inside their prop graphics.
      if (skipLowProps && (t === 'R' || t === 'U')) continue;
      const h = heights[t];
      if (h === undefined) continue;
      const len = (h / 64) * 0.7;
      ctx.beginPath();
      if (t === 'T') ctx.ellipse(c + 0.5 + len * 0.85, r + 0.58, 0.85, 0.52, 0.12, 0, Math.PI * 2);
      else if (t === 'U') ctx.ellipse(c + 0.5 + len * 0.8, r + 0.6, 0.6, 0.6, 0, 0, Math.PI * 2);
      else ctx.rect(c, r, 1 + len, 1);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Booths, palms, umbrellas and rocks, each its own Graphics so guardians sort between them.
const KEEPER_HATS = ['hat:straw', '', 'hat:bucket', 'hat:cap', '', 'hat:straw', ''];

export interface BeachProps {
  readonly swaying: Swaying[];
  // Shopkeepers, so the scene can let them shift their weight now and then.
  readonly keepers: Phaser.GameObjects.Graphics[];
  // The pennants on the player's own hut, redrawn as their collection grows.
  readonly hutDecor: Phaser.GameObjects.Graphics;
}

export function createBeachProps(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Layer,
  labels: Phaser.GameObjects.Layer,
  map: CitadelMap = BEACH_MAP,
): BeachProps {
  const swaying: Swaying[] = [];
  const keepers: Phaser.GameObjects.Graphics[] = [];
  const add = (depthSum: number, draw: (g: G) => void): void => {
    const g = new Phaser.GameObjects.Graphics(scene);
    draw(g);
    g.setDepth(depthSum * (TILE_H / 2));
    layer.add(g);
  };
  SHOPS.flatMap((shop) => (isBeachShop(shop.id) ? [{ ...shop, id: shop.id }] : [])).forEach((shop, i) => {
    const b = SHOP_BOOTHS[shop.id];
    const color = colorNumber(shop.color);
    add(b.col + b.row + 2, (g) => {
      drawBoothBack(g, b.col, b.row, color);
    });
    const keeper = new Phaser.GameObjects.Graphics(scene);
    const foot = P(b.col + 1, b.row + 1.05);
    drawGuardian(keeper, seatColors(i + 3), i % 2 === 0 ? 1 : -1, { hat: KEEPER_HATS[i % KEEPER_HATS.length] ?? '', shades: '', outfit: '' });
    keeper.setPosition(foot.x, foot.y).setDepth((b.col + b.row + 3) * (TILE_H / 2));
    layer.add(keeper);
    keepers.push(keeper);
    add(b.col + b.row + 4, (g) => {
      drawBoothFront(g, b.col, b.row, color, shop.id);
    });
    const sign = P(b.col + 1, b.row + 2, 112);
    labels.add(
      scene.add
        .text(sign.x, sign.y, shop.name, { fontFamily: 'Georgia, serif', fontSize: '22px', fontStyle: '700', color: '#fff6e6', stroke: '#5a3a30', strokeThickness: 5 })
        .setOrigin(0.5, 1),
    );
  });
  const { col: hc, row: hr } = HOME_HUT;
  add(hc + hr + 3, (g) => {
    drawHut(g, hc, hr);
  });
  const hutDecor = new Phaser.GameObjects.Graphics(scene).setDepth((hc + hr + 4) * (TILE_H / 2));
  layer.add(hutDecor);
  const hutSign = P(hc + 1, hr + 2, 128);
  labels.add(
    scene.add
      .text(hutSign.x, hutSign.y, 'Your hut', { fontFamily: 'Georgia, serif', fontSize: '22px', fontStyle: '700', color: '#fff6e6', stroke: '#5a3a30', strokeThickness: 5 })
      .setOrigin(0.5, 1),
  );
  for (const site of BEACH_LANDMARKS) {
    add(site.col + site.row + site.width + site.depth, (g) => {
      drawBeachLandmark(g, site);
    });
    const sign = P(site.col + site.width / 2, site.row + site.depth, site.id === 'tideglass' ? 174 : 102);
    labels.add(
      scene.add
        .text(sign.x, sign.y, LANDMARK_NAMES[site.id], {
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          fontStyle: '700',
          color: '#fff6e6',
          stroke: '#344e4a',
          strokeThickness: 5,
        })
        .setOrigin(0.5, 1),
    );
  }
  const beachFerry = FERRY_TUNING.stops.beach;
  const skipFerrySide = (c: number, r: number, side: 'n' | 's' | 'w' | 'e'): boolean =>
    c >= 12 && c <= 16 && r >= 18 && r <= 21 && (side === 'e' || (r === 21 && side === 's') || Math.hypot(c + 0.5 - beachFerry.at.x, r + 0.5 - beachFerry.at.y) < 1.8);

  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      const t = tileAt(map, c, r);
      if (t === 'T') {
        const foot = P(c + 0.5, r + 0.5);
        const g = new Phaser.GameObjects.Graphics(scene);
        drawPalm(g, c * 13 + r * 7);
        g.setPosition(foot.x, foot.y).setDepth((c + r + 1) * (TILE_H / 2));
        layer.add(g);
        swaying.push({ g, phase: (c * 0.7 + r) % 6.28, amount: 1.6 });
      } else if (t === 'U') {
        add(c + r + 1, (g) => {
          drawUmbrella(g, c, r, (c + r) % 2 === 0 ? 0xff7f6a : 0x3fa7b5);
        });
      } else if (t === 'L') {
        add(c + r + 1, (g) => {
          drawTorch(g, c, r);
        });
      } else if (t === 'R') {
        add(c + r + 1, (g) => {
          drawBeachRock(g, c, r);
        });
      } else if (t === '=' && map === BEACH_MAP && bridgeKindAt(map, c, r) === 'timber') {
        addBridgePropsForTile(scene, layer, map, c, r, skipFerrySide);
      }
    }
  }
  return { swaying, keepers, hutDecor };
}

type BeachLandmark = (typeof BEACH_LANDMARKS)[number];
const LANDMARK_NAMES: Record<BeachLandmark['id'], string> = {
  gardens: 'Palm Gardens',
  promenade: 'East Promenade',
  tideglass: 'Tideglass Point',
};

export function drawBeachLandmark(g: G, { id, col: c, row: r, width }: BeachLandmark): void {
  const timber = 0xa77756;
  const cream = 0xf4dfbd;
  prism(g, c, r, c + width, r + 2, 0, 9, timber, 0xe2ba89);
  if (id === 'tideglass') {
    prism(g, c + 0.92, r + 0.28, c + 2.08, r + 1.55, 9, 107, cream);
    prism(g, c + 0.89, r + 0.25, c + 2.11, r + 1.58, 51, 18, 0x468f8b);
    prism(g, c + 0.67, r + 0.06, c + 2.33, r + 1.78, 111, 8, 0x418b84, cream);
    prism(g, c + 1.04, r + 0.41, c + 1.96, r + 1.4, 119, 30, 0x65aa9a, 0xffe093);
    const lamp = P(c + 1.46, r + 1.4, 135);
    g.fillStyle(0xffe7a4, 1).fillCircle(lamp.x, lamp.y, 7 * ART_SCALE);
    prism(g, c + 0.85, r + 0.23, c + 2.15, r + 1.58, 149, 7, 0x29675e);
    const top = P(c + 1.5, r + 0.9, 173);
    fan(g, 0x498c80, [P(c + 0.85, r + 1.58, 156), P(c + 2.15, r + 1.58, 156), top]);
    fan(g, 0x29675e, [P(c + 2.15, r + 1.58, 156), P(c + 2.15, r + 0.23, 156), top]);
    return;
  }
  const color = id === 'gardens' ? 0x43877c : 0xc77857;
  const fronts = id === 'gardens' ? [0.18, width - 0.28] : [0.18, 0.95, width - 0.28];
  for (const x of fronts) {
    for (const y of [0.13, 1.73]) prism(g, c + x, r + y, c + x + 0.12, r + y + 0.12, 9, 73, cream);
  }
  prism(g, c + 0.33, r + 0.18, c + width - 0.33, r + 0.58, 9, 18, timber, cream);
  prism(g, c - 0.1, r - 0.08, c + width + 0.1, r + 2.02, 81, 8, color);
  if (id === 'gardens') {
    for (let i = 0; i < 7; i++) {
      const x = c + 0.12 + i * 0.45;
      prism(g, x, r - 0.18, x + 0.12, r + 2.12, 89, 5, 0x609f85);
    }
  } else {
    prism(g, c + 0.16, r + 0.16, c + 1.84, r + 1.85, 89, 8, color, cream);
  }
}

// A bamboo hut on stilts with a thatched hip roof and an open door facing the porch.
export function drawHut(g: G, c: number, r: number, size = 2): void {
  const k = size / 2;
  const bamboo = 0xd9a86a;
  for (const [x, y] of [
    [0.2, 0.2],
    [1.8, 0.2],
    [0.2, 1.8],
    [1.8, 1.8],
  ] as const) {
    prism(g, c + x * k - 0.05, r + y * k - 0.05, c + x * k + 0.05, r + y * k + 0.05, 0, 14 * k, 0x7a4e3e);
  }
  prism(g, c + 0.05 * k, r + 0.05 * k, c + 1.95 * k, r + 1.95 * k, 14 * k, 6 * k, 0xb8784e, 0xd69a68);
  prism(g, c + 0.25 * k, r + 0.25 * k, c + 1.75 * k, r + 1.6 * k, 20 * k, 62 * k, bamboo);
  g.lineStyle(1 * ART_SCALE, shade(bamboo, 0.3), 0.7);
  for (let i = 1; i < 8; i++) {
    const a = P(c + 0.25 * k + (i * 1.5 * k) / 8, r + 1.6 * k, 20 * k);
    const b = P(c + 0.25 * k + (i * 1.5 * k) / 8, r + 1.6 * k, 82 * k);
    g.lineBetween(a.x, a.y, b.x, b.y);
    const e = P(c + 1.75 * k, r + 0.25 * k + (i * 1.35 * k) / 8, 20 * k);
    const f = P(c + 1.75 * k, r + 0.25 * k + (i * 1.35 * k) / 8, 82 * k);
    g.lineBetween(e.x, e.y, f.x, f.y);
  }
  fan(g, 0x4a2e2a, [P(c + 0.8 * k, r + 1.61 * k, 20 * k), P(c + 1.2 * k, r + 1.61 * k, 20 * k), P(c + 1.2 * k, r + 1.61 * k, 64 * k), P(c + 0.8 * k, r + 1.61 * k, 64 * k)]);
  fan(g, 0xffd27a, [P(c + 1.76 * k, r + 0.6 * k, 44 * k), P(c + 1.76 * k, r + 1.1 * k, 44 * k), P(c + 1.76 * k, r + 1.1 * k, 66 * k), P(c + 1.76 * k, r + 0.6 * k, 66 * k)]);
  const apex = P(c + 1 * k, r + 0.92 * k, 132 * k);
  const e00 = P(c + 0.05 * k, r + 0.05 * k, 80 * k);
  const e10 = P(c + 1.95 * k, r + 0.05 * k, 80 * k);
  const e11 = P(c + 1.95 * k, r + 1.85 * k, 80 * k);
  const e01 = P(c + 0.05 * k, r + 1.85 * k, 80 * k);
  const straw = 0xc9a25a;
  fan(g, shade(straw, 0.25), [e00, e10, apex]);
  fan(g, shade(straw, 0.15), [e01, e00, apex]);
  fan(g, lit(straw, 0.12), [e01, e11, apex]);
  fan(g, shade(straw, 0.05), [e11, e10, apex]);
  g.lineStyle(1 * ART_SCALE, shade(straw, 0.4), 0.5);
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    g.lineBetween(e01.x + (e11.x - e01.x) * t, e01.y + (e11.y - e01.y) * t, apex.x, apex.y);
  }
}

export function drawHutDecor(g: G, owned: readonly string[]): void {
  g.clear();
  const { col: c, row: r } = HOME_HUT;
  const items = owned.map((id) => getItem(id)).filter((i) => i !== undefined && i.category !== 'food').slice(0, 12);
  const a = P(c + 0.1, r + 1.95, 74);
  const b = P(c + 1.95, r + 1.95, 74);
  g.lineStyle(1 * ART_SCALE, 0x5a3a30, 0.9);
  g.lineBetween(a.x, a.y, b.x, b.y);
  items.forEach((item, i) => {
    const t = (i + 0.5) / items.length;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    g.fillStyle(colorNumber(item?.hints.swatch ?? '#FFD27A'), 1);
    g.fillTriangle(x - 4 * ART_SCALE, y, x + 4 * ART_SCALE, y, x, y + 10 * ART_SCALE);
  });
}

export function drawTorch(g: G, c: number, r: number): void {
  const foot = P(c + 0.5, r + 0.5);
  const top = P(c + 0.5, r + 0.5, 60);
  g.lineStyle(3 * ART_SCALE, 0x9a6a3e, 1);
  g.lineBetween(foot.x, foot.y, top.x, top.y);
  g.lineStyle(1 * ART_SCALE, 0x6e4636, 1);
  for (const z of [14, 30, 46]) {
    const a = P(c + 0.5, r + 0.5, z);
    g.lineBetween(a.x - 3 * ART_SCALE, a.y, a.x + 3 * ART_SCALE, a.y);
  }
  g.fillStyle(0x7a4e3e, 1);
  g.fillTriangle(top.x - 6 * ART_SCALE, top.y, top.x + 6 * ART_SCALE, top.y, top.x, top.y + 8 * ART_SCALE);
  g.fillStyle(0xffa24a, 1);
  g.fillTriangle(top.x - 4 * ART_SCALE, top.y, top.x + 4 * ART_SCALE, top.y, top.x, top.y - 14 * ART_SCALE);
  g.fillStyle(0xffe08a, 1);
  g.fillTriangle(top.x - 2 * ART_SCALE, top.y, top.x + 2 * ART_SCALE, top.y, top.x, top.y - 8 * ART_SCALE);
}

export function drawBoat(g: G, sail: number): void {
  const s = ART_SCALE;
  g.fillStyle(0x7a4e3e, 1);
  g.fillTriangle(-22 * s, -6 * s, 22 * s, -6 * s, 14 * s, 4 * s);
  g.fillTriangle(-22 * s, -6 * s, 14 * s, 4 * s, -14 * s, 4 * s);
  g.fillStyle(0xa8744a, 1);
  g.fillRect(-20 * s, -9 * s, 40 * s, 3 * s);
  g.lineStyle(2 * s, 0x5a3a30, 1);
  g.lineBetween(0, -8 * s, 0, -62 * s);
  g.fillStyle(sail, 1);
  g.fillTriangle(2 * s, -60 * s, 2 * s, -12 * s, 26 * s, -14 * s);
  g.fillStyle(0xfff6e6, 1);
  g.fillTriangle(-2 * s, -54 * s, -2 * s, -12 * s, -18 * s, -13 * s);
  g.fillStyle(0x7a4e3e, 0.18);
  g.fillRect(-14 * s, 6 * s, 28 * s, 3 * s);
  g.fillRect(-10 * s, 11 * s, 20 * s, 2 * s);
}

function drawBoothBack(g: G, c: number, r: number, color: number): void {
  prism(g, c + 0.1, r + 0.1, c + 1.9, r + 1.9, 0, 10, 0xd9b48a, 0xe8c9a0);
  prism(g, c + 0.15, r + 0.15, c + 1.85, r + 0.35, 10, 70, mix(color, 0xffffff, 0.55));
}

function drawBoothFront(g: G, c: number, r: number, color: number, shop: BeachShopId): void {
  const wood = 0xb8784e;
  prism(g, c + 0.2, r + 1.45, c + 1.8, r + 1.85, 10, 30, wood, 0xd69a68);
  for (const [x, y] of [
    [0.15, 1.8],
    [1.8, 1.8],
    [1.8, 0.2],
  ] as const) {
    prism(g, c + x - 0.04, r + y - 0.04, c + x + 0.04, r + y + 0.04, 10, 88, 0x7a4e3e);
  }
  const ware = (u: number, col: number): void => {
    prism(g, c + u, r + 1.55, c + u + 0.22, r + 1.75, 40, 10, col);
  };
  if (shop === 'cafe' || shop === 'pupusa-stand' || shop === 'coconut-stand') {
    ware(0.4, shop === 'coconut-stand' ? 0x6e4636 : 0xfff1de);
    ware(1.2, shop === 'cafe' ? 0x6e4636 : 0xffd27a);
  } else {
    ware(0.35, color);
    ware(0.8, mix(color, 0xffffff, 0.4));
    ware(1.3, mix(color, 0x000000, 0.25));
  }
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const x0 = c + 0.05 + (i * 1.9) / stripes;
    const x1 = c + 0.05 + ((i + 1) * 1.9) / stripes;
    const col = i % 2 === 0 ? color : 0xfff6e6;
    fan(g, col, [P(x0, r + 0.1, 100), P(x1, r + 0.1, 100), P(x1, r + 2.05, 84), P(x0, r + 2.05, 84)]);
    fan(g, shade(col, 0.15), [P(x0, r + 2.05, 84), P(x1, r + 2.05, 84), P((x0 + x1) / 2, r + 2.05, 76)]);
  }
}

function palmRand(seed: number, k: number): number {
  const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Sun-cast shadow of a coastal palm tree on the ground (trunk strip + radiating frond star). */
export function drawPalmShadow(g: G, seed: number): void {
  const s = ART_SCALE;
  const lean = (palmRand(seed, 1) - 0.32) * 20;
  const cx = (34 + lean * 0.45) * s;
  const cy = 6 * s;
  g.fillStyle(0x3a2640, 0.15);
  // Trunk shadow stretching east.
  g.fillTriangle(-3 * s, 0, 3 * s, 0, cx, cy);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + palmRand(seed, i) * 0.35;
    const rx = (20 + palmRand(seed, i + 8) * 10) * s;
    const ry = rx * 0.36;
    const tx = cx + Math.cos(a) * rx;
    const ty = cy + Math.sin(a) * ry;
    g.fillTriangle(cx - Math.sin(a) * 3 * s, cy + Math.cos(a) * 1.5 * s, cx + Math.sin(a) * 3 * s, cy - Math.cos(a) * 1.5 * s, tx, ty);
  }
}

/**
 * Illustrative coastal palm tree: flared fibrous root base, sunlit/shaded curved trunk with ring notches,
 * coconut cluster, and two layers of arched feathery fronds with individual drooping leaflets.
 */
export function drawPalm(g: G, seed: number): void {
  const s = ART_SCALE;
  const rand = (k: number): number => palmRand(seed, k);
  const lean = (rand(1) - 0.32) * 20;
  const height = 104 + rand(2) * 18;
  // Subtle sand collar & fibrous root flare at the trunk base.
  g.fillStyle(0x6e4a35, 0.4);
  g.fillEllipse(0, 1.5 * s, 16 * s, 6 * s);

  const segs = 11;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = lean * t0 * t0 * s;
    const x1 = lean * t1 * t1 * s;
    const y0 = -height * t0 * s;
    const y1 = -height * t1 * s;
    const flare = i === 0 ? 1.8 : 0;
    const w0 = (5.8 - 2.6 * t0 + flare) * s;
    const w1 = (5.8 - 2.6 * t1) * s;
    const barkMid = i % 2 === 0 ? 0x8d6245 : 0x7d533a;
    const barkLit = i % 2 === 0 ? 0xab7a58 : 0x99694b;
    const barkShade = i % 2 === 0 ? 0x5c3c2d : 0x4f3226;
    // Shaded right third, mid center, sunlit west edge.
    g.fillStyle(barkMid, 1);
    g.fillTriangle(x0 - w0, y0, x0 + w0, y0, x1 + w1, y1);
    g.fillTriangle(x0 - w0, y0, x1 + w1, y1, x1 - w1, y1);
    g.fillStyle(barkShade, 0.9);
    g.fillTriangle(x0 + w0 * 0.18, y0, x0 + w0, y0, x1 + w1, y1);
    g.fillTriangle(x0 + w0 * 0.18, y0, x1 + w1, y1, x1 + w1 * 0.18, y1);
    g.fillStyle(barkLit, 0.85);
    g.fillTriangle(x0 - w0, y0, x0 - w0 * 0.25, y0, x1 - w1 * 0.25, y1);
    g.fillTriangle(x0 - w0, y0, x1 - w1 * 0.25, y1, x1 - w1, y1);
    g.lineStyle(0.9 * s, 0x4a2f24, 0.45);
    g.lineBetween(x1 - w1, y1, x1 + w1, y1);
  }

  const top = { x: lean * s, y: -height * s };

  const drawFrond = (a: number, len: number, lift: number, drop: number, back: boolean): void => {
    const dirX = Math.cos(a);
    const dirY = Math.sin(a) * 0.46;
    const tipX = top.x + dirX * len;
    const tipY = top.y + dirY * len + drop * s;
    const ctrlX = top.x + dirX * len * 0.52;
    const ctrlY = top.y + dirY * len * 0.52 - lift * s;
    const pt = (t: number): Pt => {
      const u = 1 - t;
      return {
        x: u * u * top.x + 2 * u * t * ctrlX + t * t * tipX,
        y: u * u * top.y + 2 * u * t * ctrlY + t * t * tipY,
      };
    };

    const sunlit = dirX < 0.25 && !back;
    const colDark = back ? 0x356930 : 0x457d39;
    const colMid = back ? 0x49843b : sunlit ? 0x6ca945 : 0x57923f;
    const colTip = back ? 0x5d9a44 : sunlit ? 0x99d15e : 0x7cb84f;

    // Feathery leaflets fanning down along both sides of the curved midrib.
    const leaflets = 10;
    for (let k = 1; k <= leaflets; k++) {
      const t = k / (leaflets + 1);
      const p0 = pt(Math.max(0, t - 0.08));
      const p1 = pt(Math.min(1, t + 0.06));
      const bell = Math.sin(t * Math.PI);
      const leafLen = (6 + 11 * bell) * s;
      // Tangent along the spine.
      const tx = p1.x - p0.x;
      const ty = p1.y - p0.y;
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;
      const droop = (4 + 7 * t) * s;

      // Upper/sunlit side leaflet.
      g.fillStyle(t > 0.65 ? colTip : colMid, 1);
      g.fillTriangle(
        p0.x,
        p0.y,
        p1.x,
        p1.y,
        p0.x + nx * leafLen * 0.8 + (tx / tl) * 3 * s,
        p0.y + ny * leafLen * 0.45 + droop,
      );
      // Lower/shaded side leaflet.
      g.fillStyle(colDark, 1);
      g.fillTriangle(
        p0.x,
        p0.y,
        p1.x,
        p1.y,
        p0.x - nx * leafLen * 0.8 + (tx / tl) * 3 * s,
        p0.y - ny * leafLen * 0.45 + droop,
      );
    }

    // Tapered central midrib stem.
    g.lineStyle(1.8 * s, back ? 0x4b7034 : 0x80ab4c, 0.95);
    g.beginPath();
    g.moveTo(top.x, top.y);
    g.lineTo(ctrlX, ctrlY);
    g.lineTo(tipX, tipY);
    g.strokePath();
  };

  // Back tier: 4 drooping older fronds behind the coconut cluster.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.38 + rand(i + 30) * 0.28;
    drawFrond(a, (40 + rand(i + 40) * 10) * s, 9, 25, true);
  }

  // Coconuts tucked under the crown with warm sunlit tops.
  for (const [dx, dy, r] of [
    [-4.5, 4, 3.6],
    [3.8, 4.5, 3.8],
    [0, 7.5, 3.5],
  ] as const) {
    g.fillStyle(0x4b2f23, 1);
    g.fillCircle(top.x + dx * s, top.y + dy * s, r * s);
    g.fillStyle(0x7c4e36, 1);
    g.fillCircle(top.x + (dx - 0.8) * s, top.y + (dy - 0.8) * s, (r - 0.9) * s);
  }

  // Foreground tier: 6 arched feathery fronds.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand(i + 10) * 0.25;
    drawFrond(a, (46 + rand(i + 20) * 14) * s, 14 + rand(i + 50) * 5, 20, false);
  }
}

/** Weathered coastal granite/sandstone boulder cluster with cast shadow, damp base collar, and companion pebbles. */
export function drawBeachRock(g: G, c: number, r: number): void {
  const s = ART_SCALE;
  const foot = P(c + 0.5, r + 0.55);
  // Soft cast shadow east on the sand + wind-heaped pale sand rim around base.
  g.fillStyle(0x442f48, 0.22);
  g.fillEllipse(foot.x + 11 * s, foot.y + 1 * s, 44 * s, 18 * s);
  g.fillStyle(0xf5e2b5, 0.42);
  g.fillEllipse(foot.x - 4 * s, foot.y + 2 * s, 42 * s, 17 * s);

  // Main sculpted coastal boulder (rounded faceted granite).
  fan(g, 0x867a7e, [
    P(c + 0.14, r + 0.72),
    P(c + 0.44, r + 0.86),
    P(c + 0.82, r + 0.78),
    P(c + 0.78, r + 0.34, 18),
    P(c + 0.52, r + 0.28, 25),
    P(c + 0.22, r + 0.44, 17),
  ]);
  // Shaded east flank.
  fan(g, 0x625763, [
    P(c + 0.44, r + 0.86),
    P(c + 0.82, r + 0.78),
    P(c + 0.88, r + 0.46, 6),
    P(c + 0.78, r + 0.34, 18),
    P(c + 0.56, r + 0.52, 22),
  ]);
  // Sunlit upper-west weathered dome.
  fan(g, 0xb6a9a6, [
    P(c + 0.22, r + 0.44, 17),
    P(c + 0.52, r + 0.28, 25),
    P(c + 0.72, r + 0.36, 21),
    P(c + 0.56, r + 0.54, 23),
    P(c + 0.28, r + 0.58, 15),
  ]);
  fan(g, 0xd1c5be, [
    P(c + 0.28, r + 0.42, 18),
    P(c + 0.5, r + 0.3, 25),
    P(c + 0.52, r + 0.45, 24),
  ]);
  // Damp weathered base crevice & mineral crack.
  g.lineStyle(1.4 * s, 0x4c434d, 0.55);
  const f0 = P(c + 0.46, r + 0.52, 20);
  const f1 = P(c + 0.52, r + 0.74, 8);
  const f2 = P(c + 0.62, r + 0.82, 2);
  g.beginPath();
  g.moveTo(f0.x, f0.y);
  g.lineTo(f1.x, f1.y);
  g.lineTo(f2.x, f2.y);
  g.strokePath();

  // Companion smaller coastal stone & shore pebbles nestled to the left/front.
  fan(g, 0x998d8e, [
    P(c + 0.04, r + 0.66),
    P(c + 0.28, r + 0.74),
    P(c + 0.26, r + 0.56, 9),
    P(c + 0.09, r + 0.56, 8),
  ]);
  fan(g, 0x70646e, [
    P(c + 0.18, r + 0.74),
    P(c + 0.3, r + 0.72),
    P(c + 0.26, r + 0.56, 9),
  ]);
  const pebble = P(c + 0.36, r + 0.89);
  g.fillStyle(0x7c7074, 1);
  g.fillEllipse(pebble.x, pebble.y, 7 * s, 4 * s);
}

/** Draped striped beach towel, east-cast elliptical canopy shadow, brass-tipped pole, and domed 12-gore umbrella. */
export function drawUmbrella(g: G, c: number, r: number, color: number): void {
  const s = ART_SCALE;
  const pale = mix(color, 0xfff8ec, 0.74);
  const mid = mix(color, 0xffffff, 0.38);
  // Subtle sand depression under towel + soft woven beach towel with darker stripe bands.
  fan(g, 0x8f7150, [P(c + 0.18, r + 0.42), P(c + 0.92, r + 0.42), P(c + 0.92, r + 0.79), P(c + 0.18, r + 0.79)], 0.22);
  fan(g, pale, [P(c + 0.18, r + 0.39), P(c + 0.9, r + 0.39), P(c + 0.9, r + 0.76), P(c + 0.18, r + 0.76)]);
  fan(g, mid, [P(c + 0.24, r + 0.41), P(c + 0.34, r + 0.41), P(c + 0.34, r + 0.74), P(c + 0.24, r + 0.74)]);
  fan(g, mid, [P(c + 0.74, r + 0.41), P(c + 0.84, r + 0.41), P(c + 0.84, r + 0.74), P(c + 0.74, r + 0.74)]);

  // Canopy shadow cast east across the towel & sand.
  const shadowCtr = P(c + 0.95, r + 0.62);
  g.fillStyle(0x462d48, 0.2);
  g.fillEllipse(shadowCtr.x, shadowCtr.y, 68 * s, 32 * s);

  const foot = P(c + 0.5, r + 0.5, 0);
  const top = P(c + 0.5, r + 0.5, 72);
  g.lineStyle(2.4 * s, 0x8f6642, 1);
  g.lineBetween(foot.x, foot.y, top.x, top.y);
  g.lineStyle(1 * s, 0xd8b288, 0.8);
  g.lineBetween(foot.x - 0.8 * s, foot.y, top.x - 0.8 * s, top.y);

  const n = 12;
  const rx = 0.78;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    // Shade east-facing gores darker and west-facing gores warmer.
    const sun = Math.cos(am + 0.75);
    const base = i % 2 === 0 ? color : 0xfbf4e4;
    const gore = sun > 0 ? shade(base, sun * 0.24) : lit(base, -sun * 0.14);
    const rim = (a: number): Pt => P(c + 0.5 + Math.cos(a) * rx, r + 0.5 + Math.sin(a) * rx, 51);
    const midDome = (a: number): Pt => P(c + 0.5 + Math.cos(a) * rx * 0.54, r + 0.5 + Math.sin(a) * rx * 0.54, 65);
    const r0 = rim(a0);
    const r1 = rim(a1);
    const m0 = midDome(a0);
    const m1 = midDome(a1);
    fan(g, gore, [top, m0, m1]);
    fan(g, shade(gore, 0.08), [m0, r0, r1, m1]);
    // Hanging scalloped valance on front gores.
    if (Math.sin(am) > -0.25) {
      const dip = P(c + 0.5 + Math.cos(am) * rx, r + 0.5 + Math.sin(am) * rx, 46);
      fan(g, shade(gore, 0.18), [r0, r1, dip]);
    }
    g.lineStyle(0.8 * s, shade(base, 0.35), 0.35);
    g.lineBetween(top.x, top.y, r0.x, r0.y);
  }
  // Wooden finial cap on top.
  g.fillStyle(0x9b6d46, 1);
  g.fillCircle(top.x, top.y - 1.5 * s, 2.5 * s);
}
