// Everything that stands in Beach Town, put up piece by piece so that guardians sort between them: for the town itself, and
// for the ferry sailing past it.
import Phaser from 'phaser';
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { SHOPS, colorNumber, isBeachShop, type BeachShopId } from '@byzantine-council/shared/economy';
import { BEACH_HEIGHT, BEACH_LANDMARKS, BEACH_MAP, BEACH_WIDTH, HOME_HUT, SHOP_BOOTHS } from '@byzantine-council/shared/hub';
import { bridgeKindAt } from '../game/bridgeKind.js';
import { addBridgePropsForTile } from '../game/bridgePictures.js';
import { NO_WEAR, type Wear } from '../game/guardianArt.js';
import { TILE_H, TILE_W, isoDepth } from '../game/iso.js';
import { P } from '../game/isoShapes.js';
import type { Swaying } from '../game/mapArt.js';
import { quality } from '../game/quality.js';
import { drawBeachLandmark, drawBeachRock, drawBoothBack, drawBoothFront, drawHut, drawPalm, drawPalmShadow, drawTorch, drawUmbrella } from './beachArt.js';
import { STREWN, showBeachPiece, standingAt } from './beachPictures.js';
import { TorchFlames } from './torchFlame.js';

type G = Phaser.GameObjects.Graphics;
type Box = readonly [left: number, right: number, top: number, bottom: number];

/** The part of the screen a thing covers, in world pixels; `peak` is where a building's back corner lies, its roof falling away to either side. */
export interface Cover {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly peak?: number;
}

/** Something standing in Beach Town: where it is in the painter's order, in world pixels, and what it may hide. */
export interface BeachPiece {
  readonly kind: 'stall' | 'hut' | 'landmark' | 'palm' | 'umbrella' | 'rock' | 'torch';
  readonly g: Phaser.GameObjects.Container;
  readonly depth: number;
  readonly foot: Vec2;
  readonly cover?: Cover;
}

/** The tiles a building stands on. */
export interface Footprint {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly depth: number;
}

const STEP = TILE_H / 2;
const SHADE = { color: 0x382448, alpha: 0.16, long: 0.7 / 64 };
// How high the stalls, the hut and the landmarks stand, in art pixels.
const HIGH = { stall: 92, hut: 118, gardens: 92, promenade: 118, tideglass: 170 } as const;
// The lighthouse stands in from the edge of its deck, which hides nobody.
const TOWER = { col: 0.75, row: 0.1, width: 1.5, depth: 1.6 };
// Where the crown of each palm is, and the canopy of an umbrella, in world pixels from the foot.
const CROWNS: Readonly<Partial<Record<string, Box>>> = {
  'palm-0': [-135, 80, -290, -112], 'palm-1': [-95, 96, -232, -72], 'palm-2': [-88, 102, -289, -96], 'palm-3': [-42, 182, -322, -136],
  'palm-tall': [-119, 112, -358, -196], 'palm-low': [-120, 100, -200, -40], 'palm-pair': [-158, 152, -317, -78],
};
const CROWN: Box = [-120, 120, -260, -110];
const CANOPY: Box = [-84, 84, -166, -66];
const SAND_DEPTH = 1;
/** How high the bowl of a torch is, in art pixels. */
export const TORCH_TOP = 60;

const depthOf = (sum: number): number => sum * STEP;
// Whoever is behind a building adds up to less than its back corner and its longer side; its front sorts just past that.
const PAST = 0.2;

/** Where the front of a building sorts. */
export const frontOf = ({ col, row, width, depth }: Footprint): number => depthOf(col + row + Math.max(width, depth) + PAST);

