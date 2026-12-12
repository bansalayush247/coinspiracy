// The ferry crossing between any two ports: open sea, the ferry with this guardian on its foredeck, the harbour
// falling away behind and the next island coming up ahead. Only for show: the places are switched underneath.
import Phaser from 'phaser';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { drawShip } from '../city/shipArt.js';
import { drawGuardian, NO_WEAR, type Wear } from '../game/guardianArt.js';
import { sceneDpr, viewSize } from '../game/hidpi.js';
import { ART_SCALE, TILE_H, TILE_W } from '../game/iso.js';
import { robeColors } from '../game/wear.js';
import { t } from '../i18n/index.js';
import { buildCoast } from './coastArt.js';
import { buildIslandCoast } from '../explore/islandArt.js';
import { PORT_NAMES, isTown, type FerryPort } from './routes.js';

/** The Phaser scene key of the crossing. */
export const FERRY_SCENE_KEY = 'ferry';

/** How this guardian looks on deck: their seat colours and what they wear. */
export interface FerryLook {
  readonly seat: number;
  readonly wear: Wear;
}

/** One crossing: where from, where to, and who stands on deck. */
export interface FerryTrip {
  readonly from: FerryPort;
  readonly to: FerryPort;
  readonly look: FerryLook | null;
}

const SHIP_SCALE = 4;
const GUARDIAN_SCALE = 0.95;
const SHIP_SEED = 11;
const DEEP = 0x1a537b;
const MID_SEA = 0x25719a;
const TROUGH = 0x133e5f;
const CREST = 0x76c5da;
const FOAM = 0xf4fbfb;
const ALONG = { x: (-TILE_W / 2) * SHIP_SCALE, y: (TILE_H / 2) * SHIP_SCALE };
const ACROSS = { x: (TILE_W / 2) * SHIP_SCALE, y: (TILE_H / 2) * SHIP_SCALE };
const COAST_SCALE = 0.9;
const WAVES = 115;
const WAVE_SPAN = 9.5;
const SEA_SPEED = 1.6;

interface Crest {
  a: number;
  b: number;
  phase: number;
  size: number;
}

interface Puff {
  a: number;
  b: number;
  age: number;
  life: number;
  size: number;
}

interface Gull {
  x: number;
  y: number;
  vx: number;
  phase: number;
}

const ease = (k: number): number => k * k * (3 - 2 * k);
const phase = (k: number, start: number, end: number): number => ease(Phaser.Math.Clamp((k - start) / (end - start), 0, 1));

export class FerryScene extends Phaser.Scene {
  #trip: FerryTrip = { from: 'city', to: 'beach', look: null };
  #reduced = false;
  #elapsed = 0;
  #k = 0;
  #landing = false;
  #crests: Crest[] = [];
  #puffs: Puff[] = [];
  #gulls: Gull[] = [];
  #sea!: Phaser.GameObjects.Graphics;
  #fx!: Phaser.GameObjects.Graphics;
  #sky!: Phaser.GameObjects.Graphics;
  #ship!: Phaser.GameObjects.Container;
  #behind!: Phaser.GameObjects.Container;
  #ahead!: Phaser.GameObjects.Container;
  #card: HTMLElement | null = null;
  #hint: HTMLElement | null = null;
  #progress: HTMLElement | null = null;
  #arrive: () => void = () => undefined;
  #gullCall = 0;
  #zoom = 1;
  /** Resolves once the ferry is in, by the clock or because the player skipped the rest. */
  arrived: Promise<void> = Promise.resolve();

  constructor() {
    super({ key: FERRY_SCENE_KEY, active: false });
  }

