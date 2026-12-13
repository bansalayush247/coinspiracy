// The people who are always at their post indoors: shopkeepers, the Mint's teller, the nurse and the friends at home. They
// breathe, blink, look at whoever comes up to them, get on with their work, and take their part when something is bought.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import type { ShopId } from '@byzantine-council/shared/economy';
import type { Costume } from '../game/costumes.js';
import { GUARDIAN_HEIGHT, type FaceFrame, type Wear } from '../game/guardianArt.js';
import { ART_SCALE, worldToScreen } from '../game/iso.js';
import { seatColors } from '../game/palette.js';
import { hump, part, track } from './clock.js';
import { Figure } from './figure.js';
import { AT_REST, type ActorPose, type HandAim } from './pose.js';

/** How someone at their post looks: the colour of their robe, what they wear and their costume. */
export interface NpcLook {
  readonly seat: number;
  readonly wear: Wear;
  readonly costume?: Costume;
}

/** Who can keep a counter: every kind of shop, the Mint's teller and the hospital's nurse. */
export type Post = Exclude<ShopId, 'pupusa-stand' | 'coconut-stand'> | 'mint' | 'hospital';

const wear = (more: Partial<Wear>): Wear => ({ hat: '', shades: '', outfit: '', ...more });

const KEEPERS: Readonly<Record<Post, readonly NpcLook[]>> = {
  tailor: [
    { seat: 4, wear: wear({ hair: 'hair:short', dye: 'dye:chestnut' }), costume: { eyes: ['glasses', 0xd9d4e6], neck: ['tape', 0xf0c040] } },
    { seat: 6, wear: wear({ hair: 'hair:curls', dye: 'dye:dark' }), costume: { neck: ['tape', 0xf0c040] } },
    { seat: 8, wear: wear({ hair: 'hair:long', dye: 'dye:bleached' }), costume: { eyes: ['glasses', 0x8a5a2b], neck: ['tape', 0xffe27a] } },
  ],
  barber: [
    { seat: 2, wear: wear({ hair: 'hair:short', dye: 'dye:dark', beard: 'beard:trim' }), costume: { neck: ['bowtie', 0xb8344a] } },
    { seat: 5, wear: wear({ hair: 'hair:mohawk', dye: 'dye:coral' }), costume: { neck: ['apron', 0xf2f2ee] } },
  ],
  hats: [
    { seat: 3, wear: wear({}), costume: { head: ['topHat', 0x2a2238], neck: ['bowtie', 0xd9a440] } },
    { seat: 7, wear: wear({}), costume: { head: ['wideHat', 0x8a2f3a], neck: ['pearls', 0xfff6e6] } },
    { seat: 1, wear: wear({}), costume: { head: ['beret', 0x2f7a6a], eyes: ['monocle', 0xd9a440] } },
  ],
  surf: [
    { seat: 1, wear: wear({ hair: 'hair:long', dye: 'dye:bleached', shades: 'shades:classic' }) },
    { seat: 9, wear: wear({ hair: 'hair:braids', dye: 'dye:chestnut', hat: 'hat:cap' }) },
  ],
  cafe: [
    { seat: 3, wear: wear({ hair: 'hair:curls', dye: 'dye:chestnut' }), costume: { neck: ['apron', 0x3f6a4a] } },
    { seat: 8, wear: wear({ hair: 'hair:braids', dye: 'dye:dark' }), costume: { neck: ['apron', 0x8a4a2a] } },
    { seat: 6, wear: wear({ hair: 'hair:short', dye: 'dye:bleached', beard: 'beard:trim' }), costume: { neck: ['apron', 0x2f4a6a] } },
  ],
  'fish-market': [{ seat: 0, wear: wear({ beard: 'beard:trim', dye: 'dye:chestnut' }), costume: { head: ['rainHat', 0xf2c12e], neck: ['apron', 0xdfe8ee] } }],
  electronics: [{ seat: 5, wear: wear({ hair: 'hair:buzz', dye: 'dye:dark' }), costume: { head: ['headset', 0x2a3a4a], eyes: ['glasses', 0x9fd8ff], neck: ['tie', 0x3f7fae] } }],
  mint: [{ seat: 4, wear: wear({ hair: 'hair:short', dye: 'dye:dark' }), costume: { eyes: ['monocle', 0xf2c14e], neck: ['bowtie', 0x8a1f2a] } }],
  hospital: [{ seat: 7, wear: wear({ hair: 'hair:curls', dye: 'dye:chestnut' }), costume: { head: ['nurse', 0xffffff], neck: ['apron', 0xf4f8fa] } }],
};

/** Who keeps the counter in the building with this seed: always the same person. */
export function keeperLook(post: Post, seed: number): NpcLook {
  const list = KEEPERS[post];
  return list[Math.abs(Math.trunc(seed / 5)) % list.length] ?? { seat: 0, wear: wear({}) };
}

const NAME_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const HELLO_MS = 1_100;
// How long one round of pottering about takes, and the gap between blinks.
const POTTER_MS = 7_400;
const BLINK_MS = 3_300;

