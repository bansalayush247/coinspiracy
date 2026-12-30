import type Phaser from 'phaser';
import { hex, rng } from './groundPaint.js';
import { mapScreenBounds } from './iso.js';
import { mix, shade, lit } from './palette.js';
import { laySeaRipples } from './seaRipples.js';

const OCEAN_DEPTH = -20;
// How far past the map a camera can see, in world pixels, on a wide screen zoomed all the way out.
const OUT_TO_SEA = 7000;

/**
 * Continues the sea past the map with gentle diagonal wave swells so the boundary stays invisible. `rippled`
 * is a map whose own sea wears the rendered ripples: they run on past its edges.
 */
export function addOcean(scene: Phaser.Scene, key: string, color: number, rippled?: { readonly width: number; readonly height: number }): Phaser.GameObjects.TileSprite {
  if (rippled !== undefined) {
    const { x, y, width, height } = mapScreenBounds(rippled.width, rippled.height);
    laySeaRipples(scene, { x: x - OUT_TO_SEA, y: y - OUT_TO_SEA, w: width + OUT_TO_SEA * 2, h: height + OUT_TO_SEA * 2 }, OCEAN_DEPTH + 1);
  }
  scene.cameras.main.setBackgroundColor(color);
  if (!scene.textures.exists(key)) {
    const size = 384;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('no 2d canvas');
    ctx.fillStyle = hex(color);
    ctx.fillRect(0, 0, size, size);

    // Subtle periodic swell shading aligned with the 2:1 isometric sea breeze.
    const img = ctx.getImageData(0, 0, size, size);
    const trough = shade(color, 0.14);
    const crest = lit(color, 0.1);
    for (let y = 0; y < size; y++) {
      const ay = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const ax = (x / size) * Math.PI * 2;
        const swell =
          Math.sin(ax * 3 + ay * 4) * 0.55 +
          Math.sin(ax * 5 - ay * 2 + 1.1) * 0.25 +
          Math.cos(ax * 2 + ay * 7) * 0.2;
        const tone = swell >= 0 ? mix(color, crest, swell * 0.22) : mix(color, trough, -swell * 0.2);
        const off = (y * size + x) * 4;
        img.data[off] = (tone >> 16) & 255;
        img.data[off + 1] = (tone >> 8) & 255;
        img.data[off + 2] = tone & 255;
        img.data[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Real ripples need no drawn ones between them.
    const strokes = rippled === undefined ? 68 : 0;
    const rand = rng(671);
    ctx.lineCap = 'round';
    for (let i = 0; i < strokes; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const width = 14 + rand() * 34;
      const drop = width * 0.18;
      const alpha = 0.04 + rand() * 0.09;
      for (const ox of [0, -size]) {
        for (const oy of [0, -size]) {
          // Cool trough undertone just beneath the crest.
          ctx.strokeStyle = `rgba(10,34,62,${String(alpha * 0.9)})`;
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(x + ox + 1, y + oy + 2.5);
          ctx.quadraticCurveTo(x + ox + width * 0.52, y + oy + drop * 0.5 + 1.2, x + ox + width + 1, y + oy + drop + 2.5);
          ctx.stroke();
          // Sunlit crest ribbon.
          ctx.strokeStyle = `rgba(205,240,248,${String(alpha)})`;
          ctx.lineWidth = 1.2 + rand() * 0.8;
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + width * 0.52, y + oy + drop * 0.5 - 1.4, x + ox + width, y + oy + drop);
          ctx.stroke();
        }
      }
    }
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.tileSprite(0, 0, 1, 1, key).setOrigin(0).setDepth(OCEAN_DEPTH);
}

export function fitOcean(ocean: Phaser.GameObjects.TileSprite, camera: Phaser.Cameras.Scene2D.Camera): void {
  const width = camera.width / camera.zoom;
  const height = camera.height / camera.zoom;
  const x = camera.scrollX + (camera.width - width) / 2 - 120;
  const y = camera.scrollY + (camera.height - height) / 2 - 120;
  ocean.setPosition(x, y).setSize(width + 240, height + 240);
  ocean.tilePositionX = x;
  ocean.tilePositionY = y;
}
