// The ferry crossing between any two ports: the ferry pulls out of one harbour with this guardian on deck, sails
// through a bank of sea mist and comes in to the next. Only for show: the places are switched underneath.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { FERRY_TUNING } from '@byzantine-council/shared/city';
import { audio } from '../audio/engine.js';
import { P } from '../beach/beachArt.js';
import { holdBeachPictures, releaseBeachPictures } from '../beach/beachPictures.js';
import { holdPictures, releasePictures } from '../city/cityPictures.js';
import type { ShipHeading } from '../city/shipArt.js';
import { makeShip } from '../city/shipPictures.js';
import { drawGuardian, NO_WEAR, type Wear } from '../game/guardianArt.js';
import { sceneDpr, viewSize } from '../game/hidpi.js';
import { ART_SCALE, TILE_W } from '../game/iso.js';
import { robeColors } from '../game/wear.js';
import { t } from '../i18n/index.js';
import { buildCityShore } from './cityShore.js';
import { buildBeachCoast } from './coastArt.js';
import { ISLAND_PIER, buildIslandCoast } from '../explore/islandArt.js';
import { ISLAND_JETTY } from '../explore/islandObjectives.js';
import { OpenSea } from './openSea.js';
import { PORT_NAMES, type FerryPort } from './routes.js';
import { CITY_PIER } from './ferryDock.js';
import { ShipMotion, type Shore } from './shipMotion.js';
import { HEADINGS, cruisePace, legFor, lookFrom, shipAt, sightOf, voyageAt, type Leg, type LegKind } from './voyage.js';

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

// The guardian on deck, relative to the ship, about as big beside its doors as a passenger is.
const GUARDIAN_SCALE = 0.3;
// Where a passenger stands on the open deck, by whether the bow or the stern faces the camera.
const FOREDECK = { along: 0.95, z: 12 };
const STERN_DECK = { along: -1.23, z: 10.5 };
// The share of the view the ship fills, and the least it may shrink to on a phone, in CSS pixels.
const SHIP_WIDTH = 0.27;
const SHIP_MIN = 200;
const SHIP_HEIGHT = 0.46;
const STILL_AT = 0.9;
const STILL_TIME = 2.2;
// The other boat out there on each leg: its heading, where it starts in tiles from the berth, and its speed.
const PASSING = {
  out: { heading: 's', x: -5.2, y: 3.4, speed: 0.4, seed: 3 },
  in: { heading: 'w', x: 11.6, y: -0.4, speed: 0.45, seed: 9 },
  along: { heading: 'e', x: -6.6, y: 5.9, speed: 0.4, seed: 9 },
} as const;
const PASSING_SCALE = 1.25;

// Beach Town's pier is part of its map: two tiles wide, ending three tiles past the berth. Port Concord's beach runs west
// of its pier, where the ferry comes in along it.
const BEACH_PIER: Shore = { left: -2.62, top: -8, right: -0.62, bottom: 3 };
const CITY_SANDS: Shore = { left: -20, top: -8, right: -2.6, bottom: 0.1 };

// What the ferry's foam must keep off at a port, in tiles from the berth.
function shoresAt(port: FerryPort): readonly Shore[] {
  if (port === 'beach') return [BEACH_PIER];
  const [pier, ship] = port === 'city' ? [CITY_PIER, FERRY_TUNING.stops.city.ship] : [ISLAND_PIER, ISLAND_JETTY.ship];
  const boards = { left: pier.left - ship.x, top: pier.top - ship.y, right: pier.left + pier.width - ship.x, bottom: pier.top + pier.height - ship.y };
  return port === 'city' ? [boards, CITY_SANDS] : [boards];
}

