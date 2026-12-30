// Everything that stands in the city, a block of 16 by 16 tiles at a time, as one mesh: the buildings, trees, lamps,
// railings, rocks, the ferry pier, Gullmoor's scrap and the Reef Docks, replayed from the drawings the city view is made of.
import type Phaser from 'phaser';
import { tileAt } from '@byzantine-council/shared';
import { CHUNK, CITY_BUILDINGS, CITY_MAP, FERRY_TUNING, SCRAP, VAULT_GATE, doorBySeed, type CityBuilding } from '@byzantine-council/shared/city';
import { drawBeachRock, drawUmbrella } from '../beach/beachArt.js';
import { cityTreeKind, drawBuilding, drawContainer, drawEntranceMarker, drawVaultMark } from '../city/cityArt.js';
import { styleOf } from '../city/buildingStyles.js';
import { hasLandmarkStyle } from '../city/landmarkStyles.js';
import { FERRY_LANDING, isSeafrontDeck, seafrontColumn } from '../city/citySeafront.js';
import { CRANE_SPOTS } from '../city/craneCycle.js';
import { dockOwns } from '../city/docksArt.js';
import { tipOwns, tipPieces } from '../city/gullmoorArt.js';
import { flowerBedAt, roomAt, treeAt } from '../city/planting.js';
import { drawMarketStall } from '../city/stallArt.js';
import { drawShoreRocks, drawTipVerge } from '../city/gullmoorGround.js';
import { craneHook, drawCraneBoom, drawCraneHouse, drawCraneMagnet } from '../city/scrapyardArt.js';
import { drawVaultGate } from '../city/vaultGateArt.js';
import { CITY_PIER, drawBoardingSpot, drawDepartureBoard, drawPierDeck, drawPierKit } from '../ferry/ferryDock.js';
import { bridgeEdges, drawBridgeEdge } from '../game/bridgeArt.js';
import { outOf } from '../game/solid.js';
import { addDocks } from './docksMesh.js';
import { addDockShade } from './dockside.js';
import { addTree } from './greenery.js';
import { atLanding } from './groundLevels.js';
import { addLampLight, jettyLamps, lampsOn } from './lamps.js';
import { MeshWriter } from './mesh.js';
import { PERSON_SCALE } from './movers.js';
import { buildSolid, solidSteps, withFarSides } from './solidBuild.js';
import { addFlowerBed, addPit, addVerge } from './plants.js';
import { signFrames, signedDoors } from './signs.js';
import { SolidPen, type Shape } from './solidPen.js';
import { KERB_RISE, SEA_LEVEL, type MeshData } from './types.js';

type G = Phaser.GameObjects.Graphics;

/** The height of the ground at a place, in tiles. */
export type GroundHeight = (x: number, y: number) => number;

// Kinds of building that are drawn all the way round already, and those whose porch belongs on one side only.
const ALL_ROUND = new Set<CityBuilding['kind']>(['stall', 'lighthouse', 'radioMast', 'warehouse']);
const allRound = (b: CityBuilding): boolean => ALL_ROUND.has(b.kind) || styleOf(b) !== null || hasLandmarkStyle(b);
const ONE_PORCH = new Set<CityBuilding['kind']>(['mandir']);

const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);

/** A building as the car view stands it up, its ground at height 0: what the art draws, with its far sides where it has none. */
export function buildingShapes(b: CityBuilding): Shape[] {
  const pen = new SolidPen().draw((g) => {
    // A stall is there to be looked over by the people beside it, who are smaller here than on the map.
    if (b.kind === 'stall') drawMarketStall(g, b.box, b.seed, PERSON_SCALE);
    else drawBuilding(g, b);
  });
  return allRound(b) ? pen.shapes : withFarSides(pen.shapes, pen.blocks, !ONE_PORCH.has(b.kind));
}

/**
 * Builds one block of the city a piece at a time, so the caller can spread the work over many frames: each `next()` adds
 * something, and the last one returns the mesh, or null for an empty block.
 */
