// Port Concord as the ferry sees it from the water: the city's own ground, buildings, trees and bridges, as much of them
// as comes into view on one leg of a crossing.
import Phaser from 'phaser';
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CHUNK, CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_WIDTH, FERRY_TUNING } from '@byzantine-council/shared/city';
import { buildingFront, drawContainer, drawStreetMarkings, hasFlowerBed, paintCityGround } from '../city/cityArt.js';
import { shallowsShoreDistance } from '../city/cityBeach.js';
import { showBuilding, showFlowerBed, showGreenery, showLamp, showPiece } from '../city/cityPictures.js';
import { isCityBridgeRailExcluded, isSeafrontDeck, seafrontBeachDistance, seafrontColumn } from '../city/citySeafront.js';
import { sortDepth } from '../city/CityScene.js';
import { drawDecks } from '../city/deckArt.js';
import { dockOwns, dockPieces } from '../city/docksArt.js';
import { drawDockMarkings, drawDockPaint } from '../city/docksGround.js';
import { hasGroundSheets, loadGroundSheets } from '../city/groundSheets.js';
import { drawShoreRocks, drawTipVerge } from '../city/gullmoorGround.js';
import { tipOwns, tipPieces } from '../city/gullmoorArt.js';
import { drawBreakwaterRocks, drawQuays } from '../city/quayArt.js';
import { bridgeEdges, bridgeSideDepth } from '../game/bridgeArt.js';
import { showBridgeEdge } from '../game/bridgePictures.js';
import type { Ctx } from '../game/groundPaint.js';
import { TILE_H, worldToScreen } from '../game/iso.js';
import { quality } from '../game/quality.js';
import { CITY_PIER, boardLabel, departureBoard, pierDeck, pierKit } from './ferryDock.js';
import { renderShelfWater, tiltToWorld } from './shelfWater.js';
import type { Sight } from './voyage.js';

type G = Phaser.GameObjects.Graphics;
type Block = readonly [cx: number, cy: number];

interface Standing {
  readonly depth: number;
  readonly thing: Phaser.GameObjects.GameObject;
}

const KEY = 'city-ferry-shore';
// World pixels painted past the edge of sight, for the ferry's roll and rounding.
const SPARE = 24;
const SHARPNESS = { high: 0.75, low: 0.3 };
// How far past a block's ground its buildings and trees reach, in world pixels.
const OVERHANG = { side: 80, up: 700 };
// The river has no beach before it meets the sea.
const RIVER = { c0: 63, c1: 65, mouth: 99.6 };
// The light water reaches this many tiles off a beach, and no beach lies north of `north`.
const SHELF = { reach: 5, north: 88 };
const FLAT_LAYERS: readonly ((g: G, cx: number, cy: number) => unknown)[] = [
  drawStreetMarkings, drawDecks, drawQuays, drawDockMarkings, drawDockPaint, drawShoreRocks, drawBreakwaterRocks, drawTipVerge,
];

