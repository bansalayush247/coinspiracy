// A guardian, a shopkeeper or a friend acting something out: their body stands, sits, bows or lies down, and their arms
// come out of the robe to reach, carry and work. The body is drawn by the same art as ever, bent through a pen.
import Phaser from 'phaser';
import { ARM_REACH, Arm, SHOULDER, type ArtPoint } from '../game/arms.js';
import { drawCostume, type Costume } from '../game/costumes.js';
import { drawGuardian, type Wear } from '../game/guardianArt.js';
import { ART_SCALE } from '../game/iso.js';
import type { GuardianColors } from '../game/palette.js';
import type { Pen } from '../game/pen.js';
import { AT_REST, bend, type ActorPose, type HandAim } from './pose.js';

const S = ART_SCALE;

/** How a figure looks right now; asked for again every time they are drawn. */
export interface FigureLook {
  readonly colors: GuardianColors;
  readonly wear: Wear;
  readonly costume?: Costume;
}

// A pen that bends every point of what it draws before handing it on.
class BendingPen implements Pen {
  sit = 0;
  bow = 0;
  facing: 1 | -1 = 1;
  constructor(private readonly g: Pen) {}

  #at(x: number, y: number): ArtPoint {
    const p = bend(x / S, y / S, this);
    return { x: p.x * S, y: p.y * S };
  }
  clear(): void {
    this.g.clear();
  }
  fillStyle(color: number, alpha?: number): void {
    this.g.fillStyle(color, alpha);
  }
  lineStyle(width: number, color: number, alpha?: number): void {
    this.g.lineStyle(width, color, alpha);
  }
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): void {
    const a = this.#at(x0, y0);
    const b = this.#at(x1, y1);
    const c = this.#at(x2, y2);
    this.g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
  fillEllipse(x: number, y: number, width: number, height: number, smoothness?: number): void {
    const p = this.#at(x, y);
    this.g.fillEllipse(p.x, p.y, width, height, smoothness);
  }
  strokeEllipse(x: number, y: number, width: number, height: number, smoothness?: number): void {
    const p = this.#at(x, y);
    this.g.strokeEllipse(p.x, p.y, width, height, smoothness);
  }
  strokeCircle(x: number, y: number, radius: number): void {
    const p = this.#at(x, y);
    this.g.strokeCircle(p.x, p.y, radius);
  }
  lineBetween(x0: number, y0: number, x1: number, y1: number): void {
    const a = this.#at(x0, y0);
    const b = this.#at(x1, y1);
    this.g.lineBetween(a.x, a.y, b.x, b.y);
  }
  beginPath(): void {
    this.g.beginPath();
  }
  moveTo(x: number, y: number): void {
    const p = this.#at(x, y);
    this.g.moveTo(p.x, p.y);
  }
  lineTo(x: number, y: number): void {
    const p = this.#at(x, y);
    this.g.lineTo(p.x, p.y);
  }
  closePath(): void {
    this.g.closePath();
  }
  fillPath(): void {
    this.g.fillPath();
  }
  strokePath(): void {
    this.g.strokePath();
  }
}

/** Someone who can act: wraps the container and body they are already drawn with. */
export class Figure {
  readonly #scene: Phaser.Scene;
  readonly #pen: BendingPen;
  readonly #arms: { near: Arm | null; far: Arm | null } = { near: null, far: null };
  readonly #hands = { near: { x: 0, y: 0 }, far: { x: 0, y: 0 } };
  #drawn = '';
  #pose: ActorPose = AT_REST;
  /** What they have on for the length of an act only, such as no hat at the barber's. */
  over: Partial<Wear> = {};

  constructor(scene: Phaser.Scene, readonly root: Phaser.GameObjects.Container, readonly body: Phaser.GameObjects.Graphics, private readonly look: () => FigureLook) {
    this.#scene = scene;
    this.#pen = new BendingPen(body);
  }

  /** The pose they were last put in. */
  get pose(): ActorPose {
    return this.#pose;
  }

  /** What they are drawn wearing right now. */
  get wearing(): Wear {
    return this.look().wear;
  }

