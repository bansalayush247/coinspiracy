// Foam, wave crests, sun glitter and smoke, laid piece by piece from one sheet: ships' wakes, the open sea and funnels are
// put together from them, so nothing there has an edge that shows.
import Phaser from 'phaser';
import foam from '../art/sea/foam.webp';
import { FOAM_KINDS, FOAM_SHEET, foamPiece, paintFoamSheet, type FoamFrames, type FoamKind } from './foamPaint.js';
import { TILE_H, TILE_W, worldToScreen } from './iso.js';
import { withPicture } from './pictures.js';

const PICTURE = 'sea-foam';
const STAND_IN = 'sea-foam-small';
// The game paints a small sheet itself once the picture has kept it waiting this long.
const PATIENCE_MS = 700;
const STAND_IN_SCALE = 0.25;
const FAINTEST = 0.012;

function nameFrames(texture: Phaser.Textures.Texture | null, scale: number): void {
  for (const [kind, { top, w, h, across, down }] of Object.entries(FOAM_KINDS) as [FoamKind, FoamFrames][]) {
    for (let pick = 0; pick < across; pick++) {
      for (let stage = 0; stage < down; stage++) texture?.add(foamPiece(kind, pick, stage), 0, pick * w * scale, (top + stage * h) * scale, w * scale, h * scale);
    }
  }
}

function paintStandIn(scene: Phaser.Scene): void {
  if (scene.textures.exists(STAND_IN)) return;
  const canvas = document.createElement('canvas');
  canvas.width = FOAM_SHEET.w * STAND_IN_SCALE;
  canvas.height = FOAM_SHEET.h * STAND_IN_SCALE;
  canvas.getContext('2d')?.putImageData(new ImageData(paintFoamSheet(STAND_IN_SCALE), canvas.width, canvas.height), 0, 0);
  nameFrames(scene.textures.addCanvas(STAND_IN, canvas), STAND_IN_SCALE);
}

/** How a piece is laid: its size in world pixels and its opacity, turned, mirrored or tinted if wanted. */
export interface Laid {
  readonly w: number;
  readonly h: number;
  readonly alpha: number;
  readonly turn?: number;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly tint?: number;
}

/** A spot on the sea, or a direction across it, in tiles. */
export interface OnSea {
  readonly x: number;
  readonly y: number;
}

/** Pieces of the sheet laid afresh every frame, from a pool that only grows when more are wanted than ever before. */
export class FoamPieces {
  /** What holds the pieces: give it a depth, or put it in a layer of its own. */
  readonly root: Phaser.GameObjects.Container;
  readonly #images: Phaser.GameObjects.Image[] = [];
  #sheet: { readonly key: string; readonly scale: number } | null = null;
  #used = 0;

  /** With `plain`, the small sheet the game paints itself will do, unless the picture is there already. */
  constructor(
    private readonly scene: Phaser.Scene,
    plain = false,
  ) {
    this.root = new Phaser.GameObjects.Container(scene, 0, 0);
    if (plain && !scene.textures.exists(PICTURE)) {
      paintStandIn(scene);
      this.#sheet = { key: STAND_IN, scale: STAND_IN_SCALE };
      return;
    }
    let gone = false;
    withPicture(scene, PICTURE, foam, () => !gone, () => {
      const texture = scene.textures.get(PICTURE);
      if (!texture.has(foamPiece('wash', 0))) nameFrames(texture, 1);
      this.#sheet = { key: PICTURE, scale: 1 };
    });
    const late = this.#sheet !== null ? null : scene.time.delayedCall(PATIENCE_MS, () => {
      if (this.#sheet !== null) return;
      paintStandIn(scene);
      this.#sheet = { key: STAND_IN, scale: STAND_IN_SCALE };
    });
    this.root.once(Phaser.GameObjects.Events.DESTROY, () => {
      gone = true;
      late?.remove();
    });
  }

  /** Takes every piece up, ready to lay them again. */
  clear(): void {
    for (let i = 0; i < this.#used; i++) this.#images[i]?.setVisible(false);
    this.#used = 0;
  }

  /** Lays one piece with its middle at a spot in world pixels; one too faint to see is left out. */
  lay(kind: FoamKind, pick: number, x: number, y: number, how: Laid, stage = 0): void {
    const sheet = this.#sheet;
    if (sheet === null || how.alpha < FAINTEST) return;
    const name = foamPiece(kind, pick, stage);
    let image = this.#images[this.#used];
    if (image === undefined) {
      image = new Phaser.GameObjects.Image(this.scene, 0, 0, sheet.key, name);
      this.#images.push(image);
      this.root.add(image);
    }
    this.#used++;
    const { w, h } = FOAM_KINDS[kind];
    image
      .setTexture(sheet.key, name)
      .setPosition(x, y)
      .setScale(how.w / (w * sheet.scale), how.h / (h * sheet.scale))
      .setFlip(how.flipX ?? false, how.flipY ?? false)
      .setRotation(how.turn ?? 0)
      .setTint(how.tint ?? 0xffffff)
      .setAlpha(Math.min(1, how.alpha))
      .setVisible(true);
  }
  /** Lays a patch flat on the water, `across` tiles wide. Its number picks its shape and which way round it lies. */
  patch(kind: 'wash' | 'smoke', pick: number, at: OnSea, across: number, alpha: number, stage = 0, tint?: number): void {
    const s = worldToScreen(at.x, at.y);
    const turned = { flipX: (pick & 4) !== 0, flipY: (pick & 8) !== 0 };
    this.lay(kind, pick, s.x, s.y, { w: across * TILE_W, h: across * TILE_H, alpha, ...turned, ...(tint === undefined ? {} : { tint }) }, stage);
  }

  /** Lays a wave `long` tiles from end to end and `thick` world pixels high, lying along `lie` on the water. */
  wave(kind: 'crest' | 'ripple', pick: number, at: OnSea, lie: OnSea, long: number, thick: number, alpha: number): void {
    const s = worldToScreen(at.x, at.y);
    const d = worldToScreen(lie.x, lie.y);
    // Turned by a quarter at most, so the shaded side of every wave faces the viewer.
    const turn = Math.atan(d.y / (Math.abs(d.x) < 1e-6 ? 1e-6 : d.x));
    this.lay(kind, pick, s.x, s.y, { w: Math.hypot(d.x, d.y) * long, h: thick, alpha, turn, flipX: (pick & 4) !== 0 });
  }
}
