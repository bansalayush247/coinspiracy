// Emotes as things a guardian does rather than icons over their head: a wave of the hand, a jump for joy, a little
// dance, hearts, a laugh that shakes them, a shaka. Each is a pose over time plus a hand or a small flourish.
import Phaser from 'phaser';
import type { Emote } from '@byzantine-council/shared/hub';
import { ARM_REACH, Arm, SHOULDER, type Reach } from './arms.js';
import { ACTION, poseAt } from './emotePoses.js';
import { GUARDIAN_HEIGHT } from './guardianArt.js';
import { ART_SCALE } from './iso.js';
import type { GuardianColors } from './palette.js';
import type { Pop } from '../drive/streetMarks.js';

const H = GUARDIAN_HEIGHT;
const S = ART_SCALE;

/** The colours of a cheer's confetti. */
export const CONFETTI: readonly number[] = Object.freeze([0xff7f6a, 0xffd27a, 0x5fd3b0, 0xa983ff, 0x7fc8ff]);

/** Draws a heart about the origin, `size` pixels across. */
export function drawHeart(g: Phaser.GameObjects.Graphics, size: number): void {
  const r = size / 2;
  g.fillStyle(0xff5a7a, 1);
  g.fillCircle(-r * 0.55, -r * 0.2, r * 0.62);
  g.fillCircle(r * 0.55, -r * 0.2, r * 0.62);
  g.fillTriangle(-r * 1.12, 0, r * 1.12, 0, 0, r * 1.15);
  g.fillStyle(0xffffff, 0.6);
  g.fillCircle(-r * 0.6, -r * 0.4, r * 0.2);
}

const FLOURISH_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Small pictures that rise off the guardian: hearts, music notes, a laugh; staggered so they come out one by one.
type Flourish = Phaser.GameObjects.Graphics | Phaser.GameObjects.Text;

function flourishes(emote: Emote): readonly { readonly make: (scene: Phaser.Scene) => Flourish; readonly delay: number; readonly side: number }[] {
  const text = (glyph: string, color: string, size: number) => (scene: Phaser.Scene): Phaser.GameObjects.Text =>
    new Phaser.GameObjects.Text(scene, 0, 0, glyph, { fontFamily: FLOURISH_FONT, fontSize: `${String(size)}px`, fontStyle: '800', color, stroke: '#2a1a33', strokeThickness: 4 }).setOrigin(0.5, 1);
  switch (emote) {
    case 'heart':
      return [0, 1, 2, 3].map((i) => ({
        make: (scene: Phaser.Scene) => {
          const g = new Phaser.GameObjects.Graphics(scene);
          drawHeart(g, (8 + (i % 2) * 3) * S);
          return g;
        },
        delay: i * 260,
        side: i % 2 === 0 ? -1 : 1,
      }));
    case 'dance':
      return [0, 1, 2, 3].map((i) => ({ make: text(i % 2 === 0 ? '♪' : '♫', '#ffd27a', 22), delay: i * 520, side: i % 2 === 0 ? 1 : -1 }));
    case 'laugh':
      return [0, 1, 2].map((i) => ({ make: text(i === 1 ? 'ha!' : 'ha', '#fff1de', i === 1 ? 18 : 15), delay: i * 300, side: i % 2 === 0 ? 1 : -1 }));
    case 'wave':
    case 'cheer':
    case 'shaka':
      return [];
  }
}

