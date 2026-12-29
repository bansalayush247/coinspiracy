// The explorer islands as pictures rendered in Blender (see tools/blender/islands.py): each island's ground, and a sheet
// with its building and every piece of every prop, standing exactly where the drawings do. The drawings show until both
// pictures of an island have arrived.
import Phaser from 'phaser';
import places from '../art/islands/places.json' with { type: 'json' };
import { withPicture, type Place } from '../game/pictures.js';
import type { IslandPropKind } from './islandLayout.js';
import type { PreviewIslandId } from './islandObjectives.js';

/** A piece on an island's sheet: its corner and size there, then its corner in the world, all in pixels. */
export type SheetPiece = readonly number[];

/** One island's two pictures and where everything on them goes, in world pixels. */
export interface IslandPictures {
  readonly ground: { readonly key: string; readonly url: string; readonly place: Place };
  readonly sheet: { readonly key: string; readonly url: string };
  readonly pieces: Readonly<Record<string, SheetPiece>>;
}

/** The name of the main building on an island's sheet. */
export const BUILDING_PIECE = 'building';

// Asked for only when needed, since the tools that read the drawings run where there is no Vite.
const urls = (): Readonly<Record<string, string>> => import.meta.glob<string>('../art/islands/*.webp', { eager: true, query: '?url', import: 'default' });
const PLACES: Readonly<Partial<Record<string, { readonly ground: Place; readonly pieces: Readonly<Record<string, SheetPiece>> }>>> = places;
const KEY = 'island-';
const CORAL_ALPHA = 0.6;

/** The name on the sheet of a prop's piece: the prop's place in the island's list, and the piece's in the prop. */
export const pieceName = (prop: number, piece: number): string => `${String(prop)}-${String(piece)}`;

/** An island's pictures; null for one that has none. */
export function islandPictures(island: PreviewIslandId): IslandPictures | null {
  const [ground, sheet, place] = [urls()[`../art/islands/${island}-ground.webp`], urls()[`../art/islands/${island}-props.webp`], PLACES[island]];
  if (ground === undefined || sheet === undefined || place === undefined) return null;
  return { ground: { key: `${KEY}${island}-ground`, url: ground, place: place.ground }, sheet: { key: `${KEY}${island}-props`, url: sheet }, pieces: place.pieces };
}

/** Calls `ready` with an island's pictures once both can be drawn; never if they cannot, or if `wanted` says no by then. */
export function withIslandPictures(scene: Phaser.Scene, island: PreviewIslandId, wanted: () => boolean, ready: (pictures: IslandPictures) => void): void {
  const pictures = islandPictures(island);
  if (pictures === null) return;
  const { ground, sheet, pieces } = pictures;
  let missing = 2;
  const arrived = (): void => {
    missing--;
    if (missing > 0) return;
    const texture = scene.textures.get(sheet.key);
    for (const [name, [x = 0, y = 0, w = 0, h = 0]] of Object.entries(pieces)) if (!texture.has(name)) texture.add(name, 0, x, y, w, h);
    ready(pictures);
  };
  withPicture(scene, ground.key, ground.url, wanted, arrived);
  withPicture(scene, sheet.key, sheet.url, wanted, arrived);
}

/** An island's ground as a picture in the world. */
export function groundImage(scene: Phaser.Scene, { ground: { key, place } }: IslandPictures): Phaser.GameObjects.Image {
  return new Phaser.GameObjects.Image(scene, place.x, place.y, key).setOrigin(0).setDisplaySize(place.w, place.h);
}

/** One piece of an island's sheet standing in the world; null for what is painted into the ground. */
export function pieceImage(scene: Phaser.Scene, { sheet, pieces }: IslandPictures, name: string): Phaser.GameObjects.Image | null {
  const piece = pieces[name];
  if (piece === undefined) return null;
  return new Phaser.GameObjects.Image(scene, piece[4] ?? 0, piece[5] ?? 0, sheet.key, name).setOrigin(0);
}

/** One piece of a prop standing in the world; coral shows through the water over it. */
export function propImage(scene: Phaser.Scene, pictures: IslandPictures, kind: IslandPropKind, prop: number, piece: number): Phaser.GameObjects.Image | null {
  const image = pieceImage(scene, pictures, pieceName(prop, piece));
  return kind === 'coral' ? (image?.setAlpha(CORAL_ALPHA) ?? null) : image;
}

/** Lets go of the pictures of every island but the one in view. */
export function dropIslandPictures(scene: Phaser.Scene, except: PreviewIslandId): void {
  for (const key of scene.textures.getTextureKeys()) if (key.startsWith(KEY) && !key.startsWith(`${KEY}${except}-`)) scene.textures.remove(key);
}