const calm = (blink: boolean): FaceFrame => ({ face: 'calm', blink, talk: false });

/** Someone who stands at their post in a room. */
export class Npc {
  readonly figure: Figure;
  readonly #root: Phaser.GameObjects.Container;
  readonly #soft: Phaser.GameObjects.Image;
  readonly #depth: number;
  readonly #depthOf: (x: number, y: number) => number;
  readonly #reduced: boolean;
  readonly #phase: number;
  #pose: ActorPose | null = null;
  #facing: 1 | -1;
  #helloAt = -Infinity;

  /** `depth` is how far in front they are drawn while at their post, usually just behind the counter. */
  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, look: NpcLook, readonly home: Vec2, facing: 1 | -1, depth: number, depthOf: (x: number, y: number) => number, reduced: boolean, name?: string) {
    this.#facing = facing;
    this.#depth = depth;
    this.#depthOf = depthOf;
    this.#reduced = reduced;
    this.#phase = (home.x * 731 + home.y * 1277) % 5_000;
    this.#soft = new Phaser.GameObjects.Image(scene, 6 * ART_SCALE, 2 * ART_SCALE, 'fx-shadow').setScale(0.2, 0.2).setTint(0x3b2752).setAlpha(0.45);
    const body = new Phaser.GameObjects.Graphics(scene);
    this.#root = new Phaser.GameObjects.Container(scene, 0, 0, [this.#soft, body]);
    if (name !== undefined) {
      this.#root.add(new Phaser.GameObjects.Text(scene, 0, -GUARDIAN_HEIGHT - 8 * ART_SCALE, name, { fontFamily: NAME_FONT, fontSize: '14px', fontStyle: '700', color: '#bff0d8', stroke: '#2a1a33', strokeThickness: 4 }).setOrigin(0.5, 1));
    }
    layer.add(this.#root);
    const colors = seatColors(look.seat);
    this.figure = new Figure(scene, this.#root, body, () => ({ colors, wear: look.wear, ...(look.costume === undefined ? {} : { costume: look.costume }) }));
    this.update(0, null);
  }

  /** Which way they look. */
  get facing(): 1 | -1 {
    return this.#facing;
  }

  /** Waves to someone who has just come in. */
  hello(now: number): void {
    this.#helloAt = now;
  }

  /** Holds them in a pose for this frame; left alone, they go back to their work. */
  act(pose: Partial<ActorPose>): void {
    this.#pose = { ...AT_REST, facing: this.#facing, ...pose };
  }

  /** Moves them on, looking toward `eye`, the guardian nearest them. */
  update(now: number, eye: Vec2 | null): void {
    if (eye !== null) {
      const dx = worldToScreen(eye.x, eye.y).x - worldToScreen(this.home.x, this.home.y).x;
      if (Math.abs(dx) > 12) this.#facing = dx > 0 ? 1 : -1;
    }
    const acted = this.#pose;
    const pose = acted ?? this.#idle(now);
    this.#pose = null;
    const at = { x: this.home.x + pose.dx, y: this.home.y + pose.dy };
    const s = worldToScreen(at.x, at.y);
    const away = Math.hypot(pose.dx, pose.dy) > 0.02;
    this.#root.setPosition(s.x, s.y).setDepth(away ? this.#depthOf(at.x, at.y) + pose.over : this.#depth);
    this.figure.show(pose);
  }

  destroy(): void {
    this.#root.destroy();
  }

  // Breathing, blinking, a wave for whoever comes in, and now and then a wipe of the counter or a look about.
  #idle(now: number): ActorPose {
    const t = now + this.#phase;
    const blink = t % BLINK_MS < 130;
    const hello = (now - this.#helloAt) / HELLO_MS;
    if (hello >= 0 && hello < 1) {
      const up = track(hello, [[0, 0], [0.2, 1], [0.8, 1], [1, 0]]);
      const near: HandAim | null = up < 0.05 ? null : { x: 13 + 9 * up, y: -14 - 34 * up, sign: 'open', wobble: this.#reduced ? 0 : Math.sin(now / 75) * 0.5 * up };
      return { ...AT_REST, facing: this.#facing, near, face: { face: 'happy', blink: false, talk: false } };
    }
    if (this.#reduced) return { ...AT_REST, facing: this.#facing, face: calm(false) };
    const breath = 1 + Math.sin(t / 620) * 0.009;
    const round = (t % POTTER_MS) / POTTER_MS;
    const wipe = hump(part(round, 0.12, 0.42));
    const look = part(round, 0.6, 0.66) * (1 - part(round, 0.82, 0.88));
    const facing = look > 0.5 ? ((-this.#facing) as 1 | -1) : this.#facing;
    const near: HandAim | null = wipe < 0.05 ? null : { x: 12 + 2 * wipe + Math.sin(t / 170) * 3 * wipe, y: -14 - 12 * wipe, sign: 'hold' };
    return { ...AT_REST, facing, sy: breath, near, bow: 0.08 * wipe, face: calm(blink) };
  }
}
