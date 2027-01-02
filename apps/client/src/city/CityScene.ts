// Port Concord in Phaser. The ground and props stream in by chunk around the camera and are dropped far away,
// so a city many times the size of a match map costs about the same to draw.
import Phaser from 'phaser';
import { PLAYER_RADIUS, PLAYER_SPEED, TICK_SECONDS, tileAt, type Vec2 } from '@byzantine-council/shared';
import { canStand, findPath, findPathNear, type PathOptions, type PathResult } from '@byzantine-council/shared/pathfinding';
import { BUILDING_DOORS, INTERIOR_ORIGIN, LOCKED_DOORS, barberSeats, doorBySeed, frontDoorBySeed, layoutFor, roomMap, scriptOf, spotAt, toLocal, toWorld, type Deed, type RoomSpot } from '@byzantine-council/shared/city';
import { carBlockedByMap, carsBlockCar, driveControls, pushClear, touchesCar, type CarBody, type CarPose, type CrowdBody } from '@byzantine-council/shared/city';
import { CHUNK, CITY_BUILDINGS, carsSolid, CITY_DISTRICTS, CITY_HEIGHT, CITY_MAP, CITY_SPAWNS, CITY_WIDTH, DUMP_START, FERRY_TUNING, MAX_HEALTH, SCRAP, VAULT_GATE, chunksAround, inSight, type CityBuilding, type CityCar, type CityDrop, type CityPlayer, type PunchLine } from '@byzantine-council/shared/city';
import type { Emote } from '@byzantine-council/shared/hub';
import { audio } from '../audio/engine.js';
import { TalkBubble } from '../game/bubbles.js';
import { CONFETTI, EmoteAction, flourishPops, spawnFlourishes } from '../game/emoteActions.js';
import { Effects } from '../game/effects.js';
import { GUARDIAN_HEIGHT, NO_WEAR, drawGuardian, drawShadow, type Wear } from '../game/guardianArt.js';
import { robeColors, sameWear, wearOf } from '../game/wear.js';
import { turnToward } from '../game/facing.js';
import { fairZoom, sceneDpr, viewSize } from '../game/hidpi.js';
import { INTERP_DELAY_MS, InterpBuffer, lerpFactor } from '../game/interpolation.js';
import { ART_SCALE, PERSON_SCALE, TALL, TILE_H, TILE_W, isoDepth, screenToWorld, worldToScreen } from '../game/iso.js';
import { COLORS, cssColor, seatColors } from '../game/palette.js';
import { PhysicsFx, makeFxTextures } from '../game/physics.js';
import { CorrectionSmoother, Predictor, type PendingInput } from '../game/prediction.js';
import { Townsfolk } from '../game/townsfolk.js';
import type { Around, CarSeen, DriveScene, PersonSeen, ShipSeen, WalkScene } from '../drive/around.js';
import type { PersonLook } from '../drive/movers.js';
import type { Pop } from '../drive/streetMarks.js';
import type { FigurePose } from '../drive/types.js';
import { roomBackdrop } from './interiorArt.js';
import { InteriorView } from './interiorView.js';
import { Errand, STEP_UP_MS, endDeed, startDeed } from '../deeds/cast.js';
import type { DeedPlay, DeedHooks } from '../deeds/play.js';
import { outdoorAct, roomAct, type BoughtWith } from '../deeds/roomActs.js';
import { COIN_TEXTURE, type Backdrop } from '../deeds/stage.js';
import { MissionView } from './missionView.js';
import { makeSign } from './signArt.js';
import { CAR_COLORS, styleForColor } from './carArt.js';
import { makeCar, type CarPicture } from './carPictures.js';
import { CarPredictor, type DriveInput, type NumberedDrive } from './carPrediction.js';
import { Traffic } from './traffic.js';
import { drawFerryDock } from '../ferry/ferryDock.js';
import { addBridgePropsForTile } from '../game/bridgePictures.js';
import { Surf } from './surf.js';
import { drawDecks } from './deckArt.js';
import { DOCK_SOLIDS, dockOwns, dockPieces } from './docksArt.js';
import { drawDockMarkings, drawDockPaint } from './docksGround.js';
import { DockLife } from './docksLife.js';
import { drawBreakwaterRocks, drawQuays } from './quayArt.js';
import { tipOwns, tipPieces } from './gullmoorArt.js';
import { drawShoreRocks, drawTipVerge } from './gullmoorGround.js';
import { TipLife } from './gullmoorLife.js';
import { CITY_SEA, buildingFront, cityOverview, drawContainer, drawEntranceMarker, drawStreetMarkings, drawVaultMark, hasFlowerBed, makeCoinTexture, paintChunk } from './cityArt.js';
import { loadGroundSheets } from './groundSheets.js';
import { dropPictures, keepPictures, showBuilding, showFlowerBed, showGreenery, showLamp, showPiece } from './cityPictures.js';
import { landmarkTop } from './landmarkStyles.js';
import { PILE_FACE, PILE_SPOTS, pileOf } from './coinPile.js';
import { isCityBridgeRailExcluded, isSeafrontDeck, seafrontColumn } from './citySeafront.js';
import { addOcean, fitOcean } from '../game/ocean.js';
import { shadowScale, startJump, stepHop } from '../game/jump.js';

export const CITY_SCENE_KEY = 'city';
const STEP_MS = TICK_SECONDS * 1000;
const BASE_ZOOM = 0.72;
// Indoors: how far the player may zoom in past a room that fills the view, and the room's wall height kept in view above its floor.
const ROOM_ZOOM_IN_MAX = 1.6;
const ROOM_WALL_PX = 120 * ART_SCALE;
// While this guardian acts something out the camera closes in until they stand this tall on screen, but never by more
// than this much, over about this long, and leans this share of the way toward what they are busy at.
const CLOSE_UP = Object.freeze({ height: 168, most: 1.5, ms: 420, lean: 0.4 });
// A walk the player asked for: up to `slack` times the shortest walk (at least `minMs`); within `there` tiles is arrived.
const GUIDE = Object.freeze({ slack: 1.6, minMs: 4_000, there: 0.6 });

/** How a walk started by `CityScene.guide` ended: arrived, the player steered, through a door, or stopped short. */
export type GuideEnd = 'there' | 'tookOver' | 'door' | 'short';
// Name signs show on buildings within this many tiles of the guardian, refreshed this often.
// Driving: how fast a correction from the server fades, past how far it snaps instead, how fast other cars swing to
// their server heading, and how far a car turns before it is redrawn.
const CAR_SMOOTH_HALF_LIFE_MS = 90;
const CAR_SNAP_TILES = 2;
const CAR_TURN_HALF_LIFE_MS = 45;
const CAR_REDRAW_MINE = 0.012;
const CAR_REDRAW_OTHERS = 0.02;
const lookOf = ({ seat, wear }: Pick<Avatar, 'seat' | 'wear'>): PersonLook => ({ robe: robeColors(seat, wear), wear, costume: null });
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const SIGN_RANGE = 9;
const SIGN_TAG_ALPHA = 0.28;
const SIGN_EVERY_MS = 250;
const GHOST = { lit: 0xffd27a, shadow: 0xffb347, highlight: 0xfff1c9 };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
// Chunks are painted within LOAD of the camera and dropped beyond KEEP.
const LOAD = 2;
const KEEP = 3;

export interface CityInput {
  direction(): Vec2;
  pedals?(): { throttle: number; steer: number } | null;
}
export interface CitySink {
  readonly canSend: boolean;
  send(input: PendingInput): void;
  drive?(input: NumberedDrive): void;
}

interface Avatar {
  // The soft ground shadow, which shrinks while the guardian is in the air.
  readonly soft: Phaser.GameObjects.Image;
  readonly root: Phaser.GameObjects.Container;
  readonly body: Phaser.GameObjects.Graphics;
  readonly bubble: Phaser.GameObjects.Graphics;
  readonly bar: Phaser.GameObjects.Graphics;
  readonly label: Phaser.GameObjects.Text;
  readonly talk: TalkBubble;
  // The emote they are acting out, if any.
  action: EmoteAction | null;
  // What they are doing indoors, if anything: buying, sleeping, reading.
  deed: DeedPlay | null;
  // An outline drawn over everything, shown while a building or prop hides this guardian from the camera.
  readonly ghost: Phaser.GameObjects.Graphics;
  // The pose the x-ray outline was last drawn in (facing, doubled when seen from behind), 0 to redraw.
  ghostPose: number;
  stars: Phaser.GameObjects.Text | null;
  health: number;
  down: boolean;
  shielded: boolean;
  lunge: number;
  readonly buffer: InterpBuffer;
  readonly isMe: boolean;
  readonly npc: boolean;
  inCar: boolean;
  readonly pos: { x: number; y: number };
  // The latest position the server sent, for nudging this client's own guardian out of them.
  readonly server: { x: number; y: number };
  seat: number;
  wear: Wear;
  facing: 1 | -1;
  back: boolean;
  lastScreenX: number;
  lastScreenY: number;
  hop: number;
  hopV: number;
}

interface DrivenCar {
  readonly g: CarPicture['g'];
  readonly turn: CarPicture['turn'];
  // Where the server last put the car, for walking into it the way the server does.
  readonly body: { x: number; y: number; heading: number; speed: number };
  readonly buffer: InterpBuffer;
  readonly pos: { x: number; y: number };
  heading: number;
  target: number;
  drawn: number;
  readonly color: number;
  driver: string;
}

interface Pile {
  readonly c: Phaser.GameObjects.Container;
  readonly g: Phaser.GameObjects.Graphics;
  readonly face: Phaser.GameObjects.Image;
  readonly pos: Vec2;
  amount: number;
}

