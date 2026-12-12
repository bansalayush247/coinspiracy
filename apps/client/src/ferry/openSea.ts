// The open sea under a crossing: a rippled surface that stays put in the world while the ferry sails over it, bands of
// swell rolling through it, whitecaps where they peak, sun glints, and the bank of mist between the two harbours.
import type Phaser from 'phaser';
import { ART_SCALE } from '../game/iso.js';
import { lit, mix } from '../game/palette.js';
import { quality } from '../game/quality.js';
import { BEACH_MID_SEA, BEACH_SEA } from '../game/shorePaint.js';

type G = Phaser.GameObjects.Graphics;

/** The part of the world on screen, in world pixels. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const S = ART_SCALE;
const SIZE = 512;
const MARGIN = 80;
const CELL = { x: 118, y: 46 };
const SWELL = { kx: 0.0041, ky: 0.0128, speed: 1.25, jitter: 1.5 };
const SLOPE = 0.2;
const GLINT_CELL = 150;
const CREST = 0x8fd0de;
const TROUGH = 0x0f3f63;
const FOAM = 0xf4fbfb;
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
  const at = (i: number, j: number): number => hash((((i % nx) + nx) % nx) + seed * 17.3, (((j % ny) + ny) % ny) + seed * 5.9);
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
  readonly #waves: G;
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
    this.#waves = scene.add.graphics().setDepth(0.3);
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
      tile.tilePositionX = x - dx;
      tile.tilePositionY = y - dy;
    };
    lay(this.#base, t * 5, t * 2.5);
    lay(this.#near, t * 17, t * 8);
    lay(this.#far, -t * 11, t * 9);
    const g = this.#waves;
    g.clear();
    this.#crests(g, x, y, w, h, t);
    this.#glints(g, x, y, w, h, t);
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

  // Wave crests held to a jittered grid in the world, each rising and breaking as a band of swell rolls under it.
  #crests(g: G, x: number, y: number, w: number, h: number, t: number): void {
    const step = quality.current === 'low' ? 1.5 : 1;
    const cx = CELL.x * step;
    const cy = CELL.y * step;
    for (let j = Math.floor(y / cy); j <= Math.ceil((y + h) / cy); j++) {
      for (let i = Math.floor(x / cx) - 1; i <= Math.ceil((x + w) / cx); i++) {
        const r = hash(i, j);
        if (r < 0.16) continue;
        const px = (i + (j % 2 === 0 ? 0 : 0.5) + (hash(j, i) - 0.5) * 0.8) * cx;
        const py = (j + (hash(i + 9, j) - 0.5) * 0.9) * cy;
        const phase = px * SWELL.kx + py * SWELL.ky - t * SWELL.speed + (r - 0.5) * SWELL.jitter;
        const lift = Math.sin(phase);
        if (lift < 0) continue;
        const ride = -Math.cos(phase) * 9;
        const len = (30 + 62 * r) * (0.55 + 0.45 * lift);
        const ax = px - ride * 0.9;
        const ay = py - ride * 0.5;
        lens(g, ax + 2, ay + 4.5 * S * (0.5 + 0.5 * r), len * 1.08, 4.4 * S, TROUGH, 0.26 * lift);
        lens(g, ax, ay, len, 3 * S, CREST, 0.3 * lift);
        const cap = (lift - 0.78) / 0.22;
        if (cap > 0 && r > 0.62) lens(g, ax - len * 0.06, ay - 0.8 * S, len * 0.5, 2 * S, FOAM, 0.62 * cap);
      }
    }
  }

  // Sun glints that flash on and off across the water.
  #glints(g: G, x: number, y: number, w: number, h: number, t: number): void {
    for (let j = Math.floor(y / GLINT_CELL); j <= Math.ceil((y + h) / GLINT_CELL); j++) {
      for (let i = Math.floor(x / GLINT_CELL); i <= Math.ceil((x + w) / GLINT_CELL); i++) {
        const beat = t * 0.8 + hash(i, j) * 7;
        const slot = Math.floor(beat);
        const flash = Math.sin((beat - slot) * Math.PI) ** 6;
        if (flash < 0.05) continue;
        const px = (i + hash(i + slot, j)) * GLINT_CELL;
        const py = (j + hash(i, j + slot)) * GLINT_CELL;
        g.fillStyle(0xffffff, 0.75 * flash);
        g.fillEllipse(px, py, 7 * S * flash, 1.3 * S, 8);
        g.fillEllipse(px, py, 1.5 * S, 3.6 * S * flash, 8);
      }
    }
  }
}

// A wave seen from above: a thin blade, thick in the middle and pointed at both ends, bowed along its length.
function lens(g: G, x: number, y: number, len: number, thick: number, color: number, alpha: number): void {
  if (alpha < 0.01) return;
  const steps = 6;
  g.fillStyle(color, alpha);
  let px = 0;
  let top = 0;
  let bottom = 0;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const arch = Math.sin(k * Math.PI);
    const qx = x + (k - 0.5) * len;
    const mid = y + (k - 0.5) * len * SLOPE - arch * len * 0.07;
    const qTop = mid - (arch * thick) / 2;
    const qBottom = mid + (arch * thick) / 2;
    if (i > 0) {
      g.fillTriangle(px, top, qx, qTop, qx, qBottom);
      g.fillTriangle(px, top, qx, qBottom, px, bottom);
    }
    px = qx;
    top = qTop;
    bottom = qBottom;
  }
}
