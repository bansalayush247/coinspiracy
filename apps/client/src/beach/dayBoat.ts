// The sailing boat of Beach Town, going round and round the lagoon between the town and Tideglass Point.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { SHIP_HULLS, type ShipHeading } from '../city/shipArt.js';
import { makeShip, type ShipPicture } from '../city/shipPictures.js';
import { layWake } from '../city/shipWake.js';
import { WAKE, extendPath } from '../city/wakePath.js';
import { ART_SCALE, isoDepth, worldToScreen } from '../game/iso.js';
import { FoamPieces } from '../game/seaFoam.js';

/** Where the boat sails, as a box of open water in tiles, how many tiles it makes a second, and the seed of its design. */
export const DAY_BOAT = { left: 18.5, right: 31.6, top: 19.6, bottom: 27.6, speed: 0.55, seed: 7 } as const;

const HULL = SHIP_HULLS.sailboat;
const BOB = { every: 1.3, by: 2.2 * ART_SCALE, heel: 0.03 };
// The wake lies on the painted sea, under everything that stands.
const WAKE_DEPTH = 0.45;

/** Where the boat is after so many seconds, and which way it is going: east along the shore first, then round. */
export function dayBoatAt(seconds: number): Vec2 & { readonly heading: ShipHeading } {
  const { left, right, top, bottom, speed } = DAY_BOAT;
  const [w, h] = [right - left, bottom - top];
  const gone = (seconds * speed) % (2 * (w + h));
  if (gone < w) return { x: left + gone, y: top, heading: 'e' };
  if (gone < w + h) return { x: right, y: top + gone - w, heading: 's' };
  if (gone < 2 * w + h) return { x: right - (gone - w - h), y: bottom, heading: 'w' };
  return { x: left, y: bottom - (gone - 2 * w - h), heading: 'n' };
}

/** The boat and its wake. Call `update` every frame; with reduced motion it sails without rocking. */
export class DayBoat {
  readonly #ship: ShipPicture;
  readonly #wake: FoamPieces;
  readonly #path: Vec2[] = [];
  #wakeAt = -Infinity;

  constructor(
    scene: Phaser.Scene,
    layer: Phaser.GameObjects.Layer,
    private readonly still: boolean,
  ) {
    this.#ship = makeShip(scene, 'sailboat', DAY_BOAT.seed, 'e');
    layer.add(this.#ship.g);
    this.#wake = new FoamPieces(scene, true);
    scene.add.existing(this.#wake.root.setDepth(WAKE_DEPTH));
  }

  /** One frame, `timeMs` into the scene's clock. */
  update(timeMs: number): void {
    const t = timeMs / 1000;
    const { x, y, heading } = dayBoatAt(t);
    const at = worldToScreen(x, y);
    const swell = this.still ? 0 : Math.sin(t * BOB.every);
    this.#ship.steer(heading);
    this.#ship.g.setPosition(at.x, at.y + swell * BOB.by).setRotation(this.still ? 0 : Math.sin(t * 1.1) * BOB.heel).setDepth(isoDepth(x, y));
    extendPath(this.#path, { x, y }, HULL.length);
    if (timeMs - this.#wakeAt < WAKE.frameMs) return;
    this.#wakeAt = timeMs;
    this.#wake.clear();
    layWake(this.#wake, [{ x, y }, ...this.#path], HULL.beam, HULL.length);
  }
}
