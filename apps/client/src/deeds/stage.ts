// The stage a deed is acted out on: things to hand over and put down, steam, sparks and petals, small pictures that
// rise, and sounds. Everything it makes is cleared away when the deed ends.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { audio, type Sfx } from '../audio/engine.js';
import { drawHeart } from '../game/emoteActions.js';
import { GUARDIAN_HEIGHT } from '../game/guardianArt.js';
import { ART_SCALE, isoDepth, worldToScreen } from '../game/iso.js';
import { shade } from '../game/palette.js';
import type { PhysicsFx } from '../game/physics.js';
import { clamp01, hump, lerp } from './clock.js';
import type { Figure } from './figure.js';
import { FOOD_SCALE, foodFrame, foodKey, withFood, type FoodSheet } from './foodPictures.js';
import { drawCross, drawNote } from './goods.js';
import type { Ink } from './ink.js';

const S = ART_SCALE;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** A place in the world: tiles east and south, and art units up from the floor. */
export interface Spot3 extends Vec2 {
  readonly z: number;
}

/** A spot three-dimensionally on the way from one to another, thrown over `arc` art units at the top of its flight. */
export function thrown(from: Spot3, to: Spot3, t: number, arc: number): Spot3 {
  const k = clamp01(t);
  return { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), z: lerp(from.z, to.z, k) + arc * hump(k) };
}

/** What a scene lends to a deed: where things are drawn, its particles, and how it sorts what stands on the floor. */
export interface Backdrop {
  readonly scene: Phaser.Scene;
  /** Where guardians and furniture are, sorted by depth. */
  readonly entities: Phaser.GameObjects.Layer;
  /** Over everything in the room, for notes, hearts and names. */
  readonly above: Phaser.GameObjects.Layer;
  readonly fx: PhysicsFx;
  readonly reduced: boolean;
  readonly depthOf: (x: number, y: number) => number;
}

/** The coin's picture, made once by the city's art. */
export const COIN_TEXTURE = 'city-coin';

/** A picture that stands somewhere in the world already: its texture, and where it lies in the world's pixels. */
export interface Cutout {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

type Node = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image | Phaser.GameObjects.Container;

/** Something on the stage that is carried, put down or thrown. */
export class Prop<T extends Node = Node> {
  constructor(readonly node: T) {}

  /** Puts it at a place in the world, drawn at `depth`. */
  put(at: Spot3, depth: number): this {
    const s = worldToScreen(at.x, at.y);
    this.node.setPosition(s.x, s.y - at.z * S).setDepth(depth);
    return this;
  }

  /** Puts it at a point of the screen, in the world's pixels. */
  pin(x: number, y: number, depth: number): this {
    this.node.setPosition(x, y).setDepth(depth);
    return this;
  }

  /** Turns, sizes and fades it. */
  look(rotation: number, scale = 1, alpha = 1): this {
    this.node.setRotation(rotation).setScale(scale).setAlpha(alpha);
    return this;
  }

  show(on: boolean): this {
    this.node.setVisible(on);
    return this;
  }
}

/** A prop that is drawn rather than a picture. */
export type Drawn = Prop<Phaser.GameObjects.Graphics>;

/** Food, a dish or a tool for making it: one picture of its sheet at a time, and a drawing until those have arrived. */
export class Served extends Prop<Phaser.GameObjects.Container> {
  readonly #drawing: Phaser.GameObjects.Graphics;
  #pictures: { readonly shade: Phaser.GameObjects.Image; readonly thing: Phaser.GameObjects.Image } | null = null;
  #now: { readonly picture: string; readonly draw: (g: Ink) => void } | null = null;
  #resting = 0;