/** Every building of Beach Town by the tiles it stands on. */
export const BEACH_BUILDINGS: readonly Footprint[] = [
  ...Object.values(SHOP_BOOTHS).map(({ col, row }) => ({ col, row, width: 2, depth: 2 })),
  { ...HOME_HUT, width: 2, depth: 2 },
  ...BEACH_LANDMARKS,
];
const FRONTS = BEACH_BUILDINGS.map((at) => ({ ...at, front: frontOf(at) }));
// How far round a building's corner someone may still be cut by it, and how far off its front they are clear of it, in tiles.
const ROUND = 0.7;
const CLEAR = 3;
// Keeps the order of things lifted over the same building.
const KEEP_ORDER = 1e-4;

/** Where something standing at a point in Beach Town sorts: whatever is in front of a building is drawn over it, which one depth for a wide building gets wrong. */
export function beachDepth(x: number, y: number): number {
  const plain = isoDepth(x, y);
  let depth = plain;
  for (const { col, row, width, depth: deep, front } of FRONTS) {
    const [right, bottom] = [col + width, row + deep];
    const inFront = (y > bottom && y <= bottom + CLEAR && x >= col - ROUND && x <= right) || (x > right && x <= right + CLEAR && y >= row - ROUND && y <= bottom);
    if (inFront) depth = Math.max(depth, front + 1 + plain * KEEP_ORDER);
  }
  return depth;
}

const over = (foot: Vec2, [left, right, top, bottom]: Box): Cover => ({ left: foot.x + left, right: foot.x + right, top: foot.y + top, bottom: foot.y + bottom });

function coverOf(c: number, r: number, width: number, depth: number, high: number): Cover {
  const back = P(c, r, high);
  return { left: P(c, r + depth).x, right: P(c + width, r).x, top: back.y, bottom: P(c + width, r + depth).y, peak: back.x };
}

// The shadow a drawn building throws; its picture brings its own.
function drawShade(g: G, width: number, depth: number, high: number): void {
  const [a, b, c, d] = [P(0, 0), P(width + high * SHADE.long, 0), P(width + high * SHADE.long, depth), P(0, depth)];
  g.fillStyle(SHADE.color, SHADE.alpha);
  g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
}

const beachShops = SHOPS.flatMap((shop) => (isBeachShop(shop.id) ? [{ ...shop, id: shop.id }] : []));

/** Puts up every stall, landmark, palm, rock, umbrella and torch in world pixels; whoever asks sorts them by `depth`. */
export function beachPieces(scene: Phaser.Scene): readonly BeachPiece[] {
  const pieces: BeachPiece[] = [];
  const put = (kind: BeachPiece['kind'], name: string, foot: Vec2, depth: number, draw: (g: G) => void, cover?: Cover): void => {
    pieces.push({ kind, g: showBeachPiece(scene, name, draw).setPosition(foot.x, foot.y), depth, foot, ...(cover === undefined ? {} : { cover }) });
  };
  for (const { id, color } of beachShops) {
    const { col, row } = SHOP_BOOTHS[id];
    const [corner, cover, paint] = [P(col, row), coverOf(col, row, 2, 2, HIGH.stall), colorNumber(color)];
    put('stall', `${id}-back`, corner, depthOf(col + row + 2), (g) => {
      drawShade(g, 2, 2, HIGH.stall);
      drawBoothBack(g, 0, 0, paint);
    }, cover);
    put('stall', `${id}-front`, corner, frontOf({ col, row, width: 2, depth: 2 }), (g) => { drawBoothFront(g, 0, 0, paint, id); }, cover);
  }
  const { col: hc, row: hr } = HOME_HUT;
  put('hut', 'hut', P(hc, hr), frontOf({ ...HOME_HUT, width: 2, depth: 2 }), (g) => {
    drawShade(g, 2, 2, HIGH.hut);
    drawHut(g, 0, 0);
  }, coverOf(hc, hr, 2, 2, HIGH.hut));
  for (const site of BEACH_LANDMARKS) {
    const { id, col, row, width, depth } = site;
    const tall = id === 'tideglass' ? coverOf(col + TOWER.col, row + TOWER.row, TOWER.width, TOWER.depth, HIGH[id]) : coverOf(col, row, width, depth, HIGH[id]);
    put('landmark', id, P(col, row), frontOf(site), (g) => {
      drawShade(g, width, depth, HIGH[id]);
      drawBeachLandmark(g, { ...site, col: 0, row: 0 });
    }, tall);
  }
  for (let r = 0; r < BEACH_HEIGHT; r++) {
    for (let c = 0; c < BEACH_WIDTH; c++) {
      const name = standingAt(c, r);
      if (name === null) continue;
      const [foot, depth, t] = [P(c + 0.5, r + 0.5), beachDepth(c + 0.5, r + 0.5), tileAt(BEACH_MAP, c, r)];
      if (t === 'T') {
        const seed = c * 13 + r * 7;
        put('palm', name, foot, depth, (g) => {
          drawPalmShadow(g, seed);
          drawPalm(g, seed);
        }, over(foot, CROWNS[name] ?? CROWN));
      } else if (t === 'U') put('umbrella', name, foot, depth, (g) => { drawUmbrella(g, -0.5, -0.5, (c + r) % 2 === 0 ? 0xff7f6a : 0x3fa7b5); }, over(foot, CANOPY));
      else if (t === 'R') put('rock', name, foot, depth, (g) => { drawBeachRock(g, -0.5, -0.5); });
      else put('torch', name, foot, depth, (g) => { drawTorch(g, -0.5, -0.5, false); });
    }
  }
  return pieces;
}

