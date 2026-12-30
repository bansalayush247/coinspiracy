// The live flames on Beach Town's torches: one short loop of fire painted once, with every torch at its own point in it.
import Phaser from 'phaser';

/** The painted loop: the size of one frame in pixels, and how many there are. */
export const FLAME = { w: 48, h: 88, frames: 18 } as const;

const TEXTURE = 'torch-flame';
// How long the loop takes, and how large a flame is in world pixels.
const LOOP_MS = 1150;
const SIZE = { w: 40, h: 58 };
// How far below the middle of the bowl a flame is rooted, in world pixels, so that its foot is hidden in the bowl.
const ROOTED = 5;
// From the ragged cool edge to the heart of the fire: how hot, and the colour there.
const HEAT = [
  [0, 196, 44, 8],
  [0.3, 236, 92, 18],
  [0.55, 255, 158, 48],
  [0.8, 255, 218, 122],
  [1, 255, 248, 222],
] as const;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => clamp(v) ** 2 * (3 - 2 * clamp(v));

// How many cells of turbulence rise past in one loop; whole numbers, so its end meets its beginning.
const RISE = { slow: 3, quick: 7 };

// The same number between 0 and 1 for the same cell, every `every` cells up.
function cell(x: number, y: number, every: number): number {
  const v = Math.sin(x * 127.1 + (((y % every) + every) % every) * 311.7 + every * 17.3) * 43758.5453;
  return v - Math.floor(v);
}

function turbulence(x: number, y: number, every: number): number {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [kx, ky] = [smooth(x - x0), smooth(y - y0)];
  const row = (j: number): number => cell(x0, j, every) * (1 - kx) + cell(x0 + 1, j, every) * kx;
  return row(y0) * (1 - ky) + row(y0 + 1) * ky;
}

// How hot the fire is at `u` across (-1 to 1) and `v` up (0 to 1), at `t` of the loop, from 0 to 1.
function heatAt(u: number, v: number, t: number): number {
  const slow = (x: number): number => turbulence(x, v * 2.2 - t * RISE.slow, RISE.slow) - 0.5;
  const sway = 0.75 * v ** 1.2 * slow(9.5);
  const wide = 1.3 * (v + 0.1) ** 0.5 * (1 - 0.86 * v) ** 0.9;
  const across = Math.abs(u - sway) / Math.max(0.02, wide);
  const torn = 1.7 * slow(u * 2.4 + 3) + 1.5 * (turbulence(u * 3.7 + 7, v * 4.2 - t * RISE.quick, RISE.quick) - 0.5);
  return clamp((1 - across) * 1.2 + torn * (0.1 + 1.1 * v) - 0.95 * v ** 1.7) * smooth((1 - v) * 7);
}

/** Paints the loop, frame beside frame, as straight-alpha pixels. */
export function paintFlames(): Uint8ClampedArray<ArrayBuffer> {
  const { w, h, frames } = FLAME;
  const out = new Uint8ClampedArray(w * frames * h * 4);
  for (let f = 0; f < frames; f++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = 1 - (y + 0.5) / h;
        const heat = heatAt(((x + 0.5) / w) * 2 - 1, v, f / frames);
        if (heat <= 0) continue;
        const hot = heat * (1 - 0.42 * v);
        const next = Math.max(1, HEAT.findIndex(([at]) => at >= hot));
        const [a, b] = [HEAT[next - 1] ?? HEAT[0], HEAT[next] ?? HEAT[4]];
        const k = clamp((hot - a[0]) / (b[0] - a[0]));
        const i = (y * w * frames + f * w + x) * 4;
        out[i] = a[1] + (b[1] - a[1]) * k;
        out[i + 1] = a[2] + (b[2] - a[2]) * k;
        out[i + 2] = a[3] + (b[3] - a[3]) * k;
        out[i + 3] = 245 * smooth(heat * 2.4) * smooth((v + 0.04) * 9);
      }
    }
  }
  return out;
}

function ensureTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEXTURE)) return;
  const canvas = document.createElement('canvas');
  canvas.width = FLAME.w * FLAME.frames;
  canvas.height = FLAME.h;
  canvas.getContext('2d')?.putImageData(new ImageData(paintFlames(), canvas.width, canvas.height), 0, 0);
  const texture = scene.textures.addCanvas(TEXTURE, canvas);
  for (let f = 0; f < FLAME.frames; f++) texture?.add(f, 0, f * FLAME.w, 0, FLAME.w, FLAME.h);
}

/** Every flame in Beach Town. Light them, then call `update` every frame; with reduced motion they stand still. */
export class TorchFlames {
  readonly #flames: { readonly image: Phaser.GameObjects.Image; readonly phase: number }[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly still: boolean,
  ) {
    ensureTexture(scene);
  }

  /** Lights a flame in a bowl at a point in world pixels, sorted among its neighbours by `depth`. */
  light(x: number, y: number, depth: number): Phaser.GameObjects.Image {
    const n = this.#flames.length;
    const phase = (n * 0.381966) % 1;
    const image = new Phaser.GameObjects.Image(this.scene, x, y + ROOTED, TEXTURE, Math.floor(phase * FLAME.frames))
      .setOrigin(0.5, 1)
      .setDisplaySize(SIZE.w * (0.92 + 0.05 * (n % 4)), SIZE.h * (0.9 + 0.06 * (n % 3)))
      .setFlipX(n % 2 === 1)
      .setDepth(depth);
    this.#flames.push({ image, phase });
    return image;
  }

  /** Moves every flame on; `lean` is how hard the wind pushes them over. */
  update(timeMs: number, lean: number): void {
    if (this.still) return;
    for (const { image, phase } of this.#flames) {
      const at = timeMs / LOOP_MS + phase;
      image.setFrame(Math.floor((at - Math.floor(at)) * FLAME.frames));
      image.setRotation(0.13 * lean + 0.05 * Math.sin(at * 2.3 + phase * 9));
    }
  }
}
