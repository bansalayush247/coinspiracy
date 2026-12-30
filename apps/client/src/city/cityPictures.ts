// The city's buildings, trees and lamps as pictures rendered in Blender (see tools/blender/city.py and greens.py), each
// standing exactly where its drawing does. The drawing shows until the picture has arrived.
import Phaser from 'phaser';
import { CHUNK, CITY_BUILDINGS, type CityBuilding } from '@byzantine-council/shared/city';
import places from '../art/city/places.json' with { type: 'json' };
import greenPlaces from '../art/greens/places.json' with { type: 'json' };
import { worldToScreen } from '../game/iso.js';
import { withPicture, type Place } from '../game/pictures.js';
import { drawBuilding, drawCityTree, drawFlowerBed, drawStreetLamp } from './cityArt.js';
import { gatehouseParts } from './gatehouseArt.js';
import { lotPartName } from './gullmoorArt.js';
import { flowerBedAt, greeneryAt } from './planting.js';

export { flowerBedAt, greeneryAt };

type Drawing = (g: Phaser.GameObjects.Graphics) => void;

/** A picture and where it goes, in world pixels from the foot of what it shows, or from the map's corner for a building. */
export interface Picture {
  readonly key: string;
  readonly url: string;
  readonly place: Place;
}

const URLS = import.meta.glob<string>('../art/{city,greens}/*.webp', { eager: true, query: '?url', import: 'default' });
const PLACES: Readonly<Record<'city' | 'greens', Readonly<Record<string, Place>>>> = { city: places, greens: greenPlaces };

function find(folder: 'city' | 'greens', name: string): Picture | null {
  const url = URLS[`../art/${folder}/${name}.webp`];
  const place = PLACES[folder][name];
  return url === undefined || place === undefined ? null : { key: `${folder}-${name}`, url, place };
}

/** A building's picture; null for a building that has none. */
export const pictureOf = (b: CityBuilding): Picture | null => find('city', String(b.seed));

// Shows a drawing at first, then the pictures that take its place.
function show(scene: Phaser.Scene, pictures: readonly (Picture | null)[], draw: Drawing): Phaser.GameObjects.Container {
  const root = new Phaser.GameObjects.Container(scene);
  const known = pictures.filter((p) => p !== null);
  const whole = known.length === pictures.length;
  if (!whole || known.some((p) => !scene.textures.exists(p.key))) {
    const g = new Phaser.GameObjects.Graphics(scene);
    draw(g);
    root.add(g);
  }
  if (!whole) return root;
  let missing = known.length;
  for (const { key, url } of known) {
    withPicture(scene, key, url, () => root.active, () => {
      missing--;
      if (missing > 0) return;
      root.removeAll(true);
      root.add(known.map(({ key: k, place }) => new Phaser.GameObjects.Image(scene, place.x, place.y, k).setOrigin(0).setDisplaySize(place.w, place.h)));
    });
  }
  return root;
}

/** Stands a building up in world pixels. */
export const showBuilding = (scene: Phaser.Scene, b: CityBuilding): Phaser.GameObjects.Container =>
  show(scene, [pictureOf(b)], (g) => {
    drawBuilding(g, b);
  });

/** Stands up a piece of Gullmoor or the docks by the name of its picture, in world pixels. */
export const showPiece = (scene: Phaser.Scene, name: string, draw: Drawing): Phaser.GameObjects.Container => show(scene, [find('city', name)], draw);

/** Stands up what grows or stands on a scenery tile, about its foot. */
export const showGreenery = (scene: Phaser.Scene, c: number, r: number): Phaser.GameObjects.Container =>
  show(scene, greeneryAt(c, r).map((name) => find('greens', name)), (g) => {
    drawCityTree(g, c, r);
  });

/** Plants the flower bed of a grass tile, about the tile's middle. */
export const showFlowerBed = (scene: Phaser.Scene, c: number, r: number): Phaser.GameObjects.Container =>
  show(scene, [find('greens', flowerBedAt(c, r) ?? '')], (g) => {
    const middle = worldToScreen(c + 0.5, r + 0.5);
    g.setPosition(-middle.x, -middle.y);
    drawFlowerBed(g, c, r);
  });

/** Stands up a street lamp, about its foot. */
export const showLamp = (scene: Phaser.Scene): Phaser.GameObjects.Container =>
  show(scene, [find('greens', 'lamp')], (g) => {
    drawStreetLamp(g, -0.5, -0.5);
  });

// The blocks the city is showing, and whether the ferry shows its shore, whose pictures must outlive the city itself.
const open = new Set<string>();
let held = false;

const blockOf = ({ box }: CityBuilding): string => `${String(Math.floor(box.c1 / CHUNK))},${String(Math.floor(box.r1 / CHUNK))}`;

function drop(scene: Phaser.Scene, b: CityBuilding): void {
  const names = b.kind === 'gatehouse' ? gatehouseParts(b.box).map((_, i) => lotPartName(i)) : [String(b.seed)];
  for (const key of names.map((name) => find('city', name)?.key)) if (key !== undefined && scene.textures.exists(key)) scene.textures.remove(key);
}

/** Marks a block as near, so that its buildings keep their pictures until `dropPictures`. */
export function keepPictures(block: string): void {
  open.add(block);
}

/** Lets go of the pictures of the buildings in a block that is no longer near. */
export function dropPictures(scene: Phaser.Scene, block: string): void {
  open.delete(block);
  if (held) return;
  for (const b of CITY_BUILDINGS) if (blockOf(b) === block) drop(scene, b);
}

/** Keeps every building's picture, even as the city closes, until `releasePictures`. */
export function holdPictures(): void {
  held = true;
}

/** Ends the hold: only the pictures the city is showing stay. */
export function releasePictures(scene: Phaser.Scene): void {
  if (!held) return;
  held = false;
  for (const b of CITY_BUILDINGS) if (!open.has(blockOf(b))) drop(scene, b);
}
