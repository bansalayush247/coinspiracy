// Port Concord art: the ground painted one chunk at a time, buildings by kind and district, and street props.
// Everything is drawn from the shared map, so the city looks the same on every screen.
import Phaser from 'phaser';
import { CHUNK, CITY_BUILDINGS, CITY_MAP, ROAD_COLS, ROAD_ROWS, districtAt, doorBySeed, frontDoorBySeed, shopTradeOf, type CityBuilding, type DistrictId, type ShopTrade } from '@byzantine-council/shared/city';
import { tileAt, type Box, type Vec2 } from '@byzantine-council/shared';
import { P, drawBeachRock, drawPalm, drawPalmShadow, drawUmbrella, fan, prism } from '../beach/beachArt.js';
import { bridgeKindAt, paintBridgeDeck, paintBridgeWaterShadow } from '../game/bridgeArt.js';
import { hex, jitter, paintPlanks, rng, type Ctx } from '../game/groundPaint.js';
import { ART_SCALE, TILE_H, TILE_W, mapScreenBounds } from '../game/iso.js';
import { lit, mix, shade } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { solidOf } from '../game/solid.js';
import {
  BEACH_SEA,
  coastalCaustic,
  coastalWaterColor,
  paintBeachSandDetails,
  paintCoastalSwash,
  paintCoastalWaterTile,
  seabedRipple,
} from '../game/shorePaint.js';
import { drawSalvageShed } from './scrapyardArt.js';
import { drawHospital, drawOffice, drawResidence, drawShopAwning, drawStorefront } from './streetArchitecture.js';
import { CITY_SAND, CITY_WET_SAND, SHALLOWS_BEACHES, citySandAt, isShallowsBeach, shallowsShoreDistance } from './cityBeach.js';
import { drawGatehouse } from './gatehouseArt.js';
import { paintTipDetail, paintTipGround, paintTipTile, tipGroundAt, tipGroundColor } from './gullmoorGround.js';
import { coastEdge, coastTileCorners, coastTileOutline, coastWater as isWater, type CoastCorner } from './cityCoast.js';
import {
  FERRY_LANDING,
  WEST_HEADLAND_EDGE,
  inlandSandAt,
  inlandSandOpacity,
  isSeafrontDeck,
  seafrontBank,
  seafrontBeachDistance,
  seafrontBetween,
  seafrontColumn,
  seafrontRoadCurbRow,
  seafrontShorePoints,
  seafrontSurfSkip,
  wetSandAt,
} from './citySeafront.js';

type G = Phaser.GameObjects.Graphics;

const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);
const surfaceAt = (c: number, r: number): string => seafrontBank(c, r) ?? at(c, r);
const isRoadRow = (r: number): boolean => ROAD_ROWS.some((r0) => r === r0 || r === r0 + 1);
const isRoadCol = (c: number): boolean => ROAD_COLS.some((c0) => c === c0 || c === c0 + 1);

const PAVEMENT: Readonly<Record<DistrictId, number>> = {
  gullmoor: 0xa89a86,
  mint: 0xd9cfc0,
  heights: 0xd8cbb4,
  docks: 0xb4b1ab,
  council: 0xd2c8bc,
  signet: 0xc8c4c0,
  saltmarket: 0xe2cfa8,
  lowtide: 0xcfc2ae,
  shallows: 0xead8a8,
};
const ASPHALT = 0x524d5a;
const PLANKS = 0xb98555;
const GRASS_COLOR = 0x84ae5d;
// Gullmoor has no lawns: its odd green tile is paving the moor has crept over.
export const parkGround = (t: string, c: number, r: number): boolean =>
  districtAt({ x: c, y: r })?.id !== 'gullmoor' && (t === ',' || (t === 'T' && [at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)].includes(',')));
const pavementColor = (c: number, r: number): number =>
  PAVEMENT[districtAt({ x: c + 0.5, y: r + 0.5 })?.id ?? 'saltmarket'];

export function cityGroundColor(t: string, c: number, r: number): number {
  if (citySandAt(c, r, t)) return CITY_SAND;
  if (t === '=') return PLANKS;
  if (t === ':') return ASPHALT;
  return tipGroundColor(c, r) ?? (parkGround(t, c, r) ? GRASS_COLOR : pavementColor(c, r));
}

// Screen rectangle of a chunk's ground, in world pixels.
export function chunkBounds(cx: number, cy: number): { x: number; y: number; w: number; h: number } {
  const c0 = cx * CHUNK;
  const r0 = cy * CHUNK;
  return { x: (c0 - (r0 + CHUNK)) * (TILE_W / 2), y: (c0 + r0) * (TILE_H / 2), w: 2 * CHUNK * (TILE_W / 2), h: 2 * CHUNK * (TILE_H / 2) };
}

// Paints one chunk's ground into a canvas texture and returns its key and placement.
export function paintChunk(scene: Phaser.Scene, cx: number, cy: number): { key: string; x: number; y: number; scale: number } {
  const key = `city-chunk-${String(cx)}-${String(cy)}`;
  const inner = chunkBounds(cx, cy);
  // Generous margin round the chunk's own diamond so the +/-0.5 overlap ring never hits the bitmap edge.
  const pad = TILE_H + 8;
  const b = { x: inner.x - pad, y: inner.y - pad, w: inner.w + 2 * pad, h: inner.h + 2 * pad };
  const scale = quality.current === 'low' ? 0.3 : 0.5;
  if (scene.textures.exists(key)) return { key, x: b.x, y: b.y, scale };
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(b.w * scale);
  canvas.height = Math.ceil(b.h * scale);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  // Tile space to chunk-canvas space.
  ctx.setTransform((TILE_W / 2) * scale, (TILE_H / 2) * scale, (-TILE_W / 2) * scale, (TILE_H / 2) * scale, -b.x * scale, -b.y * scale);
  paintCityGround(ctx, cx * CHUNK, cy * CHUNK, CHUNK);
  scene.textures.addCanvas(key, canvas);
  return { key, x: b.x, y: b.y, scale };
}

/**
 * Paints the ground of `size` by `size` tiles from `c0`, `r0` in tile units, through whatever transform the context has:
 * tilted for the city's chunks, straight from above for the view out of a car. As a `plan` the water stays clear, so the
 * caller's own sea shows with its own foam along the quays, while the beaches keep the surf that the city view animates.
 * Specks are as fine as grit, and the paving's joints and the shadows are left to the caller, to be drawn sharper and laid
 * over the road paint too.
 */
export function paintCityGround(ctx: Ctx, c0: number, r0: number, size: number, plan = false): void {
  const sea = plan ? null : seaLayer();
  // Clip every ground/water/shore/bridge pass to the exact same shared overlap box [c0-0.5..c0+size+0.5]
  // while painting internal passes across [c0-1..c0+size] so adjacent chunks overlap seamlessly with zero hairlines.
  ctx.save();
  ctx.beginPath();
  ctx.rect(c0 - 0.5, r0 - 0.5, size + 1, size + 1);
  ctx.clip();
  if (sea !== null) seaUnderWater(ctx, sea, c0, r0, size);
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) if ((tipGroundAt(c, r) !== 'floor' || isWater(at(c, r))) && !(plan && wavesAt(c, r))) paintTile(ctx, c, r, plan);
  }
  paintTipGround(ctx, c0, r0, size);
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) {
      for (const corner of coastTileCorners(c, r)) paintCoastCorner(ctx, sea, corner);
    }
  }
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) if (isWater(at(c, r))) paintCoastEdges(ctx, c, r, !plan);
  }
  paintShallowsShore(ctx, c0, r0, size, plan);
  paintWaterfrontSand(ctx, c0 - 1, r0 - 1, size + 2, true, plan);
  paintHarborTimber(ctx, c0 - 1, r0 - 1, size + 2);
  paintBridgesPass(ctx, c0, r0, size);
  paintTipDetail(ctx, c0, r0, size);
  if (!plan && quality.current !== 'low') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(c0 - SHADOW_RING, r0 - SHADOW_RING, size + 2 * SHADOW_RING, size + 2 * SHADOW_RING);
    ctx.clip();
    paintShadows(ctx, c0, r0, size);
    ctx.restore();
  }
  ctx.restore();
}

// Shadows stop inside the ring of neighbouring tiles a chunk paints, where its ground is solid, so a shadow's cut
// edge never lies over another chunk's ground.
const SHADOW_RING = 0.5;
export const CITY_SEA = BEACH_SEA;

/** A continuous base map under the streamed detail, visible while a new chunk is painted. */
export function cityOverview(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const key = 'city-overview';
  const bounds = mapScreenBounds(CITY_MAP.width, CITY_MAP.height);
  const scale = 0.12;
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(bounds.width * scale);
    canvas.height = Math.ceil(bounds.height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    ctx.setTransform(TILE_W * scale / 2, TILE_H * scale / 2, -TILE_W * scale / 2, TILE_H * scale / 2, -bounds.x * scale, 0);
    paintOverview(ctx);
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.image(bounds.x, 0, key).setOrigin(0).setScale(1 / scale).setDepth(-1);
}

/** Paints the whole city's ground plainly in tile units, each tile in one flat colour, and leaves the sea clear. */
export function paintOverview(ctx: Ctx): void {
  ctx.fillStyle = hex(CITY_SAND);
  for (const beach of SHALLOWS_BEACHES) ctx.fill(outlinePath(beach.shore));
  for (let r = 0; r < CITY_MAP.height; r++) {
    for (let c = 0; c < CITY_MAP.width; c++) {
      const tile = surfaceAt(c, r);
      if (isShallowsBeach(c, r) || seafrontColumn(c)?.deck === r) continue;
      if (isWater(tile)) {
        for (const corner of coastTileCorners(c, r)) {
          const { dry, vertex } = corner;
          ctx.fillStyle = hex(cityGroundColor(dry.tile, dry.c, dry.r));
          const path = cornerPath(corner);
          path.lineTo(vertex.x, vertex.y);
          ctx.fill(path);
        }
      } else {
        ctx.fillStyle = hex(cityGroundColor(tile, c, r));
        if (coastTileCorners(c, r).length === 0) ctx.fillRect(c - 0.025, r - 0.025, 1.05, 1.05);
        else ctx.fill(outlinePath(coastTileOutline(c, r)));
      }
    }
  }
  paintWaterfrontSand(ctx, 0, 0, CITY_MAP.width, false);
  paintHarborTimber(ctx, 0, 0, CITY_MAP.width, false);
}

// How far from land, in tiles, the sea reaches its deepest blue.
const SEA_DEPTH_TILES = 5;
let seaColors: HTMLCanvasElement | null = null;

/** The sea's colour over the whole map, one pixel a tile with a one-tile border, so no seam shows between districts. */
export function seaLayer(): HTMLCanvasElement {
  if (seaColors !== null) return seaColors;
  const canvas = document.createElement('canvas');
  canvas.width = CITY_MAP.width + 2;
  canvas.height = CITY_MAP.height + 2;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const reach = SEA_DEPTH_TILES;
  for (let j = 0; j < canvas.height; j++) {
    for (let i = 0; i < canvas.width; i++) {
      const c = i - 1;
      const r = j - 1;
      const x = c + 0.5;
      const y = r + 0.5;
      let near = reach;
      let sandDistance = reach;
      for (let dr = -reach; dr <= reach; dr++) {
        for (let dc = -reach; dc <= reach; dc++) {
          const tc = c + dc;
          const tr = r + dr;
          const t = at(tc, tr);
          if (isWater(t)) continue;
          const distance = Math.max(0, Math.hypot(dc, dr) - 0.5);
          near = Math.min(near, distance);
          if (citySandAt(tc, tr, t)) sandDistance = Math.min(sandDistance, distance);
        }
      }
      const dShallows = shallowsShoreDistance(x, y);
      near = Math.min(near, dShallows);
      sandDistance = Math.min(sandDistance, dShallows);

      const dSeafront = seafrontBeachDistance(x, y);
      const inRiverMouth = c >= 63 && c <= 65 && y < 99.6;
      if (!inRiverMouth) {
        near = Math.min(near, dSeafront);
        sandDistance = Math.min(sandDistance, dSeafront);
      } else {
        // River water softly transitions from turquoise seafront mouth into river teal upstream.
        const mouthBlend = Math.max(0, 1 - (99.6 - y) / 3.5);
        sandDistance = Math.min(sandDistance, 3.6 - mouthBlend * 2.8);
      }

      const ripple = seabedRipple(x, y);
      const depth = Math.max(0, Math.min(1, (near - 0.1 + ripple * 0.4) / reach));
      const shallow = Math.max(0, Math.min(1, 1 - (sandDistance - 0.12 + ripple * 0.35) / 3.5));
      ctx.fillStyle = hex(coastalWaterColor(depth, shallow, coastalCaustic(x, y)));
      ctx.fillRect(i, j, 1, 1);
    }
  }
  seaColors = canvas;
  return canvas;
}

// The sea under the chunk's water tiles and its ring's, plus under curved Shallows edges so rounded corners stay crisp.
function seaUnderWater(ctx: Ctx, sea: HTMLCanvasElement, c0: number, r0: number, size: number): void {
  ctx.save();
  ctx.beginPath();
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) {
      if (isWater(surfaceAt(c, r)) || seafrontColumn(c)?.deck === r || isShallowsBeach(c, r) || (c === 40 && r >= 90 && r <= 96)) {
        ctx.rect(c - 0.01, r - 0.01, 1.02, 1.02);
      }
    }
  }
  ctx.clip();
  drawSea(ctx, sea);
  ctx.restore();
}

function drawSea(ctx: Ctx, sea: HTMLCanvasElement): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sea, -1, -1, sea.width, sea.height);
}