// A prop's screen bounds, for skipping it while it is off camera.
interface Box {
  readonly g: Phaser.GameObjects.Graphics | Phaser.GameObjects.Container;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Wall extends Box {
  readonly depth: number;
  readonly faded: number;
  readonly seed?: number;
  // Where the back corner of a box lies across the screen; its top falls away to either side of it.
  readonly peak?: number;
}

interface Chunk {
  readonly ground: Phaser.GameObjects.Image;
  readonly walls: readonly Wall[];
  readonly key: string;
  readonly props: Phaser.GameObjects.GameObject[];
  readonly boxes: readonly Box[];
}

// World pixels past the camera edge that props stay drawn for; culling runs every frame, so this only covers one frame's travel.
const CULL_MARGIN = 128;
// How far over the ground what flies off somebody starts in the street view, in tiles.
const HEAD_UP = 0.86;
// How far what lies on the ground may reach past its own block: shadows, quay walls and boulders.
const FLAT_REACH = 1.5 * (TILE_W / 2);
// How far a building's roof may rise above its walls, in art pixels. The docks' are low, so whoever walks the quays behind
// them stays in plain sight.
const ROOF_ROOM = 120;
const DOCKS_ROOF_ROOM = 36;
// What lies on the ground, its depth and how many blocks across a chunk it is cut into: the busiest layers are laid in
// smaller ones, so little of them is drawn past the edge of the screen.
const FLAT_LAYERS = [
  [drawDecks, -1.9, 1],
  [drawQuays, -1.8, 2],
  [drawDockMarkings, -1.7, 2],
  [drawDockPaint, -1.6, 1],
  [drawShoreRocks, -1.4, 1],
  [drawBreakwaterRocks, -1.4, 2],
  [drawTipVerge, -1.2, 1],
] as const;

const CORNER = 1.5;

// Buildings and the larger things on Gullmoor and the docks by every chunk they touch (indexed cy * CHUNK_COLS + cx), for depth checks near the player.
const CHUNK_COLS = Math.ceil((CITY_WIDTH + 6) / CHUNK);
const SOLIDS_BY_CHUNK: CityBuilding['box'][][] = [];
for (const box of [...CITY_BUILDINGS.map((b) => b.box), ...SCRAP.map((s) => s.box).filter((b) => b.c1 > b.c0 || b.r1 > b.r0), ...DOCK_SOLIDS]) {
  for (let cy = Math.floor(Math.max(0, box.r0 - CORNER) / CHUNK); cy <= Math.floor((box.r1 + 5) / CHUNK); cy++) {
    for (let cx = Math.floor(Math.max(0, box.c0 - CORNER) / CHUNK); cx <= Math.floor((box.c1 + 5) / CHUNK); cx++) {
      (SOLIDS_BY_CHUNK[cy * CHUNK_COLS + cx] ??= []).push(box);
    }
  }
}
const NO_SOLIDS: readonly CityBuilding['box'][] = [];
// Keeps the order of things lifted over the same wall, without lifting any of them past what stands in front of it.
const KEEP_ORDER = 1e-4;

// Depth that keeps something standing in front of a big building drawn over it: the plain painter's order
// only compares one point per footprint, which a wide building gets wrong along its front faces.
export function sortDepth(x: number, y: number): number {
  const plain = isoDepth(x, y);
  let d = plain;
  const cx = Math.floor(x / CHUNK);
  const cy = Math.floor(y / CHUNK);
  const list = cx >= 0 && cy >= 0 && cx < CHUNK_COLS ? (SOLIDS_BY_CHUNK[cy * CHUNK_COLS + cx] ?? NO_SOLIDS) : NO_SOLIDS;
  for (const box of list) {
    const { c0, r0, c1, r1 } = box;
    // A margin past each front corner, so someone walking round it is not cut in half by the wall.
    const southOf = x >= c0 - CORNER && x <= c1 + 1 && y >= r1 + 1 && y <= r1 + 5;
    const eastOf = y >= r0 - CORNER && y <= r1 + 1 && x >= c1 + 1 && x <= c1 + 5;
    if (southOf || eastOf) d = Math.max(d, buildingFront(box) * (TILE_H / 2) + 1 + plain * KEEP_ORDER);
  }
  return d;
}

export class CityScene extends Phaser.Scene {
  readonly #avatars = new Map<string, Avatar>();
  readonly #chunks = new Map<string, Chunk>();
  readonly #piles = new Map<string, Pile>();
  readonly #walls = new Set<Wall>();
  // Walls on or near the camera, refreshed with culling; only these can hide anything on screen.
  readonly #wallsInView: Wall[] = [];
  readonly #fade = new Set<Wall>();
  readonly #people: Vec2[] = [];
  readonly #carPoses: CarPose[] = [];
  readonly #cars = new Map<string, DrivenCar>();
  #driving = false;
  #driveView: 'driver' | 'city' = 'driver';
  #hidden = false;
  /** Called at the end of every frame, once everything has moved. */
  onFrame: (() => void) | null = null;
  /** Called when this client's guardian steps out of a door, with the way it lets them out, in world radians. */
  onOutside: ((heading: number) => void) | null = null;
  // What flew off somebody a moment ago, for the street view.
  readonly #pops: Pop[] = [];
  #following: Phaser.GameObjects.GameObject | null = null;
  #driveCam: Phaser.GameObjects.Container | null = null;
  #driveZoom = 1;
  #queue: string[] = [];
  #entities!: Phaser.GameObjects.Layer;
  #names!: Phaser.GameObjects.Layer;
  readonly #signs = new Map<number, Phaser.GameObjects.Image>();
  #signsAt = 0;
  readonly #tagBox = new Phaser.Geom.Rectangle();
  readonly #signBox = new Phaser.Geom.Rectangle();
  #ground!: Phaser.GameObjects.Layer;
  #ocean!: Phaser.GameObjects.TileSprite;
  #physics!: PhysicsFx;
  #surf: Surf | null = null;
  #effects!: Effects;
  #townsfolk: Townsfolk | null = null;
  #mission: MissionView | null = null;
  #traffic: Traffic | null = null;
  #tip: TipLife | null = null;
  #docks: DockLife | null = null;
  #reduced = false;
  #myId: string | null = null;
  // This client's own look while a change is shown before the server has it, and the last look the server sent.
  #myLook: Wear | null = null;
  #myServed: Wear | null = null;
  #predictor: Predictor | null = null;
  #smoother = new CorrectionSmoother();
  #carPredictor: CarPredictor | null = null;
  #carPrev: CarBody | null = null;
  #carDirty = false;
  #driveAck = 0;
  #carOffset = { x: 0, y: 0, heading: 0 };
  #prev: Vec2 = { x: 0, y: 0 };
  #acc = 0;
  #input: CityInput | null = null;
  #sink: CitySink | null = null;
  #streamAt = 0;
  // The building this client's guardian is inside (0 on the street) and the room drawn for it.
  #inside = 0;
  #room: InteriorView | null = null;
  #userZoom = 1;
  #roomZoom = 1;
  #closeUp = 1;
  // Where this guardian is walking themself to, to do something there.
  #errand: Errand | null = null;
  // A longer walk somewhere the player asked to be taken; their own steering ends it.
  #guide: { readonly errand: Errand; readonly end: (how: GuideEnd) => void } | null = null;
  #roomBox: Phaser.Geom.Rectangle | null = null;
  readonly #tmp = { x: 0, y: 0 };

  constructor() {
    super({ key: CITY_SCENE_KEY, active: false });
  }