/** Lights a flame on every torch among some pieces, just in front of it, and hands each one over to be added. */
export function lightTorches(scene: Phaser.Scene, pieces: readonly BeachPiece[], still: boolean, add: (flame: Phaser.GameObjects.Image) => void): TorchFlames {
  const flames = new TorchFlames(scene, still);
  for (const { kind, foot, depth } of pieces) if (kind === 'torch') add(flames.light(foot.x, foot.y + P(0, 0, TORCH_TOP).y, depth + 0.1));
  return flames;
}

/** A stall on the boardwalk: who keeps it, where they stand, and where things are put down on its counter. */
export interface Stall {
  readonly shop: BeachShopId;
  readonly keeper: { readonly seat: number; readonly wear: Wear };
  readonly at: Vec2;
  /** The way out from behind the counter, round the stall's open side. */
  readonly out: readonly Vec2[];
  readonly keeperDepth: number;
  readonly counter: Vec2 & { readonly z: number };
  readonly depth: number;
}

/** What the town needs to know of everything put up in it. */
export interface BeachProps {
  readonly swaying: readonly Swaying[];
  readonly stalls: readonly Stall[];
  /** What may stand between a guardian and the camera. */
  readonly covers: readonly (BeachPiece & { readonly cover: Cover })[];
  readonly flames: TorchFlames;
  /** The pennants on the player's own hut, redrawn as their collection grows. */
  readonly hutDecor: Phaser.GameObjects.Graphics;
}

const KEEPER_HATS = ['hat:straw', '', 'hat:bucket', 'hat:cap', '', 'hat:straw', ''];
const LANDMARK_NAMES: Record<(typeof BEACH_LANDMARKS)[number]['id'], string> = {
  gardens: 'Palm Gardens',
  promenade: 'East Promenade',
  tideglass: 'Tideglass Point',
};

function addLabel(scene: Phaser.Scene, labels: Phaser.GameObjects.Layer, at: Vec2, text: string, stroke = '#5a3a30'): void {
  labels.add(scene.add.text(at.x, at.y, text, { fontFamily: 'Georgia, serif', fontSize: '22px', fontStyle: '700', color: '#fff6e6', stroke, strokeThickness: 5 }).setOrigin(0.5, 1));
}

