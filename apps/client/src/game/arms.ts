// A guardian's arms while they use them, as objects of the scene: shared by emotes and by everything they do with their
// hands indoors.
import Phaser from 'phaser';
import { HAND_SCALE, drawHand, drawSleeve, elbowOf, handAt, type ArtPoint, type HandSign } from './armArt.js';
import type { GuardianColors } from './palette.js';

export { ARM_REACH, SHOULDER, drawHand, type ArtPoint, type HandSign, type Reach } from './armArt.js';

/** How an arm lies over its guardian: the sleeve out from `under` the robe, the whole arm `over` it, or `behind` it. */
export type ArmLayer = 'under' | 'over' | 'behind';

/** One raised arm, in the same container as the body it belongs to. */
export class Arm {
  readonly #root: Phaser.GameObjects.Container;
  readonly #body: Phaser.GameObjects.GameObject;
  readonly #sleeve: Phaser.GameObjects.Graphics;
  readonly #hand: Phaser.GameObjects.Graphics;
  readonly #lip: Phaser.GameObjects.Graphics;
  #sign: HandSign;
  #layer: ArmLayer | null = null;

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, body: Phaser.GameObjects.GameObject, sign: HandSign, layer: ArmLayer = 'under') {
    this.#root = root;
    this.#body = body;
    this.#sleeve = new Phaser.GameObjects.Graphics(scene);
    this.#hand = new Phaser.GameObjects.Graphics(scene);
    this.#lip = new Phaser.GameObjects.Graphics(scene);
    this.#sign = sign;
    drawHand(this.#hand, sign);
    this.lay(layer);
  }

  /** Changes what the hand does. */
  set sign(sign: HandSign) {
    if (sign === this.#sign) return;
    this.#sign = sign;
    drawHand(this.#hand, sign);
  }

  /** Moves the arm in front of the robe, behind it, or out from under it. */
  lay(layer: ArmLayer): void {
    if (layer === this.#layer) return;
    const parts = [this.#sleeve, this.#hand, this.#lip];
    if (this.#layer !== null) this.#root.remove(parts);
    this.#layer = layer;
    const under = Math.max(0, this.#root.getIndex(this.#body));
    if (layer === 'behind') this.#root.addAt(parts, under);
    else if (layer === 'over') this.#root.add(parts);
    else {
      this.#root.addAt(this.#sleeve, under);
      this.#root.add([this.#hand, this.#lip]);
    }
  }

  /** Stretches the arm from shoulder to wrist, both in art units; `side` is 1 for the arm on screen right and -1 for the left. */
  stretch(shoulder: ArtPoint, wrist: ArtPoint, side: 1 | -1, robe: GuardianColors, wobble = 0): void {
    const elbow = elbowOf(shoulder, wrist, side);
    this.#sleeve.clear();
    this.#lip.clear();
    drawSleeve(this.#sleeve, this.#lip, shoulder, elbow, wrist, side, robe);
    const hand = handAt(elbow, wrist);
    this.#hand
      .setPosition(hand.x, hand.y)
      .setRotation(hand.turn + wobble)
      .setScale(side * HAND_SCALE, HAND_SCALE);
  }

  destroy(): void {
    this.#sleeve.destroy();
    this.#hand.destroy();
    this.#lip.destroy();
  }
}
