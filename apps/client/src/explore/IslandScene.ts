// Walkable visual previews for islands that are not yet full multiplayer spaces.
// They are local-only: exploring never changes progression or sends game messages.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { drawDock } from '../ferry/ferryDock.js';
import { Effects } from '../game/effects.js';
import { poseOf } from '../game/facing.js';
import { NO_WEAR, drawGuardian, drawShadow } from '../game/guardianArt.js';
import { fairZoom, sceneDpr, viewSize } from '../game/hidpi.js';
import { ART_SCALE, isoDepth } from '../game/iso.js';
import { shadowScale, startJump, stepHop } from '../game/jump.js';
import { mix } from '../game/palette.js';
import { PhysicsFx, makeFxTextures } from '../game/physics.js';
import { quality } from '../game/quality.js';
import { robeColors } from '../game/wear.js';
import type { FerryLook } from '../ferry/FerryScene.js';
import {
  ISLAND_PIER,
  ISLAND_THEMES,
  drawIslandBuilding,
  drawIslandCables,
  drawIslandCourt,
  drawIslandGround,
  drawIslandLandmark,
  drawIslandProp,
  drawSeaGlow,
  drawShallows,
  p,
  propPieces,
  seaBehind,
} from './islandArt.js';
import { beyondBuilding, inSea, islandProps, stepOnIsland } from './islandLayout.js';
import {
  ISLAND_JETTY,
  ISLAND_OBJECTIVES,
  PREVIEW_ISLAND,
  atIslandFerry,
  islandObjectiveProgress,
  nearbyObjectivePoint,
  behindBuilding,
  type InteractionPoint,
  type IslandObjective,
  type IslandProgress,
  type PreviewIslandId,
} from './islandObjectives.js';
import { BUILDING_PIECE, dropIslandPictures, groundImage, pieceImage, propImage, withIslandPictures, type IslandPictures } from './islandPictures.js';
import { IslandSea } from './islandSea.js';
import { laySeaRipples } from '../game/seaRipples.js';
import { findSparkle, islandFinds } from './findJournal.js';
import { FIND_REACH, type IslandFind } from './islandFinds.js';

export const ISLAND_SCENE_KEY = 'island-preview';
export type { PreviewIslandId } from './islandObjectives.js';

export interface IslandDirectionSource {
  direction(): Vec2;
}

const { center: CENTER, spawn: SPAWN } = PREVIEW_ISLAND;
const BASE_ZOOM = 0.72;
const BUILDING_DEPTH = 9.5;
const SEA_BACK_DEPTH = -5;
const MARKER_RING = 66;
const MARKER_LIFT = 56;
const RING_THROUGH = 0.62;
const RIPPLES = { depth: -10.5, area: { x: -8000, y: -5000, w: 16_000, h: 12_000 } } as const;
const INK = 0x2b1b3a;
const DONE = 0x5fd3b0;

const AMBIENT_FX: Readonly<Record<PreviewIslandId, {
  color: number;
  texture: string;
  gravity: number;
  wind: number;
  z: number;
  vz: readonly [number, number];
  spread: readonly [number, number];
  life: readonly [number, number];
  size: number;
}>> = {
  mint: { color: 0xffe49c, texture: 'fx-spark', gravity: -0.04, wind: 0.35, z: 6, vz: [18, 42], spread: [12, 9], life: [1.6, 2.8], size: 0.28 },
  signing: { color: 0xffd28a, texture: 'fx-dot', gravity: -0.03, wind: 0.45, z: 8, vz: [14, 34], spread: [11, 8], life: [1.5, 2.5], size: 0.24 },
  council: { color: 0xd9b8ff, texture: 'fx-spark', gravity: -0.05, wind: 0.25, z: 6, vz: [22, 48], spread: [11, 8], life: [1.7, 2.8], size: 0.3 },
  watchtower: { color: 0xe6f7ff, texture: 'fx-dot', gravity: 0.14, wind: 0.85, z: 110, vz: [-18, 8], spread: [13, 10], life: [1.8, 3.0], size: 0.26 },
  reef: { color: 0xbefcf5, texture: 'fx-spark', gravity: 0, wind: 0.2, z: 2, vz: [6, 18], spread: [10, 6.5], life: [0.9, 1.5], size: 0.24 },
};

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

