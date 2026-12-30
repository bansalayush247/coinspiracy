// The sides of bridges and piers as rendered pictures (see tools/blender/bridges.py), all on one sheet. Until the sheet
// arrives, or for a piece it does not have, the drawn side stands in.
import Phaser from 'phaser';
import type { CitadelMap } from '@byzantine-council/shared';
import sheet from '../art/bridges/bridges.json' with { type: 'json' };
import { bridgeEdges, bridgeSideDepth, drawBridgeEdge, type BridgeEdge, type BridgeSide } from './bridgeArt.js';
import { ART_SCALE, worldToScreen } from './iso.js';
import { P } from './isoShapes.js';
import { withPicture } from './pictures.js';

const KEY = 'bridges';
// How many looks a plain stretch of timber railing has, so a long pier does not repeat itself.
const LOOKS = 3;
// Each piece's corner and size on the sheet, and how far from its tile's corner it goes, in sheet pixels.
const FRAMES: Readonly<Partial<Record<string, readonly number[]>>> = sheet.frames;

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/bridges/*.webp', { eager: true, query: '?url', import: 'default' });

/** The name of the picture of one side of a bridge or pier tile; null for one that is only drawn. */
export function bridgePictureName(c: number, r: number, { side, kind, lantern, stops }: BridgeEdge): string | null {
  const ends = kind === 'road' ? (lantern === true ? 'start' : lantern) : stops;
  const post = kind === 'road' ? '' : lantern === false ? 'plain-' : 'lamp-';
  const look = kind === 'timber' && lantern === false && stops === false ? `-${String((c + r) % LOOKS)}` : '';
  const name = `${kind}-${side}-${post}${ends === false ? 'none' : ends}${look}`;
  return name in FRAMES ? name : null;
}

/** Stands one side of a bridge or pier tile up in world pixels. */
export function showBridgeEdge(scene: Phaser.Scene, c: number, r: number, edge: BridgeEdge): Phaser.GameObjects.Container {
  const root = new Phaser.GameObjects.Container(scene);
  const name = bridgePictureName(c, r, edge);
  const url = urls()['../art/bridges/bridges.webp'];
  const [x = 0, y = 0, w = 1, h = 1, dx = 0, dy = 0] = (name === null ? undefined : FRAMES[name]) ?? [];
  if (name === null || url === undefined || !scene.textures.exists(KEY)) {
    const g = new Phaser.GameObjects.Graphics(scene);
    drawBridgeEdge(g, c, r, edge.side, edge.kind, edge.lantern, edge.stops);
    root.add(g);
  }
  if (name === null || url === undefined) return root;
  let gone = false;
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    gone = true;
  });
  withPicture(scene, KEY, url, () => !gone, () => {
    const texture = scene.textures.get(KEY);
    if (!texture.has(name)) texture.add(name, 0, x, y, w, h);
    const corner = worldToScreen(c, r);
    root.removeAll(true);
    root.add(new Phaser.GameObjects.Image(scene, corner.x + dx / sheet.scale, corner.y + dy / sheet.scale, KEY, name).setOrigin(0).setScale(1 / sheet.scale));
  });
  return root;
}

/** Stands every railing of one bridge or pier tile on a scene's layer, telling `onAdd` the box each may cover. */
export function addBridgePropsForTile(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Layer,
  map: CitadelMap,
  c: number,
  r: number,
  exclude?: (c: number, r: number, side: BridgeSide) => boolean,
  onAdd?: (g: Phaser.GameObjects.Container, minX: number, maxX: number, minY: number, maxY: number) => void,
): void {
  for (const edge of bridgeEdges(map, c, r, exclude)) {
    const g = showBridgeEdge(scene, c, r, edge).setDepth(bridgeSideDepth(c, r, edge.side));
    layer.add(g);
    const mid = P(c + 0.5, r + 0.5);
    onAdd?.(g, mid.x - 84 * ART_SCALE, mid.x + 84 * ART_SCALE, mid.y - 64 * ART_SCALE, mid.y + 44 * ART_SCALE);
  }
}
