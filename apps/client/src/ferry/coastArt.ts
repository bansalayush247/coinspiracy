// The towns as the ferry sees them from the water: each one drawn from its own map, tiles, buildings and palms, about
// the berth the crossing leaves from or comes in to.
import Phaser from 'phaser';
import { tileAt, type CitadelMap, type Vec2 } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_MAP, FERRY_TUNING, type FerryIsland } from '@byzantine-council/shared/city';
import { colorNumber, getShop } from '@byzantine-council/shared/economy';
import { BEACH_LANDMARKS, BEACH_MAP, HOME_HUT, SHOP_BOOTHS } from '@byzantine-council/shared/hub';
import { P, drawBeachLandmark, drawBeachRock, drawHut, drawPalm, drawPalmShadow, extractBeachOutlines, fan, prism } from '../beach/beachArt.js';
import { buildingFront, cityFerrySand, cityGroundColor, drawBuilding, drawCityTree } from '../city/cityArt.js';
import { CITY_SAND, SHALLOWS_BEACHES, citySandAt, isShallowsBeach, shallowsShoreDistance } from '../city/cityBeach.js';
import { coastCurve, coastEdge, coastTileCorners, coastTileOutline } from '../city/cityCoast.js';
import { FERRY_LANDING, isSeafrontDeck, seafrontBank, seafrontBeachDistance, seafrontColumn } from '../city/citySeafront.js';
import { bridgeSideDepth, bridgeWaterSides, drawBridgeEdge, paintBridgeDeck, paintBridgeWaterShadow } from '../game/bridgeArt.js';
import { bridgeKindAt } from '../game/bridgeKind.js';
import { hex, jitter, rng } from '../game/groundPaint.js';
import { TILE_H, TILE_W, worldToScreen } from '../game/iso.js';
import { shade } from '../game/palette.js';
import { BEACH_SAND, coastalCaustic, coastalWaterColor, paintBeachSandDetails, paintCoastalSwash, seabedRipple } from '../game/shorePaint.js';
import { CITY_PIER, boardLabel, drawDepartureBoard, drawPierDeck, drawPierKit } from './ferryDock.js';

type G = Phaser.GameObjects.Graphics;

interface Window {
  readonly map: CitadelMap;
  readonly c0: number;
  readonly r0: number;
  readonly c1: number;
  readonly r1: number;
  readonly anchor: Vec2;
}

const CLIFF = 14;
// How far from the berth a crossing can ever see, in world pixels; nothing past it is drawn.
const SIGHT = { x: 2300, y: 1700 };

function windowFor(island: FerryIsland): Window {
  const { ship } = FERRY_TUNING.stops[island];
  if (island === 'beach') return { map: BEACH_MAP, c0: 0, r0: 0, c1: BEACH_MAP.width - 1, r1: BEACH_MAP.height - 1, anchor: ship };
  // The waterfront and the neighbourhoods behind it. Preserve the real shoreline at both ends of the trip.
  return { map: CITY_MAP, c0: 0, r0: Math.floor(ship.y) - 35, c1: CITY_MAP.width - 1, r1: CITY_MAP.height - 1, anchor: ship };
}

const land = (t: string): boolean => t !== '~' && t !== '#' && t !== '';
const projection = ({ x, y }: Vec2): Phaser.Math.Vector2 => {
  const p = P(x, y);
  return new Phaser.Math.Vector2(p.x, p.y);
};

function coastFace(g: G, a: Vec2, b: Vec2, depth: number, color: number): void {
  fan(g, color, [P(a.x, a.y), P(b.x, b.y), P(b.x, b.y, -depth), P(a.x, a.y, -depth)]);
}

function curvedCoastFace(g: G, curve: readonly Vec2[], depth: number, color: number): void {
  for (const [i, a] of curve.entries()) {
    const b = curve[i + 1];
    if (b !== undefined) coastFace(g, a, b, depth, color);
  }
}