  create(data?: { mission?: boolean }): void {
    this.#reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#ocean = addOcean(this, 'city-ocean', CITY_SEA, CITY_MAP);
    cityOverview(this);
    this.#ground = this.add.layer().setDepth(0);
    void loadGroundSheets().then((came) => {
      if (came && this.sys.isActive()) this.#repaintGround();
    });
    this.#entities = this.add.layer().setDepth(10);
    this.#names = this.add.layer().setDepth(20);
    makeFxTextures(this);
    makeCoinTexture(this, COIN_TEXTURE);
    const sky = this.add.layer().setDepth(19);
    this.#physics = new PhysicsFx(this, this.#entities, sky);
    this.#effects = new Effects(this, this.#physics, this.#entities, this.#reduced);
    this.#surf = new Surf(this, this.#entities, -3, this.#reduced);
    // District names painted large on the ground, readable from far out.
    for (const d of CITY_DISTRICTS) {
      // The docks' name lies on the open water of the basin, under the boats that pass.
      const afloat = d.id === 'docks';
      const mid = afloat ? worldToScreen(12.6, 54.4) : worldToScreen((d.box.c0 + d.box.c1 + 1) / 2, (d.box.r0 + d.box.r1 + 1) / 2);
      const label = this.add
        .text(mid.x, mid.y, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '64px', fontStyle: '800', color: '#fff6e6', stroke: '#2a1a33', strokeThickness: 8, resolution: 1 })
        .setOrigin(0.5)
        .setAlpha(0.32)
        .setDepth(afloat ? -1.05 : 5);
      (afloat ? this.#entities : this.#names).add(label);
    }
    this.#vaultMark();
    this.#mission = data?.mission === true ? new MissionView(this, this.#entities, this.#names, sortDepth, this.#reduced) : null;
    this.#traffic = new Traffic(this, this.#entities, sortDepth, this.#reduced, this.#mission === null ? 44 : 12);
    this.#tip = new TipLife(this, this.#entities, sortDepth, this.#reduced, this.#mission !== null);
    this.#docks = new DockLife(this, this.#entities, sortDepth, this.#reduced, this.#mission !== null);
    if (this.#mission === null) drawFerryDock(this, this.#entities, 'city', sortDepth, this.#reduced);
    // A few townsfolk wander between the city's squares and stalls; on a story night the streets are empty.
    const spots = [
      { x: 52, y: 63 }, { x: 78, y: 79 }, { x: 88, y: 47 }, { x: 57, y: 31 }, { x: 31, y: 47 }, { x: 103, y: 79 }, { x: 47, y: 90 }, { x: 74, y: 95 },
      { x: 61, y: 97 }, { x: 70, y: 66 }, { x: 95, y: 63 }, { x: 110, y: 33 }, { x: 60, y: 17 }, { x: 40, y: 64 }, { x: 118, y: 90 }, { x: 84, y: 96 },
    ].filter((p) => canStand(CITY_MAP, p));
    this.#townsfolk = this.#mission === null ? new Townsfolk(this, this.#entities, CITY_MAP, spots, 14, sortDepth) : null;
    if (import.meta.env.VITE_E2E === '1') Object.assign(window, { __bcCityPos: () => this.predictedPosition(), __bcCityChunks: () => this.#chunks.size, __bcCityActing: () => [...this.#avatars.values()].flatMap((a) => (a.deed === null ? [] : [a.label.text])), __bcTraffic: () => this.#traffic?.snapshot() ?? null });
    const start = this.#mission !== null ? DUMP_START : (CITY_SPAWNS[0] ?? { x: 73, y: 63 });
    const center = worldToScreen(start.x, start.y);
    this.cameras.main.centerOn(center.x, center.y);
    this.#applyZoom();
    fitOcean(this.#ocean, this.cameras.main);
    this.#stream(true);
    const onResize = (): void => {
      this.#applyZoom();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      for (const key of [...this.#chunks.keys()]) this.#unload(key);
      this.#mission?.destroy();
      this.#mission = null;
      this.#traffic?.destroy();
      this.#traffic = null;
      this.#tip?.destroy();
      this.#tip = null;
      this.#docks?.destroy();
      this.#docks = null;
    });
  }

  attach(myId: string, input: CityInput, sink: CitySink): void {
    this.detach();
    this.#myId = myId;
    this.#input = input;
    this.#sink = sink;
  }

  detach(): void {
    for (const id of [...this.#avatars.keys()]) this.removePlayer(id);
    for (const id of [...this.#piles.keys()]) this.removeDrop(id);
    for (const id of [...this.#cars.keys()]) this.removeCar(id);
    for (const sign of this.#signs.values()) sign.destroy();
    this.#signs.clear();
    this.#driving = false;
    this.#following = null;
    this.#driveCam?.destroy();
    this.#driveCam = null;
    this.#driveZoom = 1;
    this.#myId = null;
    this.#myLook = null;
    this.#myServed = null;
    this.#predictor = null;
    this.#input = null;
    this.#sink = null;
    this.#room?.destroy();
    this.#room = null;
    this.#inside = 0;
    this.#errand = null;
    this.stopGuide();
    this.#closeUp = 1;
    this.cameras.main.setBackgroundColor('#1d4a66');
    this.cameras.main.stopFollow();
  }

  addPlayer(id: string, p: CityPlayer): void {
    if (this.#avatars.has(id)) {
      this.updatePlayer(id, p);
      return;
    }
    const isMe = id === this.#myId;
    const soft = new Phaser.GameObjects.Image(this, 6 * ART_SCALE, 2 * ART_SCALE, 'fx-shadow').setScale(0.2, 0.2).setTint(0x3b2752).setAlpha(0.45);
    const ring = new Phaser.GameObjects.Graphics(this);
    drawShadow(ring, isMe);
    const body = new Phaser.GameObjects.Graphics(this);
    const wear = isMe && this.#myLook !== null ? this.#myLook : wearOf(p);
    if (isMe) this.#myServed = wearOf(p);
    drawGuardian(body, robeColors(p.seat, wear), 1, wear);
    const bubble = new Phaser.GameObjects.Graphics(this);
    drawShield(bubble);
    const root = new Phaser.GameObjects.Container(this, 0, 0, [soft, ring, body, bubble]);
    this.#entities.add(root);
    const label = new Phaser.GameObjects.Text(this, 0, 0, p.name, {
      fontFamily: FONT, fontSize: '14px', fontStyle: '700', color: isMe ? cssColor(COLORS.gold) : p.npc ? '#ff9c85' : '#fff1de', stroke: '#2a1a33', strokeThickness: 4, resolution: Math.ceil(sceneDpr(this)),
    }).setOrigin(0.5, 1);
    this.#names.add(label);
    const bar = new Phaser.GameObjects.Graphics(this);
    this.#names.add(bar);
    const ghost = new Phaser.GameObjects.Graphics(this).setVisible(false).setBlendMode(Phaser.BlendModes.ADD).setDepth(-2);
    this.#names.add(ghost);
    const avatar: Avatar = {
      root, soft, body, bubble, bar, label, talk: new TalkBubble(this, this.#names, this.#reduced), action: null, deed: null, ghost, ghostPose: 0, stars: null, health: MAX_HEALTH, down: false, shielded: false, lunge: 0,
      buffer: new InterpBuffer(), isMe, npc: p.npc, inCar: false, pos: { x: p.x, y: p.y }, server: { x: p.x, y: p.y }, seat: p.seat, wear, facing: 1, back: false, lastScreenX: 0, lastScreenY: 0, hop: 0, hopV: 0,
    };
    this.#setFight(avatar, p);
    this.#seat(avatar, p.car);
    avatar.buffer.push(performance.now(), p.x, p.y);
    this.#avatars.set(id, avatar);
    if (isMe) {
      this.#predictor = new Predictor({ x: p.x, y: p.y }, CITY_MAP);
      this.#predictor.solidFrom = this.#carsAround;
      this.#predictor.crowd = this.#crowd;
      this.#prev = { x: p.x, y: p.y };
      this.#acc = 0;
      this.cameras.main.startFollow(root, false, 0.12, 0.12);
      this.#following = root;
      if (p.inside !== this.#inside) this.#goThrough(avatar, p);
    }
  }

  // A guardian in a car is drawn as the car: their body and name are hidden until they get out.
  #seat(a: Avatar, car: string): void {
    const inCar = car !== '';
    if (a.inCar === inCar) return;
    a.inCar = inCar;
    a.root.setVisible(!inCar);
    a.label.setVisible(!inCar);
    if (inCar) a.bar.setVisible(false);
  }

  // While this client drives, its walking input stops; the controller sends driving input instead.
  set driving(on: boolean) {
    this.#driving = on;
    if (on) return;
    this.#carPredictor = null;
    this.#carPrev = null;
    this.#carOffset = { x: 0, y: 0, heading: 0 };
  }

  addCar(id: string, car: CityCar): void {
    if (this.#cars.has(id)) return;
    const color = CAR_COLORS[car.color % CAR_COLORS.length] ?? 0xd9534f;
    const { g, turn } = makeCar(this, color, car.heading, car.driver !== '');
    this.#entities.add(g);
    const entry: DrivenCar = { g, turn, body: { x: car.x, y: car.y, heading: car.heading, speed: car.speed }, buffer: new InterpBuffer(), pos: { x: car.x, y: car.y }, heading: car.heading, target: car.heading, drawn: car.heading, color, driver: car.driver };
    entry.buffer.push(performance.now(), car.x, car.y);
    this.#cars.set(id, entry);
  }

  updateCar(id: string, car: CityCar): void {
    const c = this.#cars.get(id);
    if (c === undefined) return;
    c.buffer.push(performance.now(), car.x, car.y);
    c.target = car.heading;
    c.body.x = car.x;
    c.body.y = car.y;
    c.body.heading = car.heading;
    c.body.speed = car.speed;
    if (car.driver !== '' && car.driver === this.#myId) this.#carDirty = true;
    if (c.driver !== car.driver) {
      c.driver = car.driver;
      c.turn(c.heading, car.driver !== '');
    }
  }

  removeCar(id: string): void {
    this.#cars.get(id)?.g.destroy();
    this.#cars.delete(id);
  }

  // Whether a parked car is close enough to get into.
  freeCarNear(at: Vec2, range: number): boolean {
    for (const c of this.#cars.values()) if (c.driver === '' && Math.hypot(c.pos.x - at.x, c.pos.y - at.y) <= range) return true;
    return false;
  }

  /** Current camera mode while driving (`'driver'` = zoomed chase cam, `'city'` = wide overview). */
  get driveView(): 'driver' | 'city' {
    return this.#driveView;
  }

  /** Toggles between Driver View and City View while driving. */
  toggleDriveView(): 'driver' | 'city' {
    this.#driveView = this.#driveView === 'driver' ? 'city' : 'driver';
    return this.#driveView;
  }

  /** The way this client's car points and how fast it goes, in tiles a second and negative in reverse; null when not driving. */
  get driven(): { readonly heading: number; readonly speed: number } | null {
    const mine = [...this.#cars.values()].find((c) => c.driver === this.#myId);
    return mine === undefined || this.#myId === null ? null : { heading: mine.heading, speed: this.#carPredictor?.body.speed ?? mine.body.speed };
  }

  /** The driven car and everything moving round it, for the view from the driver's seat; null when not driving. */
  driveScene(): DriveScene | null {
    const me = this.#myId === null ? undefined : this.#avatars.get(this.#myId);
    const mine = [...this.#cars.values()].find((c) => c.driver === this.#myId);
    if (me === undefined || mine === undefined) return null;
    const speed = this.#carPredictor?.body.speed ?? mine.body.speed;
    return {
      ...this.#around(mine.pos, mine),
      heading: mine.heading,
      speed,
      ...driveControls(mine.heading, speed, this.#driveInput()),
      color: mine.color,
      robe: robeColors(me.seat, me.wear),
      self: me.label.text,
      tone: me.wear.skin,
    };
  }

  /** This client's guardian on foot and everything moving round them, for the street view; null indoors, in a car and during an act in the street. */
  walkScene(): WalkScene | null {
    const me = this.#me();
    if (me === null || me.inCar || me.deed !== null || this.#inside !== 0 || this.#mission !== null) return null;
    const now = performance.now();
    for (let i = this.#pops.length - 1; i >= 0; i--) if ((this.#pops[i]?.from ?? 0) + (this.#pops[i]?.ms ?? 0) < now) this.#pops.splice(i, 1);
    return { ...this.#around(me.pos, null), me: { ...this.#personSeen(me), away: true, name: null }, pops: this.#pops };
  }

  #personSeen(a: Avatar): PersonSeen {
    const across = TILE_W * Math.SQRT1_2;
    const { body, action } = a;
    const pose: FigurePose = { lean: body.rotation, wide: body.scaleX, tall: body.scaleY, across: (body.x + a.lunge) / across, up: 0 };
    // An act moves the whole body up and down; otherwise only a jump does.
    const up = action === null ? a.hop * 0.5 : -body.y * PERSON_SCALE;
    return {
      who: a, x: a.pos.x, y: a.pos.y, look: lookOf(a), self: a.label.text,
      hop: up / (TALL * ART_SCALE), down: a.down, name: a.label.text, accent: a.npc ? '#ff9c85' : '#fff1de',
      pose, reaches: action?.reaches ?? [], showing: action !== null,
      health: a.health < MAX_HEALTH && !a.down ? a.health / MAX_HEALTH : null, shielded: a.shielded, talking: a.talk.shown,
    };
  }

  // Everything that moves in the streets round a place, but for the car somebody is sitting in.
  #around({ x, y }: Vec2, mine: DrivenCar | null): Around {
    const cars: CarSeen[] = [];
    const ships: ShipSeen[] = [];
    const people: PersonSeen[] = [];
    for (const c of this.#cars.values()) {
      if (c === mine) continue;
      const driver = this.#avatars.get(c.driver);
      cars.push({
        who: c, x: c.pos.x, y: c.pos.y, heading: c.heading, color: c.color, style: styleForColor(c.color), occupied: c.driver !== '', alpha: 1,
        ...(driver === undefined ? {} : { driver: { look: lookOf(driver), self: driver.label.text } }),
      });
    }
    this.#traffic?.seen(cars, ships);
    this.#docks?.seen(ships);
    const { ship } = FERRY_TUNING.stops.city;
    if (this.#mission === null) ships.push({ kind: 'ferry', seed: FERRY_TUNING.paint, x: ship.x, y: ship.y, heading: ship.heading === 'e' ? 0 : ship.heading === 's' ? Math.PI / 2 : ship.heading === 'w' ? Math.PI : -Math.PI / 2 });
    this.#townsfolk?.seen(people);
    const drops = [...this.#piles.values()].map(({ pos, amount }) => ({ ...pos, amount }));
    for (const a of this.#avatars.values()) {
      if (!a.isMe && !a.inCar) people.push(this.#personSeen(a));
    }
    return { x, y, cars, people, ships, drops };
  }

  // Sends something up from somebody's head in the street view.
  #pop(at: Vec2, pop: Omit<Pop, 'x' | 'y' | 'up'>): void {
    this.#pops.push({ ...pop, x: at.x, y: at.y, up: HEAD_UP, from: performance.now() + pop.from });
  }

  /** Stops drawing the city while the view from the driver's seat covers it; everything in it keeps moving. */
  set hidden(on: boolean) {
    if (this.#hidden === on) return;
    this.#hidden = on;
    const cam = this.cameras.main;
    cam.setVisible(!on);
    if (on || this.#inside !== 0) return;
    const at = [...this.#cars.values()].find((c) => c.driver === this.#myId)?.pos ?? this.predictedPosition();
    if (at === null) return;
    const s = worldToScreen(at.x, at.y);
    cam.centerOn(s.x, s.y);
    this.#stream(true);
  }

  #placeCars(renderTime: number, delta: number): void {
    const turnK = 1 - Math.pow(0.5, delta / CAR_TURN_HALF_LIFE_MS);
    const pr = this.#carPredictor;
    for (const c of this.#cars.values()) {
      const predicted = pr !== null && c.driver === this.#myId;
      if (predicted) {
        const now = pr.body;
        const prev = this.#carPrev ?? now;
        const alpha = this.#acc / STEP_MS;
        const o = this.#carOffset;
        c.pos.x = prev.x + (now.x - prev.x) * alpha + o.x;
        c.pos.y = prev.y + (now.y - prev.y) * alpha + o.y;
        c.heading = prev.heading + wrapAngle(now.heading - prev.heading) * alpha + o.heading;
      } else {
        if (c.buffer.sample(renderTime, this.#tmp)) {
          c.pos.x = this.#tmp.x;
          c.pos.y = this.#tmp.y;
        }
        c.heading += wrapAngle(c.target - c.heading) * turnK;
      }
      if (Math.abs(wrapAngle(c.heading - c.drawn)) > (predicted ? CAR_REDRAW_MINE : CAR_REDRAW_OTHERS)) {
        c.drawn = c.heading;
        c.turn(c.heading, c.driver !== '');
      }
      const s = worldToScreen(c.pos.x, c.pos.y);
      c.g.setPosition(s.x, s.y).setDepth(sortDepth(c.pos.x, c.pos.y));
    }
    if (this.#myId === null) return;
    const myCar = [...this.#cars.values()].find((c) => c.driver === this.#myId);
    const targetZoom = myCar !== undefined && this.#driving ? (this.#driveView === 'driver' ? 1.52 : 0.95) : 1;
    if (Math.abs(targetZoom - this.#driveZoom) > 0.002) {
      this.#driveZoom += (targetZoom - this.#driveZoom) * Math.min(1, delta * 0.007);
      if (Math.abs(targetZoom - this.#driveZoom) <= 0.002) this.#driveZoom = targetZoom;
      this.#applyZoom();
    }
    let want: Phaser.GameObjects.GameObject | null = this.#avatars.get(this.#myId)?.root ?? null;
    if (myCar !== undefined) {
      const speed = this.#carPredictor?.body.speed ?? myCar.body.speed;
      const lead = this.#driveView === 'driver' ? 2.0 + Math.abs(speed) * 0.65 : 0.8;
      const dir = speed < -0.2 ? -1 : 1;
      const aim = worldToScreen(
        myCar.pos.x + Math.cos(myCar.heading) * lead * dir,
        myCar.pos.y + Math.sin(myCar.heading) * lead * dir,
      );
      this.#driveCam ??= this.add.container(aim.x, aim.y);
      this.#driveCam.setPosition(aim.x, aim.y);
      want = this.#driveCam;
    }
    if (want !== null && want !== this.#following) {
      this.cameras.main.startFollow(want, false, myCar !== undefined ? 0.18 : 0.12, myCar !== undefined ? 0.18 : 0.12);
      this.#following = want;
    }
  }

  /** Shows this client's own guardian in a look straight away, before the server has it; null goes back to the server's. */
  dressMe(wear: Wear | null): void {
    if (this.#myId === null) return;
    this.#myLook = wear;
    const me = this.#avatars.get(this.#myId);
    const next = wear ?? this.#myServed;
    if (me === undefined || next === null || sameWear(me.wear, next)) return;
    me.wear = next;
    drawGuardian(me.body, robeColors(me.seat, me.wear), me.facing, me.wear, me.back);
  }

  // The look to draw: the server's, except for this client's own guardian while it shows a look the server is still catching up on.
  #wanted(isMe: boolean, p: CityPlayer): Wear {
    const served = wearOf(p);
    if (!isMe) return served;
    this.#myServed = served;
    if (this.#myLook !== null && sameWear(served, this.#myLook)) this.#myLook = null;
    return this.#myLook ?? served;
  }

  updatePlayer(id: string, p: CityPlayer): void {
    const a = this.#avatars.get(id);
    if (a === undefined) return;
    if (a.isMe && p.inside !== this.#inside) this.#goThrough(a, p);
    const want = this.#wanted(a.isMe, p);
    if (!sameWear(a.wear, want) || a.seat !== p.seat) {
      a.wear = want;
      a.seat = p.seat;
      a.ghostPose = 0;
      drawGuardian(a.body, robeColors(a.seat, a.wear), a.facing, a.wear, a.back);
    }
    this.#setFight(a, p);
    this.#seat(a, p.car);
    if (a.isMe && (p.driveAck ?? 0) !== this.#driveAck) {
      this.#driveAck = p.driveAck ?? 0;
      this.#carDirty = true;
    }
    if (a.isMe && this.#predictor !== null) {
      const before = this.#predictor.position;
      this.#predictor.reconcile({ x: p.x, y: p.y }, p.ack ?? 0);
      const after = this.#predictor.position;
      this.#prev = { x: this.#prev.x + after.x - before.x, y: this.#prev.y + after.y - before.y };
      this.#smoother.correct(before, after);
    } else {
      a.buffer.push(performance.now(), p.x, p.y);
      a.server.x = p.x;
      a.server.y = p.y;
    }
  }

  removePlayer(id: string): void {
    const a = this.#avatars.get(id);
    if (a === undefined) return;
    if (a.isMe) this.cameras.main.stopFollow();
    this.#endDeed(a);
    a.root.destroy();
    a.label.destroy();
    a.talk.destroy();
    a.bar.destroy();
    a.ghost.destroy();
    a.stars?.destroy();
    this.#avatars.delete(id);
  }

  // Whether this client's guardian is knocked out, so the controller can hold back input.
  get meDown(): boolean {
    const me = this.#myId === null ? undefined : this.#avatars.get(this.#myId);
    return me?.down ?? false;
  }

  #setFight(a: Avatar, p: CityPlayer): void {
    const changed = a.health !== p.health;
    a.health = p.health;
    a.shielded = p.shielded;
    a.bubble.setVisible(p.shielded);
    if (a.down !== p.down) {
      a.down = p.down;
      a.body.setAngle(p.down ? (a.facing === 1 ? -82 : 82) : 0);
      a.stars?.destroy();
      a.stars = null;
      if (p.down) {
        a.stars = this.add.text(0, 0, '★ ★ ★', { fontFamily: FONT, fontSize: '20px', color: '#ffd27a', stroke: '#2a1a33', strokeThickness: 4 }).setOrigin(0.5).setDepth(30);
        this.#names.add(a.stars);
        if (!this.#reduced) this.tweens.add({ targets: a.stars, angle: 360, duration: 1400, repeat: -1 });
      }
    }
    if (changed || p.down) drawHealth(a.bar, a.health, a.down);
    a.bar.setVisible(a.health < MAX_HEALTH && !a.down);
  }

  // A swing: the attacker lunges toward the target, and a hit lands with a star burst, or a whoosh if it misses.
  punch(line: PunchLine): void {
    const from = this.#avatars.get(line.from);
    if (from === undefined) return;
    const to = line.to === null ? undefined : this.#avatars.get(line.to);
    if (to !== undefined) {
      const dir = to.pos.x - to.pos.y > from.pos.x - from.pos.y ? 1 : -1;
      if (dir !== from.facing) {
        from.facing = dir;
        drawGuardian(from.body, robeColors(from.seat, from.wear), dir, from.wear, from.back);
      }
    }
    from.lunge = this.#reduced ? 0 : 9 * ART_SCALE * from.facing;
    if (to === undefined) {
      audio.play('whiff');
      return;
    }
    audio.play(line.knockedOut ? 'knockout' : 'punch');
    const at = worldToScreen(to.pos.x, to.pos.y);
    const word = line.knockedOut ? 'KO!' : (['POW!', 'BIFF!', 'BONK!', 'WHAP!'][Math.floor(Math.random() * 4)] ?? 'POW!');
    const pop = this.add
      .text(at.x, at.y - GUARDIAN_HEIGHT * 0.6, word, { fontFamily: FONT, fontSize: line.knockedOut ? '40px' : '28px', fontStyle: '900', color: line.knockedOut ? '#ff6b4a' : '#ffd27a', stroke: '#2a1a33', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(31)
      .setScale(0.3 / (this.cameras.main.zoom / sceneDpr(this)))
      .setAngle(Phaser.Math.Between(-14, 14));
    this.#pop(to.pos, { kind: 'word', text: word, color: line.knockedOut ? '#ff6b4a' : '#ffd27a', size: line.knockedOut ? 64 : 46, side: 0, from: 0, ms: 800 });
    this.tweens.add({ targets: pop, scale: 1 / (this.cameras.main.zoom / sceneDpr(this)), duration: this.#reduced ? 1 : 140, ease: 'Back.easeOut' });
    this.tweens.add({ targets: pop, alpha: 0, y: pop.y - 24, delay: 450, duration: 350, onComplete: () => {
      pop.destroy();
    } });
    if (!this.#reduced) {
      to.hopV = line.knockedOut ? 260 : 120;
      if (line.knockedOut) this.#effects.ring(to.pos, 0xffd27a, 1.2, 500);
      if (to.isMe) this.cameras.main.shake(line.knockedOut ? 260 : 90, line.knockedOut ? 0.012 : 0.004);
    }
  }

  addDrop(id: string, drop: CityDrop): void {
    const g = new Phaser.GameObjects.Graphics(this);
    const face = new Phaser.GameObjects.Image(this, 0, 0, COIN_TEXTURE).setDisplaySize(PILE_FACE.radius * 2 * ART_SCALE, PILE_FACE.radius * 2 * ART_SCALE);
    const s = worldToScreen(drop.x, drop.y);
    const c = new Phaser.GameObjects.Container(this, s.x, s.y, [g, face]).setDepth(sortDepth(drop.x, drop.y) - 0.5);
    const pile: Pile = { c, g, face, pos: { x: drop.x, y: drop.y }, amount: drop.amount };
    drawPile(g, face, drop.amount);
    this.#entities.add(c);
    this.#piles.set(id, pile);
    if (!this.#reduced) {
      c.setScale(0.2);
      this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
  }

  updateDrop(id: string, drop: CityDrop): void {
    const pile = this.#piles.get(id);
    if (pile === undefined || pile.amount === drop.amount) return;
    pile.amount = drop.amount;
    drawPile(pile.g, pile.face, drop.amount);
  }

  removeDrop(id: string): void {
    const pile = this.#piles.get(id);
    if (pile === undefined) return;
    pile.c.destroy();
    this.#piles.delete(id);
  }

  // The story overlay, when this scene was launched for a mission.
  get mission(): MissionView | null {
    return this.#mission;
  }

  predictedPosition(): Vec2 | null {
    return this.#predictor === null ? null : { ...this.#predictor.position };
  }

  // Positions of the other guardians this client can see, for the minimap.
  others(): (Vec2 & { npc: boolean })[] {
    return [...this.#avatars.values()].filter((a) => !a.isMe).map((a) => ({ x: a.pos.x, y: a.pos.y, npc: a.npc }));
  }

  /** A guardian acts out an emote: a wave, a jump for joy with confetti, a dance, hearts, a laugh or a shaka. */
  emote(id: string, kind: Emote): void {
    const a = this.#avatars.get(id);
    if (a === undefined || a.down || a.deed !== null) return;
    a.action?.end(a.body, true);
    a.action = new EmoteAction(this, a.root, a.body, kind, robeColors(a.seat, a.wear), this.game.loop.time);
    for (const pop of flourishPops(kind)) this.#pop(a.pos, pop);
    const s = worldToScreen(a.pos.x, a.pos.y);
    spawnFlourishes(this, this.#names, kind, s.x, s.y - GUARDIAN_HEIGHT * 1.05, this.#reduced);
    if (this.#reduced || kind !== 'cheer') return;
    a.hopV = 260;
    this.#confetti(a.pos);
  }

  #confetti(at: Vec2): void {
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      this.#physics.spawn({
        x: at.x, y: at.y, z: 60 * ART_SCALE, vx: Math.cos(ang) * (0.5 + (i % 3) * 0.3), vy: Math.sin(ang) * (0.5 + (i % 4) * 0.25), vz: 220 + (i % 5) * 50,
        life: 1.6 + (i % 3) * 0.3, texture: 'fx-leaf', color: CONFETTI[i % CONFETTI.length] ?? 0xffffff,
        size: 0.5 * ART_SCALE, gravity: 0.35, drag: 1.2, wind: 0.6, spin: ((i % 7) - 3) * 4, bounce: 0.1,
      });
    }
  }

  /** A jump: up with real gravity, the shadow shrinking under it, and a puff of dust on landing. */
  jump(id: string): void {
    const a = this.#avatars.get(id);
    if (a === undefined || a.deed !== null) return;
    startJump(a);
  }

  // What every deed in this scene is drawn with.
  get #backdrop(): Backdrop {
    return { scene: this, entities: this.#entities, above: this.#names, fx: this.#physics, reduced: this.#reduced, depthOf: sortDepth };
  }

  /**
   * A guardian acts out a deed where they stand; a deed already going on is finished first, and `done` ends one. `hooks`
   * hear how it goes, `bought` says which notes went over the counter, and `elapsedMs` starts a newcomer partway in.
   * False if there is nothing to act out here or the act has already ended.
   */
  deed(id: string, what: Deed, hooks: DeedHooks = {}, bought?: BoughtWith, elapsedMs = 0): boolean {
    const a = this.#avatars.get(id);
    if (a === undefined || a.down || a.inCar) return false;
    if (what.deed === 'done') {
      if (a.deed?.letGo() === false) this.#endDeed(a);
      return true;
    }
    const room = this.#room;
    const script = scriptOf(what, room !== null && barberSeats(room.layout).length > 0);
    const extras = { reveal: hooks.reveal, bought };
    const started = startDeed(a, script, this.#backdrop, (stage, clock) => (room === null ? outdoorAct(what, stage, clock, extras) : roomAct(what, stage, clock, room, extras)), hooks, this.game.loop.time, elapsedMs);
    if (started && a.isMe) room?.watch(spotAt(a.pos, room.layout));
    return started;
  }

  /** This client's own guardian acts out a deed. */
  act(what: Deed, hooks: DeedHooks, bought?: BoughtWith): boolean {
    return this.#myId !== null && this.deed(this.#myId, what, hooks, bought);
  }

  /** Where this client's own act has got to; null with none going on, or while it waits for a window. */
  progress(): { readonly beat: string; readonly t: number } | null {
    return this.#me()?.deed?.progress ?? null;
  }

  /** Lets go of whatever this client's own deed is waiting for, such as a book to be read. */
  letGo(): void {
    this.#me()?.deed?.letGo();
  }

  /** Hurries this client's own deed on to where its window opens; false if it has none ahead. */
  hurryDeed(): boolean {
    return this.#me()?.deed?.hurry() ?? false;
  }

  /** Ends this client's own deed at once. */
  skipDeed(): void {
    const me = this.#me();
    if (me !== null) this.#endDeed(me);
  }

  #me(): Avatar | null {
    return this.#myId === null ? null : (this.#avatars.get(this.#myId) ?? null);
  }

  // Ends a deed and puts the guardian back the way the scene draws them.
  #endDeed(a: Avatar): void {
    if (a.deed === null) return;
    a.bar.setAlpha(1);
    a.ghostPose = 0;
    if (a.isMe) this.#room?.watch(null);
    endDeed(a);
  }

  /** Walks this client's own guardian to a point of the room they are in, round the furniture, then calls `done`; a way that is barred or slow ends where they got to. */
  stepTo(to: Vec2, done: () => void): void {
    const from = this.predictedPosition();
    const room = this.#room;
    const way = from === null || room === null ? null : findPath(roomMap(room.layout), toLocal(from), toLocal(to));
    this.#errand = new Errand(way?.ok === true ? way.value.map((p) => toWorld(p)) : [to], this.game.loop.time + STEP_UP_MS, () => {
      this.#errand = null;
      done();
    });
  }

  /**
   * Walks this client's own guardian to a point on the ground they stand on, the street or the room they are in, the
   * way round buildings and furniture, ending within `reach` of it. On the street `streetWeight` makes some ground count
   * longer (see `PathOptions.weight`), so the walk goes round it where it can. The player's own keys or stick take over
   * at once. False, and `end` is never called, when there is no way there from here.
   */
  guide(to: Vec2, end: (how: GuideEnd) => void, reach = 0, streetWeight?: PathOptions['weight']): boolean {
    this.stopGuide();
    const from = this.predictedPosition();
    if (from === null || this.#driving || this.meDown) return false;
    const layout = this.#room?.layout ?? null;
    const map = layout === null ? CITY_MAP : roomMap(layout);
    const [a, b] = layout === null ? [from, to] : [toLocal(from), toLocal(to)];
    const options: PathOptions = layout === null && streetWeight !== undefined ? { weight: streetWeight } : {};
    const way: PathResult = reach > 0 ? findPathNear(map, a, b, reach, options) : findPath(map, a, b, options);
    if (!way.ok) return false;
    const points = layout === null ? way.value : way.value.map((p) => toWorld(p));
    let length = 0;
    let last = from;
    for (const p of points) {
      length += Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
    }
    const ms = Math.max(GUIDE.minMs, (length / PLAYER_SPEED) * 1000 * GUIDE.slack);
    const guide = {
      errand: new Errand(points, this.game.loop.time + ms, () => {
        if (this.#guide !== guide) return;
        this.#guide = null;
        const me = this.predictedPosition();
        end(me !== null && Math.hypot(me.x - to.x, me.y - to.y) <= Math.max(reach, GUIDE.there) ? 'there' : 'short');
      }),
      end,
    };
    this.#guide = guide;
    return true;
  }

  /** Whether a walk started by `guide` is under way. */
  get guiding(): boolean {
    return this.#guide !== null;
  }

  /** Stops a walk started by `guide` where the guardian has got to; its `end` hears `short`. */
  stopGuide(): void {
    this.#endGuide('short');
  }

  #endGuide(how: GuideEnd): void {
    const guide = this.#guide;
    if (guide === null) return;
    this.#guide = null;
    guide.end(how);
  }

  // Closes in on this guardian while they act something out, leaning over toward what they are doing it at, and draws
  // back afterwards.
  #closeIn(delta: number): void {
    const me = this.#me();
    const playing = this.#roomBox !== null && !this.#reduced && me !== null && me.deed !== null;
    const at = playing ? (this.#room?.busyAt ?? null) : null;
    const lean = this.cameras.main.followOffset;
    const ease = Math.min(1, delta / CLOSE_UP.ms);
    const [ox, oy] = at === null || me === null ? [0, 0] : [(me.root.x - at.x) * CLOSE_UP.lean, (me.root.y - at.y) * CLOSE_UP.lean];
    lean.x += (ox - lean.x) * ease;
    lean.y += (oy - lean.y) * ease;
    const tall = (GUARDIAN_HEIGHT * this.cameras.main.zoom) / sceneDpr(this) / this.#closeUp;
    const want = playing ? Phaser.Math.Clamp(CLOSE_UP.height / tall, 1, CLOSE_UP.most) : 1;
    if (Math.abs(want - this.#closeUp) < 0.002) {
      if (this.#closeUp !== want) {
        this.#closeUp = want;
        this.#applyZoom();
      }
      return;
    }
    this.#closeUp += (want - this.#closeUp) * Math.min(1, (delta / CLOSE_UP.ms) * 2.4);
    this.#applyZoom();
  }

  /** Zooms the camera; indoors the room always fills the view, so it only zooms in from there. */
  zoomBy(factor: number): void {
    if (this.#roomBox === null) this.#userZoom = Phaser.Math.Clamp(this.#userZoom * factor, 0.45, 1.8);
    else this.#roomZoom = Phaser.Math.Clamp(this.#roomZoom * factor, 1, ROOM_ZOOM_IN_MAX);
    this.#applyZoom();
  }

  override update(time: number, delta: number): void {
    fitOcean(this.#ocean, this.cameras.main);
    this.#stepLocal(delta);
    this.#physics.update(delta);
    this.#townsfolk?.update(time, delta, this.#reduced);
    const drawn = this.#inside === 0 && !this.#hidden;
    if (drawn) this.#surf?.update(time, this.cameras.main.worldView);
    if (drawn && time > this.#streamAt) {
      this.#streamAt = time + 200;
      this.#stream(false);
    }
    // At most one new chunk painted per frame, so walking never stutters.
    const next = this.#hidden ? undefined : this.#queue.shift();
    if (next !== undefined) this.#load(next);
    const renderTime = performance.now() - INTERP_DELAY_MS;
    for (const a of this.#avatars.values()) {
      if (a.isMe && this.#predictor !== null) {
        const alpha = this.#acc / STEP_MS;
        const cur = this.#predictor.position;
        a.pos.x = this.#prev.x + (cur.x - this.#prev.x) * alpha + this.#smoother.offset.x;
        a.pos.y = this.#prev.y + (cur.y - this.#prev.y) * alpha + this.#smoother.offset.y;
      } else if (a.buffer.sample(renderTime, this.#tmp)) {
        a.pos.x = this.#tmp.x;
        a.pos.y = this.#tmp.y;
      }
      this.#place(a, time);
    }
    this.#placeCars(renderTime, delta);
    if (!this.#hidden) {
      this.#cull();
      this.#seeThrough(delta);
    }
    const eye = this.predictedPosition();
    const sees = (p: Vec2): boolean => eye === null || inSight(eye, p);
    this.#townsfolk?.cull(sees);
    const people = this.#people;
    people.length = 0;
    for (const a of this.#avatars.values()) if (!a.inCar) people.push(a.pos);
    this.#townsfolk?.collectPositions(people);
    const cars = this.#carPoses;
    cars.length = 0;
    for (const c of this.#cars.values()) cars.push({ x: c.pos.x, y: c.pos.y, heading: c.heading });
    this.#traffic?.update(time, delta, people, sees, cars);
    if (drawn) {
      this.#tip?.update(time, delta, people, this.cameras.main.worldView);
      this.#docks?.update(time, delta, people, this.cameras.main.worldView);
    }
    this.#mission?.update(time, delta, (this.#myId === null ? undefined : this.#avatars.get(this.#myId))?.pos ?? eye);
    if (!this.#hidden) this.#updateSigns(time, eye);
    this.#room?.update(time, eye);
    const me = this.#me();
    if (me !== null) this.#room?.showThrough(me.root.x, me.root.y, me.root.depth, delta, me.deed?.turn.facing ?? 0);
    this.#closeIn(delta);
    const k = lerpFactor(0.12, delta);
    this.cameras.main.setLerp(k, k);
    this.onFrame?.();
  }

  // Whether a name tag sits over a building's sign, so the tag can step back and let the sign be read.
  #overSign(label: Phaser.GameObjects.Text): boolean {
    if (this.#signs.size === 0 || !label.visible) return false;
    const tag = label.getBounds(this.#tagBox);
    for (const sign of this.#signs.values()) if (sign.visible && Phaser.Geom.Intersects.RectangleToRectangle(tag, sign.getBounds(this.#signBox))) return true;
    return false;
  }

  // A name sign on each building with a door near the guardian on the street; none indoors.
  #updateSigns(time: number, eye: Vec2 | null): void {
    if (time < this.#signsAt) return;
    this.#signsAt = time + SIGN_EVERY_MS;
    const near = new Set<number>();
    if (eye !== null && this.#inside === 0 && this.#mission === null) {
      for (const d of [...BUILDING_DOORS, ...LOCKED_DOORS]) if (Math.hypot(d.at.x - eye.x, d.at.y - eye.y) <= SIGN_RANGE) near.add(d.building.seed);
    }
    for (const [seed, sign] of this.#signs) {
      if (near.has(seed)) continue;
      sign.destroy();
      this.#signs.delete(seed);
    }
    for (const seed of near) {
      const door = frontDoorBySeed(seed);
      if (door === null || this.#signs.has(seed)) continue;
      const sign = makeSign(this, door);
      this.#entities.add(sign);
      this.#signs.set(seed, sign);
    }
  }

  // Fades whatever is drawn in front of this client's guardian or anyone watching with a sight cone, and outlines any guardian the camera can't see
  // behind a building or prop, so nobody is ever lost behind a tower, a tree or a stack of crates.
  #seeThrough(delta: number): void {
    const k = Math.min(1, delta / 120);
    const fade = this.#fade;
    fade.clear();
    for (const a of this.#avatars.values()) {
      const car = a.isMe && a.inCar ? [...this.#cars.values()].find((c) => c.driver === this.#myId) : undefined;
      const focus = car?.pos ?? a.pos;
      const s = worldToScreen(focus.x, focus.y, this.#tmp);
      const depth = sortDepth(focus.x, focus.y);
      let covered = false;
      for (const w of this.#wallsInView) {
        if (!hides(w, s, depth)) continue;
        covered = true;
        if (a.isMe) fade.add(w);
        else break;
      }
      // Whatever hides this client's own guardian has faded, so their act is seen as it is rather than under an outline.
      this.#outline(a, covered && !a.down && !a.inCar && !(a.isMe && a.deed !== null));
    }
    for (const p of this.#mission?.watchers() ?? []) {
      const s = worldToScreen(p.x, p.y, this.#tmp);
      const depth = sortDepth(p.x, p.y);
      for (const w of this.#wallsInView) {
        if (!hides(w, s, depth)) continue;
        fade.add(w);
      }
    }
    for (const w of this.#wallsInView) {
      const target = fade.has(w) ? w.faded : 1;
      if (w.g.alpha !== target) w.g.setAlpha(Math.abs(w.g.alpha - target) < 0.02 ? target : w.g.alpha + (target - w.g.alpha) * k);
      if (w.seed !== undefined) this.#signs.get(w.seed)?.setAlpha(w.g.alpha);
    }
  }

  #outline(a: Avatar, show: boolean): void {
    if (a.ghost.visible !== show) a.ghost.setVisible(show);
    if (!show) return;
    const pose = a.facing * (a.back ? 2 : 1);
    if (a.ghostPose !== pose) {
      a.ghostPose = pose;
      const c = a.isMe ? GHOST : seatColors(a.seat);
      drawGuardian(a.ghost, { lit: c.highlight, shadow: c.lit, highlight: 0xffffff }, a.facing, NO_WEAR, a.back);
    }
    a.ghost.setPosition(a.root.x, a.root.y + a.body.y).setAlpha(this.#reduced ? 0.55 : 0.4 + 0.15 * Math.sin(this.time.now / 240));
  }

  // Hides props well outside the camera: Phaser replays a visible Graphics every frame, on screen or not.
  #cull(): void {
    const v = this.cameras.main.worldView;
    const left = v.x - CULL_MARGIN;
    const right = v.right + CULL_MARGIN;
    const top = v.y - CULL_MARGIN;
    const bottom = v.bottom + CULL_MARGIN;
    const near = (b: Box): boolean => b.right > left && b.left < right && b.bottom > top && b.top < bottom;
    this.#wallsInView.length = 0;
    for (const chunk of this.#chunks.values()) {
      for (const b of chunk.boxes) {
        const show = near(b);
        if (b.g.visible !== show) b.g.setVisible(show);
      }
      for (const w of chunk.walls) if (near(w)) this.#wallsInView.push(w);
    }
  }

  // Queues the chunks near the camera and drops the far ones.
  #stream(now: boolean): void {
    const cam = this.cameras.main;
    const mid = screenToWorld(cam.midPoint.x, cam.midPoint.y);
    const reach = (cam.width / TILE_W + cam.height / TILE_H) / (2 * cam.zoom);
    const radius = Math.max(LOAD, Math.ceil((reach + 4) / CHUNK));
    const want = chunksAround(mid, radius, CITY_WIDTH, CITY_HEIGHT);
    this.#queue = want.filter((k) => !this.#chunks.has(k));
    if (now) for (const k of this.#queue.splice(0, 9)) this.#load(k);
    const cx = Math.floor(mid.x / CHUNK);
    const cy = Math.floor(mid.y / CHUNK);
    for (const key of [...this.#chunks.keys()]) {
      const [x = 0, y = 0] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) > Math.max(KEEP, radius + 1)) this.#unload(key);
    }
  }

  #load(key: string): void {
    if (this.#chunks.has(key)) return;
    keepPictures(key);
    const [cx = 0, cy = 0] = key.split(',').map(Number);
    const painted = paintChunk(this, cx, cy);
    const ground = this.add.image(painted.x, painted.y, painted.key).setOrigin(0).setScale(1 / painted.scale);
    this.#ground.add(ground);
    const props: Phaser.GameObjects.GameObject[] = [];
    const walls: Wall[] = [];
    const boxes: Box[] = [];
    const add = (depth: number, draw: (g: Phaser.GameObjects.Graphics) => void, x = 0, y = 0): Phaser.GameObjects.Graphics => {
      const g = new Phaser.GameObjects.Graphics(this);
      draw(g);
      g.setPosition(x, y).setDepth(depth);
      this.#entities.add(g);
      props.push(g);
      return g;
    };
    // A building belongs to the chunk holding its front corner, so it is drawn exactly once.
    for (const b of CITY_BUILDINGS) {
      if (Math.floor(b.box.c1 / CHUNK) !== cx || Math.floor(b.box.r1 / CHUNK) !== cy || b.kind === 'gatehouse') continue;
      const depth = buildingFront(b.box) * (TILE_H / 2);
      const g = showBuilding(this, b).setDepth(depth);
      this.#entities.add(g);
      props.push(g);
      const { c0, r0, c1, r1 } = b.box;
      const back = worldToScreen(c0, r0);
      const around: Box = { g, left: worldToScreen(c0, r1 + 1).x, right: worldToScreen(c1 + 1, r0).x, top: back.y - Math.max(b.height + ROOF_ROOM, landmarkTop(b) ?? 0) * ART_SCALE, bottom: worldToScreen(c1 + 1, r1 + 1).y };
      const wall: Wall = { ...around, depth, faded: 0.18, seed: b.seed, ...(b.district === 'docks' ? { top: back.y - (b.height + DOCKS_ROOF_ROOM) * ART_SCALE, peak: back.x } : {}) };
      walls.push(wall);
      boxes.push(around);
      this.#walls.add(wall);
      const door = this.#mission === null ? doorBySeed(b.seed) : null;
      if (door !== null) {
        const { x, y } = worldToScreen(door.at.x, door.at.y);
        const marker = add(isoDepth(door.at.x, door.at.y) - TILE_H, (gr) => {
          drawEntranceMarker(gr, door);
        });
        boxes.push({ g: marker, left: x - TILE_W / 2, right: x + TILE_W / 2, top: y - TILE_H / 2, bottom: y + TILE_H / 2 });
      }
    }
    for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
      for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) {
        const t = tileAt(CITY_MAP, c, r);
        if (tipOwns(c, r) || dockOwns(c, r)) continue;
        const depth = sortDepth(c + 0.5, r + 0.5);
        const seed = c * 31 + r * 17;
        const foot = worldToScreen(c + 0.5, r + 0.5);
        const stand = (g: Phaser.GameObjects.Container): Phaser.GameObjects.Container => {
          this.#entities.add(g.setPosition(foot.x, foot.y).setDepth(depth));
          props.push(g);
          return g;
        };
        const prop = (g: Box['g'], half: number, height: number): void => {
          const wall: Wall = { g, depth, faded: 0.3, left: foot.x - half * ART_SCALE, right: foot.x + half * ART_SCALE, top: foot.y - height * ART_SCALE, bottom: foot.y + (TILE_H / 2) };
          walls.push(wall);
          boxes.push(wall);
          this.#walls.add(wall);
        };
        if (t === 'T') {
          prop(stand(showGreenery(this, c, r)), 65, 122);
        } else if (hasFlowerBed(c, r)) {
          // A bed is a hand's height, so it lies under everyone who walks by.
          const g = stand(showFlowerBed(this, c, r)).setDepth(-1);
          boxes.push({ g, left: foot.x - TILE_W / 2, right: foot.x + TILE_W / 2, top: foot.y - TILE_H, bottom: foot.y + TILE_H / 2 });
        } else if (t === 'L') {
          const g = stand(showLamp(this));
          boxes.push({ g, left: foot.x - 12 * ART_SCALE, right: foot.x + 40 * ART_SCALE, top: foot.y - 140 * ART_SCALE, bottom: foot.y + 8 * ART_SCALE });
        } else if (t === 'C') {
          prop(add(depth, (g) => {
            drawContainer(g, c, r, seed);
          }), 34, 90);
        } else if (t === '=' && (!isSeafrontDeck(c, r) || seafrontColumn(c)?.bridge === true)) {
          addBridgePropsForTile(
            this,
            this.#entities,
            CITY_MAP,
            c,
            r,
            // No rails at the ferry landing, nor along the promenade where it is beach.
            isCityBridgeRailExcluded,
            (g, minX, maxX, minY, maxY) => {
              props.push(g);
              boxes.push({ g, left: minX, right: maxX, top: minY, bottom: maxY });
            },
          );
        }
      }
    }
    for (const piece of [...tipPieces(cx, cy, sortDepth), ...dockPieces(cx, cy, sortDepth)]) {
      const g = piece.picture === undefined ? add(piece.depth, piece.draw) : showPiece(this, piece.picture, piece.draw).setDepth(piece.depth);
      if (piece.picture !== undefined) {
        this.#entities.add(g);
        props.push(g);
      }
      const { left, right, top, bottom, depth, faded, spill = 0, peak } = piece;
      boxes.push({ g, left: left - spill, right: right + spill, top: top - spill, bottom });
      if (faded === null) continue;
      const wall: Wall = { g, left, right, top, bottom, depth, faded, ...(peak === undefined ? {} : { peak }) };
      walls.push(wall);
      this.#walls.add(wall);
    }
    // What lies on the ground goes under everything that stands on it, and is skipped while its block is off camera.
    const flat = (g: Phaser.GameObjects.Graphics, depth: number, c0 = cx * CHUNK, r0 = cy * CHUNK, size = CHUNK): void => {
      g.setDepth(depth);
      this.#entities.add(g);
      props.push(g);
      const left = worldToScreen(c0, r0 + size).x - FLAT_REACH;
      const right = worldToScreen(c0 + size, r0).x + FLAT_REACH;
      boxes.push({ g, left, right, top: worldToScreen(c0, r0).y - FLAT_REACH, bottom: worldToScreen(c0 + size, r0 + size).y + FLAT_REACH });
    };
    const street = new Phaser.GameObjects.Graphics(this);
    drawStreetMarkings(street, cx, cy);
    flat(street, -2);
    for (const [draw, depth, across] of FLAT_LAYERS) {
      const size = CHUNK / across;
      for (let i = 0; i < across * across; i++) {
        const [bx, by] = [cx * across + (i % across), cy * across + Math.floor(i / across)];
        const g = new Phaser.GameObjects.Graphics(this);
        if (draw(g, bx, by, size)) flat(g, depth, bx * size, by * size, size);
        else g.destroy();
      }
    }
    this.#chunks.set(key, { ground, walls, key: painted.key, props, boxes });
  }

  // Paints the ground of every block here again, once its texture has arrived.
  #repaintGround(): void {
    for (const [at, chunk] of this.#chunks) {
      const [cx = 0, cy = 0] = at.split(',').map(Number);
      this.textures.remove(chunk.key);
      const painted = paintChunk(this, cx, cy);
      chunk.ground.setTexture(painted.key).setScale(1 / painted.scale);
    }
  }

  #unload(key: string): void {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined) return;
    chunk.ground.destroy();
    for (const w of chunk.walls) this.#walls.delete(w);
    for (const p of chunk.props) p.destroy();
    dropPictures(this, key);
    if (this.textures.exists(chunk.key)) this.textures.remove(chunk.key);
    this.#chunks.delete(key);
  }

  #stepLocal(delta: number): void {
    const p = this.#predictor;
    if (p === null) return;
    this.#smoother.decay(delta);
    this.#reconcileCar(delta);
    this.#acc = Math.min(this.#acc + delta, 250);
    while (this.#acc >= STEP_MS) {
      this.#acc -= STEP_MS;
      this.#prev = { ...p.position };
      if (this.#driving) {
        this.#endGuide('short');
        this.#driveStep();
        continue;
      }
      const steer = this.#input?.direction() ?? { x: 0, y: 0 };
      if (this.#guide !== null && (this.meDown || Math.hypot(steer.x, steer.y) >= 0.01)) this.#endGuide(this.meDown ? 'short' : 'tookOver');
      const dir = this.#errand?.step(p.position, this.game.loop.time) ?? this.#guide?.errand.step(p.position, this.game.loop.time) ?? steer;
      const sink = this.#sink;
      if (Math.hypot(dir.x, dir.y) < 0.01 || sink === null || !sink.canSend || p.stalled || this.meDown) continue;
      sink.send(p.apply(Math.max(-1, Math.min(1, dir.x)), Math.max(-1, Math.min(1, dir.y))));
    }
  }

  // One tick of this client's own driving: predicted at once, numbered and sent for the server to run.
  #driveStep(): void {
    const mine = this.#myCar();
    const sink = this.#sink;
    if (mine === null || sink?.drive === undefined || !sink.canSend) return;
    this.#carPredictor ??= new CarPredictor(mine.body, () => false);
    const pr = this.#carPredictor;
    this.#carPrev = pr.body;
    if (pr.stalled) return;
    pr.blocked = this.#carBlocker(mine, pr.body);
    sink.drive(pr.apply(this.#driveInput()));
  }

  #driveInput(): DriveInput {
    const pedals = this.#input?.pedals?.() ?? null;
    if (pedals !== null) return pedals;
    const d = this.#input?.direction() ?? { x: 0, y: 0 };
    return { dx: Math.max(-1, Math.min(1, d.x)), dy: Math.max(-1, Math.min(1, d.y)) };
  }

  #myCar(): DrivenCar | null {
    if (this.#myId === null) return null;
    for (const c of this.#cars.values()) if (c.driver === this.#myId) return c;
    return null;
  }

  // What stops the driven car as the server sees it: walls and water, anyone on foot, and the other cars.
  #carBlocker(mine: DrivenCar, from: CarBody): (p: Vec2, heading: number) => boolean {
    const others: CarPose[] = [];
    for (const c of this.#cars.values()) if (c !== mine) others.push(c.body);
    const hitsCar = carsBlockCar(others, from);
    const walkers: Vec2[] = [];
    for (const a of this.#avatars.values()) if (!a.isMe && !a.inCar && !a.down) walkers.push(a.server);
    return (p, heading) => carBlockedByMap(p) || hitsCar(p, heading) || walkers.some((w) => touchesCar({ x: p.x, y: p.y, heading }, w, PLAYER_RADIUS));
  }

  // Rebases the driven car on the server's once per frame, after both the car and its ack have arrived; the jump
  // goes into an offset that fades, so corrections never show as a snap.
  #reconcileCar(delta: number): void {
    const k = Math.pow(0.5, delta / CAR_SMOOTH_HALF_LIFE_MS);
    const o = this.#carOffset;
    o.x *= k;
    o.y *= k;
    o.heading *= k;
    const pr = this.#carPredictor;
    if (!this.#carDirty || pr === null) return;
    this.#carDirty = false;
    const mine = this.#myCar();
    if (mine === null) return;
    const before = pr.body;
    pr.blocked = this.#carBlocker(mine, mine.body);
    pr.reconcile(mine.body, this.#driveAck);
    const after = pr.body;
    const dx = before.x - after.x;
    const dy = before.y - after.y;
    const dh = wrapAngle(before.heading - after.heading);
    if (this.#carPrev !== null) this.#carPrev = { ...this.#carPrev, x: this.#carPrev.x - dx, y: this.#carPrev.y - dy, heading: this.#carPrev.heading - dh };
    if (Math.hypot(o.x + dx, o.y + dy) > CAR_SNAP_TILES) {
      this.#carOffset = { x: 0, y: 0, heading: 0 };
      return;
    }
    o.x += dx;
    o.y += dy;
    o.heading = wrapAngle(o.heading + dh);
  }

  #place(a: Avatar, time: number): void {
    const s = worldToScreen(a.pos.x, a.pos.y, this.#tmp);
    const dx = s.x - a.lastScreenX;
    const dy = s.y - a.lastScreenY;
    const moving = Math.abs(dx) > 0.05 || Math.abs(s.y - a.root.y) > 0.05;
    // Someone who walks off has finished what they were doing, whether or not word of it came.
    if (a.deed?.waiting === true && !a.isMe && Math.hypot(dx, dy) > 1.5) a.deed.letGo();
    if (turnToward(a, dx, dy) && a.deed === null) drawGuardian(a.body, robeColors(a.seat, a.wear), a.facing, a.wear, a.back);
    a.lastScreenX = s.x;
    a.lastScreenY = s.y;
    a.lunge *= 0.8;
    if (Math.abs(a.lunge) < 0.1) a.lunge = 0;
    a.root.setPosition(s.x + a.lunge, s.y);
    if (stepHop(a, Math.min(this.game.loop.delta, 50) / 1000) && !this.#reduced) this.#effects.ring(a.pos, 0xe8dcc4, 0.45, 320);
    const shadow = shadowScale(a.hop);
    a.soft.setScale(0.2 * shadow).setAlpha(0.45 * shadow);
    a.body.y = (moving && !this.#reduced ? Math.sin(time / 90) * 1.6 * ART_SCALE : 0) - a.hop * 0.5;
    a.root.setDepth(sortDepth(a.pos.x, a.pos.y));
    if (a.deed !== null) {
      if (a.down || !a.deed.update(time)) this.#endDeed(a);
      else {
        const { dx: ox, dy: oy } = a.deed.offset;
        worldToScreen(a.pos.x + ox, a.pos.y + oy, this.#tmp);
      }
    }
    const zoom = this.cameras.main.zoom / sceneDpr(this);
    a.label.setScale(1 / zoom);
    a.label.setPosition(s.x, s.y - GUARDIAN_HEIGHT - 8 * ART_SCALE);
    // A guardian's own name steps aside while they act, so it never covers a hat or a cup.
    a.label.setAlpha(a.deed !== null && a.isMe ? 0 : this.#overSign(a.label) ? SIGN_TAG_ALPHA : 1);
    a.talk.place(s.x, a.label.y - a.label.height / zoom, zoom, time, a.label.visible);
    if (a.action !== null && (a.down || !a.action.update(time, a.body, a.body.y, a.facing, this.#reduced))) {
      a.action.end(a.body, !a.down);
      a.action = null;
    }
    a.bar.setScale(1 / zoom).setPosition(s.x, s.y - GUARDIAN_HEIGHT - 2 * ART_SCALE);
    a.stars?.setScale(1 / zoom).setPosition(s.x, s.y - GUARDIAN_HEIGHT * 0.55);
    a.bubble.setVisible(a.shielded && a.deed === null).setAlpha(this.#reduced ? 0.5 : 0.35 + Math.sin(time / 260) * 0.15);
    if (a.deed !== null) a.bar.setAlpha(a.deed.lying ? 0 : 1);
  }

  readonly #carsAround = (from: Vec2): ((p: Vec2) => boolean) => carsSolid([...this.#cars.values()].map((c) => c.body), from, PLAYER_RADIUS);

  // This guardian's half of the server's crowd push, away from the other guardians on foot where the server last put them.
  readonly #crowd = (at: Vec2, blocked: (from: Vec2, to: Vec2) => boolean): Vec2 => {
    const myId = this.#myId;
    if (myId === null) return at;
    const others: CrowdBody[] = [];
    for (const [id, a] of this.#avatars) if (!a.isMe && !a.npc && !a.inCar) others.push({ id, x: a.server.x, y: a.server.y });
    return others.length === 0 ? at : pushClear({ id: myId, x: at.x, y: at.y }, others, blocked);
  };

  /** Lights up the room spot this client's guardian can use right now; null for none. */
  markSpot(spot: RoomSpot | null): void {
    this.#room?.mark(spot);
  }

  /** The building this client's guardian is inside, by its seed; 0 on the street. */
  get inside(): number {
    return this.#inside;
  }

  // Through a door, in or out: the room is drawn (or put away), prediction moves to the new ground, and the camera
  // cuts to the guardian behind a short fade instead of sweeping across the city.
  #goThrough(a: Avatar, p: CityPlayer): void {
    const left = p.inside === 0 ? doorBySeed(this.#inside) : null;
    this.#inside = p.inside;
    this.#errand = null;
    this.#endGuide('door');
    for (const other of this.#avatars.values()) this.#endDeed(other);
    this.#room?.destroy();
    this.#room = null;
    const door = p.inside === 0 ? null : doorBySeed(p.inside);
    this.#ocean.setVisible(door === null);
    const predictor = this.#predictor;
    if (door !== null) {
      const layout = layoutFor(door.room, door.building.seed);
      this.#room = new InteriorView(this, this.#ground, this.#entities, layout, door.room, door.building.seed, sortDepth, this.#reduced);
      this.#room.keeper?.hello(this.game.loop.time + 500);
      this.#room.friend?.hello(this.game.loop.time + 500);
      if (predictor !== null) {
        predictor.map = roomMap(layout);
        predictor.origin = INTERIOR_ORIGIN;
        predictor.solidFrom = null;
      }
      const at = worldToScreen(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y);
      const span = layout.w + layout.d;
      this.#roomZoom = 1;
      this.#roomBox = new Phaser.Geom.Rectangle(at.x - layout.d * (TILE_W / 2), at.y - ROOM_WALL_PX, span * (TILE_W / 2), span * (TILE_H / 2) + ROOM_WALL_PX);
      this.cameras.main.setBackgroundColor(roomBackdrop(layout, door.room));
    } else {
      if (predictor !== null) {
        predictor.map = CITY_MAP;
        predictor.origin = { x: 0, y: 0 };
        predictor.solidFrom = this.#carsAround;
      }
      this.#roomBox = null;
      if (left !== null) this.onOutside?.(wayOut(left));
      this.cameras.main.setBackgroundColor(CITY_SEA);
    }
    this.#applyZoom();
    predictor?.reset({ x: p.x, y: p.y });
    this.#prev = { x: p.x, y: p.y };
    this.#acc = 0;
    this.#smoother.clear();
    a.pos.x = p.x;
    a.pos.y = p.y;
    const s = worldToScreen(p.x, p.y);
    a.root.setPosition(s.x, s.y);
    this.cameras.main.centerOn(s.x, s.y);
    if (door === null) this.#stream(true);
    const bg = this.#room === null || door === null ? 0x0c0a08 : roomBackdrop(layoutFor(door.room, door.building.seed), door.room);
    if (!this.#reduced) this.cameras.main.fadeIn(220, (bg >> 16) & 255, (bg >> 8) & 255, bg & 255);
  }

  /** Shows the talking dots over the guardian with this session id, or over nobody. */
  talking(id: string | null): void {
    for (const [key, a] of this.#avatars) a.talk.show(key === id);
  }

  /** This client's own session id in the city, once connected. */
  get myId(): string | null {
    return this.#myId;
  }

  // Indoors the camera closes in until the room fills the view, and stays over the room instead of the dark around it.
  #applyZoom(): void {
    const { w, h } = viewSize(this);
    const cam = this.cameras.main;
    let zoom = fairZoom(w, h) * BASE_ZOOM * this.#userZoom * (this.#roomBox === null ? this.#driveZoom : 1);
    const box = this.#roomBox;
    if (box !== null) zoom = Math.max(w / box.width, h / box.height) * this.#roomZoom * this.#closeUp;
    cam.setZoom(sceneDpr(this) * zoom);
    if (box === null) {
      cam.removeBounds();
      return;
    }
    const bw = Math.max(box.width, cam.width / cam.zoom);
    const bh = Math.max(box.height, cam.height / cam.zoom);
    cam.setBounds(box.centerX - bw / 2, box.centerY - bh / 2, bw, bh);
  }

  // A pulsing gold ring on the street before the Mint's vault gate, where pockets are emptied.
  #vaultMark(): void {
    const s = worldToScreen(VAULT_GATE.x, VAULT_GATE.y);
    const g = this.add.graphics().setPosition(s.x, s.y).setDepth(sortDepth(VAULT_GATE.x, VAULT_GATE.y) - 1);
    this.#entities.add(g);
    const w = drawVaultMark(g);
    const label = this.add
      .text(s.x, s.y + w / 4 + 10 * ART_SCALE, 'VAULT', { fontFamily: FONT, fontSize: '22px', fontStyle: '900', color: '#ffd27a', stroke: '#2a1a33', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(6);
    this.#names.add(label);
    if (!this.#reduced) this.tweens.add({ targets: g, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // The visual feedback hook the controller uses for small celebrations.
  celebrate(at: Vec2): void {
    this.#effects.taskDone(at, 0xffd27a);
  }
}

// The way a door lets people out: straight off the wall of the building it is in.
function wayOut({ at, building: { box } }: NonNullable<ReturnType<typeof doorBySeed>>): number {
  const [dx, dy] = [at.x - Math.max(box.c0, Math.min(box.c1 + 1, at.x)), at.y - Math.max(box.r0, Math.min(box.r1 + 1, at.y))];
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : Math.PI) : dy < 0 ? -Math.PI / 2 : Math.PI / 2;
}

function drawShield(g: Phaser.GameObjects.Graphics): void {
  g.clear();
  g.fillStyle(0x7fe0ff, 0.18);
  g.fillEllipse(0, -GUARDIAN_HEIGHT * 0.45, 34 * ART_SCALE, GUARDIAN_HEIGHT * 1.15);
  g.lineStyle(2 * ART_SCALE, 0xbff1ff, 0.8);
  g.strokeEllipse(0, -GUARDIAN_HEIGHT * 0.45, 34 * ART_SCALE, GUARDIAN_HEIGHT * 1.15);
}

// A short bar above the head, in screen pixels: green when healthy, amber, then red.
function drawHealth(g: Phaser.GameObjects.Graphics, health: number, down: boolean): void {
  const w = 44;
  const k = down ? 0 : Math.max(0, Math.min(1, health / MAX_HEALTH));
  g.clear();
  g.fillStyle(0x2a1a33, 0.85);
  g.fillRoundedRect(-w / 2 - 2, -6, w + 4, 8, 3);
  g.fillStyle(k > 0.6 ? 0x5fd38a : k > 0.3 ? 0xffb347 : 0xff5a4a, 1);
  g.fillRoundedRect(-w / 2, -4, Math.max(2, w * k), 4, 2);
}

// A pile of gold coins whose height grows with the amount, topped by one standing ₿ coin.
function drawPile(g: Phaser.GameObjects.Graphics, face: Phaser.GameObjects.Image, amount: number): void {
  const { stacks, height } = pileOf(amount);
  g.clear();
  g.fillStyle(0x2a1a33, 0.25);
  g.fillEllipse(0, 2 * ART_SCALE, 26 * ART_SCALE, 9 * ART_SCALE);
  for (let i = 0; i < stacks; i++) {
    const [sx = 0, sy = 0] = PILE_SPOTS[i] ?? [];
    const levels = Math.max(1, height - i);
    for (let l = 0; l < levels; l++) {
      const x = sx * ART_SCALE;
      const y = (sy - l * 2.4) * ART_SCALE;
      g.fillStyle(0xb8862f, 1);
      g.fillEllipse(x, y + 1.2 * ART_SCALE, 9 * ART_SCALE, 4 * ART_SCALE);
      g.fillStyle(0xffd27a, 1);
      g.fillEllipse(x, y, 9 * ART_SCALE, 4 * ART_SCALE);
    }
  }
  face.setPosition(2 * ART_SCALE, -((height - 1) * 2.4 + PILE_FACE.over) * ART_SCALE);
}

// Whether a wall is drawn over a guardian standing at screen point `s` with sort depth `depth`.
function hides(w: Wall, s: { x: number; y: number }, depth: number): boolean {
  const fall = w.peak === undefined ? 0 : Math.abs(s.x - w.peak) * (TILE_H / TILE_W);
  return w.depth > depth && s.x > w.left - 14 * ART_SCALE && s.x < w.right + 14 * ART_SCALE && s.y - GUARDIAN_HEIGHT < w.bottom && s.y > w.top + fall;
}
