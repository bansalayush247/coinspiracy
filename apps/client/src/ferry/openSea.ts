// The open sea under a crossing: a rippled surface that stays put in the world while the ferry sails over it, bands of
// swell rolling through it, foam where they peak, sun glitter, and the bank of mist between the two harbours.
import type Phaser from 'phaser';
import { lit, mix } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { FoamPieces } from '../game/seaFoam.js';
import { withSeaRipples } from '../game/seaRipples.js';
import { BEACH_MID_SEA, BEACH_SEA } from '../game/shorePaint.js';

type G = Phaser.GameObjects.Graphics;

/** The part of the world on screen, in world pixels. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const SIZE = 512;
const MARGIN = 80;
// Waves: a jittered grid of them, sized in world pixels, and the share that is breaking.
const CELL = { x: 210, y: 84 };
const WAVE = { long: 150, longer: 150, thick: 38, thicker: 32, slope: 0.2, alpha: 0.42 };
// The few waves that break: how high the swell must lift them, and the size and strength of the foam on their tops.
const CAPS = { share: 0.12, from: 0.55, long: 60, longer: 70, high: 12, higher: 9, alpha: 0.42 };
const SWELL = { kx: 0.0041, ky: 0.0128, speed: 1.25, jitter: 1.5 };
// Sunlight on the ripples: patches of fine specks that come and go, and how much of the sea has any at a time.
const GLITTER = { x: 290, y: 150, long: 230, high: 62, pace: 0.55, alpha: 0.8, share: 0.55 };
// The two layers of real ripples slide over each other, one of them larger.
const RIPPLES = { near: 0.6, far: 0.45, larger: 1.7 };
const CREST = 0x8fd0de;
const TROUGH = 0x0f3f63;
const MIST = 0xdfecf0;
const MIST_SCALE = { x: 5, y: 3.2 };

const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};

// Value noise on an nx by ny grid that wraps at the texture's edges, so the texture tiles without seams.
function wrapNoise(seed: number, nx: number, ny: number): (u: number, v: number) => number {
  const knots = Float64Array.from({ length: nx * ny }, (_, k) => hash((k % nx) + seed * 17.3, Math.floor(k / nx) + seed * 5.9));
  const at = (i: number, j: number): number => knots[(((j % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx)] ?? 0;
  return (u, v) => {
    const x = u * nx;
    const y = v * ny;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = smooth(x - i);
    const fy = smooth(y - j);
    const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
    const bottom = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

// Paints a texture pixel by pixel once; `pixel` returns a colour and an opacity for a spot given in 0..1.
function paintTexture(scene: Phaser.Scene, key: string, pixel: (u: number, v: number) => readonly [number, number]): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [color, alpha] = pixel(x / SIZE, y / SIZE);
      const off = (y * SIZE + x) * 4;
      img.data[off] = (color >> 16) & 255;
      img.data[off + 1] = (color >> 8) & 255;
      img.data[off + 2] = color & 255;
      img.data[off + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  scene.textures.addCanvas(key, canvas);
}

// Broad patches of lighter and darker water, as a breeze leaves them.
function paintBase(scene: Phaser.Scene): void {
  const broad = wrapNoise(3, 3, 5);
  const fine = wrapNoise(8, 9, 17);
  paintTexture(scene, 'ferry-sea', (u, v) => {
    const n = broad(u, v) * 0.7 + fine(u, v) * 0.3;
    return [n > 0.5 ? mix(BEACH_SEA, BEACH_MID_SEA, (n - 0.5) * 1.1) : mix(BEACH_SEA, TROUGH, (0.5 - n) * 0.7), 1];
  });
}

// Thin, wandering lines of light on the ripples, flattened the way the camera sees them.
function paintRipples(scene: Phaser.Scene, key: string, seed: number, nx: number, ny: number, strength: number): void {
  const warpU = wrapNoise(seed + 1, nx, ny);
  const warpV = wrapNoise(seed + 2, nx, ny);
  const web = wrapNoise(seed, nx, ny);
  const patch = wrapNoise(seed + 3, 3, 5);
  paintTexture(scene, key, (u, v) => {
    const n = web(u + (warpU(u, v) - 0.5) * 0.09, v + (warpV(u, v) - 0.5) * 0.05);
    const line = smooth(1 - Math.abs(n - 0.5) * 13);
    return [lit(CREST, 0.25), line * strength * (0.25 + 0.75 * smooth(patch(u, v) * 1.6 - 0.3))];
  });
}

// Soft banks of fog, thick in some places and torn in others.
function paintMist(scene: Phaser.Scene): void {
  const broad = wrapNoise(41, 7, 9);
  const mid = wrapNoise(42, 15, 19);
  const fine = wrapNoise(43, 34, 43);
  paintTexture(scene, 'ferry-mist', (u, v) => [0xf2f8f9, smooth((broad(u, v) * 0.55 + mid(u, v) * 0.3 + fine(u, v) * 0.15 - 0.22) * 1.7)]);
}

/** The sea of a crossing, with the mist that hides the change from one harbour to the next. */
export class OpenSea {
  readonly #base: Phaser.GameObjects.TileSprite;
  readonly #near: Phaser.GameObjects.TileSprite;
  readonly #far: Phaser.GameObjects.TileSprite;
  readonly #waves: FoamPieces;
  readonly #fog: Phaser.GameObjects.TileSprite;
  readonly #veil: G;

