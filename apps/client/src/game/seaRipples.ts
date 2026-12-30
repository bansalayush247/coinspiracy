// Ripples for any sea the game draws itself: the city's own sheet of water, turned the way the camera sees it. The city
// presses the sheet into its painted ground; here it lies over the sea as light and shade, which comes to the same colours.
import type Phaser from 'phaser';
import water from '../art/ground/water.webp';
import { SHEET_TILES } from '../city/groundSheets.js';
import { TILE_H, TILE_W } from './iso.js';
import { withPicture } from './pictures.js';

const KEY = 'sea-water';
const TILE_KEY = 'sea-ripples';
/** The smallest upright rectangle that repeats without a seam once the square sheet is seen at an angle. */
const REPEAT = { w: SHEET_TILES * TILE_W, h: SHEET_TILES * TILE_H } as const;

/** Turns a sheet's greys into see-through light and shade, in place: middle grey leaves what is under it alone. */
export function lightAndShade(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const grey = ((pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0)) / 3;
    const tone = grey / 127.5 - 1;
    const shade = tone > 0 ? 255 : 0;
    pixels[i] = shade;
    pixels[i + 1] = shade;
    pixels[i + 2] = shade;
    pixels[i + 3] = Math.abs(tone) * 255;
  }
}

function paintRipples(scene: Phaser.Scene): boolean {
  if (scene.textures.exists(TILE_KEY)) return true;
  const sheet = scene.textures.get(KEY).getSourceImage() as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = REPEAT.w;
  canvas.height = REPEAT.h;
  const ctx = canvas.getContext('2d');
  const pattern = ctx?.createPattern(sheet, 'repeat') ?? null;
  if (ctx === null || pattern === null) return false;
  const k = SHEET_TILES / sheet.naturalWidth;
  pattern.setTransform(new DOMMatrix([(k * TILE_W) / 2, (k * TILE_H) / 2, (-k * TILE_W) / 2, (k * TILE_H) / 2, 0, 0]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, REPEAT.w, REPEAT.h);
  const image = ctx.getImageData(0, 0, REPEAT.w, REPEAT.h);
  lightAndShade(image.data);
  ctx.putImageData(image, 0, 0);
  scene.textures.addCanvas(TILE_KEY, canvas);
  return true;
}

/** Calls `ready` with the key of the repeating ripple texture once its picture has arrived, while the scene still runs. */
export function withSeaRipples(scene: Phaser.Scene, ready: (key: string) => void): void {
  let gone = false;
  scene.events.once('shutdown', () => {
    gone = true;
  });
  withPicture(scene, KEY, water, () => !gone, () => {
    if (paintRipples(scene)) ready(TILE_KEY);
  });
}

/** Lays ripples over the sea inside `area` (world pixels) at `depth`, once their picture has arrived. */
export function laySeaRipples(scene: Phaser.Scene, area: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }, depth: number): void {
  withSeaRipples(scene, (key) => {
    scene.add.tileSprite(area.x, area.y, area.w, area.h, key).setOrigin(0).setDepth(depth).setTilePosition(area.x, area.y);
  });
}