function linePath(points: readonly { x: number; y: number }[]): Path2D {
  const path = new Path2D();
  points.forEach(({ x, y }, i) => {
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  return path;
}

function outlinePath(points: readonly { x: number; y: number }[]): Path2D {
  const path = linePath(points);
  path.closePath();
  return path;
}

function paintHarborTimber(ctx: Ctx, c0: number, r0: number, size: number, detail = true): void {
  const path = new Path2D();
  const { left, top, width, height } = FERRY_LANDING;
  const includesLanding = left < c0 + size && left + width > c0 && top < r0 + size && top + height > r0;
  const bridges = seafrontBetween(c0, c0 + size - 1).filter(({ bridge, deck }) => bridge && deck - 2 < r0 + size && deck + 2 > r0);
  if (!includesLanding && bridges.length === 0) return;
  if (includesLanding) path.roundRect(left, top, width, height, 0.16);
  if (bridges.length > 0) {
    const edge = bridges.flatMap(({ edge }, i) => i === 0 ? edge : edge.slice(1));
    const inside = bridges.flatMap(({ inner }, i) => i === 0 ? inner : inner.slice(1));
    path.addPath(outlinePath([...edge, ...inside.reverse()]));
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(c0, r0, size, size);
  ctx.clip();
  ctx.fillStyle = hex(0xa68d73);
  ctx.fill(path);
  if (detail) {
    ctx.save();
    ctx.clip(path);
    for (const { c, deck } of seafrontBetween(c0, c0 + size - 1)) {
      if (!bridges.some((b) => b.c === c) && (!includesLanding || c + 1 <= left || c >= left + width)) continue;
      for (let rr = Math.max(r0, Math.min(deck - 2, Math.floor(top))); rr <= Math.max(deck + 1, Math.ceil(top + height)) && rr < r0 + size; rr++) {
        paintSurface(ctx, '=', c, rr, false);
      }
    }
    ctx.fillStyle = hex(0xa68d73, 0.48);
    ctx.fillRect(c0, r0, size, size);
    ctx.restore();
    ctx.strokeStyle = hex(0x766048, 0.78);
    ctx.lineWidth = 0.055;
    ctx.stroke(path);
  }
  ctx.restore();
}

function paintWaterfrontSand(ctx: Ctx, c0: number, r0: number, size: number, detail = true, staticFoam = false): void {
  const spots: { c: number; r: number; alpha: number }[] = [];
  const mask = new Path2D();
  const columns = seafrontBetween(c0, c0 + size - 1);
  // Build merged clockwise span polygons across non-bridge columns so adjacent strips never leave subpixel slits.
  let spanInner: Vec2[] = [];
  let spanEdge: Vec2[] = [];
  const flushSpan = (): void => {
    if (spanInner.length > 0 && spanEdge.length > 0) {
      mask.addPath(outlinePath([...spanInner, ...[...spanEdge].reverse()]));
    }
    spanInner = [];
    spanEdge = [];
  };
  for (const { c, deck, edge, inner, bridge } of columns) {
    const curb = seafrontRoadCurbRow(c);
    if (!bridge && deck - 2 < r0 + size && deck + 2 > r0) {
      const clampedInner = inner.map(({ x, y }) => ({
        x,
        y: curb !== undefined ? Math.max(y - 0.19, curb) : y - 0.19,
      }));
      spanInner.push(...(spanInner.length === 0 ? clampedInner : clampedInner.slice(1)));
      spanEdge.push(...(spanEdge.length === 0 ? edge : edge.slice(1)));
    } else {
      flushSpan();
    }
    for (let r = Math.max(r0, deck - 5); r <= deck + 1 && r < r0 + size; r++) {
      const inland = inlandSandAt(c, r, surfaceAt(c, r));
      if (inland) mask.addPath(outlinePath(coastTileOutline(c, r)));
      if (!inland && (bridge || r < deck - 2)) continue;
      spots.push({ c, r, alpha: inlandSandOpacity(c + 0.5, r + 0.5) });
    }
  }
  flushSpan();
  // Curved western headland wrap around c = 40 using STRICT clockwise winding so Path2D nonzero clip never cancels out.
  if (c0 <= 42 && c0 + size >= 39 && r0 <= 97 && r0 + size >= 89) {
    const westPoly = [
      { x: 40, y: 89.4 },
      { x: 42.2, y: 89.4 },
      { x: 42.2, y: 95.62 },
      ...[...WEST_HEADLAND_EDGE].reverse(),
    ];
    mask.addPath(outlinePath(westPoly));
    for (let r = Math.max(r0, 89); r <= 96 && r < r0 + size; r++) {
      spots.push({ c: 39, r, alpha: inlandSandOpacity(39.8, r + 0.5) });
    }
  }
  // Softly curved sandy banks around Saltmarket river mouth (c = 63..65) with clockwise winding.
  if (c0 <= 67 && c0 + size >= 62 && r0 <= 101 && r0 + size >= 96) {
    mask.addPath(outlinePath([{ x: 62.1, y: 96.2 }, { x: 63.02, y: 97.4 }, { x: 63.1, y: 99.1 }, { x: 63.08, y: 100.3 }, { x: 62.1, y: 100.3 }]));
    mask.addPath(outlinePath([{ x: 66.0, y: 97.4 }, { x: 66.9, y: 96.2 }, { x: 66.9, y: 100.3 }, { x: 65.92, y: 100.3 }, { x: 65.9, y: 99.1 }]));
  }
  if (spots.length === 0) return;
  const left = Math.min(...spots.map(({ c }) => c));
  const right = 1 + Math.max(...spots.map(({ c }) => c));
  const top = Math.min(...spots.map(({ r }) => r));
  const bottom = 1 + Math.max(...spots.map(({ r }) => r));
  const samples = 6;
  const pad = 1;
  const blend = document.createElement('canvas');
  blend.width = (right - left + pad * 2) * samples;
  blend.height = (bottom - top + pad * 2) * samples;
  const pixels = blend.getContext('2d');
  if (pixels === null) throw new Error('no 2d canvas');
  const data = pixels.createImageData(blend.width, blend.height);
  for (let j = 0; j < blend.height; j++) {
    const y = top - pad + (j + 0.5) / samples;
    for (let i = 0; i < blend.width; i++) {
      const x = left - pad + (i + 0.5) / samples;
      const offset = (j * blend.width + i) * 4;
      const grain = Math.sin(x * 4.1 + y * 5.3) * Math.sin(y * 2.2 - x * 3.4);
      const tone = mix(CITY_SAND, CITY_WET_SAND, wetSandAt(x, y));
      data.data[offset] = (tone >> 16) + grain * 3;
      data.data[offset + 1] = ((tone >> 8) & 255) + grain * 4;
      data.data[offset + 2] = (tone & 255) + grain * 3;
      data.data[offset + 3] = Math.round(255 * inlandSandOpacity(x, y));
    }
  }
  pixels.putImageData(data, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(c0 - 0.1, r0 - 0.1, size + 0.2, size + 0.2);
  ctx.clip();
  ctx.save();
  ctx.clip(mask);
  ctx.drawImage(blend, left - pad, top - pad, blend.width / samples, blend.height / samples);
  if (detail) {
    for (const { c, r, alpha } of spots) {
      if (alpha < 0.12) continue;
      ctx.globalAlpha = alpha * (1 - 0.55 * wetSandAt(c + 0.5, r + 0.5));
      paintBeachSandDetails(ctx, c, r, rng(c * 811 + r * 977));
    }
  }
  ctx.restore();

  // Clean dressed-stone coastal promenade kerbs + bollards where asphalt avenues meet the beach promenade.
  for (const { c } of columns) {
    const curb = seafrontRoadCurbRow(c);
    if (curb === undefined || curb < r0 || curb >= r0 + size) continue;
    ctx.fillStyle = hex(0xcfc5b4);
    ctx.fillRect(c - 0.01, curb - 0.2, 1.02, 0.22);
    ctx.fillStyle = hex(0x887d72);
    ctx.fillRect(c - 0.01, curb - 0.03, 1.02, 0.045);
    // Stone kerb slab joint & pedestrian crosswalk stripe before the beach.
    ctx.fillStyle = 'rgba(72,62,54,0.28)';
    ctx.fillRect(c + 0.49, curb - 0.2, 0.025, 0.22);
    ctx.fillStyle = 'rgba(255,248,230,0.68)';
    ctx.fillRect(c + 0.14, curb - 0.34, 0.72, 0.085);
    // Promenade stone bollards at road edges.
    for (const bx of [c + 0.08, c + 0.82]) {
      ctx.fillStyle = 'rgba(42,32,26,0.22)';
      ctx.beginPath();
      ctx.ellipse(bx + 0.04, curb - 0.06, 0.055, 0.028, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hex(0xbcb2a2);
      ctx.beginPath();
      ctx.arc(bx, curb - 0.11, 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hex(0xe8dfd0);
      ctx.beginPath();
      ctx.arc(bx - 0.01, curb - 0.125, 0.024, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft windblown sand drifting gently over the south lip of the kerb.
    const drift = ctx.createLinearGradient(c, curb - 0.12, c, curb + 0.16);
    drift.addColorStop(0, hex(CITY_SAND, 0));
    drift.addColorStop(1, hex(CITY_SAND, 0.85));
    ctx.fillStyle = drift;
    ctx.fillRect(c - 0.01, curb - 0.12, 1.02, 0.28);
  }

  if (detail) {
    // The shore is one long line, so a small square leaves out the foam that cannot reach it.
    const faraway = (x: number, y: number): boolean => staticFoam && (x < c0 - 2 || y < r0 - 2 || x > c0 + size + 2 || y > r0 + size + 2);
    paintCoastalSwash(ctx, seafrontShorePoints(), { closed: false, outwardSign: -1, skipAt: (x, y) => faraway(x, y) || seafrontSurfSkip(x, y), staticFoam });
  }
  ctx.restore();
}

/** The street and ferry share the textured sand and the small timber landings. */
export function cityFerrySand(scene: Phaser.Scene, origin: Vec2): Phaser.GameObjects.Image {
  const columns = seafrontBetween(0, CITY_MAP.width);
  const c0 = columns[0]?.c ?? 0;
  const c1 = (columns.at(-1)?.c ?? CITY_MAP.width - 1) + 1;
  const rows = columns.map(({ deck }) => deck);
  const r0 = Math.min(...rows) - 6;
  const r1 = Math.max(...rows) + 3;
  const left = P(c0, r1).x;
  const top = P(c0, r0).y;
  const width = P(c1, r0).x - left;
  const height = P(c1, r1).y - top;
  const scale = 0.46;
  const key = 'city-ferry-sand';
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    ctx.setTransform(TILE_W * scale / 2, TILE_H * scale / 2, -TILE_W * scale / 2, TILE_H * scale / 2, -left * scale, -top * scale);
    paintWaterfrontSand(ctx, c0, r0, c1 - c0);
    paintHarborTimber(ctx, c0, r0, c1 - c0);
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.image(left - origin.x, top - origin.y, key).setOrigin(0).setScale(1 / scale);
}

function paintShallowsShore(ctx: Ctx, c0: number, r0: number, size: number, staticFoam: boolean): void {
  const nearBridge = (x: number, y: number): boolean => {
    for (const dy of [-0.55, 0.55]) {
      for (const dx of [-0.55, 0.55]) {
        if (at(Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
      }
    }
    return false;
  };
  for (const beach of SHALLOWS_BEACHES) {
    const b = beach.box;
    if (b.c1 < c0 - 2 || b.r1 < r0 - 2 || b.c0 > c0 + size + 1 || b.r0 > r0 + size + 1) continue;
    const shore = outlinePath(beach.shore);
    ctx.save();
    ctx.clip(shore);
    for (let r = Math.max(r0 - 1, b.r0 - 1); r <= Math.min(r0 + size, b.r1 + 1); r++) {
      for (let c = Math.max(c0 - 1, b.c0 - 1); c <= Math.min(c0 + size, b.c1 + 1); c++) {
        paintCitySand(ctx, c, r, rng(c * 7919 + r * 104729));
      }
    }
    ctx.restore();
    paintCoastalSwash(ctx, beach.shore, { closed: true, skipAt: nearBridge, staticFoam });
  }
}

function paintBridgesPass(ctx: Ctx, c0: number, r0: number, size: number): void {
  const isBridgeTile = (c: number, r: number): boolean =>
    at(c, r) === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true);
  for (let r = r0 - 2; r <= r0 + size + 1; r++) {
    for (let c = c0 - 2; c <= c0 + size + 1; c++) {
      if (isBridgeTile(c, r)) paintBridgeWaterShadow(ctx, CITY_MAP, c, r, isBridgeTile);
    }
  }
  for (let r = r0 - 1; r <= r0 + size; r++) {
    for (let c = c0 - 1; c <= c0 + size; c++) {
      if (!isBridgeTile(c, r)) continue;
      paintBridgeDeck(
        ctx,
        CITY_MAP,
        c,
        r,
        rng(c * 7919 + r * 104729),
        bridgeKindAt(CITY_MAP, c, r),
        CITY_SAND,
        (t) => t === '.' || t === ',' || t === 'T',
      );
    }
  }
}

// True where a tile only gets waves: open water, and the Shallows' beaches before their sand goes on top.
const wavesAt = (c: number, r: number): boolean => isWater(surfaceAt(c, r)) || (isShallowsBeach(c, r) && at(c, r) !== '=');

function paintTile(ctx: Ctx, c: number, r: number, plan: boolean): void {
  if (seafrontColumn(c)?.deck === r) return;
  if (isShallowsBeach(c, r) && at(c, r) !== '=') {
    paintWaves(ctx, c, r, rng(c * 7919 + r * 104729));
    return;
  }
  const tile = surfaceAt(c, r);
  paintSurface(ctx, tile, c, r, citySandAt(c, r, tile), plan);
}

// Paints one kind of ground over a tile; the coast pass also uses it to fill half a tile with its neighbour's ground.
function paintSurface(ctx: Ctx, t: string, c: number, r: number, sand: boolean, plan = false): void {
  const rand = rng(c * 7919 + r * 104729);
  const tile = (color: number): void => {
    ctx.fillStyle = hex(color);
    ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
  };
  if (isWater(t)) {
    paintWaves(ctx, c, r, rand);
    return;
  }
  if (sand) {
    paintCitySand(ctx, c, r, rand);
    return;
  }
  if (t === '=') {
    const water = [at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)].includes('~');
    tile(0x5a3c30);
    paintPlanks(ctx, c, r, rand, water);
    return;
  }
  if (t === ':') {
    paintRoad(ctx, c, r, rand, plan);
    return;
  }
  if (parkGround(t, c, r)) {
    paintGrass(ctx, c, r, rand);
    return;
  }
  if (tipGroundAt(c, r) === 'floor' || t === 'd') paintTipTile(ctx, c, r);
  else paintPavement(ctx, c, r, rand, pavementColor(c, r), plan);
}

function paintCitySand(ctx: Ctx, c: number, r: number, rand: () => number): void {
  ctx.fillStyle = hex(jitter(CITY_SAND, rand, 0.035));
  ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
  paintBeachSandDetails(ctx, c, r, rand);
}

// How large a speck in asphalt or paving is when seen from close by, in tiles.
const GRIT = 0.007;

// Pavement: slabs in a half-tile grid with worn joints, and a raised kerb where it meets the road.
function paintPavement(ctx: Ctx, c: number, r: number, rand: () => number, base: number, plan: boolean): void {
  ctx.fillStyle = hex(base);
  ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = hex(jitter(base, rand, 0.05));
      ctx.fillRect(c + i * 0.5 - 0.005, r + j * 0.5 - 0.005, 0.51, 0.51);
    }
  }
  if (!plan) {
    ctx.strokeStyle = hex(shade(base, 0.22), 0.6);
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.moveTo(c + 0.5, r);
    ctx.lineTo(c + 0.5, r + 1);
    ctx.moveTo(c, r + 0.5);
    ctx.lineTo(c + 1, r + 0.5);
    ctx.stroke();
  }
  const speck = plan ? GRIT : 0.02;
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(40,30,40,0.08)';
    ctx.fillRect(c + rand(), r + rand(), speck, speck);
  }
  if (rand() < 0.06) {
    ctx.fillStyle = 'rgba(60,50,60,0.08)';
    ctx.beginPath();
    ctx.ellipse(c + 0.3 + rand() * 0.4, r + 0.3 + rand() * 0.4, 0.14, 0.09, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

// True where paintSurface lays paving, the only ground that gets a kerb or a quay edge.
function isPavement(c: number, r: number): boolean {
  if (seafrontColumn(c)?.deck === r || (isShallowsBeach(c, r) && at(c, r) !== '=')) return false;
  const t = surfaceAt(c, r);
  return !isWater(t) && !citySandAt(c, r, t) && t !== '=' && t !== ':' && tipGroundAt(c, r) !== 'floor' && !parkGround(t, c, r);
}


// Continuous natural coastal meadow turf with organic tone variation, blades and occasional wildflowers.
function paintGrass(ctx: Ctx, c: number, r: number, rand: () => number): void {
  const wave = 0.5 + 0.28 * Math.sin(c * 0.37 + r * 0.29) + 0.22 * Math.cos(c * 0.21 - r * 0.43);
  const base = mix(0x78a152, 0x91b866, wave);
  ctx.fillStyle = hex(jitter(base, rand, 0.035));
  ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(62,102,44,0.14)' : 'rgba(202,226,148,0.14)';
    ctx.beginPath();
    ctx.ellipse(c + rand(), r + rand(), 0.08 + rand() * 0.14, 0.05 + rand() * 0.08, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(50,88,38,0.3)' : 'rgba(220,236,184,0.26)';
    ctx.fillRect(c + rand(), r + rand(), 0.014, 0.042);
  }
  if (rand() < 0.14) {
    ctx.fillStyle = ['#ffd27a', '#ff98a4', '#fff8ec'][Math.floor(rand() * 3)] ?? '#fff';
    for (let i = 0; i < 4; i++) ctx.fillRect(c + rand(), r + rand(), 0.036, 0.036);
  }
}

// Directional coastal swells, trough shadows and glints on top of the optical sea layer.
function paintWaves(ctx: Ctx, c: number, r: number, rand: () => number): void {
  const inRiver = c >= 63 && c <= 65 && r < 98;
  const nearShore = shallowsShoreDistance(c + 0.5, r + 0.5) < 3.4 || seafrontBeachDistance(c + 0.5, r + 0.5) < 3.4;
  if (inRiver) {
    ctx.lineCap = 'round';
    if (rand() < 0.48) {
      ctx.strokeStyle = 'rgba(220,245,252,0.14)';
      ctx.lineWidth = 0.016;
      const x = c + 0.18 + rand() * 0.6;
      const y = r + 0.15 + rand() * 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - 0.03, y + 0.2, x + 0.02, y + 0.42);
      ctx.stroke();
    }
    return;
  }
  paintCoastalWaterTile(ctx, c, r, rand, nearShore ? 0.55 : 0.12);
}

function paintCoastEdges(ctx: Ctx, c: number, r: number, foam: boolean): void {
  const inRiver = c >= 63 && c <= 65 && r < 98;
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const nc = c + dc;
    const nr = r + dr;
    const edge = at(nc, nr);
    if (isWater(edge) || isShallowsBeach(nc, nr) || isSeafrontDeck(nc, nr)) continue;
    if (nc === 40 && nr >= 90 && nr <= 97) continue;
    const [a, b] = coastEdge(c + Math.max(0, dc), r + Math.max(0, dr), dc !== 0);
    if (edge === '=') {
      const shade = ctx.createLinearGradient(a.x, a.y, a.x - dc * 0.3, a.y - dr * 0.3);
      shade.addColorStop(0, 'rgba(8,28,48,0.45)');
      shade.addColorStop(1, 'rgba(8,28,48,0)');
      ctx.fillStyle = shade;
      if (dc !== 0) ctx.fillRect(a.x - Math.max(0, dc) * 0.3, a.y, 0.3, b.y - a.y);
      else ctx.fillRect(a.x, a.y - Math.max(0, dr) * 0.3, b.x - a.x, 0.3);
      ctx.strokeStyle = '#4a3026';
      ctx.lineWidth = 0.065;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      continue;
    }
    if (inRiver) {
      // Dressed riverside retaining lip + soft bank reflection + lush waterside reeds on grass banks.
      const bank = ctx.createLinearGradient(a.x, a.y, a.x - dc * 0.34, a.y - dr * 0.34);
      bank.addColorStop(0, 'rgba(14,38,44,0.42)');
      bank.addColorStop(1, 'rgba(14,38,44,0)');
      ctx.fillStyle = bank;
      if (dc !== 0) ctx.fillRect(a.x - Math.max(0, dc) * 0.34, a.y, 0.34, b.y - a.y);
      else ctx.fillRect(a.x, a.y - Math.max(0, dr) * 0.34, b.x - a.x, 0.34);

      const grassBank = edge === ',';
      ctx.strokeStyle = grassBank ? '#6b7e54' : '#7b736d';
      ctx.lineWidth = 0.085;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Stone embankment joints & subtle sunlit cope highlight.
      ctx.strokeStyle = grassBank ? '#91a470' : '#9c9288';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(a.x + dc * 0.02, a.y + dr * 0.02);
      ctx.lineTo(b.x + dc * 0.02, b.y + dr * 0.02);
      ctx.stroke();

      // Occasional waterside reeds & smooth pebbles on grass banks.
      const rBank = rng(c * 313 + r * 977 + dc * 17 + dr * 29);
      if (grassBank && rBank() < 0.72) {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const reeds = 2 + Math.floor(rBank() * 3);
        for (let k = 0; k < reeds; k++) {
          const t = 0.15 + (k / reeds) * 0.7 + rBank() * 0.08;
          const rx = a.x + (b.x - a.x) * t + dc * 0.06;
          const ry = a.y + (b.y - a.y) * t + dr * 0.06;
          ctx.fillStyle = 'rgba(72,96,52,0.55)';
          ctx.beginPath();
          ctx.ellipse(rx, ry, 0.055 * (dc !== 0 ? 1 : len), 0.04, 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      continue;
    }
    if (!foam) continue;
    for (const [off, alpha, width] of [[0.02, 0.42, 0.032], [0.16, 0.16, 0.018]] as const) {
      const ax = a.x - dc * off;
      const ay = a.y - dr * off;
      const bx = b.x - dc * off;
      const by = b.y - dr * off;
      ctx.strokeStyle = hex(0xf0fcff, alpha);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + bx) * 0.5 - dc * 0.038, (ay + by) * 0.5 - dr * 0.038, bx, by);
      ctx.stroke();
    }
  }
}

function cornerPath({ from, vertex, to }: CoastCorner): Path2D {
  const path = new Path2D();
  path.moveTo(from.x, from.y);
  path.quadraticCurveTo(vertex.x, vertex.y, to.x, to.y);
  return path;
}

function paintCoastCorner(ctx: Ctx, sea: HTMLCanvasElement | null, corner: CoastCorner): void {
  const { dry, from, to, vertex } = corner;
  const curve = cornerPath(corner);
  const patch = new Path2D(curve);
  if (corner.water) patch.lineTo(vertex.x, vertex.y);
  else {
    // The base tile bleeds a little to cover texture seams. Clear that bleed at the rounded tip.
    const x = vertex.x - Math.sign(from.x - vertex.x) * 0.035;
    const y = vertex.y - Math.sign(to.y - vertex.y) * 0.035;
    patch.lineTo(x, to.y);
    patch.lineTo(x, y);
    patch.lineTo(from.x, y);
  }
  patch.closePath();
  ctx.save();
  ctx.clip(patch);
  if (corner.water) paintSurface(ctx, dry.tile, corner.c, corner.r, citySandAt(dry.c, dry.r, dry.tile), sea === null);
  else if (sea === null) ctx.clearRect(corner.c - 1, corner.r - 1, 3, 3);
  else drawSea(ctx, sea);
  ctx.restore();
  const dock = dry.tile === '=';
  if (sea === null && !dock) return;
  ctx.strokeStyle = dock ? '#4a3026' : hex(0xf0fcff, 0.45);
  ctx.lineWidth = dock ? 0.065 : 0.035;
  ctx.stroke(curve);
}

// Asphalt with grain, darker tyre lanes, white edge lines, the odd crack, drain and manhole, and zebra crossings.
function paintRoad(ctx: Ctx, c: number, r: number, rand: () => number, plan: boolean): void {
  // Broad, slow tone changes read as real asphalt: patched, sun-bleached and worn unevenly.
  const wave = 0.5 + 0.3 * Math.sin(c * 0.23 + r * 0.31) + 0.2 * Math.cos(c * 0.41 - r * 0.17);
  ctx.fillStyle = hex(jitter(mix(0x47464d, 0x57555c, wave), rand, 0.02));
  ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
  const speck = plan ? GRIT : 0.018;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.07)';
    ctx.fillRect(c + rand(), r + rand(), speck, speck);
  }
  const rowRoad = isRoadRow(r);
  const colRoad = isRoadCol(c);
  if (rowRoad && colRoad) {
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.beginPath();
    ctx.ellipse(c + 0.5, r + 0.5, 0.45, 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Tyres wear two darker strips down each lane.
  ctx.fillStyle = 'rgba(20,15,25,0.1)';
  for (const k of [0.28, 0.72]) {
    if (rowRoad) ctx.fillRect(c, r + k - 0.06, 1, 0.12);
    else ctx.fillRect(c + k - 0.06, r, 0.12, 1);
  }
  if (rand() < 0.08) {
    ctx.strokeStyle = 'rgba(20,15,25,0.35)';
    ctx.lineWidth = 0.012;
    let x = c + 0.2 + rand() * 0.6;
    let y = r + 0.2 + rand() * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 4; i++) {
      x += (rand() - 0.5) * 0.18;
      y += (rand() - 0.5) * 0.18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  if (rand() < 0.035) {
    const mx = c + 0.5;
    const my = r + 0.5;
    ctx.fillStyle = hex(0x3a3640);
    ctx.beginPath();
    ctx.arc(mx, my, 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,150,160,0.5)';
    ctx.lineWidth = 0.015;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, 0.08, 0, Math.PI * 2);
    ctx.stroke();
  }
  const nearJunctionCol = ROAD_COLS.some((c0) => c === c0 - 1 || c === c0 + 2);
  const nearJunctionRow = ROAD_ROWS.some((r0) => r === r0 - 1 || r === r0 + 2);
  // Road paint is drawn as vectors (drawStreetMarkings); only a drain grate now and then belongs to the asphalt.
  if ((rowRoad && nearJunctionCol) || (colRoad && nearJunctionRow)) return;
  if (rand() < 0.06) {
    ctx.fillStyle = hex(0x2e2a33);
    const g0 = rowRoad ? [c + 0.35, ROAD_ROWS.includes(r) ? r + 0.01 : r + 0.93, 0.3, 0.06] : [ROAD_COLS.includes(c) ? c + 0.01 : c + 0.93, r + 0.35, 0.06, 0.3];
    ctx.fillRect(g0[0] ?? c, g0[1] ?? r, g0[2] ?? 0, g0[3] ?? 0);
  }
}

const KERB = { width: 0.13, drop: 3, top: 0xd6cfc2, east: 0x9d9488, south: 0xb3aa9d, joint: 0xa89f92, quay: 0x8a8090 } as const;

// One raised kerb stone along the edge from a pavement tile to the road; the drop shows where the road faces the viewer.
function drawKerb(g: G, c: number, r: number, dc: number, dr: number, top: number): void {
  const w = KERB.width;
  const [x0, x1] = dc === 1 ? [c + 1 - w, c + 1] : dc === -1 ? [c, c + w] : [c, c + 1];
  const [y0, y1] = dr === 1 ? [r + 1 - w, r + 1] : dr === -1 ? [r, r + w] : [r, r + 1];
  fan(g, top, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
  g.lineStyle(1 * ART_SCALE, KERB.joint, 0.7);
  for (const k of [0.5, 1]) {
    const a = dc !== 0 ? P(x0, r + k) : P(c + k, y0);
    const b = dc !== 0 ? P(x1, r + k) : P(c + k, y1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
  if (dc === 1) fan(g, KERB.east, [P(c + 1, r, 0), P(c + 1, r + 1, 0), P(c + 1, r + 1, -KERB.drop), P(c + 1, r, -KERB.drop)]);
  else if (dr === 1) fan(g, KERB.south, [P(c, r + 1, 0), P(c + 1, r + 1, 0), P(c + 1, r + 1, -KERB.drop), P(c, r + 1, -KERB.drop)]);
  else {
    // The far side's drop is hidden, so a darker gutter along the road marks the step and covers the ground seam.
    const g0 = 0.07;
    if (dc === -1) fan(g, 0x3b3a41, [P(c - g0, r), P(c, r), P(c, r + 1), P(c - g0, r + 1)], 0.92);
    else fan(g, 0x3b3a41, [P(c, r - g0), P(c + 1, r - g0), P(c + 1, r), P(c, r)], 0.92);
    const a = P(c, r);
    const b = dc === -1 ? P(c, r + 1) : P(c + 1, r);
    g.lineStyle(1.4 * ART_SCALE, 0x2e2a33, 0.8);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}

// Lane lines, kerb lines and zebra crossings on one road tile.
function drawRoadPaint(g: G, c: number, r: number): void {
  const rowRoad = isRoadRow(r);
  const colRoad = isRoadCol(c);
  if (rowRoad && colRoad) return;
  const quad = (x0: number, y0: number, x1: number, y1: number, color: number, alpha: number): void => {
    fan(g, color, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], alpha);
  };
  const zebra = 0xf3efe6;
  if (rowRoad && ROAD_COLS.some((c0) => c === c0 - 1 || c === c0 + 2)) {
    for (let i = 0; i < 4; i++) quad(c + 0.1, r + 0.08 + i * 0.25, c + 0.9, r + 0.2 + i * 0.25, zebra, 0.92);
    return;
  }
  if (colRoad && ROAD_ROWS.some((r0) => r === r0 - 1 || r === r0 + 2)) {
    for (let i = 0; i < 4; i++) quad(c + 0.08 + i * 0.25, r + 0.1, c + 0.2 + i * 0.25, r + 0.9, zebra, 0.92);
    return;
  }
  const edge = 0xf2eee4;
  if (rowRoad) {
    const y = ROAD_ROWS.includes(r) ? r + 0.1 : r + 0.855;
    quad(c, y, c + 1, y + 0.045, edge, 0.8);
    if (ROAD_ROWS.includes(r) && c % 2 === 0) quad(c + 0.1, r + 0.95, c + 0.7, r + 1.05, 0xffcf6a, 0.92);
  } else {
    const x = ROAD_COLS.includes(c) ? c + 0.1 : c + 0.855;
    quad(x, r, x + 0.045, r + 1, edge, 0.8);
    if (ROAD_COLS.includes(c) && r % 2 === 0) quad(c + 0.95, r + 0.1, c + 1.05, r + 0.7, 0xffcf6a, 0.92);
  }
}

/** Kerbs, quay edges and road paint for one chunk, as vectors so they stay sharp at every zoom (the ground is half-resolution). */
export function drawStreetMarkings(g: G, cx: number, cy: number): void {
  const c0 = cx * CHUNK;
  const r0 = cy * CHUNK;
  for (let r = r0; r < r0 + CHUNK; r++) {
    for (let c = c0; c < c0 + CHUNK; c++) {
      // Where beach sand drifts over the end of a road, the paint is buried with it.
      if (seafrontColumn(c) !== undefined && inlandSandOpacity(c + 0.5, r + 0.5) > 0.2) continue;
      if (surfaceAt(c, r) === ':' && seafrontColumn(c)?.deck !== r) {
        drawRoadPaint(g, c, r);
        continue;
      }
      if (!isPavement(c, r)) continue;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = at(c + dc, r + dr);
        if (next === ':') drawKerb(g, c, r, dc, dr, KERB.top);
        else if (next === '~') drawKerb(g, c, r, dc, dr, KERB.quay);
      }
    }
  }
}

// Sun from the west, as on the citadel, so buildings throw their shadows east across the ground.
const SHADOW = { dirX: 1, dirY: 0.18, perHeight: 1 / 110, maxTiles: 5, color: 'rgba(36,24,64,0.26)', occlusion: 'rgba(36,24,64,0.2)' };

/** Each building's shadow on the ground of a square of tiles, and a dark seam where its walls meet it. */
export function paintShadows(ctx: Ctx, c0: number, r0: number, size: number): void {
  const reach = SHADOW.maxTiles + 1;
  for (const bld of CITY_BUILDINGS) {
    const { box } = bld;
    // The gatehouse is a fenced lot of small things, which throw their own.
    if (bld.kind === 'gatehouse') continue;
    if (box.c1 < c0 - reach || box.c0 > c0 + size || box.r1 < r0 - reach || box.r0 > r0 + size) continue;
    const len = Math.min(SHADOW.maxTiles, bld.height * SHADOW.perHeight);
    const dx = SHADOW.dirX * len;
    const dy = SHADOW.dirY * len;
    const [x0, y0, x1, y1] = [box.c0 + 0.05, box.r0 + 0.05, box.c1 + 0.95, box.r1 + 0.95];
    ctx.fillStyle = SHADOW.color;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1 + dx, y0 + dy);
    ctx.lineTo(x1 + dx, y1 + dy);
    ctx.lineTo(x0 + dx, y1 + dy);
    ctx.lineTo(x0, y1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = SHADOW.occlusion;
    ctx.lineWidth = 0.18;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
}

// ---------- Buildings ----------

const WALLS: Readonly<Record<DistrictId, readonly number[]>> = {
  gullmoor: [0x8e8070, 0x7a6e62],
  mint: [0xe8dcc6, 0xd9c8a8, 0xcbb8a0],
  heights: [0xf0e4cc, 0xe6d2b0, 0xd8c4c8],
  docks: [0x9a6a52, 0x6f7e88, 0xa88a5a, 0x7a8a6e],
  council: [0xd8ccbc, 0xc0b4aa, 0xb8c0c8],
  signet: [0x9fb0c0, 0x8a98a8, 0xb8c4cc, 0xc8b8a8],
  saltmarket: [0xf2c6a0, 0x9fd6c8, 0xf4e0a8, 0xe8a8a0],
  lowtide: [0xe8c8a8, 0xc8d8c0, 0xd8c0d8, 0xf0dcb8],
  shallows: [0xf4ecdc, 0xd8ecf0],
};
const ROOFS: Readonly<Record<DistrictId, readonly number[]>> = {
  gullmoor: [0x5a5048],
  mint: [0x6a7a8a, 0x5a6a5e],
  heights: [0x8a4e46, 0x5a6a5e, 0x4a5a6e],
  docks: [0x6e6a72, 0x8a6a52],
  council: [0x5a6070, 0x707884],
  signet: [0x4a5868, 0x5a6878],
  saltmarket: [0xc0604a, 0x3fa7b5, 0xd8a040],
  lowtide: [0xb0604a, 0x5a6a8e, 0x6e8a5a],
  shallows: [0x3fa7b5, 0xc0604a],
};
const pick = (list: readonly number[], seed: number): number => list[seed % list.length] ?? list[0] ?? 0xcccccc;

// The front corner a building sorts by, in tile units (c + r).
export const buildingFront = (b: Box): number => b.c1 + 1 + b.r1 + 1;

// A grid of windows on the two faces you see, lit at random like a city at dusk: each a frame round a crossed pane with a
// glint, over a sill. `skip` leaves out the ones a door stands in front of.
function windows(g: G, b: Box, z0: number, h: number, seed: number, glass: number, frame: number, skip: (x: number, z: number) => boolean = () => false): void {
  const rand = rng(seed * 31 + 7);
  const floors = Math.max(1, Math.floor((h - 18) / 30));
  const front = b.r1 + 1 + 0.01;
  const side = b.c1 + 1 + 0.01;
  const pane = (at: (u: number, z: number) => ReturnType<typeof P>, u: number, z: number, color: number, alpha: number, trim: number): void => {
    const quad = (u0: number, u1: number, low: number, high: number, paint: number, a = 1): void => {
      fan(g, paint, [at(u0, low), at(u1, low), at(u1, high), at(u0, high)], a);
    };
    quad(u - 0.035, u + 0.315, z - 1.4, z + 17.4, trim);
    quad(u, u + 0.28, z, z + 16, color, alpha);
    fan(g, 0xf3f6df, [at(u, z + 8), at(u + 0.28, z + 12.5), at(u + 0.28, z + 15), at(u, z + 10.5)], 0.22);
    quad(u + 0.128, u + 0.152, z, z + 16, trim);
    quad(u, u + 0.28, z + 10.2, z + 11.2, trim);
    quad(u - 0.055, u + 0.335, z - 3.2, z - 1.2, shade(trim, 0.16));
  };
  for (let f = 0; f < floors; f++) {
    const z = z0 + 14 + f * 30;
    for (let x = b.c0 + 0.3; x < b.c1 + 0.8; x += 0.55) {
      const on = rand() < 0.35;
      if (!skip(x + 0.14, z)) pane((u, up) => P(u, front, up), x, z, on ? 0xffd27a : glass, on ? 1 : 0.9, frame);
    }
    for (let y = b.r0 + 0.3; y < b.r1 + 0.8; y += 0.55) {
      const on = rand() < 0.3;
      pane((u, up) => P(side, u, up), y, z, on ? lit(0xffd27a, 0.1) : shade(glass, 0.15), on ? 1 : 0.9, shade(frame, 0.3));
    }
  }
}

function flatRoof(g: G, b: Box, z: number, roof: number, seed: number): void {
  const x0 = b.c0 + 0.05;
  const y0 = b.r0 + 0.05;
  const x1 = b.c1 + 0.95;
  const y1 = b.r1 + 0.95;
  // Parapet, then plant boxes and a water tank on bigger roofs.
  prism(g, x0, y0, x1, y1, z, 6, shade(roof, 0.1), roof);
  const rand = rng(seed * 13 + 1);
  if (x1 - x0 > 2 && y1 - y0 > 2) {
    prism(g, x0 + 0.5, y0 + 0.5, x0 + 1.1, y0 + 1.0, z + 6, 12, 0x9a9aa0, 0xb8b8c0);
    if (rand() < 0.5) {
      prism(g, x1 - 1.2, y0 + 0.6, x1 - 0.6, y0 + 1.2, z + 6, 22, 0x8a5a3a, 0xa86a40);
    }
  }
}

function hipRoof(g: G, b: Box, z: number, roof: number, rise: number): void {
  const o = 0.12;
  const x0 = b.c0 - o;
  const y0 = b.r0 - o;
  const x1 = b.c1 + 1 + o;
  const y1 = b.r1 + 1 + o;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const ridge = Math.max(0, (x1 - x0 - (y1 - y0)) / 2);
  const a = P(cx - ridge, cy, z + rise);
  const bb = P(cx + ridge, cy, z + rise);
  fan(g, shade(roof, 0.25), [P(x0, y0, z), P(x1, y0, z), bb, a]);
  fan(g, shade(roof, 0.1), [P(x0, y0, z), P(x0, y1, z), a]);
  fan(g, lit(roof, 0.12), [P(x0, y1, z), P(x1, y1, z), bb, a]);
  fan(g, roof, [P(x1, y0, z), P(x1, y1, z), bb]);
}

type Entrance = NonNullable<ReturnType<typeof doorBySeed>>;

// The mint's dome is drawn this many tiles wide for each unit of its radius.
const DOME_TILES = 0.9 * Math.SQRT1_2;

interface DoorStyle {
  readonly half: number;
  readonly height: number;
  readonly leaf: number;
  readonly frame: number;
  readonly finish: 'panelled' | 'glazed' | 'divided' | 'sliding' | 'planked' | 'bronze';
  readonly double?: boolean;
  readonly pane?: number;
  readonly crown?: 'round' | 'pointed';
  readonly inset?: number;
  readonly bottom?: number;
}

const SHOP_DOORS: Readonly<Record<ShopTrade, DoorStyle>> = {
  tailor: { half: 0.32, height: 38, leaf: 0x6e304d, frame: 0xdbb77a, finish: 'divided', pane: 0xffd89e },
  barber: { half: 0.34, height: 39, leaf: 0x24467c, frame: 0xe6e8dc, finish: 'glazed', pane: 0x9ddce6 },
  hats: { half: 0.32, height: 38, leaf: 0x315943, frame: 0xb78d58, finish: 'panelled' },
  surf: { half: 0.57, height: 37, leaf: 0x278087, frame: 0xe8e2cb, finish: 'sliding', pane: 0xade9e1, double: true },
  cafe: { half: 0.55, height: 39, leaf: 0x9b4e38, frame: 0xf1cf92, finish: 'divided', pane: 0xffca8e, double: true },
};

const HOUSE_DOORS = [0x784933, 0x425a6b, 0x52644d, 0x82464e];
const BUILDING_DOOR_STYLES: Readonly<Partial<Record<CityBuilding['kind'], DoorStyle>>> = {
  house: { half: 0.29, height: 38, leaf: 0x784933, frame: 0xddcbb0, finish: 'panelled', inset: 0.135 },
  mansion: { half: 0.41, height: 43, leaf: 0x59382b, frame: 0xe1ca9b, finish: 'panelled', double: true, inset: 0.135 },
  office: { half: 0.45, height: 43, leaf: 0x364b5c, frame: 0xaebbc2, finish: 'glazed', pane: 0x9eafb3 },
  mintHall: { half: 0.73, height: 58, leaf: 0x556555, frame: 0xd7b368, finish: 'bronze', double: true, crown: 'round', inset: 0.54, bottom: 14 },
  cityHall: { half: 0.71, height: 62, leaf: 0x3e5762, frame: 0xead5aa, finish: 'divided', pane: 0xffcf89, double: true, crown: 'round' },
  chapel: { half: 0.52, height: 69, leaf: 0x5f3b32, frame: 0xcba68a, finish: 'planked', double: true, crown: 'pointed' },
  hospital: { half: 0.84, height: 47, leaf: 0x377587, frame: 0xcbdde0, finish: 'sliding', pane: 0xb5e7e7, double: true },
  fishMarket: { half: 0.68, height: 50, leaf: 0x496f77, frame: 0xe0ca9f, finish: 'planked', pane: 0xffd58f, double: true },
  arcade: { half: 0.58, height: 49, leaf: 0x35234e, frame: 0xff79c5, finish: 'glazed', pane: 0x8fd7df, double: true },
};

const facesSouth = (door: Entrance): boolean => door.at.y > door.building.box.r1 + 1;

// The wall and pavement marker use the entrance the room accepts, regardless of door style.
function drawFacadeDoor(g: G, b: CityBuilding): void {
  const door = frontDoorBySeed(b.seed);
  const style = b.kind === 'shop' ? SHOP_DOORS[shopTradeOf(b.seed)] : BUILDING_DOOR_STYLES[b.kind];
  if (door === null || style === undefined) return;
  const { half, height, bottom = 0, inset = 0.035, frame, crown } = style;
  const leaf = b.kind === 'house' ? pick(HOUSE_DOORS, b.seed) : style.leaf;
  const south = facesSouth(door);
  const plane = (south ? b.box.r1 : b.box.c1) + 1 - inset;
  const point = (u: number, z: number): ReturnType<typeof P> => south ? P(door.at.x + u, plane, bottom + z) : P(plane, door.at.y + u, bottom + z);
  const panel = (left: number, right: number, low: number, high: number, color: number): void => {
    fan(g, color, [point(left, low), point(right, low), point(right, high), point(left, high)]);
  };
  const top = height - (crown === 'pointed' ? 23 : crown === 'round' ? 14 : 0);
  panel(-half - 0.035, half + 0.035, 0, top, 0x30262b);
  panel(-half, half, 2, top - (crown === undefined ? 2 : 0), frame);
  if (crown === 'round') {
    const arch = (width: number, rise: number) => Array.from({ length: 13 }, (_, i) => {
      const a = (i * Math.PI) / 12;
      return point(Math.cos(a) * width, top + Math.sin(a) * rise);
    });
    fan(g, frame, arch(half, height - top));
    fan(g, style.pane ?? shade(leaf, 0.28), arch(half - 0.055, height - top - 4));
    panel(-0.025, 0.025, top, height - 4, shade(frame, 0.25));
  } else if (crown === 'pointed') {
    fan(g, frame, [point(-half, top), point(-half * 0.72, top + 11), point(0, height), point(half * 0.72, top + 11), point(half, top)]);
    fan(g, shade(leaf, 0.25), [point(-half + 0.075, top), point(-half * 0.56, top + 10), point(0, height - 6), point(half * 0.56, top + 10), point(half - 0.075, top)]);
  }
  const leaves: readonly (readonly [number, number])[] = style.double === true ? [[-half + 0.05, -0.02], [0.02, half - 0.05]] : [[-half + 0.05, half - 0.05]];
  for (const [left, right] of leaves) {
    const a = left + 0.045;
    const b = right - 0.045;
    const mid = (a + b) / 2;
    panel(left, right, 3, top - 3, shade(leaf, 0.27));
    panel(left + 0.015, right - 0.015, 4, top - 4, leaf);
    const finish = style.finish;
    if (finish === 'glazed' || finish === 'divided' || finish === 'sliding') {
      const sill = finish === 'sliding' ? 6 : 16;
      const head = top - 7;
      panel(a, b, sill, head, style.pane ?? 0xffd89e);
      fan(g, 0xfff5dc, [point(a, head - 8), point(a, head - 4), point(b, head - 1), point(b, head - 5)], 0.65);
      if (finish === 'divided') panel(mid - 0.014, mid + 0.014, sill, head, leaf);
      if (finish !== 'glazed') panel(a, b, (sill + head) / 2, (sill + head) / 2 + 2, leaf);
      if (finish !== 'sliding') panel(a, b, 6, 12, shade(leaf, 0.2));
    } else if (finish === 'planked') {
      for (let i = 1; i < 4; i++) {
        const u = a + ((b - a) * i) / 4;
        panel(u - 0.008, u + 0.008, 5, top - 5, shade(leaf, 0.24));
      }
      for (const z of [9, top - 13]) panel(a, b, z, z + 2.5, shade(leaf, 0.42));
      if (style.pane !== undefined) {
        const porthole = point(mid, top - 20);
        g.fillStyle(shade(leaf, 0.45), 1).fillCircle(porthole.x, porthole.y, 4.8 * ART_SCALE);
        g.fillStyle(style.pane, 1).fillCircle(porthole.x, porthole.y, 3.3 * ART_SCALE);
      }
    } else {
      panel(a, b, 7, 14, shade(leaf, 0.2));
      panel(a, b, 19, top - 8, lit(leaf, 0.13));
      panel(a, b, top - 10, top - 8, lit(leaf, 0.3));
      if (finish === 'bronze') {
        for (const z of [10, 24, top - 10]) {
          const rivet = point(a + 0.025, z);
          g.fillStyle(frame, 1).fillCircle(rivet.x, rivet.y, ART_SCALE);
        }
      }
    }
    const handle = style.double !== true || right < 0 ? b - 0.025 : a + 0.025;
    panel(handle - 0.014, handle + 0.014, 15, finish === 'sliding' ? 24 : 19, finish === 'sliding' ? 0x293743 : 0xffe4ab);
  }
  panel(-half - 0.055, half + 0.055, 0, 2, style.finish === 'sliding' ? 0x8296a0 : 0xb59470);
}

/** The gold ring on the ground in front of the Mint's vault, about its middle; returns how wide it is. */
export function drawVaultMark(g: G): number {
  const w = 3 * 64 * ART_SCALE;
  g.fillStyle(0xffd27a, 0.22);
  g.fillEllipse(0, 0, w, w / 2);
  g.lineStyle(3 * ART_SCALE, 0xffd27a, 0.9);
  g.strokeEllipse(0, 0, w, w / 2);
  g.lineStyle(2 * ART_SCALE, 0xfff6e6, 0.7);
  g.strokeEllipse(0, 0, w * 0.7, w * 0.35);
  return w;
}

/** A gold pavement marker at the spot where the entrance button appears. */
export function drawEntranceMarker(g: G, door: Entrance): void {
  const { x, y } = door.at;
  const south = facesSouth(door);
  const point = (u: number, v: number) => south ? P(x + u, y + v) : P(x + v, y + u);
  const mat = (r: number) => [point(-r, -r), point(r, -r), point(r, r), point(-r, r)];
  fan(g, 0x392939, mat(0.34));
  fan(g, 0xf4c275, mat(0.29));
  fan(g, 0x392939, [point(-0.18, 0.09), point(0, -0.14), point(0.18, 0.09), point(0.1, 0.14), point(0, 0), point(-0.1, 0.14)]);
}

export function drawBuilding(g: G, b: CityBuilding): void {
  const box = b.box;
  const wall = pick(WALLS[b.district], b.seed);
  const roof = pick(ROOFS[b.district], b.seed + 1);
  const [x0, y0, x1, y1] = [box.c0 + 0.05, box.r0 + 0.05, box.c1 + 0.95, box.r1 + 0.95];
  switch (b.kind) {
    case 'gateTower': {
      // The dead exchange: a dark glass tower, its sign still glowing.
      prism(g, x0, y0, x1, y1, 0, 20, 0x5a5662, 0x7a7682);
      prism(g, x0 + 0.6, y0 + 0.6, x1 - 0.6, y1 - 0.6, 20, b.height, 0x2e3a4e, 0x4a5a72);
      windows(g, { c0: box.c0 + 0.6, r0: box.r0 + 0.6, c1: box.c1 - 0.6, r1: box.r1 - 0.6 }, 20, b.height, b.seed, 0x3e5068, 0x242f40);
      const sign = P(x1 - 0.59, (y0 + y1) / 2, b.height - 30);
      g.fillStyle(0xe0574b, 0.25);
      g.fillCircle(sign.x, sign.y, 50 * ART_SCALE);
      fan(g, 0xe0574b, [P(x1 - 0.58, y0 + 1.6, b.height - 40), P(x1 - 0.58, y1 - 1.6, b.height - 40), P(x1 - 0.58, y1 - 1.6, b.height - 18), P(x1 - 0.58, y0 + 1.6, b.height - 18)]);
      prism(g, (x0 + x1) / 2 - 0.08, (y0 + y1) / 2 - 0.08, (x0 + x1) / 2 + 0.08, (y0 + y1) / 2 + 0.08, b.height + 20, 90, 0x9a9aa0);
      return;
    }
    case 'mintHall': {
      // A stone hall with a colonnade, steps and a green copper dome.
      prism(g, x0, y0, x1, y1, 0, 14, 0xc8bca8, 0xddd0bc);
      prism(g, x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5, 14, b.height - 60, 0xeadfcc);
      const cx = (x0 + x1) / 2;
      drawFacadeDoor(g, b);
      for (let x = x0 + 0.7; x < x1 - 0.5; x += 0.6) {
        if (Math.abs(x - cx) > 0.83) prism(g, x - 0.08, y1 - 0.45, x + 0.08, y1 - 0.3, 14, b.height - 70, 0xfff8ee);
      }
      const cy = (y0 + y1) / 2;
      const rise = (t: number): number => b.height - 46 + 70 * Math.sin((t * Math.PI) / 2);
      const reach = (t: number): number => Math.cos((t * Math.PI) / 2) * 1.8;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const copper = mix(0x4f8a78, 0x9fd6c0, t * 0.7);
        const solid = solidOf(g);
        if (solid !== null) {
          if (i < 10) solid.drum(cx, cy, rise(t), rise(t + 0.1) - rise(t), reach(t) * DOME_TILES, reach(t + 0.1) * DOME_TILES, copper, null);
          continue;
        }
        const at = P(cx, cy, rise(t));
        g.fillStyle(copper, 1);
        g.fillEllipse(at.x, at.y, reach(t) * TILE_W * 0.9, reach(t) * TILE_H * 0.9);
      }
      // The pediment stands in front of everything, with a low roof running back from it to the dome.
      const gable = (y: number): ReturnType<typeof P>[] => [P(x0 + 0.4, y, b.height - 56), P(x1 - 0.4, y, b.height - 56), P(cx, y, b.height - 10)];
      const slope = (x: number, color: number): void => {
        fan(g, color, [P(x, y1 - 0.26, b.height - 56), P(cx, y1 - 0.26, b.height - 9), P(cx, y1 - 1.6, b.height - 9), P(x, y1 - 1.6, b.height - 56)]);
      };
      fan(g, shade(0xd9cbb6, 0.3), gable(y1 - 1.6));
      slope(x0 + 0.3, lit(0xb9a58c, 0.1));
      slope(x1 - 0.3, shade(0xb9a58c, 0.22));
      fan(g, shade(0xd9cbb6, 0.1), gable(y1 - 0.3));
      for (const [u, z0, v, z1] of [[x0 + 0.36, b.height - 56, cx, b.height - 8], [cx, b.height - 8, x1 - 0.36, b.height - 56]] as const) {
        fan(g, 0xf3e9d8, [P(u, y1 - 0.28, z0), P(v, y1 - 0.28, z1), P(v, y1 - 0.28, z1 - 6), P(u, y1 - 0.28, z0 - 6)]);
      }
      fan(g, 0xf3e9d8, [P(x0 + 0.36, y1 - 0.28, b.height - 62), P(x1 - 0.36, y1 - 0.28, b.height - 62), P(x1 - 0.36, y1 - 0.28, b.height - 56), P(x0 + 0.36, y1 - 0.28, b.height - 56)]);
      return;
    }
    case 'hospital':
      drawHospital(g, b, { x0, y0, x1, y1 });
      drawFacadeDoor(g, b);
      return;
    case 'cityHall':
    case 'chapel': {
      prism(g, x0, y0, x1, y1, 0, b.height, wall);
      const door = frontDoorBySeed(b.seed);
      const style = BUILDING_DOOR_STYLES[b.kind];
      windows(g, box, 0, b.height, b.seed, 0x6a7e94, lit(wall, 0.35), (x, z) => door !== null && style !== undefined && Math.abs(x - door.at.x) < style.half + 0.3 && z < style.height + 4);
      drawFacadeDoor(g, b);
      hipRoof(g, box, b.height, roof, 60);
      // A clock tower or a steeple over the middle.
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      prism(g, cx - 0.6, cy - 0.6, cx + 0.6, cy + 0.6, b.height, b.kind === 'chapel' ? 120 : 80, lit(wall, 0.05));
      const top = b.height + (b.kind === 'chapel' ? 120 : 80);
      const face = P(cx, cy + 0.61, top - 40);
      g.fillStyle(0xfff4dc, 1);
      g.fillCircle(face.x, face.y, 14 * ART_SCALE);
      g.lineStyle(2 * ART_SCALE, 0x2a1a33, 1);
      g.lineBetween(face.x, face.y, face.x, face.y - 10 * ART_SCALE);
      g.lineBetween(face.x, face.y, face.x + 7 * ART_SCALE, face.y);
      const apex = P(cx, cy, top + (b.kind === 'chapel' ? 110 : 50));
      fan(g, shade(roof, 0.2), [P(cx - 0.7, cy - 0.7, top), P(cx + 0.7, cy - 0.7, top), apex]);
      fan(g, shade(roof, 0.08), [P(cx - 0.7, cy - 0.7, top), P(cx - 0.7, cy + 0.7, top), apex]);
      fan(g, lit(roof, 0.1), [P(cx - 0.7, cy + 0.7, top), P(cx + 0.7, cy + 0.7, top), apex]);
      fan(g, roof, [P(cx + 0.7, cy - 0.7, top), P(cx + 0.7, cy + 0.7, top), apex]);
      return;
    }
    case 'temple':
      drawTemple(g, x0, y0, x1, y1);
      return;
    case 'mandir':
      if (x1 - x0 > 6) drawGrandMandir(g, x0, y0, x1, y1, b.seed);
      else drawShoreMandir(g, x0, y0, x1, y1, b.seed);
      return;
    case 'lighthouse': {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      prism(g, x0, y0, x1, y1, 0, 16, 0x8a7e78, 0xa89a90);
      for (let i = 0; i < 7; i++) {
        const half = 0.9 - i * 0.07;
        prism(g, cx - half, cy - half, cx + half, cy + half, 16 + i * 32, 32, i % 2 === 0 ? 0xf4ece0 : 0xe0525a);
      }
      const z = 16 + 7 * 32;
      prism(g, cx - 0.4, cy - 0.4, cx + 0.4, cy + 0.4, z, 30, 0xffe9a8, 0xfff4d0);
      const lamp = P(cx, cy, z + 15);
      g.fillStyle(0xfff1c9, 0.35);
      g.fillCircle(lamp.x, lamp.y, 46 * ART_SCALE);
      const peak = P(cx, cy, z + 70);
      fan(g, 0x9a3a44, [P(cx - 0.5, cy + 0.5, z + 30), P(cx + 0.5, cy + 0.5, z + 30), peak]);
      fan(g, 0x7a2a34, [P(cx + 0.5, cy + 0.5, z + 30), P(cx + 0.5, cy - 0.5, z + 30), peak]);
      return;
    }
    case 'radioMast': {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      prism(g, x0, y0, x1, y1, 0, 20, 0x8a8e96, 0xa8acb4);
      // Four legs leaning in to the top, braced bay by bay, painted red and white by turns so ships and gulls see it.
      const bays = 14;
      const corner = (i: number, t: number): ReturnType<typeof P> => {
        const reach = 0.46 - 0.4 * t;
        return P(cx + (i === 1 || i === 2 ? reach : -reach), cy + (i >= 2 ? reach : -reach), 20 + (b.height - 20) * t);
      };
      const bar = (p: ReturnType<typeof P>, q: ReturnType<typeof P>, width: number, color: number): void => {
        g.lineStyle(width * ART_SCALE, color, 1);
        g.lineBetween(p.x, p.y, q.x, q.y);
      };
      for (let k = 0; k < bays; k++) {
        const [t0, t1] = [k / bays, (k + 1) / bays];
        const paint = Math.floor(k / 2) % 2 === 0 ? 0xc8ccd2 : 0xd0564a;
        // The two far sides first, then the two near ones.
        for (const [i, j, tone] of [[0, 1, shade(paint, 0.34)], [0, 3, shade(paint, 0.22)], [1, 2, shade(paint, 0.16)], [3, 2, paint]] as const) {
          bar(corner(k % 2 === 0 ? i : j, t0), corner(k % 2 === 0 ? j : i, t1), 1.1, tone);
          bar(corner(i, t1), corner(j, t1), 1.1, tone);
        }
        for (const i of [0, 1, 3, 2]) bar(corner(i, t0), corner(i, t1), 2.2 - t0 * 0.8, i === 0 ? shade(paint, 0.3) : paint);
      }
      const top = P(cx, cy, b.height);
      g.fillStyle(0xe0574b, 1);
      g.fillCircle(top.x, top.y, 5 * ART_SCALE);
      g.fillStyle(0xe0574b, 0.3);
      g.fillCircle(top.x, top.y, 14 * ART_SCALE);
      return;
    }
    case 'fishMarket':
    case 'warehouse': {
      // Concrete foundation plinth + corrugated siding.
      prism(g, x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, 0, 8, 0x7c7872);
      prism(g, x0, y0, x1, y1, 8, b.height, wall);
      g.lineStyle(1 * ART_SCALE, shade(wall, 0.25), 0.55);
      for (let x = x0 + 0.2; x < x1; x += 0.25) {
        const a = P(x, y1, 8);
        const z = P(x, y1, b.height);
        g.lineBetween(a.x, a.y, z.x, z.y);
      }
      // The siding wraps round the long side, with a row of high windows lighting the hall floor.
      g.lineStyle(1 * ART_SCALE, shade(wall, 0.4), 0.5);
      for (let y = y0 + 0.2; y < y1; y += 0.25) {
        const a = P(x1, y, 8);
        const z = P(x1, y, b.height);
        g.lineBetween(a.x, a.y, z.x, z.y);
      }
      if (b.height >= 60) {
        const sill = b.height - 30;
        const head = b.height - 12;
        for (let y = y0 + 0.45; y + 0.55 < y1 - 0.3; y += 0.95) {
          fan(g, lit(wall, 0.18), [P(x1 + 0.01, y - 0.05, sill - 3), P(x1 + 0.01, y + 0.6, sill - 3), P(x1 + 0.01, y + 0.6, head + 3), P(x1 + 0.01, y - 0.05, head + 3)]);
          fan(g, 0x557a8e, [P(x1 + 0.015, y, sill), P(x1 + 0.015, y + 0.55, sill), P(x1 + 0.015, y + 0.55, head), P(x1 + 0.015, y, head)]);
          fan(g, 0xdff1f0, [P(x1 + 0.02, y + 0.05, head - 6), P(x1 + 0.02, y + 0.5, head - 2), P(x1 + 0.02, y + 0.5, head - 1), P(x1 + 0.02, y + 0.05, head - 5)], 0.35);
          fan(g, lit(wall, 0.18), [P(x1 + 0.02, y + 0.26, sill), P(x1 + 0.02, y + 0.29, sill), P(x1 + 0.02, y + 0.29, head), P(x1 + 0.02, y + 0.26, head)]);
        }
      }
      const mid = (x0 + x1) / 2;
      if (b.kind === 'fishMarket') drawFacadeDoor(g, b);
      else {
        // Framed roller-shutter loading bay.
        fan(g, 0x3b3d42, [P(mid - 0.85, y1 + 0.01, 0), P(mid + 0.85, y1 + 0.01, 0), P(mid + 0.85, y1 + 0.01, b.height * 0.64), P(mid - 0.85, y1 + 0.01, b.height * 0.64)]);
        fan(g, shade(wall, 0.36), [P(mid - 0.75, y1 + 0.02, 0), P(mid + 0.75, y1 + 0.02, 0), P(mid + 0.75, y1 + 0.02, b.height * 0.58), P(mid - 0.75, y1 + 0.02, b.height * 0.58)]);
        g.lineStyle(1 * ART_SCALE, 0x2c2e33, 0.55);
        for (let z = 10; z < b.height * 0.56; z += 9) {
          const l = P(mid - 0.75, y1 + 0.03, z);
          const r = P(mid + 0.75, y1 + 0.03, z);
          g.lineBetween(l.x, l.y, r.x, r.y);
        }
      }
      // A shallow gable roof along the long side with ridge trim.
      const cy = (y0 + y1) / 2;
      const rise = 34;
      fan(g, shade(roof, 0.2), [P(x0 - 0.1, y0 - 0.1, b.height), P(x1 + 0.1, y0 - 0.1, b.height), P(x1 + 0.1, cy, b.height + rise), P(x0 - 0.1, cy, b.height + rise)]);
      fan(g, shade(wall, 0.1), [P(x1, y0, b.height), P(x1, y1, b.height), P(x1, cy, b.height + rise)]);
      fan(g, lit(roof, 0.08), [P(x0 - 0.1, y1 + 0.1, b.height), P(x1 + 0.1, y1 + 0.1, b.height), P(x1 + 0.1, cy, b.height + rise), P(x0 - 0.1, cy, b.height + rise)]);
      g.lineStyle(2 * ART_SCALE, lit(roof, 0.25), 0.9);
      const r0 = P(x0 - 0.1, cy, b.height + rise);
      const r1 = P(x1 + 0.1, cy, b.height + rise);
      g.lineBetween(r0.x, r0.y, r1.x, r1.y);
      return;
    }
    case 'arcade': {
      prism(g, x0, y0, x1, y1, 0, b.height, 0x3a2a52);
      // Neon stripes along the front.
      for (const [z, col] of [[30, 0xff5fa2], [60, 0x5fd3ff], [90, 0xffd27a]] as const) {
        g.lineStyle(4 * ART_SCALE, col, 1);
        const a = P(x0, y1 + 0.02, z);
        const e = P(x1, y1 + 0.02, z);
        g.lineBetween(a.x, a.y, e.x, e.y);
      }
      drawFacadeDoor(g, b);
      flatRoof(g, box, b.height, 0x2a1a3a, b.seed);
      return;
    }
    case 'stall': {
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) prism(g, x - 0.04, y - 0.04, x + 0.04, y + 0.04, 0, 70, 0x7a4e3e);
      prism(g, x0 + 0.1, y0 + 0.2, x1 - 0.1, y1 - 0.1, 0, 28, 0xb8784e, 0xd69a68);
      const stripes = Math.round((x1 - x0) * 4);
      for (let i = 0; i < stripes; i++) {
        const a = x0 + (i * (x1 - x0)) / stripes;
        const e = x0 + ((i + 1) * (x1 - x0)) / stripes;
        fan(g, i % 2 === 0 ? 0xf4ece0 : pick([0xe0525a, 0x3fa7b5, 0xffa45c], b.seed), [P(a, y0 - 0.05, 82), P(e, y0 - 0.05, 82), P(e, y1 + 0.15, 66), P(a, y1 + 0.15, 66)]);
      }
      return;
    }
    case 'house':
    case 'mansion':
      drawResidence(g, b, { x0: x0 + 0.1, y0: y0 + 0.1, x1: x1 - 0.1, y1: y1 - 0.1 }, wall, roof);
      drawFacadeDoor(g, b);
      return;
    case 'gatehouse':
      drawGatehouse(g, box);
      return;
    case 'shop':
      if (b.district === 'gullmoor') {
        drawSalvageShed(g, b, x0, y0, x1, y1);
        drawFacadeDoor(g, b);
        return;
      }
      drawStorefront(g, b, { x0, y0, x1, y1 }, wall, roof);
      drawFacadeDoor(g, b);
      drawShopAwning(g, b, { x0, y0, x1, y1 });
      return;
    case 'office':
    case 'tower':
      drawOffice(g, b, { x0, y0, x1, y1 }, wall, roof);
      drawFacadeDoor(g, b);
      return;
  }
}

const TEMPLE = { stone: 0xcfc8b6, wall: 0xf0e4cc, teak: 0x8a5234, door: 0x6a3a26, frame: 0x6a3e28, copper: 0x5f9a86, paper: 0xffe2a8, cloth: 0x2f7470 } as const;

interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });
const southFace = (x0: number, x1: number, y: number, z0: number, z1: number): { x: number; y: number }[] => [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)];
const eastFace = (x: number, y0: number, y1: number, z0: number, z1: number): { x: number; y: number }[] => [P(x, y1, z0), P(x, y0, z0), P(x, y0, z1), P(x, y1, z1)];

// One sloping tier of a hipped roof between an outer rectangle and an inner one higher up, back faces first, with copper seams.
function roofBand(g: G, o: Rect, zo: number, i: Rect, zi: number, col: number, seams: boolean): void {
  fan(g, shade(col, 0.25), [P(o.x0, o.y0, zo), P(o.x1, o.y0, zo), P(i.x1, i.y0, zi), P(i.x0, i.y0, zi)]);
  fan(g, shade(col, 0.1), [P(o.x0, o.y0, zo), P(o.x0, o.y1, zo), P(i.x0, i.y1, zi), P(i.x0, i.y0, zi)]);
  fan(g, lit(col, 0.12), [P(o.x0, o.y1, zo), P(o.x1, o.y1, zo), P(i.x1, i.y1, zi), P(i.x0, i.y1, zi)]);
  fan(g, shade(col, 0.2), [P(o.x1, o.y1, zo), P(o.x1, o.y0, zo), P(i.x1, i.y0, zi), P(i.x1, i.y1, zi)]);
  if (!seams) return;
  g.lineStyle(1 * ART_SCALE, shade(col, 0.3), 0.45);
  for (let t = 0.06; t < 0.97; t += 0.06) {
    const a = P(o.x0 + (o.x1 - o.x0) * t, o.y1, zo);
    const b = P(i.x0 + (i.x1 - i.x0) * t, i.y1, zi);
    g.lineBetween(a.x, a.y, b.x, b.y);
    const c = P(o.x1, o.y0 + (o.y1 - o.y0) * t, zo);
    const d = P(i.x1, i.y0 + (i.y1 - i.y0) * t, zi);
    g.lineBetween(c.x, c.y, d.x, d.y);
  }
  g.lineStyle(1.6 * ART_SCALE, lit(col, 0.45), 0.9);
  for (const [a, b] of [[P(o.x0, o.y1, zo), P(o.x1, o.y1, zo)], [P(o.x1, o.y1, zo), P(o.x1, o.y0, zo)]] as const) g.lineBetween(a.x, a.y, b.x, b.y);
}

// The eave's three corners you can see, lifted a little so the roof reads as gently flared.
function upturn(g: G, o: Rect, z: number, col: number): void {
  const k = 0.22;
  for (const [x, y, dx, dy, c] of [[o.x0, o.y1, -1, 1, lit(col, 0.2)], [o.x1, o.y1, 1, 1, lit(col, 0.1)], [o.x1, o.y0, 1, -1, shade(col, 0.15)]] as const) {
    fan(g, c, [P(x - dx * k * 1.6, y, z), P(x + dx * k * 0.5, y + dy * k * 0.5, z + 7), P(x, y - dy * k * 1.6, z)]);
  }
}

// A round paper lantern hanging at a screen point, glowing warm.
function hangingLantern(g: G, at: { x: number; y: number }, size: number): void {
  const s = ART_SCALE * size;
  for (const [r, alpha] of [[22, 0.06], [14, 0.1]] as const) {
    g.fillStyle(0xffd890, alpha);
    g.fillCircle(at.x, at.y, r * s);
  }
  g.fillStyle(0x3a2a24, 1);
  g.fillRect(at.x - 2.6 * s, at.y - 8.6 * s, 5.2 * s, 2.4 * s);
  g.fillRect(at.x - 2.6 * s, at.y + 6.2 * s, 5.2 * s, 2.4 * s);
  g.fillStyle(TEMPLE.paper, 1);
  g.fillEllipse(at.x, at.y, 12 * s, 13.5 * s, 16);
  g.fillStyle(0xfff6e0, 0.8);
  g.fillEllipse(at.x - 1.6 * s, at.y - 0.8 * s, 6 * s, 9 * s, 12);
  g.lineStyle(1, 0xc08040, 0.5);
  for (const dy of [-3.2, 0, 3.2]) g.strokeEllipse(at.x, at.y + dy * s, (dy === 0 ? 12 : 10.4) * s, 1.8 * s, 12);
}

// Tidewater Temple: a stepped stone base, a cream hall in a teak colonnade, and two tiers of wide copper-green eaves.
// The great door stands in the middle of the south front, where the street door is, with lanterns and wave banners.
function drawTemple(g: G, x0: number, y0: number, x1: number, y1: number): void {
  const s = ART_SCALE;
  const base: Rect = { x0, y0, x1, y1 };
  const { stone, wall, teak, copper } = TEMPLE;
  for (let k = 0; k < 3; k++) {
    const r = inset(base, k * 0.28);
    prism(g, r.x0, r.y0, r.x1, r.y1, k * 4, 4, shade(stone, 0.04 * (2 - k)), lit(stone, 0.2));
    fan(g, lit(stone, 0.4), southFace(r.x0, r.x1, r.y1, k * 4 + 3.4, k * 4 + 4), 0.8);
  }
  const deck = inset(base, 0.8);
  const hall = inset(base, 1.15);
  const mx = (x0 + x1) / 2;
  for (let k = 2; k >= 0; k--) {
    const fy = y1 - 0.28 * (k + 1);
    prism(g, mx - 0.95, fy, mx + 0.95, fy + 0.28 + 0.02, 0, (k + 1) * 4, 0xe2dccc, lit(0xe2dccc, 0.2));
  }
  for (const sx of [mx - 1.1, mx + 0.95]) prism(g, sx, y1 - 0.84, sx + 0.15, y1 - 0.1, 0, 13, shade(stone, 0.06), lit(stone, 0.2));
  fan(g, 0x24183c, [P(hall.x0, hall.y1, 12), P(hall.x1, hall.y1, 12), P(hall.x1 + 0.4, hall.y1 + 0.35, 12), P(hall.x0 + 0.2, hall.y1 + 0.35, 12)], 0.12);
  prism(g, hall.x0, hall.y0, hall.x1, hall.y1, 12, 88, wall);
  for (const z of [12, 16]) fan(g, shade(stone, 0.1), southFace(hall.x0, hall.x1, hall.y1 + 0.001, z, z + 2), 0.6);
  const glow = (pts: { x: number; y: number }[], side: boolean): void => {
    fan(g, side ? shade(TEMPLE.frame, 0.2) : TEMPLE.frame, pts);
  };
  const latticeSouth = (a: number, b: number): void => {
    glow(southFace(a - 0.06, b + 0.06, hall.y1 + 0.005, 28, 76), false);
    fan(g, 0xffd27a, southFace(a, b, hall.y1 + 0.006, 31, 73));
    fan(g, 0xfff1c9, southFace(a, b, hall.y1 + 0.006, 52, 73), 0.5);
    g.lineStyle(1.4 * s, TEMPLE.frame, 1);
    for (let k = 1; k < 3; k++) {
      const p = P(a + ((b - a) * k) / 3, hall.y1 + 0.007, 31);
      const q = P(a + ((b - a) * k) / 3, hall.y1 + 0.007, 73);
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
    for (let z = 39; z < 72; z += 8) {
      const p = P(a, hall.y1 + 0.007, z);
      const q = P(b, hall.y1 + 0.007, z);
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
  };
  const latticeEast = (a: number, b: number): void => {
    glow(eastFace(hall.x1 + 0.005, a - 0.06, b + 0.06, 28, 76), true);
    fan(g, shade(0xffd27a, 0.08), eastFace(hall.x1 + 0.006, a, b, 31, 73));
    g.lineStyle(1.4 * s, shade(TEMPLE.frame, 0.2), 1);
    for (let k = 1; k < 3; k++) {
      const p = P(hall.x1 + 0.007, a + ((b - a) * k) / 3, 31);
      const q = P(hall.x1 + 0.007, a + ((b - a) * k) / 3, 73);
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
    for (let z = 39; z < 72; z += 8) {
      const p = P(hall.x1 + 0.007, a, z);
      const q = P(hall.x1 + 0.007, b, z);
      g.lineBetween(p.x, p.y, q.x, q.y);
    }
  };
  latticeSouth(hall.x0 + 0.35, hall.x0 + 1.05);
  latticeSouth(hall.x1 - 1.05, hall.x1 - 0.35);
  for (let y = hall.y0 + 0.45; y < hall.y1 - 0.8; y += 1.5) latticeEast(y, y + 0.8);
  const dy = hall.y1 + 0.008;
  fan(g, 0x24183c, southFace(mx - 0.72, mx + 0.72, dy, 12, 74), 0.18);
  fan(g, TEMPLE.frame, southFace(mx - 0.66, mx + 0.66, dy, 12, 72));
  fan(g, 0xffd890, southFace(mx - 0.56, mx + 0.56, dy + 0.001, 12, 67), 0.35);
  for (const [a, b] of [[mx - 0.54, mx - 0.02], [mx + 0.02, mx + 0.54]] as const) {
    fan(g, TEMPLE.door, southFace(a, b, dy + 0.002, 12, 66));
    for (const z of [20, 42]) fan(g, lit(TEMPLE.door, 0.12), southFace(a + 0.07, b - 0.07, dy + 0.003, z, z + 16));
    fan(g, lit(TEMPLE.door, 0.3), southFace(a, a + 0.03, dy + 0.003, 12, 66), 0.6);
    for (let z = 16; z < 64; z += 9) {
      const p = P(b - 0.06 * (a < mx ? 1 : 8), dy + 0.004, z);
      g.fillStyle(0xd9a440, 1);
      g.fillCircle(p.x, p.y, 1.1 * s);
    }
  }
  for (const hx of [mx - 0.12, mx + 0.12]) {
    const p = P(hx, dy + 0.005, 42);
    g.lineStyle(1.6 * s, 0xd9a440, 1);
    g.strokeCircle(p.x, p.y, 3 * s);
  }
  fan(g, teak, southFace(mx - 0.8, mx + 0.8, dy + 0.004, 70, 74));
  fan(g, lit(teak, 0.3), southFace(mx - 0.8, mx + 0.8, dy + 0.004, 73, 74));
  for (const bx of [mx - 1.12, mx + 0.86]) {
    fan(g, TEMPLE.cloth, southFace(bx, bx + 0.26, dy + 0.006, 32, 82));
    fan(g, lit(TEMPLE.cloth, 0.12), southFace(bx, bx + 0.06, dy + 0.007, 32, 82));
    g.lineStyle(1.1 * s, 0xf2e8d0, 0.85);
    for (let z = 38; z < 78; z += 7) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const p = P(bx + 0.03 + (0.2 * i) / 6, dy + 0.008, z + (i % 2 === 0 ? -1.4 : 1.4));
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
      g.strokePath();
    }
    fan(g, 0x4a3426, southFace(bx - 0.03, bx + 0.29, dy + 0.009, 81, 83));
  }
  fan(g, 0x24183c, southFace(hall.x0, hall.x1, hall.y1 + 0.009, 92, 100), 0.22);
  fan(g, 0x24183c, eastFace(hall.x1 + 0.009, hall.y0, hall.y1, 92, 100), 0.25);
  const cols: { x: number; y: number }[] = [];
  for (const cx of [deck.x0 + 0.1, mx - 1.55, mx + 1.55, deck.x1 - 0.1]) cols.push({ x: cx, y: deck.y1 - 0.1 });
  for (let cy = deck.y0 + 0.1; cy < deck.y1 - 0.8; cy += 1.45) cols.push({ x: deck.x1 - 0.1, y: cy });
  cols.sort((a, b) => a.x + a.y - (b.x + b.y));
  for (const c of cols) {
    prism(g, c.x - 0.14, c.y - 0.14, c.x + 0.14, c.y + 0.14, 12, 4, stone, lit(stone, 0.2));
    prism(g, c.x - 0.08, c.y - 0.08, c.x + 0.08, c.y + 0.08, 16, 80, teak, lit(teak, 0.2));
    prism(g, c.x - 0.1, c.y - 0.1, c.x + 0.1, c.y + 0.1, 22, 3, copper, lit(copper, 0.3));
    prism(g, c.x - 0.13, c.y - 0.13, c.x + 0.13, c.y + 0.13, 94, 4, teak, lit(teak, 0.25));
  }
  fan(g, teak, southFace(deck.x0, deck.x1 + 0.04, deck.y1 + 0.04, 96, 100));
  fan(g, shade(teak, 0.3), eastFace(deck.x1 + 0.04, deck.y0, deck.y1 + 0.04, 96, 100));
  const eave: Rect = inset(base, -0.1);
  const lip: Rect = inset(base, 0.3);
  const upper: Rect = inset(base, 1.95);
  fan(g, shade(copper, 0.45), southFace(eave.x0, eave.x1, eave.y1, 96, 100));
  fan(g, shade(copper, 0.55), eastFace(eave.x1, eave.y0, eave.y1, 96, 100));
  roofBand(g, eave, 100, lip, 107, copper, false);
  roofBand(g, lip, 107, upper, 128, copper, true);
  upturn(g, eave, 100, copper);
  for (const lx of [x0 + 0.75, mx - 0.25, mx + 2, x1 - 0.55]) {
    const top = P(lx, y1 - 0.3, 99);
    const at = P(lx, y1 - 0.3, 80);
    g.lineStyle(1, 0x3a2a24, 1);
    g.lineBetween(top.x, top.y, at.x, at.y - 9 * s);
    hangingLantern(g, at, 1);
  }
  for (const ly of [y0 + 2.2, y0 + 4.6, y0 + 7]) {
    const top = P(x1 - 0.3, ly, 99);
    const at = P(x1 - 0.3, ly, 80);
    g.lineStyle(1, 0x3a2a24, 1);
    g.lineBetween(top.x, top.y, at.x, at.y - 9 * s);
    hangingLantern(g, at, 0.9);
  }
  const clere: Rect = inset(upper, 0.25);
  prism(g, clere.x0, clere.y0, clere.x1, clere.y1, 124, 38, wall);
  for (let x = clere.x0 + 0.35; x < clere.x1 - 0.4; x += 0.5) fan(g, 0xffd27a, southFace(x, x + 0.28, clere.y1 + 0.01, 138, 156), 0.95);
  for (let y = clere.y0 + 0.35; y < clere.y1 - 0.4; y += 0.5) fan(g, shade(0xffd27a, 0.12), eastFace(clere.x1 + 0.01, y, y + 0.28, 138, 156), 0.95);
  fan(g, 0x24183c, southFace(clere.x0, clere.x1, clere.y1 + 0.02, 155, 162), 0.22);
  fan(g, 0x24183c, eastFace(clere.x1 + 0.02, clere.y0, clere.y1, 155, 162), 0.25);
  const crown: Rect = inset(upper, -0.3);
  const ridgeHalf = Math.max(0, (crown.y1 - crown.y0 - (crown.x1 - crown.x0)) / 2) + 0.4;
  const cx = (crown.x0 + crown.x1) / 2;
  const cy = (crown.y0 + crown.y1) / 2;
  const peak: Rect = { x0: cx, y0: cy - ridgeHalf, x1: cx, y1: cy + ridgeHalf };
  const shoulder: Rect = inset(crown, 0.45);
  fan(g, shade(copper, 0.45), southFace(crown.x0, crown.x1, crown.y1, 159, 162));
  fan(g, shade(copper, 0.55), eastFace(crown.x1, crown.y0, crown.y1, 159, 162));
  roofBand(g, crown, 162, shoulder, 168, copper, false);
  roofBand(g, shoulder, 168, peak, 206, copper, true);
  upturn(g, crown, 162, copper);
  const ridgeA = P(cx, peak.y0, 206);
  const ridgeB = P(cx, peak.y1, 206);
  g.lineStyle(3 * s, lit(copper, 0.35), 1);
  g.lineBetween(ridgeA.x, ridgeA.y, ridgeB.x, ridgeB.y);
  prism(g, cx - 0.16, cy - 0.16, cx + 0.16, cy + 0.16, 204, 6, shade(copper, 0.1), lit(copper, 0.3));
  prism(g, cx - 0.06, cy - 0.06, cx + 0.06, cy + 0.06, 210, 16, shade(copper, 0.1), lit(copper, 0.3));
  const ball = P(cx, cy, 234);
  g.fillStyle(shade(copper, 0.2), 1);
  g.fillCircle(ball.x, ball.y, 10 * s);
  g.fillStyle(copper, 1);
  g.fillCircle(ball.x - 1.2 * s, ball.y - 1.2 * s, 8 * s);
  g.fillStyle(lit(copper, 0.55), 1);
  g.fillCircle(ball.x - 3.4 * s, ball.y - 3.4 * s, 3 * s);
}

// ---------- Mandirs ----------

const MANDIR = { sand: 0xe4c690, white: 0xf6efe0, red: 0xb83a2e, saffron: 0xf08a24, gold: 0xe8b84a, brass: 0xd9a440, glow: 0xffd890, deep: 0x3a1a10, mango: 0x4a8a3a, lotus: 0xe8708a } as const;
const MARIGOLD = [0xf08a1e, 0xf8b828] as const;
const SHOES = [0x6a4a34, 0x2a2a30, 0xb8323a, 0x3f5a8a, 0xc8a070, 0x8a5a3a, 0x4a6a4a] as const;
const ROUND_X = (TILE_W / 2) * Math.SQRT2;
const ROUND_Y = (TILE_H / 2) * Math.SQRT2;

// A standing drum or cone, shaded strip by strip from the lit west side round to the shaded east.
function drum(g: G, x: number, y: number, r0: number, r1: number, z0: number, h: number, col: number, top: number | null = lit(col, 0.3), strips = 12, ribs = false): void {
  const solid = solidOf(g);
  if (solid !== null) {
    solid.drum(x, y, z0, h, r0, r1, col, top);
    return;
  }
  const base = P(x, y, z0);
  const lift = h * ART_SCALE;
  for (let i = 0; i < strips; i++) {
    const u0 = -1 + (2 * i) / strips;
    const u1 = -1 + (2 * (i + 1)) / strips;
    const t = (u0 + u1 + 2) / 4;
    let c = t < 0.3 ? mix(lit(col, 0.2), col, t / 0.3) : mix(col, shade(col, 0.45), (t - 0.3) / 0.7);
    if (ribs && i % 2 === 1) c = shade(c, 0.12);
    const d0 = Math.sqrt(Math.max(0, 1 - u0 * u0));
    const d1 = Math.sqrt(Math.max(0, 1 - u1 * u1));
    fan(g, c, [
      { x: base.x + u0 * r0 * ROUND_X, y: base.y + d0 * r0 * ROUND_Y },
      { x: base.x + u1 * r0 * ROUND_X, y: base.y + d1 * r0 * ROUND_Y },
      { x: base.x + u1 * r1 * ROUND_X, y: base.y - lift + d1 * r1 * ROUND_Y },
      { x: base.x + u0 * r1 * ROUND_X, y: base.y - lift + d0 * r1 * ROUND_Y },
    ]);
  }
  if (top !== null) {
    g.fillStyle(top, 1);
    g.fillEllipse(base.x, base.y - lift, 2 * r1 * ROUND_X, 2 * r1 * ROUND_Y, 20);
  }
}

// A square block with each face stepped out twice at its middle, the way a nagara wall and tower are offset: back offsets, core, then front offsets.
function offsetBlock(g: G, cx: number, cy: number, hw: number, z: number, h: number, col: number, top: number, out = 0.1): void {
  const w1 = hw * 0.62;
  const w2 = hw * 0.3;
  const p1 = hw * out;
  const p2 = hw * out * 2;
  const c1 = lit(col, 0.04);
  const c2 = lit(col, 0.09);
  const t1 = lit(top, 0.04);
  prism(g, cx - hw - p2, cy - w2, cx - hw - p1, cy + w2, z, h, c2, t1);
  prism(g, cx - w2, cy - hw - p2, cx + w2, cy - hw - p1, z, h, c2, t1);
  prism(g, cx - hw - p1, cy - w1, cx - hw, cy + w1, z, h, c1, t1);
  prism(g, cx - w1, cy - hw - p1, cx + w1, cy - hw, z, h, c1, t1);
  prism(g, cx - hw, cy - hw, cx + hw, cy + hw, z, h, col, top);
  prism(g, cx + hw, cy - w1, cx + hw + p1, cy + w1, z, h, c1, t1);
  prism(g, cx - w1, cy + hw, cx + w1, cy + hw + p1, z, h, c1, t1);
  prism(g, cx + hw + p1, cy - w2, cx + hw + p2, cy + w2, z, h, c2, t1);
  prism(g, cx - w2, cy + hw + p1, cx + w2, cy + hw + p2, z, h, c2, t1);
}

// Horizontal bands round an offset block's visible faces, following each step of its offsets.
function offsetBands(g: G, cx: number, cy: number, hw: number, out: number, zs: readonly number[], h: number, col: number): void {
  const w1 = hw * 0.62;
  const w2 = hw * 0.3;
  const p1 = hw * out;
  const p2 = hw * out * 2;
  const allRound = solidOf(g) !== null;
  for (const z of zs) {
    const sf = (a: number, b: number, y: number): void => {
      fan(g, col, southFace(a, b, y + 0.003, z, z + h));
      if (allRound) fan(g, shade(col, 0.16), southFace(a, b, 2 * cy - y - 0.003, z, z + h));
    };
    const ef = (x: number, a: number, b: number): void => {
      fan(g, shade(col, 0.3), eastFace(x + 0.003, a, b, z, z + h));
      if (allRound) fan(g, col, eastFace(2 * cx - x - 0.003, a, b, z, z + h));
    };
    sf(cx - hw, cx - w1, cy + hw);
    sf(cx + w1, cx + hw, cy + hw);
    sf(cx - w1, cx - w2, cy + hw + p1);
    sf(cx + w2, cx + w1, cy + hw + p1);
    sf(cx - w2, cx + w2, cy + hw + p2);
    ef(cx + hw, cy - hw, cy - w1);
    ef(cx + hw, cy + w1, cy + hw);
    ef(cx + hw + p1, cy - w1, cy - w2);
    ef(cx + hw + p1, cy + w2, cy + w1);
    ef(cx + hw + p2, cy - w2, cy + w2);
    ef(cx + w1, cy + hw, cy + hw + p1);
    ef(cx + w2, cy + hw + p1, cy + hw + p2);
    sf(cx + hw, cx + hw + p1, cy + w1);
    sf(cx + hw + p1, cx + hw + p2, cy + w2);
  }
}

// A nagara shikhara: ribbed courses curving in to the top in storeys, crowned by a ribbed amalaka and a golden kalash; returns the crown's height.
function shikhara(g: G, cx: number, cy: number, hw0: number, z0: number, height: number, stone: number, course = 4): number {
  const levels = Math.max(6, Math.round(height / course));
  const dz = height / levels;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1);
    const storey = i % 6 === 5;
    const hw = hw0 * (1 - 0.7 * Math.pow(t, 2.1)) + (storey ? hw0 * 0.03 : 0);
    const col = storey ? shade(stone, 0.14) : i % 2 === 0 ? stone : shade(stone, 0.05);
    offsetBlock(g, cx, cy, hw, z0 + i * dz, dz, col, lit(col, 0.35));
  }
  const top = z0 + height;
  const r = hw0 * 0.3 * 1.25;
  drum(g, cx, cy, r * 0.7, r * 0.9, top, 2, shade(stone, 0.1), null, 16);
  drum(g, cx, cy, r * 0.9, r * 1.12, top + 2, 2.5, stone, null, 20);
  drum(g, cx, cy, r * 1.12, r * 1.12, top + 4.5, 6, stone, null, 24, true);
  drum(g, cx, cy, r * 1.12, r * 0.6, top + 10.5, 3, stone, lit(stone, 0.3), 20);
  const k = Math.max(0.6, hw0 / 1.9);
  drum(g, cx, cy, 0.1 * k, 0.2 * k, top + 13.5, 5 * k, MANDIR.gold, null, 12);
  drum(g, cx, cy, 0.2 * k, 0.12 * k, top + 13.5 + 5 * k, 5 * k, MANDIR.gold, null, 12);
  drum(g, cx, cy, 0.06 * k, 0.06 * k, top + 13.5 + 10 * k, 3 * k, MANDIR.gold, lit(MANDIR.gold, 0.3), 8);
  drum(g, cx, cy, 0.05 * k, 0, top + 13.5 + 13 * k, 12 * k, MANDIR.gold, null, 8);
  return top + 13.5 + 25 * k;
}

// A saffron dhvaja on a slim pole beside the kalash, its long triangle streaming east in the sea wind.
function dhvaja(g: G, x: number, y: number, z: number, size: number): void {
  const s = ART_SCALE * size;
  const foot = P(x, y, z);
  const head = P(x, y, z + 62 * size);
  g.lineStyle(1.8 * s, 0x6a4a34, 1);
  g.lineBetween(foot.x, foot.y, head.x, head.y);
  const pts = [
    { x: head.x, y: head.y + 1 * s },
    { x: head.x + 14 * s, y: head.y + 1 * s },
    { x: head.x + 30 * s, y: head.y + 7 * s },
    { x: head.x + 46 * s, y: head.y + 11 * s },
    { x: head.x + 26 * s, y: head.y + 14 * s },
    { x: head.x + 12 * s, y: head.y + 20 * s },
    { x: head.x, y: head.y + 24 * s },
  ];
  fan(g, shade(MANDIR.saffron, 0.12), pts.map((p) => ({ x: p.x + 1.5 * s, y: p.y + 2 * s })), 0.4);
  fan(g, MANDIR.saffron, pts);
  fan(g, lit(MANDIR.saffron, 0.25), [pts[0] ?? head, pts[1] ?? head, pts[2] ?? head, pts[5] ?? head, pts[6] ?? head], 0.55);
  g.lineStyle(1.4 * s, MANDIR.red, 0.9);
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
  g.strokePath();
  g.fillStyle(MANDIR.gold, 1);
  g.fillCircle(head.x, head.y - 1.5 * s, 2.2 * s);
}

function bead(g: G, x: number, y: number, r: number, col: number): void {
  g.fillStyle(shade(col, 0.35), 1);
  g.fillCircle(x + 0.3 * r, y + 0.4 * r, r);
  g.fillStyle(col, 1);
  g.fillCircle(x, y, r * 0.86);
  g.fillStyle(lit(col, 0.45), 0.9);
  g.fillCircle(x - 0.3 * r, y - 0.3 * r, r * 0.36);
}

// A toran: a marigold swag between two screen points with mango leaves hanging along it and a drop at each end.
function toran(g: G, a: { x: number; y: number }, b: { x: number; y: number }, sag: number, size: number): void {
  const s = ART_SCALE * size;
  const r = 2.1 * s;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(4, Math.round(len / (r * 1.45)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t + sag * s * 4 * t * (1 - t);
    if (i % 3 === 1 && i < n - 1) {
      fan(g, MANDIR.mango, [{ x: x - 2 * s, y: y + 1 * s }, { x: x + 2 * s, y: y + 1 * s }, { x: x, y: y + 9 * s }]);
      fan(g, lit(MANDIR.mango, 0.25), [{ x: x - 2 * s, y: y + 1 * s }, { x: x, y: y + 1 * s }, { x: x, y: y + 9 * s }]);
    }
    bead(g, x, y, r, MARIGOLD[Math.floor(i / 3) % 2] ?? MANDIR.saffron);
  }
  for (const p of [a, b]) {
    for (let k = 1; k < 5; k++) bead(g, p.x, p.y + k * r * 1.4, r * 0.9, MARIGOLD[k % 2] ?? MANDIR.saffron);
    g.fillStyle(MANDIR.red, 1);
    g.fillCircle(p.x, p.y + 6.6 * r, r * 0.8);
  }
}

// A small brass temple bell hanging on a chain from a screen point.
function hangingBell(g: G, at: { x: number; y: number }, drop: number, size: number): void {
  const s = ART_SCALE * size;
  g.lineStyle(1 * s, shade(MANDIR.brass, 0.3), 1);
  g.lineBetween(at.x, at.y, at.x, at.y + drop * s);
  const y = at.y + drop * s;
  g.fillStyle(shade(MANDIR.brass, 0.25), 1);
  g.fillEllipse(at.x, y + 7 * s, 9 * s, 3 * s, 12);
  fan(g, MANDIR.brass, [{ x: at.x - 2 * s, y }, { x: at.x + 2 * s, y }, { x: at.x + 3.6 * s, y: y + 4 * s }, { x: at.x + 4.5 * s, y: y + 7 * s }, { x: at.x - 4.5 * s, y: y + 7 * s }, { x: at.x - 3.6 * s, y: y + 4 * s }]);
  fan(g, lit(MANDIR.brass, 0.4), [{ x: at.x - 2 * s, y }, { x: at.x - 0.5 * s, y }, { x: at.x - 1.6 * s, y: y + 6 * s }, { x: at.x - 3.6 * s, y: y + 6 * s }], 0.8);
  g.fillStyle(shade(MANDIR.brass, 0.4), 1);
  g.fillCircle(at.x, y + 8.6 * s, 1.4 * s);
}

// A pair of sandals left neatly on the ground, toes to the street.
function sandals(g: G, x: number, y: number, col: number): void {
  for (const dx of [0, 0.13]) {
    const sx = x + dx;
    fan(g, 0x24183c, [P(sx + 0.02, y - 0.1), P(sx + 0.11, y - 0.1), P(sx + 0.12, y + 0.12), P(sx + 0.03, y + 0.12)], 0.2);
    fan(g, col, [P(sx, y - 0.12, 0.8), P(sx + 0.09, y - 0.12, 0.8), P(sx + 0.1, y + 0.1, 0.8), P(sx + 0.05, y + 0.13, 0.8), P(sx, y + 0.1, 0.8)]);
    fan(g, lit(col, 0.3), [P(sx + 0.01, y + 0.02, 1.6), P(sx + 0.09, y + 0.02, 1.6), P(sx + 0.09, y + 0.05, 1.6), P(sx + 0.01, y + 0.05, 1.6)]);
  }
}

// A carved pillar: a moulded base, a square shaft with a red band and a lotus-pot capital under a bracket.
function mandirPillar(g: G, x: number, y: number, z0: number, h: number, stone: number, w = 0.09): void {
  prism(g, x - w * 1.6, y - w * 1.6, x + w * 1.6, y + w * 1.6, z0, 5, shade(stone, 0.06), lit(stone, 0.2));
  prism(g, x - w, y - w, x + w, y + w, z0 + 5, h - 15, stone, lit(stone, 0.25));
  for (const k of [0.32, 0.62]) prism(g, x - w * 1.25, y - w * 1.25, x + w * 1.25, y + w * 1.25, z0 + 5 + (h - 15) * k, 3, lit(stone, 0.1), lit(stone, 0.3));
  fan(g, MANDIR.red, [P(x - w * 1.25, y + w * 1.25 + 0.002, z0 + 5 + (h - 15) * 0.32 + 1), P(x + w * 1.25, y + w * 1.25 + 0.002, z0 + 5 + (h - 15) * 0.32 + 1), P(x + w * 1.25, y + w * 1.25 + 0.002, z0 + 5 + (h - 15) * 0.32 + 2), P(x - w * 1.25, y + w * 1.25 + 0.002, z0 + 5 + (h - 15) * 0.32 + 2)]);
  drum(g, x, y, w * 1.1, w * 1.8, z0 + h - 10, 5, stone, null, 10);
  prism(g, x - w * 1.6, y - w * 1.6, x + w * 1.6, y + w * 1.6, z0 + h - 5, 2, lit(stone, 0.05), lit(stone, 0.3));
  prism(g, x - w * 2.6, y - w * 0.8, x + w * 2.6, y + w * 0.8, z0 + h - 3, 3, stone, lit(stone, 0.3));
}

// The carved stone frame of a mandir doorway on a south face, open on a warm glow, with a toran and bells; z0 is the threshold.
function mandirDoor(g: G, mx: number, y: number, z0: number, hw: number, h: number, size: number, stone: number): void {
  const s = ART_SCALE * size;
  const lt = 12 * size;
  fan(g, shade(stone, 0.22), southFace(mx - hw - 0.12, mx + hw + 0.12, y, z0, z0 + h + lt));
  fan(g, lit(stone, 0.12), southFace(mx - hw - 0.09, mx + hw + 0.09, y + 0.001, z0, z0 + h + lt * 0.75));
  fan(g, MANDIR.red, southFace(mx - hw - 0.05, mx + hw + 0.05, y + 0.002, z0, z0 + h + 5));
  fan(g, MANDIR.gold, southFace(mx - hw - 0.015, mx + hw + 0.015, y + 0.003, z0, z0 + h + 1.5));
  fan(g, MANDIR.deep, southFace(mx - hw, mx + hw, y + 0.004, z0, z0 + h));
  fan(g, 0xe07a2a, southFace(mx - hw * 0.8, mx + hw * 0.8, y + 0.005, z0, z0 + h * 0.9), 0.55);
  fan(g, MANDIR.glow, southFace(mx - hw * 0.5, mx + hw * 0.5, y + 0.006, z0, z0 + h * 0.75), 0.7);
  fan(g, 0xfff0c8, southFace(mx - hw * 0.22, mx + hw * 0.22, y + 0.007, z0, z0 + h * 0.55), 0.7);
  for (const dir of [-1, 1]) {
    const e = mx + dir * hw;
    const i = mx + dir * hw * 0.72;
    fan(g, 0x8a2a24, [P(e, y + 0.008, z0), P(i, y + 0.008, z0), P(i, y + 0.008, z0 + h * 0.9), P(e, y + 0.008, z0 + h)]);
    fan(g, shade(0x8a2a24, 0.3), [P(i, y + 0.009, z0), P(i + dir * 0.02, y + 0.009, z0), P(i + dir * 0.02, y + 0.009, z0 + h * 0.9), P(i, y + 0.009, z0 + h * 0.9)]);
  }
  fan(g, lit(stone, 0.3), southFace(mx - hw - 0.12, mx + hw + 0.12, y + 0.01, z0, z0 + 2.5));
  fan(g, lit(stone, 0.05), southFace(mx - hw - 0.16, mx + hw + 0.16, y + 0.01, z0 + h + lt, z0 + h + lt * 1.6));
  fan(g, MANDIR.gold, southFace(mx - 0.08 * size, mx + 0.08 * size, y + 0.011, z0 + h + lt + 0.5, z0 + h + lt * 1.6 - 0.5));
  const lotus = P(mx, y + 0.012, z0 + h + lt + 1.2);
  for (const [ang, len] of [[-2.7, 4], [-0.44, 4], [-1.57, 5.2], [-2.1, 4.6], [-1.04, 4.6]] as const) {
    fan(g, MANDIR.lotus, [{ x: lotus.x, y: lotus.y }, { x: lotus.x + Math.cos(ang - 0.35) * len * 0.55 * s, y: lotus.y + Math.sin(ang - 0.35) * len * 0.55 * s }, { x: lotus.x + Math.cos(ang) * len * s, y: lotus.y + Math.sin(ang) * len * s }, { x: lotus.x + Math.cos(ang + 0.35) * len * 0.55 * s, y: lotus.y + Math.sin(ang + 0.35) * len * 0.55 * s }]);
  }
  toran(g, P(mx - hw - 0.04, y + 0.014, z0 + h + 4), P(mx + hw + 0.04, y + 0.014, z0 + h + 4), 7, size);
}

// Two neat rows of sandals on the ground before the steps, colours and gaps from the seed.
function shoeRows(g: G, x0: number, x1: number, y: number, seed: number): void {
  const rand = rng(seed * 17 + 3);
  for (let x = x0; x < x1 - 0.2; x += 0.36 + rand() * 0.12) {
    if (rand() < 0.2) continue;
    sandals(g, x, y + (rand() - 0.5) * 0.06, pick(SHOES, Math.floor(rand() * 97)));
  }
}

// Stairs up the middle of a south front from the street to a plinth `top` high, in `n` steps over `depth` tiles.
function frontSteps(g: G, mx: number, hw: number, y1: number, depth: number, top: number, n: number, stone: number): void {
  for (let k = n - 1; k >= 0; k--) {
    const fy = y1 - (depth / n) * (k + 1);
    prism(g, mx - hw, fy, mx + hw, fy + depth / n + 0.02, 0, (top * (k + 1)) / n, stone, lit(stone, 0.22));
    fan(g, MANDIR.saffron, southFace(mx - hw, mx + hw, fy + depth / n + 0.021, (top * (k + 1)) / n - 1.2, (top * (k + 1)) / n), 0.5);
  }
}

// A carved base course: a red line and a pale moulding round the two faces you see.
function bands(g: G, r: Rect, zs: readonly number[], col: number): void {
  for (const z of zs) {
    fan(g, col, southFace(r.x0, r.x1, r.y1 + 0.003, z, z + 1.6));
    fan(g, shade(col, 0.3), eastFace(r.x1 + 0.003, r.y0, r.y1, z, z + 1.6));
    if (solidOf(g) === null) continue;
    fan(g, shade(col, 0.16), southFace(r.x0, r.x1, r.y0 - 0.003, z, z + 1.6));
    fan(g, col, eastFace(r.x0 - 0.003, r.y0, r.y1, z, z + 1.6));
  }
}

// A stepped pyramid roof of stone slabs over a mandapa, each tier lined in red and pulled in, under a bell-shaped crown and kalash.
function phamsana(g: G, r: Rect, z: number, tiers: number, stone: number): void {
  let cur = r;
  let zz = z;
  for (let k = 0; k < tiers; k++) {
    prism(g, cur.x0, cur.y0, cur.x1, cur.y1, zz, 5, stone, lit(stone, 0.3));
    fan(g, MANDIR.red, southFace(cur.x0, cur.x1, cur.y1 + 0.003, zz + 1.5, zz + 2.8), 0.85);
    fan(g, shade(MANDIR.red, 0.3), eastFace(cur.x1 + 0.003, cur.y0, cur.y1, zz + 1.5, zz + 2.8), 0.85);
    zz += 5;
    const inner = inset(cur, 0.14);
    prism(g, inner.x0, inner.y0, inner.x1, inner.y1, zz, 3, shade(stone, 0.18), lit(stone, 0.2));
    zz += 3;
    cur = inset(cur, Math.min(0.32, (cur.x1 - cur.x0) / (2 * (tiers - k + 1))));
  }
  const cx = (r.x0 + r.x1) / 2;
  const cy = (r.y0 + r.y1) / 2;
  const w = Math.min(0.42, (cur.x1 - cur.x0) / 2);
  drum(g, cx, cy, w * 0.8, w * 0.95, zz, 4, stone, null, 16);
  drum(g, cx, cy, w * 0.95, w * 0.95, zz + 4, 4, stone, null, 16, true);
  drum(g, cx, cy, w * 0.95, w * 0.25, zz + 8, 6, stone, lit(stone, 0.2), 16);
  drum(g, cx, cy, 0.06, 0.11, zz + 14, 3.5, MANDIR.gold, null, 10);
  drum(g, cx, cy, 0.11, 0.05, zz + 17.5, 3.5, MANDIR.gold, null, 10);
  drum(g, cx, cy, 0.035, 0, zz + 21, 7, MANDIR.gold, null, 8);
}

// A pierced jali window on a face: a glowing arch crossed by a stone lattice.
function jaliSouth(g: G, a: number, b: number, y: number, z0: number, z1: number, stone: number): void {
  fan(g, shade(stone, 0.25), southFace(a - 0.06, b + 0.06, y, z0 - 3, z1 + 3));
  fan(g, MANDIR.glow, southFace(a, b, y + 0.001, z0, z1));
  g.lineStyle(1.2 * ART_SCALE, lit(stone, 0.05), 1);
  const n = Math.max(2, Math.round((b - a) / 0.12));
  for (let i = 0; i <= n; i++) {
    const p = P(a + ((b - a) * i) / n, y + 0.002, z0);
    const q = P(a + ((b - a) * i) / n, y + 0.002, z1);
    g.lineBetween(p.x, p.y, q.x, q.y);
  }
  for (let z = z0 + 4; z < z1; z += 4) {
    const p = P(a, y + 0.002, z);
    const q = P(b, y + 0.002, z);
    g.lineBetween(p.x, p.y, q.x, q.y);
  }
}

function jaliEast(g: G, x: number, a: number, b: number, z0: number, z1: number, stone: number): void {
  fan(g, shade(stone, 0.45), eastFace(x, a - 0.06, b + 0.06, z0 - 3, z1 + 3));
  fan(g, shade(MANDIR.glow, 0.12), eastFace(x + 0.001, a, b, z0, z1));
  g.lineStyle(1.2 * ART_SCALE, shade(stone, 0.3), 1);
  const n = Math.max(2, Math.round((b - a) / 0.12));
  for (let i = 0; i <= n; i++) {
    const p = P(x + 0.002, a + ((b - a) * i) / n, z0);
    const q = P(x + 0.002, a + ((b - a) * i) / n, z1);
    g.lineBetween(p.x, p.y, q.x, q.y);
  }
  for (let z = z0 + 4; z < z1; z += 4) {
    const p = P(x + 0.002, a, z);
    const q = P(x + 0.002, b, z);
    g.lineBetween(p.x, p.y, q.x, q.y);
  }
}

// Shri Ram Mandir: a sandstone temple on a two-tier jagati. A tall nagara shikhara with clustered lesser spires rises over
// the sanctum at the back; in front, a mandapa under a stepped stone roof and an entrance porch on carved pillars, whose
// doorway stands in the middle of the south front where the street door is, up a flight of steps with sandals left below.
function drawGrandMandir(g: G, x0: number, y0: number, x1: number, y1: number, seed: number): void {
  const s = ART_SCALE;
  const stone = MANDIR.sand;
  const mx = (x0 + x1) / 2;
  const deck = 16;
  const front = y1 - 1;
  const base: Rect = { x0, y0, x1, y1: front };
  prism(g, base.x0, base.y0, base.x1, base.y1, 0, 9, shade(stone, 0.1), lit(stone, 0.18));
  const upper = inset(base, 0.25);
  prism(g, upper.x0, upper.y0, upper.x1, front - 0.05, 9, deck - 9, stone, lit(MANDIR.white, 0.1));
  bands(g, { ...base }, [3], MANDIR.red);
  bands(g, { x0: upper.x0, y0: upper.y0, x1: upper.x1, y1: front - 0.05 }, [12.5], MANDIR.red);
  for (let x = base.x0 + 0.35; x < base.x1 - 0.2; x += 0.7) fan(g, shade(stone, 0.25), southFace(x, x + 0.012, front + 0.004, 0.5, 8.5), 0.6);
  shoeRows(g, x0 + 0.25, mx - 1.4, y1 - 0.5, seed);
  shoeRows(g, mx + 1.5, x1 - 0.3, y1 - 0.5, seed + 1);
  frontSteps(g, mx, 1.05, y1 - 0.02, 1.0, deck, 4, lit(stone, 0.12));
  for (const dir of [-1, 1]) {
    const px = mx + dir * 1.2;
    prism(g, px - 0.15, y1 - 0.95, px + 0.15, y1 - 0.2, 0, deck + 6, stone, lit(stone, 0.25));
    drum(g, px, y1 - 0.58, 0.05, 0.12, deck + 6, 3, MANDIR.brass, null, 10);
    const flame = P(px, y1 - 0.58, deck + 10);
    g.fillStyle(0xffd890, 0.25);
    g.fillCircle(flame.x, flame.y, 9 * s);
    g.fillStyle(0xffc860, 1);
    g.fillEllipse(flame.x, flame.y - 2 * s, 3 * s, 7 * s, 10);
  }

  const sx = 1.8;
  const scy = y0 + 0.4 + sx + 0.25;
  const wall = 54;
  fan(g, 0x24183c, [P(mx - sx, scy + sx, deck), P(mx + sx + 1.2, scy + sx, deck), P(mx + sx + 1.2, scy + sx + 0.6, deck), P(mx - sx + 0.3, scy + sx + 0.6, deck)], 0.12);
  offsetBlock(g, mx, scy, sx, deck, wall, stone, lit(stone, 0.2), 0.08);
  offsetBands(g, mx, scy, sx, 0.08, [deck + 4, deck + wall - 8], 3, lit(stone, 0.22));
  offsetBands(g, mx, scy, sx, 0.08, [deck + 7, deck + wall - 5], 1.4, MANDIR.red);
  const nx = mx + sx + sx * 0.16 + 0.006;
  fan(g, shade(stone, 0.5), eastFace(nx, scy - 0.22, scy + 0.22, deck + 12, deck + 28));
  fan(g, shade(MANDIR.glow, 0.25), eastFace(nx + 0.001, scy - 0.15, scy + 0.15, deck + 13, deck + 24), 0.8);
  const crown = shikhara(g, mx, scy, sx * 0.95, deck + wall, 205, stone, 4);
  shikhara(g, mx + sx * 0.9, scy, sx * 0.4, deck + wall, 80, stone, 4);
  dhvaja(g, mx + 0.06, scy + 0.06, crown - 6, 1);

  const my0 = scy + sx;
  const md: Rect = { x0: mx - 2.5, y0: my0, x1: mx + 2.5, y1: front - 0.75 };
  const mwall = 44;
  prism(g, md.x0, md.y0, md.x1, md.y1, deck, mwall, stone, lit(stone, 0.2));
  bands(g, md, [deck + 4, deck + mwall - 5], MANDIR.red);
  for (const z of [deck + 2, deck + mwall - 3]) {
    fan(g, lit(stone, 0.25), southFace(md.x0, md.x1, md.y1 + 0.004, z - 2, z));
    fan(g, lit(stone, 0.05), eastFace(md.x1 + 0.004, md.y0, md.y1, z - 2, z));
  }
  jaliSouth(g, md.x0 + 0.35, md.x0 + 1.05, md.y1 + 0.005, deck + 14, deck + 34, stone);
  jaliSouth(g, md.x1 - 1.05, md.x1 - 0.35, md.y1 + 0.005, deck + 14, deck + 34, stone);
  jaliEast(g, md.x1 + 0.005, md.y0 + 0.35, md.y1 - 0.35, deck + 14, deck + 34, stone);
  const roof = inset(md, -0.18);
  prism(g, roof.x0, roof.y0, roof.x1, roof.y1, deck + mwall, 4, shade(stone, 0.05), lit(stone, 0.3));
  phamsana(g, inset(roof, 0.1), deck + mwall + 4, 5, stone);

  const porch: Rect = { x0: mx - 1.2, y0: md.y1, x1: mx + 1.2, y1: front - 0.1 };
  const ph = 46;
  mandirDoor(g, mx, md.y1 + 0.006, deck, 0.48, 28, 1, stone);
  for (const dir of [-1, 1]) hangingBell(g, P(mx + dir * 0.78, porch.y1 - 0.14, deck + ph - 2), 9, 1);
  for (const dir of [-1, 1]) mandirPillar(g, mx + dir * 1.02, porch.y1 - 0.14, deck, ph, stone);
  prism(g, porch.x0, porch.y0, porch.x1, porch.y1, deck + ph, 5, stone, lit(stone, 0.3));
  fan(g, MANDIR.red, southFace(porch.x0, porch.x1, porch.y1 + 0.003, deck + ph + 1.5, deck + ph + 2.8));
  phamsana(g, inset(porch, 0.06), deck + ph + 5, 3, stone);
}

// Shri Shiv Mandir: a small whitewashed shore shrine on a low plinth, a little shikhara over its sanctum, saffron and red
// trim, and a pillared porch facing south over the water, its door where the street door is, a bell at the door and sandals below.
function drawShoreMandir(g: G, x0: number, y0: number, x1: number, y1: number, seed: number): void {
  const s = ART_SCALE;
  const stone = MANDIR.white;
  const mx = (x0 + x1) / 2;
  const deck = 8;
  const front = y1 - 0.55;
  prism(g, x0 + 0.1, y0 + 0.1, x1 - 0.1, front, 0, deck, shade(MANDIR.sand, 0.04), lit(MANDIR.sand, 0.2));
  bands(g, { x0: x0 + 0.1, y0: y0 + 0.1, x1: x1 - 0.1, y1: front }, [3.5], MANDIR.red);
  shoeRows(g, x0 + 0.2, mx - 0.7, y1 - 0.3, seed);
  shoeRows(g, mx + 0.75, x1 - 0.2, y1 - 0.3, seed + 1);
  frontSteps(g, mx, 0.55, y1 - 0.02, 0.55, deck, 2, lit(MANDIR.sand, 0.1));

  const sx = 0.9;
  const scy = y0 + 0.35 + sx;
  const wall = 40;
  offsetBlock(g, mx, scy, sx, deck, wall, stone, lit(stone, 0.2), 0.08);
  offsetBands(g, mx, scy, sx, 0.08, [deck + 2, deck + wall - 6], 1.6, MANDIR.saffron);
  offsetBands(g, mx, scy, sx, 0.08, [deck + 4, deck + wall - 4], 1.6, MANDIR.red);
  const crown = shikhara(g, mx, scy, sx * 0.95, deck + wall, 96, stone, 3.4);
  dhvaja(g, mx + 0.04, scy + 0.04, crown - 4, 0.75);

  const py0 = scy + sx + sx * 0.16;
  const ph = 44;
  mandirDoor(g, mx, py0 + 0.004, deck, 0.27, 20, 0.85, stone);
  const porch: Rect = { x0: mx - 0.85, y0: py0 - 0.05, x1: mx + 0.85, y1: py0 + 0.5 };
  fan(g, 0x24183c, southFace(porch.x0 + 0.1, porch.x1 - 0.1, py0 + 0.02, deck + ph - 6, deck + ph), 0.16);
  hangingBell(g, P(mx + 0.42, porch.y1 - 0.12, deck + ph - 2), 8, 0.85);
  for (const dir of [-1, 1]) mandirPillar(g, mx + dir * 0.72, porch.y1 - 0.12, deck, ph, stone, 0.07);
  prism(g, porch.x0, porch.y0, porch.x1, porch.y1, deck + ph, 4, stone, lit(stone, 0.3));
  fan(g, MANDIR.red, southFace(porch.x0, porch.x1, porch.y1 + 0.003, deck + ph + 1, deck + ph + 2.2));
  fan(g, MANDIR.saffron, eastFace(porch.x1 + 0.003, porch.y0, porch.y1, deck + ph + 1, deck + ph + 2.2));
  toran(g, P(porch.x0 + 0.18, porch.y1 + 0.004, deck + ph), P(porch.x1 - 0.18, porch.y1 + 0.004, deck + ph), 6, 0.85);
  phamsana(g, inset(porch, 0.04), deck + ph + 4, 2, stone);
  for (const cx of [x0 + 0.3, x1 - 0.3]) {
    const p = P(cx, front - 0.2, deck);
    g.fillStyle(0xffd890, 0.25);
    g.fillCircle(p.x, p.y - 4 * s, 9 * s);
    g.fillStyle(0xa8522e, 1);
    g.fillEllipse(p.x, p.y - 1.5 * s, 8 * s, 3.4 * s, 12);
    g.fillStyle(0xffc860, 1);
    g.fillEllipse(p.x + 2 * s, p.y - 5 * s, 2.6 * s, 6 * s, 10);
  }
}

// ---------- Props ----------

const LEAVES = [
  { dark: 0x2f6a3e, mid: 0x4b8a4e, light: 0x79b866, glint: 0xb8dc8a },
  { dark: 0x3a6a32, mid: 0x5a9442, light: 0x8cc05a, glint: 0xc8e290 },
  { dark: 0x2a5e48, mid: 0x3f8060, light: 0x6aaa7a, glint: 0xa8d4a0 },
] as const;

const BLOOMS = [
  [0xf2708a, 0xffd0dc],
  [0xffd36e, 0xfff3c4],
  [0xf6f0e4, 0xffffff],
  [0xb58ae0, 0xe4d2ff],
  [0xff8a4c, 0xffd2a8],
  [0xe0525a, 0xffb0b4],
] as const;

/** True for the grass tiles that carry a flower bed: about one park tile in six, never next to a tree or the road. */
export function hasFlowerBed(c: number, r: number): boolean {
  if (at(c, r) !== ',') return false;
  const near = [at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)];
  if (near.includes(':') || near.includes('T')) return false;
  return (c * 73 + r * 151) % 6 === 0;
}

/** A low bed of three to five flowering clumps on one grass tile, in world coordinates. */
export function drawFlowerBed(g: G, c: number, r: number): void {
  const rand = rng(c * 977 + r * 331);
  const s = ART_SCALE;
  const clumps = 3 + Math.floor(rand() * 3);
  const palette = BLOOMS[Math.floor(rand() * BLOOMS.length)] ?? BLOOMS[0];
  const second = BLOOMS[Math.floor(rand() * BLOOMS.length)] ?? BLOOMS[1];
  const spots = Array.from({ length: clumps }, () => ({ x: c + 0.2 + rand() * 0.6, y: r + 0.2 + rand() * 0.6, k: 0.8 + rand() * 0.5 }));
  spots.sort((a, b) => a.x + a.y - (b.x + b.y));
  for (const { x, y, k } of spots) {
    const base = P(x, y, 0);
    g.fillStyle(0x24183c, 0.16);
    g.fillEllipse(base.x + 3 * s, base.y + 1 * s, 26 * k * s, 9 * k * s);
    g.fillStyle(0x3f7a3a, 1);
    g.fillEllipse(base.x, base.y - 3 * k * s, 22 * k * s, 10 * k * s);
    g.fillStyle(0x5e9a48, 1);
    g.fillEllipse(base.x - 2 * s, base.y - 5 * k * s, 16 * k * s, 7 * k * s);
    const blooms = 5 + Math.floor(rand() * 4);
    const [petal, heart] = rand() < 0.7 ? palette : second;
    for (let i = 0; i < blooms; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * 8 * k;
      const fx = base.x + Math.cos(a) * d * s;
      const fy = base.y - (5 + rand() * 4) * k * s + Math.sin(a) * d * 0.45 * s;
      g.fillStyle(petal, 1);
      g.fillCircle(fx, fy, 2.6 * s);
      g.fillStyle(heart, 1);
      g.fillCircle(fx - 0.5 * s, fy - 0.6 * s, 1.1 * s);
    }
  }
}

/** A square of soil in a stone kerb under a street tree that stands in the paving, drawn about its middle. */
export function drawTreePit(g: G): void {
  const ring = (k: number): { x: number; y: number }[] => [P(-k, -k), P(k, -k), P(k, k), P(-k, k)];
  fan(g, 0xb9b0a3, ring(0.3));
  fan(g, 0x5a4030, ring(0.24));
  fan(g, 0x6e5038, ring(0.16));
}

/** What grows or stands on a scenery tile: a tree in the paving or in a park, or on the beach a palm, a rock or an umbrella in its colour. */
export function cityTreeKind(c: number, r: number): 'street' | 'park' | 'palm' | 'rock' | 0xff7f6a | 0x3fa7b5 {
  const front = seafrontColumn(c);
  if (!isShallowsBeach(c, r) && (front === undefined || r < front.deck - 7 || r > front.deck)) return parkGround('T', c, r) ? 'park' : 'street';
  if ((c === 61 && r === 99) || (c === 20 && r === 112)) return 0xff7f6a;
  if ((c === 109 && r === 99) || (c === 18 && r === 96)) return 0x3fa7b5;
  return (c === 30 && r === 105) || (c === 20 && r === 115) ? 'rock' : 'palm';
}

/** The waterfront uses Beach Town props on the city's existing scenery tiles. */
export function drawCityTree(g: G, c: number, r: number): void {
  const what = cityTreeKind(c, r);
  if (what === 'street' || what === 'park') {
    if (what === 'street') drawTreePit(g);
    drawStreetTree(g, c * 31 + r * 17);
  } else if (what === 'palm') {
    const seed = c * 13 + r * 7;
    drawPalmShadow(g, seed);
    drawPalm(g, seed);
  } else if (what === 'rock') drawBeachRock(g, -0.5, -0.5);
  else drawUmbrella(g, -0.5, -0.5, what);
}

/** A street tree before it is drawn, in art pixels about its foot: its crown of leaf clusters and what is scattered on them. */
export interface StreetTree {
  readonly kind: 'pine' | 'poplar' | 'broad';
  readonly leaf: (typeof LEAVES)[number];
  readonly clusters: readonly { readonly x: number; readonly y: number; readonly r: number }[];
  /** Flecks of light and shade: which cluster each lies on, and where from its middle. */
  readonly flecks: readonly { readonly on: number; readonly dx: number; readonly dy: number; readonly r: number; readonly color: number; readonly alpha: number }[];
  /** Blossom or fruit, or null for a tree with neither. */
  readonly bloom: { readonly color: number; readonly fruit: boolean; readonly spots: readonly { readonly on: number; readonly dx: number; readonly dy: number }[] } | null;
}

/** The tree a seed grows into: a broadleaf, now and then in bloom, a poplar or a pine. */
export function streetTree(seed: number): StreetTree {
  const rand = rng(seed);
  const leaf = LEAVES[seed % LEAVES.length] ?? LEAVES[0];
  const kind = seed % 7 === 0 ? 'pine' : seed % 5 === 0 ? 'poplar' : 'broad';
  if (kind === 'pine') return { kind, leaf, clusters: [], flecks: [], bloom: null };
  const tall = kind === 'poplar';
  const count = tall ? 7 : 9;
  const clusters = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return tall
      ? { x: (rand() - 0.5) * 12, y: -36 - t * 46 - rand() * 4, r: 9 + rand() * 4 - t * 2 }
      : { x: (rand() - 0.5) * 30, y: -44 - rand() * 22, r: 11 + rand() * 7 };
  });
  const spot = (reach: number): { on: number; dx: number; dy: number } => {
    const on = Math.floor(rand() * clusters.length);
    const a = rand() * Math.PI * 2;
    const d = rand() * (clusters[on]?.r ?? 10) * reach;
    return { on, dx: Math.cos(a) * d, dy: Math.sin(a) * d };
  };
  const flecks = Array.from({ length: 18 }, () => {
    const at = spot(0.8);
    const color = rand() > 0.4 ? leaf.glint : leaf.dark;
    const alpha = rand() > 0.4 ? 0.7 : 0.45;
    return { ...at, color, alpha, r: 1 + rand() * 1.4 };
  });
  // Some broadleaf trees are in bloom: pink or white blossom, or a citrus tree in fruit.
  const color = kind === 'broad' ? (seed % 9 === 2 ? 0xf7a8c0 : seed % 9 === 5 ? 0xfff2f4 : seed % 11 === 3 ? 0xffa53c : null) : null;
  if (color === null) return { kind, leaf, clusters, flecks, bloom: null };
  const fruit = color === 0xffa53c;
  return { kind, leaf, clusters, flecks, bloom: { color, fruit, spots: Array.from({ length: fruit ? 12 : 30 }, () => spot(0.85)) } };
}

// A shaded canopy built up from clusters.
function drawStreetTree(g: G, seed: number): void {
  const s = ART_SCALE;
  const { kind, leaf, clusters, flecks, bloom } = streetTree(seed);
  g.fillStyle(0x24183c, 0.22);
  g.fillEllipse(14 * s, 2 * s, (kind === 'poplar' ? 30 : 46) * s, 14 * s);
  const trunkTop = kind === 'pine' ? -18 : -30;
  g.fillStyle(0x5a3a2c, 1);
  g.fillTriangle(-5.5 * s, 0, 5.5 * s, 0, 0, trunkTop * 0.55 * s);
  g.fillTriangle(-3.2 * s, 0, 3.2 * s, 0, -1.6 * s, trunkTop * s);
  g.fillTriangle(3.2 * s, 0, 1.6 * s, trunkTop * s, -1.6 * s, trunkTop * s);
  g.fillStyle(0x86594a, 1);
  g.fillTriangle(-3.2 * s, 0, -1.2 * s, 0, -1.6 * s, trunkTop * s);
  if (kind === 'pine') {
    for (let i = 0; i < 4; i++) {
      const y = -18 - i * 15;
      const w = 26 - i * 5;
      g.fillStyle(leaf.dark, 1);
      g.fillTriangle(-w * s, y * s, w * s, y * s, 0, (y - 26) * s);
      g.fillStyle(leaf.mid, 1);
      g.fillTriangle(-w * s, y * s, 0, (y + 2) * s, 0, (y - 26) * s);
      g.fillStyle(leaf.light, 0.8);
      g.fillTriangle(-w * 0.8 * s, (y - 3) * s, -w * 0.15 * s, (y - 2) * s, 0, (y - 24) * s);
    }
    return;
  }
  if (kind === 'broad') {
    g.lineStyle(2 * s, 0x5a3a2c, 1);
    g.lineBetween(0, -24 * s, -8 * s, -38 * s);
    g.lineBetween(0, -26 * s, 9 * s, -40 * s);
  }
  for (const b of clusters) {
    g.fillStyle(leaf.dark, 1);
    g.fillCircle((b.x + 2) * s, (b.y + 3) * s, b.r * s);
  }
  for (const b of clusters) {
    g.fillStyle(leaf.mid, 1);
    g.fillCircle(b.x * s, b.y * s, b.r * 0.88 * s);
  }
  for (const b of clusters) {
    g.fillStyle(leaf.light, 0.9);
    g.fillCircle((b.x - b.r * 0.3) * s, (b.y - b.r * 0.32) * s, b.r * 0.5 * s);
  }
  for (const { on, dx, dy, r, color, alpha } of flecks) {
    const b = clusters[on] ?? { x: 0, y: -50 };
    g.fillStyle(color, alpha);
    g.fillCircle((b.x + dx) * s, (b.y + dy) * s, r * s);
  }
  if (bloom === null) return;
  const { color, fruit, spots } = bloom;
  for (const { on, dx, dy } of spots) {
    const b = clusters[on] ?? { x: 0, y: -50 };
    const x = (b.x + dx) * s;
    const y = (b.y + dy) * s;
    g.fillStyle(fruit ? 0xd9781c : shade(color, 0.12), 1);
    g.fillCircle(x + 0.5 * s, y + 0.5 * s, (fruit ? 2.6 : 2) * s);
    g.fillStyle(color, 1);
    g.fillCircle(x, y, (fruit ? 2.2 : 1.7) * s);
  }
}

// A modern street light: a slim two-tone pole on a small base plate, a thin arm out over the road and a flat LED
// head that glows warm underneath. Its only glow is a small halo under the head, so nobody walking by is washed out.
export function drawStreetLamp(g: G, c: number, r: number): void {
  const x = c + 0.5;
  const y = r + 0.5;
  const s = ART_SCALE;
  fan(g, 0x3c3a44, [P(x - 0.1, y, 0), P(x, y - 0.1, 0), P(x + 0.1, y, 0), P(x, y + 0.1, 0)]);
  fan(g, 0x2b2a32, [P(x - 0.1, y, 0), P(x, y + 0.1, 0), P(x, y + 0.1, 2), P(x - 0.1, y, 2)]);
  fan(g, 0x22212a, [P(x, y + 0.1, 0), P(x + 0.1, y, 0), P(x + 0.1, y, 2), P(x, y + 0.1, 2)]);
  const foot = P(x, y, 2);
  const top = P(x, y, 104);
  g.lineStyle(2.2 * s, 0x4a4854, 1);
  g.lineBetween(foot.x - 0.5 * s, foot.y, top.x - 0.5 * s, top.y);
  g.lineStyle(1.2 * s, 0x2a2930, 1);
  g.lineBetween(foot.x + 0.7 * s, foot.y, top.x + 0.7 * s, top.y);
  // The arm rises a touch as it reaches out, then the head: a slim dark housing with a lit strip below.
  const end = { x: top.x + 22 * s, y: top.y - 3 * s };
  g.lineStyle(1.6 * s, 0x44424e, 1);
  g.lineBetween(top.x, top.y, end.x, end.y);
  fan(g, 0x2e2c36, [{ x: end.x - 8 * s, y: end.y - 1.5 * s }, { x: end.x + 6 * s, y: end.y - 3.5 * s }, { x: end.x + 7 * s, y: end.y - 0.5 * s }, { x: end.x - 7 * s, y: end.y + 1.5 * s }]);
  fan(g, 0xfff3d2, [{ x: end.x - 6.5 * s, y: end.y + 1.2 * s }, { x: end.x + 6.5 * s, y: end.y - 0.8 * s }, { x: end.x + 6 * s, y: end.y + 0.4 * s }, { x: end.x - 6 * s, y: end.y + 2.4 * s }]);
  g.fillStyle(0xffe3a8, 0.16);
  g.fillEllipse(end.x, end.y + 5 * s, 22 * s, 10 * s);
}

export function drawContainer(g: G, c: number, r: number, seed: number): void {
  const colors = [0xc0503a, 0x3a7ac0, 0x4a9a5a, 0xd8a040, 0x8a5ac0];
  const col = colors[seed % colors.length] ?? 0xc0503a;
  prism(g, c + 0.05, r + 0.1, c + 0.95, r + 0.9, 0, 36, col);
  if (seed % 3 === 0) prism(g, c + 0.05, r + 0.1, c + 0.95, r + 0.9, 36, 36, colors[(seed + 2) % colors.length] ?? col);
  g.lineStyle(1 * ART_SCALE, shade(col, 0.35), 0.7);
  for (let i = 1; i < 6; i++) {
    const a = P(c + 0.05 + i * 0.15, r + 0.9, 2);
    const e = P(c + 0.05 + i * 0.15, r + 0.9, 34);
    g.lineBetween(a.x, a.y, e.x, e.y);
  }
}

// The ₿ mark as strokes on a 120-unit coin, so it never depends on the font having the glyph.
function traceBitcoinMark(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-14, -26);
  ctx.lineTo(-14, 26);
  ctx.moveTo(-14, -26);
  ctx.lineTo(4, -26);
  ctx.arc(4, -13, 13, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-14, 0);
  ctx.moveTo(-14, 0);
  ctx.lineTo(6, 0);
  ctx.arc(6, 13, 13, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-14, 26);
  for (const x of [-8, 2]) {
    ctx.moveTo(x, -26);
    ctx.lineTo(x, -38);
    ctx.moveTo(x, 26);
    ctx.lineTo(x, 38);
  }
}

// A gold play-sats coin with the ₿ mark, tilted like the logo, made once per scene.
export function makeCoinTexture(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const mid = size / 2;
  ctx.fillStyle = '#2a1a33';
  ctx.beginPath();
  ctx.arc(mid, mid, 63, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8862f';
  ctx.beginPath();
  ctx.arc(mid, mid, 59, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.arc(mid, mid - 2, 51, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0a63f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mid, mid - 2, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(mid - 3, mid - 2);
  ctx.rotate((14 * Math.PI) / 180);
  ctx.strokeStyle = '#8a5a14';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  traceBitcoinMark(ctx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 246, 230, 0.75)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(mid, mid - 2, 38, Math.PI * 1.1, Math.PI * 1.4);
  ctx.stroke();
  scene.textures.addCanvas(key, canvas);
}