// The blocks whose ground, or whatever stands on it, can come into sight.
function blocksInSight(origin: Vec2, { left, top, right, bottom }: Sight): readonly Block[] {
  const blocks: Block[] = [];
  for (let cy = 0; cy < CITY_HEIGHT / CHUNK; cy++) {
    for (let cx = 0; cx < CITY_WIDTH / CHUNK; cx++) {
      const middle = worldToScreen((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
      const [x, y, half] = [middle.x - origin.x, middle.y - origin.y, worldToScreen(CHUNK / 2, -CHUNK / 2).x];
      const across = x + half + OVERHANG.side > left && x - half - OVERHANG.side < right;
      if (across && y + half / 2 > top && y - half / 2 - OVERHANG.up < bottom) blocks.push([cx, cy]);
    }
  }
  return blocks;
}

function shelfDistance(x: number, y: number): number {
  const c = Math.floor(x);
  const upRiver = c >= RIVER.c0 && c <= RIVER.c1 && y < RIVER.mouth;
  return Math.min(upRiver ? Infinity : seafrontBeachDistance(x, y), shallowsShoreDistance(x, y));
}

function paintShore(ctx: Ctx, left: number, top: number, scale: number, blocks: readonly Block[]): void {
  tiltToWorld(ctx, left, top, scale);
  const shelf = document.createElement('canvas');
  shelf.width = CITY_WIDTH + SHELF.reach * 2;
  shelf.height = CITY_HEIGHT - SHELF.north + SHELF.reach;
  renderShelfWater(shelf, -SHELF.reach, SHELF.north, shelfDistance);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(shelf, -SHELF.reach, SHELF.north);
  for (const [cx, cy] of blocks) paintCityGround(ctx, cx * CHUNK, cy * CHUNK, CHUNK, 'coast');
}

// The ground as one picture, painted again if its texture arrives while the ferry sails.
function shoreGround(scene: Phaser.Scene, origin: Vec2, sight: Sight, blocks: readonly Block[]): Phaser.GameObjects.Image {
  const scale = SHARPNESS[quality.current === 'low' ? 'low' : 'high'];
  const [left, top] = [sight.left - SPARE, sight.top - SPARE];
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((sight.right + SPARE - left) * scale);
  canvas.height = Math.ceil((sight.bottom + SPARE - top) * scale);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const paint = (): void => { paintShore(ctx, origin.x + left, origin.y + top, scale, blocks); };
  paint();
  if (scene.textures.exists(KEY)) scene.textures.remove(KEY);
  const texture = scene.textures.addCanvas(KEY, canvas);
  const image = scene.add.image(left, top, KEY).setOrigin(0).setScale(1 / scale);
  if (!hasGroundSheets()) {
    void loadGroundSheets().then((came) => {
      if (!came || !image.active) return;
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      paint();
      texture?.refresh();
    });
  }
  image.once(Phaser.GameObjects.Events.DESTROY, () => {
    if (scene.textures.exists(KEY)) scene.textures.remove(KEY);
  });
  return image;
}

// Everything that stands in one block, each with the depth the city gives it.
function standingIn(scene: Phaser.Scene, cx: number, cy: number): readonly Standing[] {
  const list: Standing[] = [];
  const inBlock = (c: number, r: number): boolean => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy;
  for (const b of CITY_BUILDINGS) {
    if (b.kind !== 'gatehouse' && inBlock(b.box.c1, b.box.r1)) list.push({ depth: buildingFront(b.box) * (TILE_H / 2), thing: showBuilding(scene, b) });
  }
  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
      if (tipOwns(c, r) || dockOwns(c, r)) continue;
      const t = tileAt(CITY_MAP, c, r);
      const foot = worldToScreen(c + 0.5, r + 0.5);
      const stand = (thing: Phaser.GameObjects.Container, depth = sortDepth(c + 0.5, r + 0.5)): void => {
        list.push({ depth, thing: thing.setPosition(foot.x, foot.y) });
      };
      if (t === 'T') stand(showGreenery(scene, c, r));
      else if (hasFlowerBed(c, r)) stand(showFlowerBed(scene, c, r), -1);
      else if (t === 'L') stand(showLamp(scene));
      else if (t === 'C') {
        const g = new Phaser.GameObjects.Graphics(scene);
        drawContainer(g, c, r, c * 31 + r * 17);
        list.push({ depth: sortDepth(c + 0.5, r + 0.5), thing: g });
      } else if (t === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
        for (const edge of bridgeEdges(CITY_MAP, c, r, isCityBridgeRailExcluded)) list.push({ depth: bridgeSideDepth(c, r, edge.side), thing: showBridgeEdge(scene, c, r, edge) });
      }
    }
  }
  for (const { depth, picture, draw } of [...tipPieces(cx, cy, sortDepth), ...dockPieces(cx, cy, sortDepth)]) {
    if (picture !== undefined) {
      list.push({ depth, thing: showPiece(scene, picture, draw) });
      continue;
    }
    const g = new Phaser.GameObjects.Graphics(scene);
    draw(g);
    list.push({ depth, thing: g });
  }
  return list;
}

/** The part of Port Concord in `sight`, as one model whose origin is where the ferry ties up. */
export function buildCityShore(scene: Phaser.Scene, sight: Sight): Phaser.GameObjects.Container {
  const { ship, sign } = FERRY_TUNING.stops.city;
  const origin = worldToScreen(ship.x, ship.y);
  const blocks = blocksInSight(origin, sight);
  const root = scene.add.container(0, 0, [shoreGround(scene, origin, sight, blocks)]);
  const flat = new Phaser.GameObjects.Graphics(scene);
  for (const draw of FLAT_LAYERS) for (const [cx, cy] of blocks) draw(flat, cx, cy);
  const { left, top, width, height } = CITY_PIER;
  const post = worldToScreen(sign.x, sign.y);
  const standing: Standing[] = [
    ...blocks.flatMap(([cx, cy]) => standingIn(scene, cx, cy)),
    { depth: (left + width / 2 + top + height) * (TILE_H / 2), thing: pierKit(scene, CITY_PIER) },
    { depth: post.y, thing: departureBoard(scene).setPosition(post.x, post.y) },
  ];
  standing.sort((a, b) => a.depth - b.depth);
  root.add(new Phaser.GameObjects.Container(scene, -origin.x, -origin.y, [flat, pierDeck(scene, CITY_PIER), ...standing.map(({ thing }) => thing)]));
  root.add(boardLabel(scene, post.x - origin.x, post.y - origin.y));
  return root;
}