  create(data?: Partial<FerryTrip>): void {
    this.#trip = { from: data?.from ?? 'city', to: data?.to ?? 'beach', look: data?.look ?? null };
    this.#reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#elapsed = 0;
    this.#k = 0;
    this.#landing = false;
    this.arrived = new Promise((resolve) => {
      this.#arrive = resolve;
    });
    this.cameras.main.setAlpha(1);
    this.#sea = this.add.graphics().setDepth(0);
    this.#behind = this.#coast(this.#trip.from).setDepth(1);
    this.#ahead = this.#coast(this.#trip.to).setDepth(1);
    this.#fx = this.add.graphics().setDepth(0.5);
    this.#sky = this.add.graphics().setDepth(4);
    this.#ship = this.#buildShip().setDepth(3);
    this.#crests = Array.from({ length: WAVES }, (_, i) => ({ a: ((i * 37) % 100) / 100 * 2 * WAVE_SPAN - WAVE_SPAN, b: ((i * 61) % 100) / 100 * 2 * WAVE_SPAN - WAVE_SPAN, phase: i * 0.7, size: 0.6 + ((i * 13) % 10) / 14 }));
    this.#puffs = [];
    this.#gulls = this.#reduced ? [] : [{ x: -0.7, y: -0.3, vx: 0.05, phase: 0 }, { x: -0.95, y: -0.36, vx: 0.06, phase: 1.7 }];
    this.#mountCard();
    this.#layout();
    const onResize = (): void => {
      this.#layout();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || !['KeyE', 'Space', 'Enter', 'Escape'].includes(e.code)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.#skip();
    };
    const onTap = (): void => {
      this.#skip();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onTap, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onTap, true);
      this.#card?.remove();
      this.#card = null;
      this.#hint = null;
      this.#progress = null;
    });
    if (import.meta.env.VITE_E2E === '1') Object.assign(window, { __bcFerry: () => (this.scene.isActive() ? { from: this.#trip.from, to: this.#trip.to, progress: this.#k, reduced: this.#reduced } : null) });
    audio.play('gull');
    this.#gullCall = 3_800;
    this.cameras.main.fadeIn(this.#reduced ? 200 : 350, 16, 40, 64);
    this.#draw(0);
  }

  /** Fades the crossing away over the island it has arrived at; resolves when the island shows through. */
  land(): Promise<void> {
    this.#landing = true;
    this.#card?.classList.add('leaving');
    return new Promise((resolve) => {
      const ms = this.#reduced ? Math.min(FERRY_TUNING.landMs, 250) : FERRY_TUNING.landMs;
      if (ms === 0 || !this.scene.isActive()) {
        resolve();
        return;
      }
      this.tweens.add({ targets: this.cameras.main, alpha: 0, duration: ms, ease: 'Sine.easeIn', onComplete: () => { resolve(); } });
    });
  }

  override update(_time: number, delta: number): void {
    const step = Math.min(delta, 100);
    this.#elapsed += step;
    const span = this.#reduced ? FERRY_TUNING.reducedMs : FERRY_TUNING.tripMs;
    this.#k = Math.max(this.#k, Math.min(1, this.#elapsed / span));
    if (this.#k >= 1) this.#arrive();
    if (this.#hint !== null && this.#elapsed >= FERRY_TUNING.skipAfterMs && this.#hint.hidden && !this.#landing) this.#hint.hidden = false;
    if (!this.#reduced && this.#elapsed > this.#gullCall) {
      this.#gullCall = Number.POSITIVE_INFINITY;
      audio.play('gull');
    }
    this.#draw(Math.min(step, 50) / 1000);
  }

  // Jumps to the end of the crossing once the first second has gone.
  #skip(): void {
    if (this.#landing || this.#elapsed < FERRY_TUNING.skipAfterMs) return;
    this.#k = 1;
    this.#arrive();
  }

  // A port as the ferry sees it from the water.
  #coast(port: FerryPort): Phaser.GameObjects.Container {
    if (isTown(port)) return buildCoast(this, port);
    return buildIslandCoast(this, port);
  }

  #buildShip(): Phaser.GameObjects.Container {
    const hull = this.add.graphics().setScale(SHIP_SCALE);
    drawShip(hull, 'ferry', 's', SHIP_SEED);
    const look = this.#trip.look;
    const body = this.add.graphics();
    drawGuardian(body, robeColors(look?.seat ?? 0, look?.wear ?? NO_WEAR), -1, look?.wear ?? NO_WEAR);
    const deck = { x: -0.95 * (TILE_W / 2) * SHIP_SCALE, y: (0.95 * (TILE_H / 2) - 12 * ART_SCALE) * SHIP_SCALE };
    const shadow = this.add.ellipse(deck.x + 4 * ART_SCALE, deck.y + 2, 34 * ART_SCALE, 12 * ART_SCALE, 0x2a1a33, 0.3);
    body.setPosition(deck.x, deck.y).setScale(GUARDIAN_SCALE);
    return this.add.container(0, 0, [hull, shadow, body]);
  }

  #mountCard(): void {
    const ui = document.getElementById('ui');
    if (ui === null) return;
    const card = document.createElement('div');
    card.className = 'ferry-card';
    card.setAttribute('role', 'status');
    const title = document.createElement('b');
    title.textContent = t('ferry.sailingTo', { name: PORT_NAMES[this.#trip.to] });
    const hint = document.createElement('small');
    hint.textContent = t('ferry.skip');
    hint.hidden = true;
    const track = document.createElement('span');
    track.className = 'ferry-track';
    track.setAttribute('aria-hidden', 'true');
    const progress = document.createElement('span');
    track.append(progress);
    card.append(title, track, hint);
    ui.append(card);
    this.#card = card;
    this.#hint = hint;
    this.#progress = progress;
  }

  #layout(): void {
    const { w, h } = viewSize(this);
    const shipW = 2.8 * Math.hypot(ALONG.x, ALONG.y);
    const fit = Math.min((w * 0.62) / shipW, (h * 0.5) / (shipW * 0.62));
    this.#zoom = sceneDpr(this) * Math.max(0.12, fit);
    this.cameras.main.setZoom(this.#zoom);
    this.cameras.main.centerOn(0, 0);
  }

  // One frame of the crossing at its current progress; `dt` seconds have passed since the last.
  #draw(dt: number): void {
    const k = this.#k;
    const time = this.time.now / 1000;
    const still = this.#reduced;
    const away = still ? 1 : phase(k, 0, 0.51);
    const near = still ? 0.67 : phase(k, 0.43, 1);
    const swell = still ? 0 : phase(k, 0.07, 0.34) * (1 - phase(k, 0.65, 0.97));
    this.#place(this.#behind, -1.9 * away, -0.12 - 2 * away, 1.18 - 0.87 * away, 1 - phase(away, 0.38, 1));
    this.#place(this.#ahead, -2.1 * (1 - near), -2.8 * (1 - near), 0.25 + 0.93 * near, phase(near, 0, 0.63));
    this.cameras.main.setZoom(this.#zoom * (1 - 0.12 * swell));
    const pan = still ? 0 : 0.46 * (near - (1 - away));
    this.cameras.main.centerOn(pan * ALONG.x, (pan - 0.18) * ALONG.y);
    const bob = still ? 0 : Math.sin(time * 1.45) * (2 + 4 * swell) * ART_SCALE;
    const shipSize = still ? 0.68 : 0.42 + 0.58 * swell;
    this.#ship.setPosition(0, bob).setScale(shipSize).setRotation(still ? 0 : Math.sin(time * 1.1) * (0.006 + 0.012 * swell));
    const speed = still ? 0 : SEA_SPEED * (0.22 + 0.78 * swell);
    const flow = speed * dt;
    if (this.#progress !== null) this.#progress.style.transform = `scaleX(${String(k)})`;
    const sea = this.#sea;
    sea.clear();
    const view = this.cameras.main.worldView;
    sea.fillGradientStyle(MID_SEA, 0x2f87b0, DEEP, 0x144468, 1);
    sea.fillRect(view.x - 60, view.y - 60, view.width + 120, view.height + 120);
    // Broad diagonal open-ocean swell bands moving with the crossing.
    const bandStep = 140 * ART_SCALE;
    const bandShift = ((time * 26 * ART_SCALE) % (bandStep * 2)) - bandStep;
    for (let by = view.y - 300; by < view.bottom + 300; by += bandStep) {
      const yy = by + bandShift;
      sea.fillStyle(0x3b99be, 0.1);
      sea.fillTriangle(view.x - 80, yy, view.right + 80, yy + 95 * ART_SCALE, view.right + 80, yy + 145 * ART_SCALE);
      sea.fillTriangle(view.x - 80, yy, view.right + 80, yy + 145 * ART_SCALE, view.x - 80, yy + 48 * ART_SCALE);
    }
    for (const c of this.#crests) {
      c.a -= flow;
      if (c.a < -WAVE_SPAN) c.a += 2 * WAVE_SPAN;
      const x = c.a * ALONG.x + c.b * ACROSS.x;
      const y = c.a * ALONG.y + c.b * ACROSS.y;
      const lift = still ? 0.6 : 0.5 + 0.5 * Math.sin(time * 1.8 + c.phase);
      const len = 54 * ART_SCALE * c.size;
      const drop = len * 0.18;
      const sag = 7 * ART_SCALE * (0.5 + 0.5 * lift);
      // Cool wave trough shadow below the swell.
      sea.lineStyle(4.8 * ART_SCALE * c.size, TROUGH, 0.22 + 0.14 * lift);
      sea.beginPath();
      sea.moveTo(x - len * 0.5, y + 6.5 * ART_SCALE);
      sea.lineTo(x - len * 0.15, y + sag * 0.45 + 6.5 * ART_SCALE);
      sea.lineTo(x + len * 0.15, y + drop * 0.4 + sag * 0.45 + 6.5 * ART_SCALE);
      sea.lineTo(x + len * 0.5, y + drop + 6.5 * ART_SCALE);
      sea.strokePath();
      // Sunlit turquoise swell face & delicate broken whitecap.
      sea.lineStyle(2.8 * ART_SCALE * c.size, CREST, 0.2 + 0.2 * lift);
      sea.beginPath();
      sea.moveTo(x - len * 0.5, y);
      sea.lineTo(x - len * 0.15, y - sag * 0.22);
      sea.lineTo(x + len * 0.15, y + drop * 0.35 - sag * 0.22);
      sea.lineTo(x + len * 0.5, y + drop);
      sea.strokePath();
      if (lift > 0.52) {
        sea.lineStyle(1.7 * ART_SCALE, FOAM, (lift - 0.45) * 0.58);
        sea.beginPath();
        sea.moveTo(x - len * 0.26, y - sag * 0.22);
        sea.lineTo(x + len * 0.24, y + drop * 0.35 - sag * 0.26);
        sea.strokePath();
      }
    }
    this.#wake(dt, speed, swell, shipSize);
    this.#birds(dt, time);
  }

  #place(coast: Phaser.GameObjects.Container, distance: number, elevation: number, size: number, alpha: number): void {
    coast.setPosition(distance * ALONG.x, elevation * ALONG.y).setScale(COAST_SCALE * size).setAlpha(alpha);
  }

  // Frothy V-shaped bow wave + churned stern wake spreading and fading behind the ferry.
  #wake(dt: number, speed: number, swell: number, shipSize: number): void {
    const fx = this.#fx;
    fx.clear();
    const wakePow = 0.35 + 0.65 * swell;
    // Twin V-shaped Kelvin bow/stern foam arms embracing the moving ferry hull.
    for (const side of [-1, 1] as const) {
      const bowX = 1.25 * shipSize * ALONG.x;
      const bowY = 1.25 * shipSize * ALONG.y + this.#ship.y + 4 * ART_SCALE;
      const wingX = (-2.1 * ALONG.x + side * 0.85 * ACROSS.x) * shipSize;
      const wingY = (-2.1 * ALONG.y + side * 0.85 * ACROSS.y) * shipSize + this.#ship.y + 4 * ART_SCALE;
      fx.lineStyle(14 * ART_SCALE * shipSize, CREST, 0.22 * wakePow);
      fx.lineBetween(bowX, bowY, wingX, wingY);
      fx.lineStyle(5 * ART_SCALE * shipSize, FOAM, 0.42 * wakePow);
      fx.lineBetween(bowX, bowY, (bowX + wingX) * 0.55, (bowY + wingY) * 0.55);
    }
    if (dt > 0 && Math.random() < Math.min(1, speed * dt * 85) && this.#puffs.length < 90) {
      this.#puffs.push({ a: -1.35 * shipSize, b: (Math.random() - 0.5) * 0.5 * shipSize, age: 0, life: 1.5 + Math.random(), size: (0.45 + Math.random() * 0.55) * shipSize });
    }
    this.#puffs = this.#puffs.filter((p) => p.age < p.life);
    for (const p of this.#puffs) {
      p.age += dt;
      p.a -= speed * dt;
      p.b *= 1 + dt * 1.1;
      const fade = 1 - p.age / p.life;
      const x = p.a * ALONG.x + p.b * ACROSS.x;
      const y = p.a * ALONG.y + p.b * ACROSS.y + this.#ship.y;
      fx.fillStyle(FOAM, (0.28 + 0.32 * swell) * fade);
      fx.fillEllipse(x, y, 26 * ART_SCALE * p.size * (1 + 0.7 * p.age), 11 * ART_SCALE * p.size * (1 + 0.7 * p.age));
    }
  }

  // A gull or two gliding over the ferry, wings beating now and then.
  #birds(dt: number, time: number): void {
    const fx = this.#sky;
    fx.clear();
    const view = this.cameras.main.worldView;
    for (const gull of this.#gulls) {
      gull.x += gull.vx * dt;
      if (gull.x > 0.8) gull.x = -0.9;
      const cx = view.centerX + gull.x * view.width;
      const cy = view.centerY + gull.y * view.height + Math.sin(time * 0.8 + gull.phase) * 12;
      const flap = Math.sin(time * 7 + gull.phase) * 0.5 + 0.2;
      const span = 26 * ART_SCALE * (view.width / 2400);
      fx.lineStyle(3.2 * ART_SCALE * (view.width / 2400), 0xfaf6ee, 1);
      fx.beginPath();
      fx.moveTo(cx - span, cy - span * flap);
      fx.lineTo(cx - span * 0.35, cy - span * 0.15);
      fx.lineTo(cx, cy);
      fx.lineTo(cx + span * 0.35, cy - span * 0.15);
      fx.lineTo(cx + span, cy - span * flap);
      fx.strokePath();
    }
  }
}
