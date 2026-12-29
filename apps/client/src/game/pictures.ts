// Rendered pictures of things the game can also draw itself. A drawing stands in until its picture has arrived, and
// stays if it never does, so a slow or offline player always sees the whole world.
import type Phaser from 'phaser';

/** Where a picture goes, in world pixels: its top left corner and its size. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const waiting = new Map<string, Promise<HTMLImageElement | null>>();

function fetched(url: string): Promise<HTMLImageElement | null> {
  const known = waiting.get(url);
  if (known !== undefined) return known;
  const image = new Image();
  image.src = url;
  // Decoded before it is used, so a big picture never holds up a frame.
  const coming = image.decode().then(
    () => image,
    () => null,
  );
  waiting.set(url, coming);
  // Not kept once it has arrived: the browser's own cache answers next time, and a failed one may be tried again.
  void coming.finally(() => waiting.delete(url));
  return coming;
}

/**
 * Calls `ready` once the picture at `url` can be drawn under the texture `key`: at once if it already can, and never if
 * it cannot be had or `wanted` says by then that nobody needs it any more.
 */
export function withPicture(scene: Phaser.Scene, key: string, url: string, wanted: () => boolean, ready: () => void): void {
  if (scene.textures.exists(key)) {
    ready();
    return;
  }
  void fetched(url).then((image) => {
    if (image === null || !wanted()) return;
    if (!scene.textures.exists(key)) scene.textures.addImage(key, image);
    ready();
  });
}
