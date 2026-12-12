// Walkable visual previews for islands that are not yet full multiplayer spaces.
// They are local-only: exploring never changes progression or sends game messages.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { drawDock } from '../ferry/ferryDock.js';
import { Effects } from '../game/effects.js';
import { poseOf } from '../game/facing.js';
import { drawGuardian, drawShadow } from '../game/guardianArt.js';
import { fairZoom, sceneDpr, viewSize } from '../game/hidpi.js';
import { ART_SCALE, isoDepth } from '../game/iso.js';
import { shadowScale, startJump, stepHop } from '../game/jump.js';
import { seatColors } from '../game/palette.js';
import { PhysicsFx, makeFxTextures } from '../game/physics.js';
import { quality } from '../game/quality.js';
import {
  ISLAND_PIER,
  ISLAND_THEMES,
  drawIslandDetails,
  drawIslandGround,
  drawIslandBack,
  drawIslandBuilding,
  drawIslandLandmark,
  drawIslandProp,
  drawSeaGlow,
  drawShallows,
  inSea,
  islandProps,
  p,
  propAtBack,
} from './islandArt.js';
import {
  ISLAND_JETTY,
  ISLAND_OBJECTIVES,
  PREVIEW_ISLAND,
  atIslandFerry,
  islandObjectiveProgress,
  nearbyObjectivePoint,
  behindBuilding,
  walkableOnIsland,
  type InteractionPoint,
  type IslandObjective,
  type IslandProgress,
  type PreviewIslandId,
} from './islandObjectives.js';
import { IslandSea } from './islandSea.js';
import { findSparkle, islandFinds } from './findJournal.js';
import { FIND_REACH, type IslandFind } from './islandFinds.js';

export const ISLAND_SCENE_KEY = 'island-preview';
export type { PreviewIslandId } from './islandObjectives.js';

export interface IslandDirectionSource {
  direction(): Vec2;
}

const { center: CENTER, spawn: SPAWN } = PREVIEW_ISLAND;
const BASE_ZOOM = 0.72;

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
  #building!: Phaser.GameObjects.Graphics;
  #physics!: PhysicsFx;
  #effects!: Effects;
  #position: { x: number; y: number } = { x: SPAWN.x, y: SPAWN.y };
  #hopper = { hop: 0, hopV: 0 };
  #stride = 0;
  #moteAt = 0;
  #reduced = false;
  #facing: 1 | -1 = 1;
  #back = false;
  #objective: IslandObjective = ISLAND_OBJECTIVES.mint;
  #markers!: Phaser.GameObjects.Graphics;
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

  init(data: { island?: PreviewIslandId; rank?: number; byFerry?: boolean }): void {
    this.#island = data.island ?? 'mint';
    this.#rank = data.rank ?? 1;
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
    this.#sea = new IslandSea(this, this.#island, this.#reduced);
    drawShallows(this.add.graphics().setDepth(-9), theme);
    const seaBack = this.add.graphics().setDepth(-5);
    drawIslandGround(this.add.graphics().setDepth(0), this.#island);
    const landBack = this.add.graphics().setDepth(9);
    const props = this.add.graphics().setDepth(10);
    drawIslandBack(landBack, this.#island);
    this.#building = this.add.graphics().setDepth(9.5);
    drawIslandBuilding(this.#building, this.#island);
    drawIslandLandmark(props, this.#island);
    drawIslandDetails(props, this.#island);
    this.#markers = this.add.graphics().setDepth(14);
    this.#find = this.add.graphics().setDepth(15);
    this.#entities = this.add.layer().setDepth(20);
    for (const prop of islandProps(this.#island)) {
      if (propAtBack(prop)) {
        drawIslandProp(inSea(prop) ? seaBack : landBack, prop);
        continue;
      }
      const g = this.add.graphics().setDepth(isoDepth(prop.x, prop.y));
      drawIslandProp(g, prop);
      this.#entities.add(g);
    }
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
    drawGuardian(this.#body, seatColors(1), this.#facing, { hat: '', shades: '', outfit: '' }, this.#back);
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
      const next = { x: beforeX + direction.x * step, y: beforeY + direction.y * step };
      if (walkableOnIsland(next, this.#island)) this.#position = next;
      else if (walkableOnIsland({ x: next.x, y: beforeY }, this.#island)) this.#position.x = next.x;
      else if (walkableOnIsland({ x: beforeX, y: next.y }, this.#island)) this.#position.y = next.y;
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
        drawGuardian(this.#body, seatColors(1), pose.facing, { hat: '', shades: '', outfit: '' }, pose.back);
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

  #drawMarkers(time = 0): void {
    this.#markers.clear();
    const complete = this.#completed.size >= this.#objective.target;
    const accent = ISLAND_THEMES[this.#island].accent;
    const breath = this.#reduced ? 0 : Math.sin(time / 300);
    const bob = this.#reduced ? 0 : Math.sin(time / 240) * 4 * ART_SCALE;
    for (const point of this.#objective.points) {
      const at = p(point.x, point.y, 4);
      const done = this.#completed.has(point.id);
      const active = !done && !complete;
      const color = done ? 0x5fd3b0 : complete ? 0x8f8298 : accent;
      this.#markers.fillStyle(color, done ? 0.22 : active ? 0.14 + breath * 0.04 : 0.12);
      this.#markers.fillEllipse(at.x, at.y, 76, 27);
      this.#markers.lineStyle(2.5 * ART_SCALE, color, done ? 0.8 : active ? 0.78 + breath * 0.2 : 0.6);
      this.#markers.strokeEllipse(at.x, at.y, done ? 54 : active ? 68 + breath * 4 : 60, done ? 18 : active ? 24 + breath * 1.5 : 20);
      if (active) {
        this.#markers.fillStyle(color, 0.92);
        this.#markers.fillTriangle(at.x, at.y - 42 + bob, at.x - 8, at.y - 27 + bob, at.x + 8, at.y - 27 + bob);
      }
    }
  }

  #placeAvatar(time: number, moving: boolean): void {
    const behind = behindBuilding(this.#island, this.#position);
    const alpha = behind ? 0.5 : 1;
    const eased = this.#reduced ? alpha : this.#building.alpha + (alpha - this.#building.alpha) * 0.18;
    this.#building.setDepth(behind ? 21 : 9.5).setAlpha(Math.abs(alpha - eased) < 0.01 ? alpha : eased);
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