/** The same flourishes for the street view: what each is, when it comes out and to which side it drifts. */
export function flourishPops(emote: Emote): readonly Pick<Pop, 'kind' | 'text' | 'color' | 'size' | 'side' | 'from' | 'ms'>[] {
  const each = (n: number, every: number, of: (i: number) => Pick<Pop, 'kind' | 'text' | 'color' | 'size'>): ReturnType<typeof flourishPops> =>
    Array.from({ length: n }, (_, i) => ({ ...of(i), from: i * every, ms: ACTION.flourishMs, side: i % 2 === 0 ? 1 : -1 }));
  switch (emote) {
    case 'heart':
      return each(4, 260, (i) => ({ kind: 'heart', text: '', color: '#ff5a7a', size: 26 + (i % 2) * 8 }));
    case 'dance':
      return each(4, 520, (i) => ({ kind: 'word', text: i % 2 === 0 ? '♪' : '♫', color: '#ffd27a', size: 34 }));
    case 'laugh':
      return each(3, 300, (i) => ({ kind: 'word', text: i === 1 ? 'ha!' : 'ha', color: '#fff1de', size: i === 1 ? 28 : 23 }));
    case 'cheer':
      return [{ kind: 'paper', text: '', color: '', size: 12, side: 0, from: 0, ms: 1_700 }];
    case 'wave':
    case 'shaka':
      return [];
  }
}

/** Sends an emote's flourishes up from a guardian's head at (x, y) in world space, into `layer`. */
export function spawnFlourishes(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, emote: Emote, x: number, y: number, reduced: boolean): void {
  for (const f of flourishes(emote)) {
    const node = f.make(scene);
    node.setPosition(x + f.side * 0.3 * H, y).setAlpha(0);
    layer.add(node);
    scene.tweens.add({
      targets: node,
      delay: f.delay,
      duration: ACTION.flourishMs,
      alpha: { from: 1, to: 0 },
      y: reduced ? y : y - ACTION.riseHeight,
      x: reduced ? node.x : node.x + f.side * 6 * S,
      ease: 'Sine.easeOut',
      onComplete: () => {
        node.destroy();
      },
    });
  }
}

/** One guardian's emote in progress: moves their body each frame and raises their arms out of the robe, then tidies up. */
export class EmoteAction {
  readonly #arms: Arm[] = [];
  readonly #start: number;
  readonly #robe: GuardianColors;
  /** How the arms are held at this moment. */
  reaches: readonly Reach[] = [];

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, body: Phaser.GameObjects.Graphics, readonly emote: Emote, colors: GuardianColors, now: number) {
    this.#start = now;
    this.#robe = colors;
    const first = poseAt(emote, 0, 1);
    if (first?.hand == null) return;
    for (let i = 0; i < (first.hand.both ? 2 : 1); i++) this.#arms.push(new Arm(scene, root, body, first.hand.sign));
  }

  /** Poses the body for this moment, `baseY` being where it would be standing; false once the action is over. */
  update(now: number, body: Phaser.GameObjects.Graphics, baseY: number, facing: 1 | -1, reduced: boolean): boolean {
    const pose = poseAt(this.emote, now - this.#start, facing);
    if (pose === null) return false;
    const p = reduced ? { ...pose, dx: 0, dy: 0, rot: 0, sx: Math.sign(pose.sx), sy: 1 } : pose;
    body.setPosition(p.dx, baseY + p.dy).setRotation(p.rot).setScale(p.sx, p.sy);
    const held = p.hand;
    if (held === null) return true;
    this.reaches = this.#arms.map((arm, i) => {
      const side = held.both ? (i === 0 ? 1 : -1) : held.x < 0 ? -1 : 1;
      const shoulder = { x: p.dx / S + side * SHOULDER.x, y: (baseY + p.dy) / S + SHOULDER.y };
      const aim = { x: (p.dx + (held.both ? side * held.x : held.x)) / S, y: (baseY + p.dy + held.y) / S };
      const wrist = { x: shoulder.x + (aim.x - shoulder.x) * ARM_REACH, y: shoulder.y + (aim.y - shoulder.y) * ARM_REACH };
      const wobble = reduced ? 0 : side * held.rot * 0.6;
      arm.stretch(shoulder, wrist, side, this.#robe, wobble);
      return { shoulder, wrist, side, sign: held.sign, wobble };
    });
    return true;
  }

  /** Removes the arms and stands the body straight again, unless something else now holds it (a knockout). */
  end(body: Phaser.GameObjects.Graphics, straighten: boolean): void {
    for (const arm of this.#arms) arm.destroy();
    this.#arms.length = 0;
    this.reaches = [];
    if (straighten) body.setPosition(0, body.y).setRotation(0).setScale(1, 1);
  }
}