export function* buildBlock(cx: number, cy: number, ground: GroundHeight): Generator<undefined, MeshData | null> {
  const out = new MeshWriter();
  const solid = (draw: (g: G) => void, x: number, y: number, z: number): void => {
    buildSolid(out, new SolidPen().draw(draw).shapes, { x, y, z });
  };
  // Something painted on the ground.
  const mark = (draw: (g: G) => void, x: number, y: number): void => {
    buildSolid(out, new SolidPen(true).draw(draw).shapes, { x, y, z: ground(x, y) + 0.006 });
  };
  const here = (c: number, r: number): boolean => Math.floor(c / CHUNK) === cx && Math.floor(r / CHUNK) === cy;

  for (const b of CITY_BUILDINGS) {
    if (!here(b.box.c1, b.box.r1) || b.kind === 'gatehouse') continue;
    const base = ground((b.box.c0 + b.box.c1 + 1) / 2, b.box.r1 + 1.3);
    const shapes = buildingShapes(b);
    yield;
    yield* solidSteps(out, shapes, { x: 0, y: 0, z: base });
    yield;
    const signed = signedDoors().find((d) => d.building.seed === b.seed);
    if (signed !== undefined) buildSolid(out, signFrames(signed).shapes, { x: 0, y: 0, z: base });
    const door = doorBySeed(b.seed);
    if (door !== null) solid((g) => { drawEntranceMarker(g, door); }, 0, 0, ground(door.at.x, door.at.y) + 0.004);
    yield;
  }

  if (here(Math.floor(VAULT_GATE.x), Math.floor(VAULT_GATE.y))) {
    solid(drawVaultGate, 0, 0, ground(VAULT_GATE.x, VAULT_GATE.y));
    mark(drawVaultMark, VAULT_GATE.x, VAULT_GATE.y);
  }

  for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
      if (tipOwns(c, r) || dockOwns(c, r)) continue;
      const t = at(c, r);
      const [x, y] = [c + 0.5, r + 0.5];
      const bed = flowerBedAt(c, r);
      if (t === 'T') addGreenery(out, solid, c, r, ground(x, y));
      else if (t === 'L') for (const lamp of lampsOn(c, r)) addLampLight(out, lamp, ground(x, y));
      else if (t === 'C') solid((g) => { drawContainer(g, c, r, c * 31 + r * 17); }, 0, 0, ground(x, y));
      else if (t === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
        for (const { side, kind, lantern, stops } of bridgeEdges(CITY_MAP, c, r, atLanding)) solid((g) => { drawBridgeEdge(g, c, r, side, kind, lantern, stops, false); }, 0, 0, 0);
        for (const lamp of lampsOn(c, r)) addLampLight(out, lamp, 0);
      } else if (bed !== null) addFlowerBed(out, bed, x, y, ground(x, y), c * 31 + r * 17);
      else continue;
      if (c % 4 === 3) yield;
    }
    yield;
  }

  for (const piece of tipPieces(cx, cy, () => 0)) {
    solid(piece.draw, 0, 0, TIP_FLOOR);
    yield;
  }
  solid((g) => { drawTipVerge(g, cx, cy); }, 0, 0, TIP_FLOOR + 0.004);
  yield;
  // The rocks stand in the sea, which the city view draws level with the land.
  solid((g) => { drawShoreRocks(g, cx, cy); }, 0, 0, SEA_LEVEL * 0.8);
  yield;

  yield* addDocks(out, here, solid, ground);
  addDockShade(out, (x, y) => here(Math.floor(x), Math.floor(y)));
  for (const lamp of jettyLamps()) if (here(Math.floor(lamp.x), Math.floor(lamp.y))) addLampLight(out, lamp, ground(lamp.x, lamp.y));

  const crane = SCRAP.find((s) => s.kind === 'crane');
  if (crane !== undefined && here(crane.box.c0, crane.box.r0)) {
    const [x, y] = [crane.box.c0 + 1, crane.box.r0 + 1];
    const pose = { yaw: CRANE_SPOTS.hopper.yaw + 0.5, drop: 0.9 };
    solid((g) => {
      outOf('steel', () => {
        drawCraneHouse(g, x, y, pose);
        drawCraneBoom(g, x, y, pose);
        drawCraneMagnet(g, craneHook(x, y, pose));
      });
    }, 0, 0, TIP_FLOOR);
    yield;
  }

  if (here(Math.floor(FERRY_LANDING.left), Math.floor(FERRY_LANDING.top))) {
    solid((g) => { drawPierDeck(g, CITY_PIER); }, 0, 0, 0);
    solid((g) => { drawPierKit(g, CITY_PIER); }, 0, 0, 0);
    const { sign, at: spot, ship } = FERRY_TUNING.stops.city;
    mark((g) => { drawBoardingSpot(g, Math.atan2(ship.y - spot.y, ship.x - spot.x)); }, spot.x, spot.y);
    buildSolid(out, new SolidPen().draw(drawDepartureBoard).shapes.map(facingSouth), { x: sign.x, y: sign.y, z: ground(sign.x, sign.y) });
    yield;
  }
  return out.finish();
}

/** Fixes a free-hand piece so that it looks south instead of turning with the viewer. */
export const facingSouth = (shape: Shape): Shape =>
  shape.kind === 'sticker' ? { kind: 'patch', pts: shape.pts.map(([u, v]) => [shape.at[0] + u, shape.at[1], shape.at[2] + v] as const), color: shape.color, alpha: shape.alpha, block: null, side: null, body: false, bent: shape.bent } : shape;

// Gullmoor's floor is level with the pavement round it.
const TIP_FLOOR = KERB_RISE;

// About how thick a trunk is, in tiles, for the grass left round it.
const TRUNK = 0.07;

function addGreenery(out: MeshWriter, solid: (draw: (g: G) => void, x: number, y: number, z: number) => void, c: number, r: number, z: number): void {
  const [x, y] = [c + 0.5, r + 0.5];
  const what = cityTreeKind(c, r);
  const name = treeAt(c, r);
  if (name !== null) {
    const seed = c * 31 + r * 17;
    if (what === 'street') addPit(out, x, y, z, seed);
    else if (what === 'park') addVerge(out, x, y, z, TRUNK, seed);
    addTree(out, name, x, y, z, seed, roomAt(x, y));
  } else if (what === 'rock') solid((g) => { outOf('stone', () => { drawBeachRock(g, -0.5, -0.5); }); }, x, y, z);
  else if (typeof what === 'number') solid((g) => { drawUmbrella(g, -0.5, -0.5, what); }, x, y, z);
}