  /** `shade` is the picture of the shadow it throws when it stands somewhere, if it ever does. */
  constructor(scene: Phaser.Scene, private readonly sheet: FoodSheet, private readonly shade: string | null) {
    const drawing = new Phaser.GameObjects.Graphics(scene);
    super(new Phaser.GameObjects.Container(scene, 0, 0, [drawing]));
    this.#drawing = drawing;
    withFood(scene, sheet, () => this.node.active, () => {
      const image = (): Phaser.GameObjects.Image => new Phaser.GameObjects.Image(scene, 0, 0, foodKey(sheet)).setOrigin(0).setScale(1 / FOOD_SCALE).setVisible(false);
      this.#pictures = { shade: image(), thing: image() };
      this.node.add([this.#pictures.shade, this.#pictures.thing]);
      this.#refresh();
    });
  }

  /** Shows it as in one of its pictures; `draw` draws the same thing for as long as there is none. */
  serve(picture: string, draw: (g: Ink) => void): this {
    if (this.#now?.picture === picture && this.#pictures !== null) return this;
    this.#now = { picture, draw };
    this.#refresh();
    return this;
  }

  /** How firmly it stands on something, from 0 in the air to 1: how dark its shadow there is. */
  rest(on: number): this {
    this.#resting = clamp01(on);
    this.#pictures?.shade.setAlpha(this.#resting).setVisible(this.shade !== null && this.#resting > 0);
    return this;
  }

  #refresh(): void {
    if (this.#now === null) return;
    const { picture, draw } = this.#now;
    const shown = this.#pictures !== null && this.#place(this.#pictures.thing, picture);
    this.#drawing.setVisible(!shown);
    if (!shown) draw(this.#drawing);
    if (this.#pictures !== null && this.shade !== null) this.#place(this.#pictures.shade, this.shade);
    this.rest(this.#resting);
  }

  #place(image: Phaser.GameObjects.Image, name: string): boolean {
    const frame = foodFrame(this.sheet, name);
    image.setVisible(frame !== null);
    if (frame === null) return false;
    image.setFrame(name).setOrigin(0).setPosition(frame.dx / FOOD_SCALE, frame.dy / FOOD_SCALE);
    return true;
  }
}

const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

/** One deed's stage, around the guardian who acts it out. */
export class Stage {
  readonly #made: Phaser.GameObjects.GameObject[] = [];
  readonly scene: Phaser.Scene;
  readonly reduced: boolean;
  /** Suppresses sounds and particle bursts while fast-forwarding a newcomer into an ongoing act. */
  silent = false;

  constructor(readonly on: Backdrop, readonly figure: Figure, readonly home: Vec2) {
    this.scene = on.scene;
    this.reduced = on.reduced;
  }

  /** The depth someone standing at the guardian's own place is drawn at. */
  get depth(): number {
    return this.on.depthOf(this.home.x, this.home.y);
  }

  /** A new prop to draw on, hidden until it is put somewhere. */
  prop(draw?: (g: Ink) => void, above = false): Drawn {
    const g = new Phaser.GameObjects.Graphics(this.scene);
    draw?.(g);
    return this.#keep(new Prop(g), above);
  }

  /** Food, a dish or a tool out of a sheet of pictures, hidden until it is put somewhere; `shade` is its shadow's picture. */
  food(sheet: FoodSheet, shade: string | null = null): Served {
    const served = new Served(this.scene, sheet, shade);
    this.#keep(served, false);
    return served;
  }

  /** A play-sat note with its value written on it. */
  note(value: number, above = false): Prop<Phaser.GameObjects.Container> {
    const g = new Phaser.GameObjects.Graphics(this.scene);
    drawNote(g);
    const text = new Phaser.GameObjects.Text(this.scene, 0, 0, String(value), { fontFamily: FONT, fontSize: '22px', fontStyle: '900', color: '#7a3c12', resolution: 2 }).setOrigin(0.5).setScale(0.5);
    return this.#keep(new Prop(new Phaser.GameObjects.Container(this.scene, 0, 0, [g, text])), above);
  }

  /** A gold coin, `size` art units across. */
  coin(size = 8, above = false): Prop<Phaser.GameObjects.Image> {
    return this.#keep(new Prop(new Phaser.GameObjects.Image(this.scene, 0, 0, COIN_TEXTURE).setDisplaySize(size * S, size * S)), above);
  }

  /** Something already drawn off-centre, carried as one prop that turns about its own middle. */
  wrap(g: Phaser.GameObjects.Graphics, above = false): Prop<Phaser.GameObjects.Container> {
    return this.#keep(new Prop(new Phaser.GameObjects.Container(this.scene, 0, 0, [g])), above);
  }

  /**
   * Something that stood in the room before the deed began, held by the point `at` it stands on and seen from the first
   * moment, so that it neither comes from nowhere nor changes its look. Without its picture it is drawn, `size` times as large.
   */
  lifted(picture: Cutout | null, at: Spot3, depth: number, draw: (g: Ink) => void, size: number): Prop<Phaser.GameObjects.Container> {
    let shown: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
    if (picture === null) {
      shown = new Phaser.GameObjects.Graphics(this.scene).setScale(size);
      draw(shown);
    } else {
      const foot = worldToScreen(at.x, at.y);
      shown = new Phaser.GameObjects.Image(this.scene, picture.x - foot.x, picture.y - (foot.y - at.z * S), picture.key).setOrigin(0).setDisplaySize(picture.w, picture.h);
    }
    return this.#keep(new Prop(new Phaser.GameObjects.Container(this.scene, 0, 0, [shown])), false).put(at, depth).show(true);
  }

  /** A soft light that adds to what is under it. */
  glow(color: number, above = false): Prop<Phaser.GameObjects.Image> {
    return this.#keep(new Prop(new Phaser.GameObjects.Image(this.scene, 0, 0, 'fx-dot').setTint(color).setBlendMode(Phaser.BlendModes.ADD)), above);
  }

  /** A dark or tinted sheet over the whole room, under names and hearts; clear until its alpha is set. */
  veil(color: number): Phaser.GameObjects.Rectangle {
    const at = worldToScreen(this.home.x, this.home.y);
    const sheet = this.scene.add.rectangle(at.x, at.y, 9_000, 9_000, color, 1).setAlpha(0).setDepth(18);
    this.#made.push(sheet);
    return sheet;
  }

  #keep<T extends Node>(prop: Prop<T>, above: boolean): Prop<T> {
    (above ? this.on.above : this.on.entities).add(prop.node);
    this.#made.push(prop.node);
    prop.node.setVisible(false);
    return prop;
  }

  sfx(name: Sfx): void {
    if (!this.silent) audio.play(name);
  }

  /** Where the guardian's hand is, as a place to throw things from or to. */
  hand(which: 'near' | 'far' = 'near'): Spot3 {
    return this.place(this.figure.hand(which));
  }

  /** A point of the screen as a place over the guardian's own spot on the floor. */
  place(p: { readonly x: number; readonly y: number }): Spot3 {
    const s = worldToScreen(this.home.x, this.home.y);
    // Sideways moves go across both floor axes at once, so the place keeps the guardian's own depth.
    const across = (p.x - s.x) / (worldToScreen(1, 0).x * 2);
    return { x: this.home.x + across, y: this.home.y - across, z: (s.y - p.y) / S };
  }

  /** Over the guardian's head. */
  get head(): Spot3 {
    return { x: this.home.x + this.figure.pose.dx, y: this.home.y + this.figure.pose.dy, z: GUARDIAN_HEIGHT / S + this.figure.pose.lift };
  }

  /** Wisps of steam off something hot, thin enough to see through. */
  steam(at: Spot3, n = 1, color = 0xffffff): void {
    if (this.reduced || this.silent) return;
    for (let i = 0; i < n; i++) {
      this.on.fx.spawn({ x: at.x + rand(-0.05, 0.05), y: at.y + rand(-0.05, 0.05), z: at.z * S, vx: rand(-0.04, 0.04), vy: rand(-0.04, 0.04), vz: rand(26, 46), life: rand(0.8, 1.3), texture: 'fx-dot', color, size: rand(0.2, 0.36) * S, alpha: 0.3, gravity: 0, drag: 0.5, wind: 0.1, fadeIn: 0.25, grow: 2 });
    }
  }

  /** A burst of sparks. */
  sparkle(at: Spot3, color: number, n = 16, speed = 1): void {
    if (this.reduced || this.silent) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
      this.on.fx.spawn({ x: at.x, y: at.y, z: at.z * S, vx: Math.cos(a) * rand(0.4, 1.1) * speed, vy: Math.sin(a) * rand(0.4, 1.1) * speed, vz: rand(30, 150) * speed, life: rand(0.4, 0.8), texture: i % 2 === 0 ? 'fx-spark' : 'fx-dot', color: i % 4 === 0 ? 0xffffff : color, size: rand(0.13, 0.3) * S, blend: 'add', gravity: 0.16, drag: 1.6, wind: 0, bounce: 0.3, spin: rand(-6, 6) });
    }
  }

  /** Flecks that jump off something hot and are gone before they land. */
  spit(at: Spot3, color: number, n: number): void {
    if (this.reduced || this.silent) return;
    for (let i = 0; i < n; i++) {
      this.on.fx.spawn({ x: at.x + rand(-0.05, 0.05), y: at.y + rand(-0.05, 0.05), z: at.z * S, vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3), vz: rand(90, 170), life: rand(0.24, 0.38), texture: 'fx-dot', color, size: rand(0.03, 0.07) * S, gravity: 0.6, drag: 0.4, wind: 0, bounce: 0 });
    }
  }

  /** Bits that fall: crumbs, hair, petals, chips of wax. */
  bits(at: Spot3, color: number, n: number, texture: 'fx-shard' | 'fx-leaf' | 'fx-dot' = 'fx-shard', spread = 0.5): void {
    if (this.reduced || this.silent) return;
    const leaf = texture === 'fx-leaf';
    for (let i = 0; i < n; i++) {
      this.on.fx.spawn({ x: at.x + rand(-0.08, 0.08), y: at.y + rand(-0.08, 0.08), z: at.z * S, vx: rand(-spread, spread), vy: rand(-spread, spread), vz: rand(10, 90), life: rand(0.9, 1.5), texture, color, size: rand(0.22, 0.42) * S, gravity: leaf ? 0.14 : 0.7, drag: leaf ? 1.4 : 0.6, wind: 0, bounce: 0.15, spin: rand(-5, 5) });
    }
  }

  /** Crumbs that drop off something being eaten. */
  crumbs(at: Spot3, color: number, n: number): void {
    if (this.reduced || this.silent) return;
    for (let i = 0; i < n; i++) {
      this.on.fx.spawn({ x: at.x + rand(-0.05, 0.05), y: at.y + rand(-0.05, 0.05), z: at.z * S, vx: rand(-0.25, 0.25), vy: rand(-0.25, 0.25), vz: rand(10, 60), life: rand(0.7, 1.2), texture: 'fx-shard', color: shade(color, rand(0, 0.35)), size: rand(0.06, 0.14) * S, gravity: 0.7, drag: 0.6, wind: 0, bounce: 0.12, spin: rand(-5, 5) });
    }
  }

  /** Motes of light drifting up. */
  motes(at: Spot3, color: number, n: number, spread = 0.35): void {
    if (this.reduced || this.silent) return;
    for (let i = 0; i < n; i++) {
      this.on.fx.spawn({ x: at.x + rand(-spread, spread), y: at.y + rand(-spread, spread), z: at.z * S + rand(0, 30), vx: 0, vy: 0, vz: rand(24, 70), life: rand(1, 1.9), texture: 'fx-dot', color, size: rand(0.12, 0.26) * S, blend: 'add', gravity: -0.02, drag: 0.3, wind: 0.05, fadeIn: 0.2 });
    }
  }

  /** A ring of light spreading along the floor. */
  ring(at: Vec2, color: number, tiles: number, ms: number): void {
    if (this.silent) return;
    const s = worldToScreen(at.x, at.y);
    const img = new Phaser.GameObjects.Image(this.scene, s.x, s.y, 'fx-ring').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(isoDepth(at.x, at.y) - 1).setScale(0.1);
    this.on.entities.add(img);
    this.#made.push(img);
    this.scene.tweens.add({ targets: img, scale: (tiles * 128 * Math.SQRT2) / 120, alpha: { from: 0.9, to: 0 }, duration: this.reduced ? 1 : ms, ease: 'Cubic.easeOut', onComplete: () => { img.destroy(); } });
  }

  /** A small picture that floats up and fades: a heart, a green cross, a sleeper's Z, a note of music or a few words. */
  rise(what: 'heart' | 'cross' | { readonly text: string; readonly color: string; readonly size?: number }, at: Spot3, side = 0, height = 26): void {
    if (this.silent) return;
    const s = worldToScreen(at.x, at.y);
    let node: Phaser.GameObjects.Graphics | Phaser.GameObjects.Text;
    if (typeof what === 'string') {
      node = new Phaser.GameObjects.Graphics(this.scene);
      if (what === 'heart') drawHeart(node, 10 * S);
      else drawCross(node);
    } else {
      node = new Phaser.GameObjects.Text(this.scene, 0, 0, what.text, { fontFamily: FONT, fontSize: `${String(what.size ?? 22)}px`, fontStyle: '900', color: what.color, stroke: '#2a1a33', strokeThickness: 5, resolution: 2 }).setOrigin(0.5, 1);
    }
    node.setPosition(s.x + side * 10 * S, s.y - at.z * S).setScale(0.4);
    this.on.above.add(node);
    this.scene.tweens.add({ targets: node, scale: 1, duration: this.reduced ? 1 : 180, ease: 'Back.easeOut' });
    this.scene.tweens.add({
      targets: node,
      y: node.y - (this.reduced ? 0 : height * S),
      x: node.x + (this.reduced ? 0 : side * 8 * S),
      alpha: { from: 1, to: 0 },
      delay: 220,
      duration: 1_050,
      ease: 'Sine.easeOut',
      onComplete: () => {
        node.destroy();
      },
    });
  }

  /** Clears everything off the stage. */
  strike(): void {
    for (const node of this.#made) node.destroy();
    this.#made.length = 0;
  }
}
