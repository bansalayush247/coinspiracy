// Beach Town as the ferry sees it from the water: the town's own ground, stalls, palms and piers, about the berth.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { BEACH_HEIGHT, BEACH_MAP, BEACH_WIDTH } from '@byzantine-council/shared/hub';
import { BEACH_SHEETS, beachDistance, paintBeachLand } from '../beach/beachGround.js';
import { beachPieces, lightTorches } from '../beach/beachProps.js';
import { hasGroundSheets, loadGroundSheets } from '../city/groundSheets.js';
import { bridgeEdges, bridgeSideDepth, type BridgeSide } from '../game/bridgeArt.js';
import { showBridgeEdge } from '../game/bridgePictures.js';
import { isoDepth, worldToScreen } from '../game/iso.js';
import { quality } from '../game/quality.js';
import { boardLabel, departureBoard } from './ferryDock.js';
import { renderShelfWater, tiltToWorld } from './shelfWater.js';

interface Standing {
  readonly depth: number;
  readonly thing: Phaser.GameObjects.Container | Phaser.GameObjects.Image;
}

const KEY = 'beach-ferry-coast-art';
// How many tiles of light water are painted round the town.
const MARGIN = 4;
const SHARPNESS = { high: 0.75, low: 0.3 };
const WIDEST = 4096;

// The ground as one picture, painted again if its texture arrives while the ferry sails.
function coastGround(scene: Phaser.Scene, origin: Vec2): Phaser.GameObjects.Image {
  const left = worldToScreen(-MARGIN, BEACH_HEIGHT + MARGIN).x;
  const top = worldToScreen(-MARGIN, -MARGIN).y;
  const width = worldToScreen(BEACH_WIDTH + MARGIN, -MARGIN).x - left;
  const height = worldToScreen(BEACH_WIDTH + MARGIN, BEACH_HEIGHT + MARGIN).y - top;
  const scale = Math.min(SHARPNESS[quality.current === 'low' ? 'low' : 'high'], WIDEST / width);
  const shelf = document.createElement('canvas');
  shelf.width = BEACH_WIDTH + MARGIN * 2;
  shelf.height = BEACH_HEIGHT + MARGIN * 2;
  renderShelfWater(shelf, -MARGIN, -MARGIN, beachDistance);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const paint = (): void => {
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    tiltToWorld(ctx, left, top, scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shelf, -MARGIN, -MARGIN);
    paintBeachLand(ctx, true);
  };
  paint();
  if (scene.textures.exists(KEY)) scene.textures.remove(KEY);
  const texture = scene.textures.addCanvas(KEY, canvas);
  const image = scene.add.image(left - origin.x, top - origin.y, KEY).setOrigin(0).setScale(1 / scale);
  let gone = false;
  image.once(Phaser.GameObjects.Events.DESTROY, () => {
    gone = true;
    if (scene.textures.get(KEY) === texture) scene.textures.remove(KEY);
  });
  if (!hasGroundSheets(BEACH_SHEETS)) {
    void loadGroundSheets(BEACH_SHEETS).then((came) => {
      if (!came || gone) return;
      paint();
      texture?.refresh();
    });
  }
  return image;
}

/** Beach Town as the ferry sees it, as one model whose origin is where the ferry ties up. */
export function buildBeachCoast(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const { at: berth, ship, sign } = FERRY_TUNING.stops.beach;
  const origin = worldToScreen(ship.x, ship.y);
  const pieces = beachPieces(scene);
  const standing: Standing[] = pieces.map(({ g, depth }) => ({ depth, thing: g }));
  lightTorches(scene, pieces, true, (flame) => { standing.push({ depth: flame.depth, thing: flame }); });
  const atPier = (c: number, r: number, side: BridgeSide): boolean =>
    c >= 12 && c <= 16 && r >= 18 && r <= 21 && (side === 'e' || (r === 21 && side === 's') || Math.hypot(c + 0.5 - berth.x, r + 0.5 - berth.y) < 1.8);
  for (let r = 0; r < BEACH_HEIGHT; r++) {
    for (let c = 0; c < BEACH_WIDTH; c++) {
      for (const edge of bridgeEdges(BEACH_MAP, c, r, atPier)) standing.push({ depth: bridgeSideDepth(c, r, edge.side), thing: showBridgeEdge(scene, c, r, edge) });
    }
  }
  const post = worldToScreen(sign.x, sign.y);
  standing.push({ depth: isoDepth(sign.x, sign.y), thing: departureBoard(scene).setPosition(post.x, post.y) });
  standing.sort((a, b) => a.depth - b.depth);
  const things = standing.map(({ thing }) => thing.setPosition(thing.x - origin.x, thing.y - origin.y));
  return scene.add.container(0, 0, [coastGround(scene, origin), ...things, boardLabel(scene, post.x - origin.x, post.y - origin.y)]);
}
