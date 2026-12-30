// The ferry stops' timber and iron as rendered pictures (see tools/blender/docks.py): the piers' decks, the kit that stands
// on them, and the departures board without its words. Until the sheet arrives the drawings stand in.
import Phaser from 'phaser';
import sheet from '../art/docks/docks.json' with { type: 'json' };
import { withPicture } from '../game/pictures.js';

/** A piece on the docks' sheet. */
export type DockPiece = 'city-deck' | 'city-kit' | 'island-deck' | 'island-kit' | 'board';

/** Where a piece is on the sheet: its corner and size there, then how far from its origin its corner goes, in sheet pixels. */
export const DOCK_PIECES: Readonly<Record<DockPiece, readonly number[]>> = sheet.pieces;
/** Sheet pixels to a world pixel. */
export const DOCK_SCALE = sheet.scale;

const KEY = 'docks';

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/docks/*.webp', { eager: true, query: '?url', import: 'default' });

/**
 * A piece of a ferry stop in a container of its own, as `draw` draws it until its picture is there. `origin` is where the
 * piece's own origin lies in what `draw` draws: a pier's north-west corner at deck height, or the foot of the board.
 */
export function dockPiece(scene: Phaser.Scene, piece: DockPiece, origin: { readonly x: number; readonly y: number }, draw: (g: Phaser.GameObjects.Graphics) => void): Phaser.GameObjects.Container {
  const drawing = new Phaser.GameObjects.Graphics(scene);
  const root = new Phaser.GameObjects.Container(scene, 0, 0, [drawing]);
  draw(drawing);
  let gone = false;
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    gone = true;
  });
  const url = urls()['../art/docks/docks.webp'];
  if (url !== undefined) {
    withPicture(scene, KEY, url, () => !gone, () => {
      const [x = 0, y = 0, w = 1, h = 1, dx = 0, dy = 0] = DOCK_PIECES[piece];
      const texture = scene.textures.get(KEY);
      if (!texture.has(piece)) texture.add(piece, 0, x, y, w, h);
      root.add(new Phaser.GameObjects.Image(scene, origin.x + dx / DOCK_SCALE, origin.y + dy / DOCK_SCALE, KEY, piece).setOrigin(0).setScale(1 / DOCK_SCALE));
      drawing.destroy();
    });
  }
  return root;
}