  /** Puts them in a pose, `baseY` being where their feet are inside their container. */
  show(pose: ActorPose, baseY = 0): void {
    this.#pose = pose;
    const now = this.look();
    const look = { ...now, wear: { ...now.wear, ...this.over } };
    this.#draw(pose, look);
    this.body.setPosition(0, baseY - pose.lift * S).setRotation(pose.rot).setScale(pose.sx, pose.sy);
    this.#reach('near', pose.near, pose, look.colors, baseY);
    this.#reach('far', pose.far, pose, look.colors, baseY);
  }

  /** Where a hand is on the screen, in the world's own pixels; their chest if that arm hangs at their side. */
  hand(which: 'near' | 'far'): { x: number; y: number } {
    const h = this.#hands[which];
    return { x: this.root.x + h.x * S, y: this.root.y + h.y * S };
  }

  /** Draws them again next time even if nothing about the pose changed. */
  redraw(): void {
    this.#drawn = '';
  }

  /** Puts their arms away and stands them up straight. */
  rest(): void {
    this.#arms.near?.destroy();
    this.#arms.far?.destroy();
    this.#arms.near = null;
    this.#arms.far = null;
    this.body.setPosition(0, 0).setRotation(0).setScale(1, 1);
    this.#drawn = '';
  }

  #draw(pose: ActorPose, look: FigureLook): void {
    const right = pose.facing === 1 ? pose.near : pose.far;
    const left = pose.facing === 1 ? pose.far : pose.near;
    const raised = { left: left !== null, right: right !== null };
    const sit = Math.round(pose.sit * 24) / 24;
    const bow = Math.round(pose.bow * 24) / 24;
    const face = pose.face;
    const key = [pose.facing, pose.back, sit, bow, raised.left, raised.right, face?.face, face?.blink, face?.talk, look.colors.lit, look.colors.shadow, JSON.stringify(look.wear)].join('|');
    if (key === this.#drawn) return;
    this.#drawn = key;
    const pen = this.#pen;
    pen.sit = sit;
    pen.bow = bow;
    pen.facing = pose.facing;
    drawGuardian(pen, look.colors, pose.facing, look.wear, pose.back, face ?? undefined, raised);
    if (look.costume !== undefined) drawCostume(pen, look.costume, pose.facing, pose.back);
  }

  #reach(which: 'near' | 'far', aim: HandAim | null, pose: ActorPose, robe: GuardianColors, baseY: number): void {
    const side = (which === 'near' ? pose.facing : -pose.facing) as 1 | -1;
    const at = bend(side * SHOULDER.x, SHOULDER.y, pose);
    const turn = (p: ArtPoint): ArtPoint => {
      const x = p.x * pose.sx;
      const y = p.y * pose.sy;
      return { x: x * Math.cos(pose.rot) - y * Math.sin(pose.rot), y: x * Math.sin(pose.rot) + y * Math.cos(pose.rot) + baseY / S - pose.lift };
    };
    const shoulder = turn(at);
    const hand = this.#hands[which];
    if (aim === null) {
      this.#arms[which]?.destroy();
      this.#arms[which] = null;
      const chest = turn(bend(0, -24, pose));
      [hand.x, hand.y] = [chest.x, chest.y];
      return;
    }
    const layer = aim.layer ?? (pose.back ? 'behind' : 'under');
    const arm = (this.#arms[which] ??= new Arm(this.#scene, this.root, this.body, aim.sign ?? 'open', layer));
    arm.sign = aim.sign ?? 'open';
    arm.lay(layer);
    const to = turn({ x: aim.x * pose.facing, y: aim.y });
    const wrist = { x: shoulder.x + (to.x - shoulder.x) * ARM_REACH, y: shoulder.y + (to.y - shoulder.y) * ARM_REACH };
    arm.stretch(shoulder, wrist, side, robe, (aim.wobble ?? 0) * side);
    // The palm is a little past the wrist, the way the forearm points.
    const len = Math.hypot(to.x - shoulder.x, to.y - shoulder.y) || 1;
    hand.x = wrist.x + ((to.x - shoulder.x) / len) * 4;
    hand.y = wrist.y + ((to.y - shoulder.y) / len) * 4;
  }
}