function renderShelfWater(
  canvas: HTMLCanvasElement,
  c0: number,
  r0: number,
  distanceAt: (x: number, y: number) => number,
): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let j = 0; j < canvas.height; j++) {
    const y = r0 + j + 0.5;
    for (let i = 0; i < canvas.width; i++) {
      const x = c0 + i + 0.5;
      const d = distanceAt(x, y);
      const ripple = seabedRipple(x, y);
      const eff = Math.max(0, d + ripple * 0.4);
      const fade = Math.max(0, Math.min(1, 1 - (eff - 0.1) / 4.2));
      if (fade <= 0.01) continue;
      const depth = Math.max(0, Math.min(1, eff / 4.5));
      const shallow = Math.max(0, Math.min(1, 1 - eff / 3.1));
      const col = coastalWaterColor(depth, shallow, coastalCaustic(x, y));
      const off = (j * canvas.width + i) * 4;
      img.data[off] = (col >> 16) & 255;
      img.data[off + 1] = (col >> 8) & 255;
      img.data[off + 2] = col & 255;
      img.data[off + 3] = Math.round(235 * Math.pow(fade, 0.72));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function cityFerryCoastOverlay(scene: Phaser.Scene, origin: Vec2, win: Window): Phaser.GameObjects.Image {
  const key = 'city-ferry-coast-shallows';
  const c0 = win.c0;
  const r0 = Math.max(win.r0, 88);
  const c1 = win.c1 + 2;
  const r1 = win.r1 + 5;
  const left = P(c0, r1).x;
  const top = P(c0, r0).y;
  const width = P(c1, r0).x - left;
  const height = P(c1, r1).y - top;
  const scale = 0.44;
  if (!scene.textures.exists(key)) {
    const shelf = document.createElement('canvas');
    shelf.width = c1 - c0 + 4;
    shelf.height = r1 - r0 + 4;
    renderShelfWater(shelf, c0 - 2, r0 - 2, (x, y) => {
      const inRiverMouth = Math.floor(x) >= 63 && Math.floor(x) <= 65 && y < 99.6;
      const dSea = inRiverMouth ? 9 : seafrontBeachDistance(x, y);
      return Math.min(dSea, shallowsShoreDistance(x, y));
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    ctx.setTransform(TILE_W * scale / 2, TILE_H * scale / 2, -TILE_W * scale / 2, TILE_H * scale / 2, -left * scale, -top * scale);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shelf, c0 - 2, r0 - 2, shelf.width, shelf.height);
    ctx.restore();
    // Draw curved Shallows sandy islets with organic lacy swash instead of solid stroke outlines.
    const nearBridge = (x: number, y: number): boolean => {
      for (const dy of [-0.55, 0.55]) {
        for (const dx of [-0.55, 0.55]) {
          if (tileAt(CITY_MAP, Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
        }
      }
      return false;
    };
    for (const beach of SHALLOWS_BEACHES) {
      const poly = new Path2D();
      beach.shore.forEach(({ x, y }, i) => {
        if (i === 0) poly.moveTo(x, y);
        else poly.lineTo(x, y);
      });
      poly.closePath();
      ctx.save();
      ctx.clip(poly);
      for (let r = beach.box.r0 - 1; r <= beach.box.r1 + 1; r++) {
        for (let c = beach.box.c0 - 1; c <= beach.box.c1 + 1; c++) {
          const rand = rng(c * 7919 + r * 104729);
          ctx.fillStyle = hex(jitter(CITY_SAND, rand, 0.03));
          ctx.fillRect(c - 0.01, r - 0.01, 1.02, 1.02);
          paintBeachSandDetails(ctx, c, r, rand);
        }
      }
      ctx.restore();
      paintCoastalSwash(ctx, beach.shore, { closed: true, skipAt: nearBridge });
    }
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.image(left - origin.x, top - origin.y, key).setOrigin(0).setScale(1 / scale);
}

function beachFerryCoastCanvas(scene: Phaser.Scene, origin: Vec2): Phaser.GameObjects.Image {
  const key = 'beach-ferry-coast-art';
  const at = (c: number, r: number): string => tileAt(BEACH_MAP, c, r);
  const margin = 4;
  const c0 = -margin;
  const r0 = -margin;
  const c1 = BEACH_MAP.width + margin;
  const r1 = BEACH_MAP.height + margin;
  const left = P(c0, r1).x;
  const top = P(c0, r0).y;
  const width = P(c1, r0).x - left;
  const height = P(c1, r1).y - top;
  const scale = 0.46;
  if (!scene.textures.exists(key)) {
    const outlines = extractBeachOutlines(BEACH_MAP, at);
    const shelf = document.createElement('canvas');
    shelf.width = BEACH_MAP.width + margin * 2;
    shelf.height = BEACH_MAP.height + margin * 2;
    renderShelfWater(shelf, c0, r0, (x, y) => {
      let best = 9;
      for (let dr = -4; dr <= 4; dr++) {
        for (let dc = -4; dc <= 4; dc++) {
          const tc = Math.floor(x) + dc;
          const tr = Math.floor(y) + dr;
          const t = at(tc, tr);
          if (t === '~' || t === '#' || t === '') continue;
          const dx = Math.max(tc - x, 0, x - (tc + 1));
          const dy = Math.max(tr - y, 0, y - (tr + 1));
          best = Math.min(best, Math.hypot(dx, dy));
        }
      }
      return best;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    ctx.setTransform(TILE_W * scale / 2, TILE_H * scale / 2, -TILE_W * scale / 2, TILE_H * scale / 2, -left * scale, -top * scale);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shelf, c0, r0, shelf.width, shelf.height);
    ctx.restore();
    const mask = new Path2D();
    for (const poly of outlines) {
      const p0 = poly[0];
      if (!p0) continue;
      mask.moveTo(p0.x, p0.y);
      for (const pt of poly.slice(1)) mask.lineTo(pt.x, pt.y);
      mask.closePath();
    }
    ctx.save();
    ctx.clip(mask);
    for (let r = 0; r < BEACH_MAP.height; r++) {
      for (let c = 0; c < BEACH_MAP.width; c++) {
        const t = at(c, r);
        if (t === '~' || t === '#' || t === '=') continue;
        const rand = rng(c * 811 + r * 977);
        const base = t === ',' ? 0x99b86b : t === 'd' ? 0xd9c2a4 : BEACH_SAND;
        ctx.fillStyle = hex(jitter(base, rand, 0.03));
        ctx.fillRect(c - 0.02, r - 0.02, 1.04, 1.04);
        if (t !== ',' && t !== 'd') paintBeachSandDetails(ctx, c, r, rand);
      }
    }
    ctx.restore();
    const nearPier = (x: number, y: number): boolean => {
      for (const dy of [-0.55, 0.55]) {
        for (const dx of [-0.55, 0.55]) {
          if (at(Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
        }
      }
      return false;
    };
    for (const poly of outlines) paintCoastalSwash(ctx, poly, { closed: true, skipAt: nearPier });
    for (let r = 0; r < BEACH_MAP.height; r++) {
      for (let c = 0; c < BEACH_MAP.width; c++) {
        if (at(c, r) === '=') paintBridgeWaterShadow(ctx, BEACH_MAP, c, r);
      }
    }
    for (let r = 0; r < BEACH_MAP.height; r++) {
      for (let c = 0; c < BEACH_MAP.width; c++) {
        if (at(c, r) === '=') paintBridgeDeck(ctx, BEACH_MAP, c, r, rng(c * 811 + r * 977), 'timber', BEACH_SAND);
      }
    }
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.image(left - origin.x, top - origin.y, key).setOrigin(0).setScale(1 / scale);
}

/** Draws an island's coast into a new container whose origin is the point nearest the ferry. */
export function buildCoast(scene: Phaser.Scene, island: FerryIsland): Phaser.GameObjects.Container {
  const win = windowFor(island);
  const origin = worldToScreen(win.anchor.x, win.anchor.y);
  const root = scene.add.container(0, 0);
  const at = (c: number, r: number): string => tileAt(win.map, c, r);
  const city = island === 'city';
  const seen = (x: number, y: number): boolean => {
    const s = worldToScreen(x, y);
    return Math.abs(s.x - origin.x) < SIGHT.x && Math.abs(s.y - origin.y) < SIGHT.y;
  };
  const ground = scene.add.graphics().setPosition(-origin.x, -origin.y);
  if (city) {
    root.add(cityFerryCoastOverlay(scene, origin, win));
    root.add(ground);
    for (let r = win.r0; r <= win.r1; r++) {
      for (let c = win.c0; c <= win.c1; c++) {
        if (!seen(c, r)) continue;
        const t = seafrontBank(c, r) ?? at(c, r);
        if (isShallowsBeach(c, r) || seafrontColumn(c)?.deck === r) continue;
        if (!land(t)) {
          for (const corner of coastTileCorners(c, r)) {
            const { dry } = corner;
            const sand = citySandAt(dry.c, dry.r, dry.tile);
            const color = cityGroundColor(dry.tile, dry.c, dry.r);
            const curve = coastCurve(corner);
            fan(ground, color, [projection(corner.vertex), ...curve.map(projection)]);
            if (corner.from.x > corner.vertex.x || corner.to.y > corner.vertex.y) {
              curvedCoastFace(ground, curve, dry.tile === '=' || sand ? CLIFF / 3 : CLIFF, shade(color, 0.4));
            }
          }
          continue;
        }
        const sand = citySandAt(c, r, t);
        const color = cityGroundColor(t, c, r);
        const outline = coastTileOutline(c, r).map(projection);
        fan(ground, color, outline);
        const depth = t === '=' || sand ? CLIFF / 3 : CLIFF;
        if (!land(at(c, r + 1))) {
          const [a, b] = coastEdge(c, r + 1, false);
          coastFace(ground, a, b, depth, shade(color, 0.35));
        }
        if (!land(at(c + 1, r))) {
          const [a, b] = coastEdge(c + 1, r, true);
          coastFace(ground, a, b, depth, shade(color, 0.5));
        }
        for (const corner of coastTileCorners(c, r)) {
          if (corner.vertex.x === c + 1 || corner.vertex.y === r + 1) {
            curvedCoastFace(ground, coastCurve(corner), depth, shade(color, 0.4));
          }
        }
      }
    }
    root.add(cityFerrySand(scene, origin));
  } else {
    root.add(beachFerryCoastCanvas(scene, origin));
    root.add(ground);
  }
  const props: { depth: number; draw: (g: G) => void; at?: Vec2 }[] = [];
  const skipCoastBridge = (c: number, r: number, side: 'n' | 's' | 'w' | 'e'): boolean => {
    if (city) {
      return (
        c + 0.5 >= FERRY_LANDING.left - 0.5 &&
        c + 0.5 <= FERRY_LANDING.left + FERRY_LANDING.width + 0.5 &&
        r + 0.5 >= FERRY_LANDING.top - 0.5 &&
        r + 0.5 <= FERRY_LANDING.top + FERRY_LANDING.height + 0.5
      );
    }
    const beachFerry = FERRY_TUNING.stops.beach;
    return c >= 12 && c <= 16 && r >= 18 && r <= 21 && (side === 'e' || (r === 21 && side === 's') || Math.hypot(c + 0.5 - beachFerry.at.x, r + 0.5 - beachFerry.at.y) < 1.8);
  };
  if (island === 'city') {
    for (const b of CITY_BUILDINGS) {
      if (b.box.c1 < win.c0 || b.box.c0 > win.c1 || b.box.r1 < win.r0 || b.box.r0 > win.r1) continue;
      if (!seen((b.box.c0 + b.box.c1) / 2, (b.box.r0 + b.box.r1) / 2)) continue;
      props.push({ depth: buildingFront(b.box), draw: (g) => { drawBuilding(g, b); } });
    }
    for (let r = win.r0; r <= win.r1; r++) {
      for (let c = win.c0; c <= win.c1; c++) {
        if (!seen(c, r)) continue;
        const t = at(c, r);
        if (t === 'T') props.push({ depth: c + r + 1, at: { x: c + 0.5, y: r + 0.5 }, draw: (g) => { drawCityTree(g, c, r); } });
        else if (t === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
          for (const side of bridgeWaterSides(CITY_MAP, c, r, skipCoastBridge)) {
            const kind = bridgeKindAt(CITY_MAP, c, r);
            props.push({
              depth: bridgeSideDepth(c, r, side) / 32,
              draw: (g) => { drawBridgeEdge(g, c, r, side, kind, false); },
            });
          }
        }
      }
    }
    root.add(pierDeck(scene, origin));
    const { left, top, width, height } = CITY_PIER;
    props.push({ depth: left + width / 2 + top + height, draw: (g) => { drawPierKit(g, CITY_PIER); } });
  } else {
    for (const site of BEACH_LANDMARKS) {
      props.push({ depth: site.col + site.row + site.width + site.depth, draw: (g) => { drawBeachLandmark(g, site); } });
    }
    for (const [id, booth] of Object.entries(SHOP_BOOTHS)) {
      const color = colorNumber(getShop(id)?.color ?? '#ffd27a');
      props.push({ depth: booth.col + booth.row + 4, draw: (g) => { booth2x2(g, booth.col, booth.row, color); } });
    }
    props.push({ depth: HOME_HUT.col + HOME_HUT.row + 4, draw: (g) => { drawHut(g, HOME_HUT.col, HOME_HUT.row); } });
    for (let r = win.r0; r <= win.r1; r++) {
      for (let c = win.c0; c <= win.c1; c++) {
        const t = at(c, r);
        if (t === 'T') {
          props.push({
            depth: c + r + 1,
            at: { x: c + 0.5, y: r + 0.5 },
            draw: (g) => {
              drawPalmShadow(g, c * 31 + r);
              drawPalm(g, c * 31 + r);
            },
          });
        } else if (t === 'R') {
          props.push({ depth: c + r + 1, draw: (g) => { drawBeachRock(g, c, r); } });
        } else if (t === '=') {
          for (const side of bridgeWaterSides(BEACH_MAP, c, r, skipCoastBridge)) {
            props.push({
              depth: bridgeSideDepth(c, r, side) / 32,
              draw: (g) => { drawBridgeEdge(g, c, r, side, 'timber', false); },
            });
          }
        }
      }
    }
  }
  const { sign } = FERRY_TUNING.stops[island];
  props.push({ depth: sign.x + sign.y, at: sign, draw: drawDepartureBoard });
  props.sort((a, b) => a.depth - b.depth);
  for (const p of props) {
    const g = scene.add.graphics();
    if (p.at === undefined) g.setPosition(-origin.x, -origin.y);
    else {
      const s = worldToScreen(p.at.x, p.at.y);
      g.setPosition(s.x - origin.x, s.y - origin.y);
    }
    p.draw(g);
    root.add(g);
  }
  const post = worldToScreen(sign.x, sign.y);
  root.add(boardLabel(scene, post.x - origin.x, post.y - origin.y));
  return root;
}

function pierDeck(scene: Phaser.Scene, origin: Vec2): G {
  const g = scene.add.graphics().setPosition(-origin.x, -origin.y);
  drawPierDeck(g, CITY_PIER);
  return g;
}

// A Beach Town stall: a striped awning over a wooden booth.
function booth2x2(g: G, c: number, r: number, color: number): void {
  prism(g, c + 0.1, r + 0.1, c + 1.9, r + 1.9, 0, 56, 0xd9a86a);
  prism(g, c, r, c + 2, r + 2, 56, 10, color);
  fan(g, 0xfff6e6, [P(c, r + 2, 56), P(c + 1, r + 2, 56), P(c + 1, r + 2, 48), P(c, r + 2, 48)]);
}