export class IslandScene extends Phaser.Scene {
  #island: PreviewIslandId = 'mint';
  #input: IslandDirectionSource | null = null;
  #avatar!: Phaser.GameObjects.Container;
  #soft!: Phaser.GameObjects.Image;
  #body!: Phaser.GameObjects.Graphics;
  #entities!: Phaser.GameObjects.Layer;
  #beyond!: Phaser.GameObjects.Layer;
  // What fades while the guardian is behind it: the drawing, or its picture and the cables.
  #building: (Phaser.GameObjects.Graphics | Phaser.GameObjects.Image)[] = [];
  #physics!: PhysicsFx;
  #effects!: Effects;
  #position: { x: number; y: number } = { x: SPAWN.x, y: SPAWN.y };
  #hopper = { hop: 0, hopV: 0 };
  #stride = 0;
  #moteAt = 0;
  #reduced = false;
  #facing: 1 | -1 = 1;
  #back = false;
  #look: FerryLook = { seat: 0, wear: NO_WEAR };
  #objective: IslandObjective = ISLAND_OBJECTIVES.mint;
  #markers!: Phaser.GameObjects.Graphics;
  #arrows!: Phaser.GameObjects.Graphics;
  #through = new Map<string, Phaser.GameObjects.Graphics>();
  #find!: Phaser.GameObjects.Graphics;
  #rank = 1;
  readonly #completed = new Set<string>();
  #nearbyId: string | null = null;
  #sea: IslandSea | null = null;
  #ferryNear = false;
  onProgress: (progress: IslandProgress) => void = () => undefined;
  onActivated: (complete: boolean) => void = () => undefined;
  onFindNearby: (nearby: boolean) => void = () => undefined;
  onFind: (find: IslandFind) => void = () => undefined;
  /** Told whenever the guardian steps into or out of reach of the jetty's ferry. */
  onFerryNearby: (near: boolean) => void = () => undefined;

  constructor() {
    super({ key: ISLAND_SCENE_KEY, active: false });
  }

  init(data: { island?: PreviewIslandId; rank?: number; byFerry?: boolean; look?: FerryLook }): void {
    this.#island = data.island ?? 'mint';
    this.#rank = data.rank ?? 1;
    this.#look = data.look ?? { seat: 0, wear: NO_WEAR };
    this.#objective = ISLAND_OBJECTIVES[this.#island];
    const start = data.byFerry === true ? ISLAND_JETTY.arrive : SPAWN;
    this.#position = { x: start.x, y: start.y };
    this.#hopper = { hop: 0, hopV: 0 };
    this.#stride = 0;
    this.#moteAt = 0;
    const pose = poseOf(-Math.PI / 2);
    this.#facing = data.byFerry === true ? pose.facing : 1;
    this.#back = data.byFerry === true ? pose.back : false;
    this.#completed.clear();
    this.#nearbyId = null;
    this.#ferryNear = false;
  }