export class FerryScene extends Phaser.Scene {
  #trip: FerryTrip = { from: 'city', to: 'beach', look: null };
  #reduced = false;
  #elapsed = 0;
  #k = 0;
  #landing = false;
  #leg!: Leg;
  #sea!: OpenSea;
  #motion!: ShipMotion;
  #ship: Phaser.GameObjects.Container | null = null;
  #boat: Phaser.GameObjects.Container | null = null;
  #behind: Phaser.GameObjects.Container | null = null;
  #ahead: Phaser.GameObjects.Container | null = null;
  // The largest view the two ports have been built for, in world pixels.
  #built = { width: 0, height: 0 };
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
    if (this.#trip.from === 'city' || this.#trip.to === 'city') holdPictures();
    if (this.#trip.from === 'beach' || this.#trip.to === 'beach') holdBeachPictures('ferry');
    this.#sea = new OpenSea(this);
    this.#behind = null;
    this.#ahead = null;
    this.#built = { width: 0, height: 0 };
    this.#motion = new ShipMotion(this, FERRY_TUNING.sail.shipScale);
    this.#ship = null;
    this.#boat = null;
    this.#leg = legFor(this.#trip.from, 'out');
    this.#layout();
    this.#startLeg(this.#reduced ? 'in' : 'out');
    this.#mountCard();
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
      releasePictures(this);
      releaseBeachPictures(this, 'ferry');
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

  // Ends the crossing once the first second has gone; the ferry sails on under the fade instead of jumping ahead.
  #skip(): void {
    if (this.#landing || this.#elapsed < FERRY_TUNING.skipAfterMs) return;
    this.#k = 1;
    this.#arrive();
  }

  // Builds both ports, as much of them as this view will see, and again if the view grows.
  #buildCoasts(width: number, height: number): void {
    if (width <= this.#built.width && height <= this.#built.height) return;
    this.#built = { width: Math.max(width, this.#built.width), height: Math.max(height, this.#built.height) };
    this.#behind?.destroy();
    this.#ahead?.destroy();
    this.#behind = this.#coast(this.#trip.from, 'out').setDepth(1).setVisible(this.#leg.kind === 'out');
    this.#ahead = this.#coast(this.#trip.to, 'in').setDepth(1).setVisible(this.#leg.kind === 'in');
  }

  // A port as the ferry sees it from the water.
  #coast(port: FerryPort, kind: LegKind): Phaser.GameObjects.Container {
    if (port === 'city') return buildCityShore(this, sightOf(legFor(port, kind), this.#built.width, this.#built.height));
    return port === 'beach' ? buildBeachCoast(this) : buildIslandCoast(this, port);
  }

  // Sets the sea for one leg: the port it belongs to, the ferry on its heading, and the boat it passes.
  #startLeg(kind: LegKind): void {
    this.#leg = legFor(kind === 'out' ? this.#trip.from : this.#trip.to, kind);
    this.#behind?.setVisible(kind === 'out');
    this.#ahead?.setVisible(kind === 'in');
    this.#motion.reset(shoresAt(kind === 'out' ? this.#trip.from : this.#trip.to), kind === 'in' ? cruisePace() : 0);
    this.#ship?.destroy();
    this.#ship = this.#buildShip(this.#leg.heading).setDepth(3);
    const passing = this.#passing();
    this.#boat?.destroy();
    this.#boat = this.add.existing(makeShip(this, 'sailboat', passing.seed, passing.heading).g.setScale(PASSING_SCALE));
  }

  #passing(): (typeof PASSING)[keyof typeof PASSING] {
    return this.#leg.heading === 'e' ? PASSING.along : PASSING[this.#leg.kind];
  }

  #buildShip(heading: ShipHeading): Phaser.GameObjects.Container {
    const hull = makeShip(this, 'ferry', FERRY_TUNING.paint, heading, 'near').g;
    const look = this.#trip.look;
    const body = this.add.graphics().setScale(GUARDIAN_SCALE);
    drawGuardian(body, robeColors(look?.seat ?? 0, look?.wear ?? NO_WEAR), -1, look?.wear ?? NO_WEAR);
    const place = heading === 'n' ? STERN_DECK : FOREDECK;
    const d = HEADINGS[heading];
    const deck = P(d.x * place.along, d.y * place.along, place.z);
    const shadow = this.add.ellipse(deck.x + 1.5 * ART_SCALE, deck.y + 1, 11 * ART_SCALE, 4 * ART_SCALE, 0x2a1a33, 0.3);
    body.setPosition(deck.x, deck.y);
    return this.add.container(0, 0, [hull, shadow, body]).setScale(FERRY_TUNING.sail.shipScale);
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

  // Sizes the view by the ship: a steady share of the width, never too small to see on a phone.
  #layout(): void {
    const { w, h } = viewSize(this);
    const { length, beam } = FERRY_TUNING.hull;
    const wide = (length + beam) * (TILE_W / 2) * FERRY_TUNING.sail.shipScale;
    const want = Math.max(SHIP_MIN, w * SHIP_WIDTH);
    this.#zoom = sceneDpr(this) * Math.min(want / wide, (h * SHIP_HEIGHT) / (wide * 0.75));
    this.cameras.main.setZoom(this.#zoom);
    this.#buildCoasts(this.cameras.main.width / this.#zoom, this.cameras.main.height / this.#zoom);
  }

  // One frame of the crossing, `dt` seconds after the last.
  #draw(dt: number): void {
    const still = this.#reduced;
    const time = still ? STILL_TIME : this.#elapsed / 1000;
    const now = voyageAt(still ? STILL_AT : this.#elapsed / FERRY_TUNING.tripMs);
    if (now.kind !== this.#leg.kind) this.#startLeg(now.kind);
    if (this.#progress !== null) this.#progress.style.transform = `scaleX(${String(this.#k)})`;
    const at = shipAt(this.#leg, now.along);
    const look = lookFrom(this.#leg, now.along);
    const here = P(at.x, at.y);
    const eye = P(at.x + look.x, at.y + look.y);
    const cam = this.cameras.main;
    cam.centerOn(eye.x, eye.y);
    const width = cam.width / this.#zoom;
    const height = cam.height / this.#zoom;
    this.#sea.draw({ x: eye.x - width / 2, y: eye.y - height / 2, width, height }, time, still ? 0 : now.mist);
    const lift = still ? 0 : this.#sea.swell(here.x, here.y, time);
    const roll = still ? 0 : this.#sea.swell(here.x - 90, here.y - 40, time);
    this.#ship?.setPosition(here.x, here.y - lift * (1.2 + 1.8 * now.speed) * ART_SCALE).setRotation(roll * (0.005 + 0.009 * now.speed));
    this.#motion.draw({ at, heading: this.#leg.heading, speed: now.speed, quay: this.#leg.heading === 'e' ? -1 : 0 }, time, still ? 0 : dt);
    this.#sailBy(at, time);
  }

  // The passing sailboat, behind or in front of the ferry as it lies, heeling gently on the same swell.
  #sailBy(ferry: Vec2, time: number): void {
    const boat = this.#passing();
    const d = HEADINGS[boat.heading];
    const gone = boat.speed * (this.#leg.kind === 'out' || this.#reduced ? time : time - FERRY_TUNING.tripMs / 2000);
    const at = { x: boat.x + d.x * gone, y: boat.y + d.y * gone };
    const spot = P(at.x, at.y);
    const lift = this.#sea.swell(spot.x, spot.y, time);
    this.#boat
      ?.setPosition(spot.x, spot.y - lift * 2 * ART_SCALE)
      .setRotation(lift * 0.035)
      .setDepth(at.x + at.y < ferry.x + ferry.y ? 2.5 : 3.5);
  }
}