/** Puts Beach Town up in a scene, with the names over its doors. */
export function createBeachProps(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, labels: Phaser.GameObjects.Layer, still: boolean): BeachProps {
  const pieces = beachPieces(scene);
  for (const { g, depth } of pieces) layer.add(g.setDepth(depth));
  const flames = lightTorches(scene, pieces, still, (flame) => { layer.add(flame); });
  if (quality.current !== 'low') {
    for (const { name, x, y, flat, turned } of STREWN) {
      const [foot, g] = [P(x, y), showBeachPiece(scene, name)];
      g.setPosition(foot.x, foot.y).setScale(turned, Math.abs(turned));
      if (flat) scene.add.existing(g.setDepth(SAND_DEPTH));
      else layer.add(g.setDepth(beachDepth(x, y)));
    }
  }
  // Each keeper stands behind the counter and under the awning, but in front of the stall's back wall.
  const stalls = beachShops.map(({ id, name }, i): Stall => {
    const { col, row } = SHOP_BOOTHS[id];
    addLabel(scene, labels, P(col + 1, row + 2, 112), name);
    return {
      shop: id,
      keeper: { seat: i + 3, wear: { ...NO_WEAR, hat: KEEPER_HATS[i % KEEPER_HATS.length] ?? '' } },
      at: { x: col + 0.58, y: row + 1.12 },
      out: [{ x: col - 0.35, y: row + 1.15 }, { x: col - 0.35, y: row + 2.2 }],
      keeperDepth: depthOf(col + row + 2.05),
      counter: { x: col + 1, y: row + 1.68, z: 40 },
      depth: frontOf({ col, row, width: 2, depth: 2 }),
    };
  });
  const { col: hc, row: hr } = HOME_HUT;
  addLabel(scene, labels, P(hc + 1, hr + 2, 128), 'Your hut');
  const hutDecor = new Phaser.GameObjects.Graphics(scene).setDepth(frontOf({ ...HOME_HUT, width: 2, depth: 2 }) + 0.5);
  layer.add(hutDecor);
  for (const { id, col, row, width, depth } of BEACH_LANDMARKS) addLabel(scene, labels, P(col + width / 2, row + depth, id === 'tideglass' ? 174 : 102), LANDMARK_NAMES[id], '#344e4a');
  // The ferry lies along the pier, so there is no railing where it is boarded.
  const berth = FERRY_TUNING.stops.beach.at;
  const atBerth = (c: number, r: number, side: 'n' | 's' | 'w' | 'e'): boolean =>
    c >= 12 && c <= 16 && r >= 18 && r <= 21 && (side === 'e' || (r === 21 && side === 's') || Math.hypot(c + 0.5 - berth.x, r + 0.5 - berth.y) < 1.8);
  for (let r = 0; r < BEACH_HEIGHT; r++) {
    for (let c = 0; c < BEACH_WIDTH; c++) if (tileAt(BEACH_MAP, c, r) === '=' && bridgeKindAt(BEACH_MAP, c, r) === 'timber') addBridgePropsForTile(scene, layer, BEACH_MAP, c, r, atBerth);
  }
  return {
    swaying: pieces.filter(({ kind }) => kind === 'palm').map(({ g, foot }) => ({ g, phase: (foot.x / TILE_W + foot.y / TILE_H) % 6.28, amount: 1.6 })),
    stalls,
    covers: pieces.flatMap((piece) => (piece.cover === undefined ? [] : [{ ...piece, cover: piece.cover }])),
    flames,
    hutDecor,
  };
}

/** Whether something hides a guardian whose feet are at a point on screen, `tall` world pixels high and reaching `aside` to either side, at `depth` in the painter's order. */
export function hidesGuardian({ depth: front, cover: { left, right, top, bottom, peak } }: { readonly depth: number; readonly cover: Cover }, at: Vec2, tall: number, depth: number, aside = 0): boolean {
  if (front <= depth || at.x + aside < left || at.x - aside > right || at.y - tall > bottom) return false;
  return at.y > top + (peak === undefined ? 0 : Math.abs(at.x - peak) * (TILE_H / TILE_W));
}