  create(): void {
    this.#reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const theme = ISLAND_THEMES[this.#island];
    this.cameras.main.setBackgroundColor(theme.sea);
    drawSeaGlow(this.add.graphics().setDepth(-11), theme);
    laySeaRipples(this, RIPPLES.area, RIPPLES.depth);
    this.#sea = new IslandSea(this, this.#island, this.#reduced);
    drawShallows(this.add.graphics().setDepth(-9), theme);
    dropIslandPictures(this, this.#island);
    const ground = this.add.graphics().setDepth(0);
    drawIslandGround(ground, this.#island);
    const heart = this.add.graphics().setDepth(9);
    drawIslandCourt(heart, this.#island);
    drawIslandLandmark(heart, this.#island);
    this.#beyond = this.add.layer().setDepth(9.2);
    const building = this.add.graphics().setDepth(BUILDING_DEPTH);
    drawIslandBuilding(building, this.#island);
    this.#building = [building];
    this.#markers = this.add.graphics().setDepth(14);
    this.#find = this.add.graphics().setDepth(15);
    this.#entities = this.add.layer().setDepth(20);
    this.#arrows = this.add.graphics().setDepth(40);
    this.#through = new Map(this.#objective.points.filter((point) => point.through === true).map((point) => [point.id, this.add.graphics().setAlpha(RING_THROUGH).setDepth(isoDepth(point.x, point.y) - 0.1)]));
    this.#entities.add([...this.#through.values()]);
    const drawn: { readonly g: Phaser.GameObjects.Graphics; readonly image: (pictures: IslandPictures) => Phaser.GameObjects.Image | null; readonly layer: Phaser.GameObjects.Layer | null }[] = [];
    for (const [i, prop] of islandProps(this.#island).entries()) {
      if (seaBehind(prop)) {
        const g = this.add.graphics().setDepth(SEA_BACK_DEPTH);
        drawIslandProp(g, prop);
        drawn.push({ g, image: (pictures) => propImage(this, pictures, prop.kind, i, 0), layer: null });
        continue;
      }
      for (const [k, piece] of propPieces(prop).entries()) {
        const g = this.add.graphics().setDepth(isoDepth(piece.x, piece.y));
        piece.draw(g);
        const layer = !inSea(prop) && beyondBuilding(this.#island, piece) ? this.#beyond : this.#entities;
        layer.add(g);
        drawn.push({ g, image: (pictures) => propImage(this, pictures, prop.kind, i, k), layer });
      }
    }
    withIslandPictures(this, this.#island, () => ground.active, (pictures) => {
      this.add.existing(groundImage(this, pictures).setDepth(ground.depth));
      ground.destroy();
      heart.destroy();
      for (const { g, image, layer } of drawn) {
        const picture = image(pictures)?.setDepth(g.depth);
        if (picture !== undefined) (layer ?? this.children).add(picture);
        g.destroy();
      }
      const front = pieceImage(this, pictures, BUILDING_PIECE)?.setDepth(BUILDING_DEPTH).setAlpha(building.alpha);
      building.clear().setDepth(BUILDING_DEPTH + 0.1);
      drawIslandCables(building, this.#island);
      if (front !== undefined) this.#building = [this.add.existing(front), building];
    });
    drawDock(this, this.#entities, { at: ISLAND_JETTY.at, ship: ISLAND_JETTY.ship, sign: ISLAND_JETTY.sign, pier: ISLAND_PIER }, isoDepth, this.#reduced);
    const sky = this.add.layer().setDepth(200);
    makeFxTextures(this);
    this.#physics = new PhysicsFx(this, this.#entities, sky);
    this.#effects = new Effects(this, this.#physics, this.#entities, this.#reduced);
    this.#drawMarkers();

    this.#soft = new Phaser.GameObjects.Image(this, 6 * ART_SCALE, 2 * ART_SCALE, 'fx-shadow')
      .setScale(0.2, 0.2)
      .setTint(0x3b2752)
      .setAlpha(0.45);
    const shadow = new Phaser.GameObjects.Graphics(this);
    drawShadow(shadow, true);
    this.#body = new Phaser.GameObjects.Graphics(this);
    this.#dress();
    this.#avatar = new Phaser.GameObjects.Container(this, 0, 0, [this.#soft, shadow, this.#body]);
    this.#entities.add(this.#avatar);
    this.#placeAvatar(0, false);
    this.#emitProgress();
    this.#updateFind();
    this.#updateFerry(true);

    this.cameras.main.centerOn(this.#avatar.x, this.#avatar.y);
    this.cameras.main.startFollow(this.#avatar, false, 0.12, 0.12);
    this.#fit();
    const resize = (): void => {
      this.#fit();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, resize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, resize);
      (this.cameras.main as Phaser.Cameras.Scene2D.Camera | undefined)?.stopFollow();
      this.#input = null;
    });
  }

  attach(input: IslandDirectionSource): void {
    this.#input = input;
    this.#emitProgress();
  }

  /** Performs a hop in place or while moving. */
  jump(): void {
    startJump(this.#hopper);
  }

  interact(): void {
    const found = islandFinds.search(this.#island, this.#position, this.#rank);
    if (found !== null) {
      this.#effects.taskDone(found.at, 0xffd27a, false);
      this.onFind(found);
      this.#updateFind();
      return;
    }
    if (this.#completed.size >= this.#objective.target) return;
    const point = this.#nearbyPoint();
    if (point === null) {
      this.#emitProgress();
      return;
    }
    this.#completed.add(point.id);
    const complete = this.#completed.size >= this.#objective.target;
    this.#nearbyId = null;
    this.#playObjectiveFx(point, complete);
    this.#drawMarkers(this.time.now);
    this.#emitProgress();
    this.onActivated(complete);
  }

  override update(time: number, delta: number): void {
    this.#physics.update(delta);
    this.#sea?.update(time);
    const dt = Math.min(delta, 50) / 1000;
    const direction = this.#input?.direction() ?? { x: 0, y: 0 };
    let moving = false;
    if (direction.x !== 0 || direction.y !== 0) {
      const beforeX = this.#position.x;
      const beforeY = this.#position.y;
      const step = dt * 4.6;
      const next = stepOnIsland(this.#position, { x: direction.x * step, y: direction.y * step }, this.#island);
      this.#position = { x: next.x, y: next.y };
      const walked = Math.hypot(this.#position.x - beforeX, this.#position.y - beforeY);
      moving = walked > 1e-4;
      if (moving && this.#hopper.hop === 0) {
        this.#stride += walked;
        if (this.#stride >= 0.62) {
          this.#stride = 0;
          this.#effects.footstep(this.#position, false, true, this.#island === 'reef' ? 'sand' : 'stone');
        }
      }
      const pose = poseOf(Math.atan2(direction.y, direction.x));
      if (pose.facing !== this.#facing || pose.back !== this.#back) {
        this.#facing = pose.facing;
        this.#back = pose.back;
        this.#dress();
      }
      this.#updateFind();
      this.#updateFerry(false);
      const nearby = this.#nearbyPoint()?.id ?? null;
      if (nearby !== this.#nearbyId) {
        this.#nearbyId = nearby;
        this.#emitProgress();
      }
    }
    if (stepHop(this.#hopper, dt) && !this.#reduced) {
      this.#effects.ring(this.#position, ISLAND_THEMES[this.#island].accent, 0.45, 320);
      audio.play(this.#island === 'reef' ? 'stepSand' : 'step');
    }
    this.#placeAvatar(time, moving);
    if (!this.#reduced) {
      this.#drawMarkers(time);
      if (this.#find.visible) this.#find.setScale(1 + 0.14 * Math.sin(time / 220));
      if (time >= this.#moteAt && quality.current === 'high') {
        this.#moteAt = time + 190;
        this.#spawnAmbient();
      }
    }
  }

  #dress(): void {
    const { seat, wear } = this.#look;
    drawGuardian(this.#body, robeColors(seat, wear), this.#facing, wear, this.#back);
  }

  #nearbyPoint(): InteractionPoint | null {
    return nearbyObjectivePoint(this.#objective, this.#completed, this.#position);
  }

  #playObjectiveFx(point: InteractionPoint, complete: boolean): void {
    const theme = ISLAND_THEMES[this.#island];
    switch (this.#island) {
      case 'mint':
        this.#effects.taskDone(point, theme.accent);
        break;
      case 'signing':
        this.#effects.stamp(point, true);
        break;
      case 'council':
        if (point.id === 'ballot') this.#effects.council(point);
        else this.#effects.taskDone(point, theme.accent);
        break;
      case 'watchtower':
        this.#effects.beam(point, { x: CENTER.x, y: 15.6 });
        break;
      case 'reef':
        this.#effects.splash(point, 0x73d9d4, 14);
        this.#effects.lightning(point, { x: CENTER.x, y: 16.8 }, theme.accent);
        break;
    }
    if (complete) {
      this.#effects.ring(CENTER, theme.accent, 6, 900);
      this.#effects.fireworks(CENTER, [theme.accent, 0x5fd3b0, 0xfff1c9]);
    }
  }

  #spawnAmbient(): void {
    const fx = AMBIENT_FX[this.#island];
    const angle = rand(0, Math.PI * 2);
    const radius = Math.sqrt(Math.random());
    const cx = CENTER.x + Math.cos(angle) * radius * fx.spread[0];
    const cy = (this.#island === 'reef' ? 18.2 : CENTER.y) + Math.sin(angle) * radius * fx.spread[1];
    this.#physics.spawn({
      x: cx,
      y: cy,
      z: fx.z * ART_SCALE,
      vx: rand(-0.08, 0.08),
      vy: rand(-0.05, 0.05),
      vz: rand(fx.vz[0], fx.vz[1]) * ART_SCALE,
      life: rand(fx.life[0], fx.life[1]),
      texture: fx.texture,
      color: fx.color,
      size: fx.size * ART_SCALE,
      blend: 'add',
      gravity: fx.gravity,
      drag: 0.35,
      wind: fx.wind,
      fadeIn: 0.35,
      spin: fx.texture === 'fx-spark' ? rand(-2, 2) : 0,
    });
  }

  #updateFind(): void {
    const found = islandFinds.nearby(this.#island, this.#position, this.#rank, 1.85);
    findSparkle(this.#find, found);
    if (found === null) this.#find.setScale(1);
    this.onFindNearby(found !== null && Math.hypot(found.at.x - this.#position.x, found.at.y - this.#position.y) <= FIND_REACH);
  }

  #emitProgress(): void {
    this.onProgress(islandObjectiveProgress(this.#objective, this.#completed, this.#position));
  }

  // Every marker is a ring on the ground and an arrow above it, both inked so they read on grass, sand and stone alike.
  // Where a table hides part of a ring, the ring is drawn again, faintly, over the table.
  #drawMarkers(time = 0): void {
    const g = this.#markers.clear();
    const arrows = this.#arrows.clear();
    const complete = this.#completed.size >= this.#objective.target;
    const accent = ISLAND_THEMES[this.#island].accent;
    const breath = this.#reduced ? 0 : Math.sin(time / 300);
    const bob = this.#reduced ? 0 : Math.sin(time / 240) * 4 * ART_SCALE;
    for (const point of this.#objective.points) {
      const at = p(point.x, point.y);
      const through = this.#through.get(point.id)?.clear();
      const done = this.#completed.has(point.id);
      if (complete && !done) continue;
      const color = done ? DONE : accent;
      const half = (point.ring ?? MARKER_RING) + (done ? 0 : breath * 3);
      g.fillStyle(color, done ? 0.12 : 0.16 + breath * 0.05);
      g.fillEllipse(at.x, at.y, half * 2, half, 64);
      for (const [width, shade] of [[6.5, INK], [3.8, color], [1.2, mix(color, 0xffffff, 0.7)]] as const) {
        g.lineStyle(width * ART_SCALE, shade, 1);
        g.strokeEllipse(at.x, at.y, half * 2, half, 64);
      }
      through?.lineStyle(3.8 * ART_SCALE, color, 1).strokeEllipse(at.x, at.y, half * 2, half, 64);
      const tip = { x: at.x, y: at.y - (point.lift ?? MARKER_LIFT) * ART_SCALE + (done ? 0 : bob) };
      if (done) {
        arrows.fillStyle(INK, 1).fillCircle(tip.x, tip.y, 15 * ART_SCALE);
        arrows.fillStyle(DONE, 1).fillCircle(tip.x, tip.y, 12.5 * ART_SCALE);
        arrows.lineStyle(3.4 * ART_SCALE, 0xffffff, 1);
        arrows.beginPath();
        arrows.moveTo(tip.x - 6 * ART_SCALE, tip.y);
        arrows.lineTo(tip.x - 1.5 * ART_SCALE, tip.y + 4.5 * ART_SCALE);
        arrows.lineTo(tip.x + 6.5 * ART_SCALE, tip.y - 5 * ART_SCALE);
        arrows.strokePath();
        continue;
      }
      for (const [grow, shade] of [[3.2, INK], [0, color]] as const) {
        const k = ART_SCALE;
        arrows.fillStyle(shade, 1);
        arrows.fillTriangle(tip.x, tip.y + grow * 1.5 * k, tip.x - (15 + grow * 1.7) * k, tip.y - (17 + grow) * k, tip.x + (15 + grow * 1.7) * k, tip.y - (17 + grow) * k);
        arrows.fillRect(tip.x - (6 + grow) * k, tip.y - (32 + grow) * k, (12 + grow * 2) * k, (16 + grow) * k);
      }
      arrows.fillStyle(0xffffff, 0.45).fillRect(tip.x - 4 * ART_SCALE, tip.y - 30 * ART_SCALE, 3 * ART_SCALE, 14 * ART_SCALE);
    }
  }

  #placeAvatar(time: number, moving: boolean): void {
    const behind = behindBuilding(this.#island, this.#position);
    const alpha = behind ? 0.5 : 1;
    const now = this.#building[0]?.alpha ?? 1;
    const eased = this.#reduced ? alpha : now + (alpha - now) * 0.18;
    for (const part of this.#building) part.setAlpha(Math.abs(alpha - eased) < 0.01 ? alpha : eased);
    const layer = beyondBuilding(this.#island, this.#position) ? this.#beyond : this.#entities;
    if (this.#avatar.displayList !== layer) layer.add(this.#avatar);
    const at = p(this.#position.x, this.#position.y);
    const bob = moving && !this.#reduced ? Math.sin(time / 90) * 1.6 * ART_SCALE : 0;
    const shadow = shadowScale(this.#hopper.hop);
    this.#soft.setScale(0.2 * shadow).setAlpha(0.45 * shadow);
    this.#body.y = bob - this.#hopper.hop * 0.5;
    this.#avatar.setPosition(at.x, at.y).setDepth(isoDepth(this.#position.x, this.#position.y));
  }

  #fit(): void {
    const { w, h } = viewSize(this);
    this.cameras.main.setZoom(sceneDpr(this) * fairZoom(w, h) * BASE_ZOOM);
  }

  // Tells the HUD when the guardian steps into or out of the ferry's reach; `always` reports even without a change.
  #updateFerry(always: boolean): void {
    const near = atIslandFerry(this.#position, FERRY_TUNING.reach);
    if (near === this.#ferryNear && !always) return;
    this.#ferryNear = near;
    this.onFerryNearby(near);
  }
}