  constructor(scene: Phaser.Scene) {
    scene.cameras.main.setBackgroundColor(BEACH_SEA);
    paintBase(scene);
    paintRipples(scene, 'ferry-ripple-a', 11, 8, 23, 0.16);
    paintRipples(scene, 'ferry-ripple-b', 23, 13, 36, 0.13);
    paintMist(scene);
    const tiles = (key: string, depth: number): Phaser.GameObjects.TileSprite => scene.add.tileSprite(0, 0, 1, 1, key).setOrigin(0).setDepth(depth);
    this.#base = tiles('ferry-sea', 0);
    this.#near = tiles('ferry-ripple-a', 0.1);
    this.#far = tiles('ferry-ripple-b', 0.2);
    this.#waves = new FoamPieces(scene);
    scene.add.existing(this.#waves.root.setDepth(0.3));
    withSeaRipples(scene, (key) => {
      this.#near.setTexture(key).setAlpha(RIPPLES.near);
      this.#far.setTexture(key).setTileScale(RIPPLES.larger).setAlpha(RIPPLES.far);
    });
    this.#fog = tiles('ferry-mist', 20).setTileScale(MIST_SCALE.x, MIST_SCALE.y).setVisible(false);
    this.#veil = scene.add.graphics().setDepth(21);
  }

  /** How high the swell lifts the water at a spot in world pixels, -1 to 1. */
  swell(x: number, y: number, t: number): number {
    return Math.sin(x * SWELL.kx + y * SWELL.ky - t * SWELL.speed);
  }

  /** Draws the sea over the whole view at `t` seconds, with the mist at `mist` (0 clear, 1 nothing but white). */
  draw(view: View, t: number, mist: number): void {
    const x = view.x - MARGIN;
    const y = view.y - MARGIN;
    const w = view.width + MARGIN * 2;
    const h = view.height + MARGIN * 2;
    const lay = (tile: Phaser.GameObjects.TileSprite, dx: number, dy: number): void => {
      tile.setPosition(x, y).setSize(w, h);
      tile.tilePositionX = (x - dx) / tile.tileScaleX;
      tile.tilePositionY = (y - dy) / tile.tileScaleY;
    };
    lay(this.#base, t * 5, t * 2.5);
    lay(this.#near, t * 17, t * 8);
    lay(this.#far, -t * 11, t * 9);
    this.#waves.clear();
    this.#crests(x, y, w, h, t);
    this.#glitter(x, y, w, h, t);
    this.#fog.setVisible(mist > 0);
    this.#veil.clear();
    if (mist <= 0) return;
    this.#fog.setPosition(x, y).setSize(w, h);
    this.#fog.tilePositionX = (x - t * 60) / MIST_SCALE.x;
    this.#fog.tilePositionY = (y - t * 14) / MIST_SCALE.y;
    this.#fog.setAlpha(Math.min(1, mist * 1.5));
    this.#veil.fillStyle(MIST, mist ** 1.6);
    this.#veil.fillRect(x, y, w, h);
  }

  // Waves held to a jittered grid in the world, each rising and sinking as a band of swell rolls under it.
  #crests(x: number, y: number, w: number, h: number, t: number): void {
    const step = quality.current === 'low' ? 1.4 : 1;
    const cx = CELL.x * step;
    const cy = CELL.y * step;
    for (let j = Math.floor(y / cy) - 1; j <= Math.ceil((y + h) / cy); j++) {
      for (let i = Math.floor(x / cx) - 1; i <= Math.ceil((x + w) / cx); i++) {
        const r = hash(i, j);
        const px = (i + (j % 2 === 0 ? 0 : 0.5) + (hash(j, i) - 0.5) * 0.8) * cx;
        const py = (j + (hash(i + 9, j) - 0.5) * 0.9) * cy;
        const phase = px * SWELL.kx + py * SWELL.ky - t * SWELL.speed + (r - 0.5) * SWELL.jitter;
        const lift = Math.sin(phase);
        if (lift < 0) continue;
        const ride = -Math.cos(phase) * 9;
        const size = hash(i + 4, j + 7);
        const ax = px - ride * 0.9;
        const ay = py - ride * 0.5;
        const turn = WAVE.slope * (0.5 + hash(j + 3, i));
        const shape = Math.floor(r * 64);
        // Only the odd shapes have foam of their own.
        this.#waves.lay('ripple', shape & ~1, ax, ay, {
          w: (WAVE.long + WAVE.longer * size) * (0.7 + 0.3 * lift),
          h: WAVE.thick + WAVE.thicker * size,
          alpha: WAVE.alpha * lift ** 1.3 * (0.5 + 0.5 * r),
          turn,
          flipX: (shape & 8) !== 0,
        });
        const cap = (lift - CAPS.from) / (1 - CAPS.from);
        if (cap <= 0 || hash(i + 2, j + 5) > CAPS.share) continue;
        const thin = 1.2 + 2 * (1 - cap);
        this.#waves.lay('wash', shape, ax, ay - 3, { w: CAPS.long + CAPS.longer * size, h: CAPS.high + CAPS.higher * size, alpha: CAPS.alpha * cap, turn, flipX: (shape & 4) !== 0 }, thin);
      }
    }
  }

  // Sunlight broken up by the ripples: fine specks that flicker in one patch of water, then in another.
  #glitter(x: number, y: number, w: number, h: number, t: number): void {
    for (let j = Math.floor(y / GLITTER.y) - 1; j <= Math.ceil((y + h) / GLITTER.y); j++) {
      for (let i = Math.floor(x / GLITTER.x) - 1; i <= Math.ceil((x + w) / GLITTER.x); i++) {
        const beat = t * GLITTER.pace * (0.7 + 0.6 * hash(j, i)) + hash(i, j) * 7;
        const slot = Math.floor(beat);
        const r = hash(i + slot * 3, j + slot);
        if (r > GLITTER.share) continue;
        const size = 0.6 + 0.8 * hash(i + slot, j);
        const flash = Math.sin((beat - slot) * Math.PI) ** 2;
        this.#waves.lay('glitter', Math.floor(r * 977), (i + hash(i + slot, j)) * GLITTER.x, (j + hash(i, j + slot)) * GLITTER.y, { w: GLITTER.long * size, h: GLITTER.high * size, alpha: GLITTER.alpha * flash, turn: 0.1 });
      }
    }
  }
}
