// The light water over the sand around a coast, as the ferry sees it lying on the open sea.
import { TILE_H, TILE_W } from '../game/iso.js';
import type { Ctx } from '../game/groundPaint.js';
import { coastalCaustic, coastalWaterColor, seabedRipple } from '../game/shorePaint.js';

/** Tilts a canvas measured in tiles as the world is seen, with world pixel `left`, `top` in its corner. */
export function tiltToWorld(ctx: Ctx, left: number, top: number, scale: number): void {
  ctx.setTransform((TILE_W / 2) * scale, (TILE_H / 2) * scale, (-TILE_W / 2) * scale, (TILE_H / 2) * scale, -left * scale, -top * scale);
}

/** Paints one pixel to a tile from `c0`, `r0`, paler the nearer the shore that `distanceAt` measures to, in tiles. */
export function renderShelfWater(canvas: HTMLCanvasElement, c0: number, r0: number, distanceAt: (x: number, y: number) => number): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let j = 0; j < canvas.height; j++) {
    const y = r0 + j + 0.5;
    for (let i = 0; i < canvas.width; i++) {
      const x = c0 + i + 0.5;
      const eff = Math.max(0, distanceAt(x, y) + seabedRipple(x, y) * 0.4);
      const fade = Math.max(0, Math.min(1, 1 - (eff - 0.1) / 4.2));
      if (fade <= 0.01) continue;
      const depth = Math.max(0, Math.min(1, eff / 4.5));
      const shallow = Math.max(0, Math.min(1, 1 - eff / 3.1));
      const col = coastalWaterColor(depth, shallow, coastalCaustic(x, y));
      const off = (j * canvas.width + i) * 4;
      img.data[off] = (col >> 16) & 255;
      img.data[off + 1] = (col >> 8) & 255;
      img.data[off + 2] = col & 255;
      img.data[off + 3] = Math.round(235 * Math.pow(fade, 0.72));
    }
  }
  ctx.putImageData(img, 0, 0);
}
