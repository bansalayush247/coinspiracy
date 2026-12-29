// The city's buildings, trees and lamps as pictures rendered in Blender (see tools/blender/city.py and greens.py), each
// standing exactly where its drawing does. The drawing shows until the picture has arrived.
import Phaser from 'phaser';
import { CHUNK, CITY_BUILDINGS, type CityBuilding } from '@byzantine-council/shared/city';
import places from '../art/city/places.json' with { type: 'json' };
import greenPlaces from '../art/greens/places.json' with { type: 'json' };
import { withPicture, type Place } from '../game/pictures.js';
import { cityTreeKind, drawBuilding, drawCityTree, drawStreetLamp, streetTree } from './cityArt.js';

type Drawing = (g: Phaser.GameObjects.Graphics) => void;

/** A picture and where it goes, in world pixels from the foot of what it shows, or from the map's corner for a building. */
export interface Picture {
  readonly key: string;
  readonly url: string;
  readonly place: Place;
}

const URLS = import.meta.glob<string>('../art/{city,greens}/*.webp', { eager: true, query: '?url', import: 'default' });
const PLACES: Readonly<Record<'city' | 'greens', Readonly<Record<string, Place>>>> = { city: places, greens: greenPlaces };
const PINK = 0xf7a8c0;
const WHITE = 0xfff2f4;
const CORAL = 0xff7f6a;

function find(folder: 'city' | 'greens', name: string): Picture | null {
  const url = URLS[`../art/${folder}/${name}.webp`];
  const place = PLACES[folder][name];
  return url === undefined || place === undefined ? null : { key: `${folder}-${name}`, url, place };
}

/** A building's picture; null for a building that has none. */
export const pictureOf = (b: CityBuilding): Picture | null => find('city', String(b.seed));

/** The names of the pictures that make up what grows or stands on a scenery tile, from the ground up. */
export function greeneryAt(c: number, r: number): readonly string[] {
  const kind = cityTreeKind(c, r);
  const seed = c * 31 + r * 17;
  if (kind === 'palm') return [`palm-${String((c * 13 + r * 7) % 4)}`];
  if (kind === 'rock') return [`rock-${String((c + r) % 2)}`];
  if (kind !== 'street' && kind !== 'park') return [kind === CORAL ? 'umbrella-coral' : 'umbrella-teal'];
  const { kind: tree, bloom } = streetTree(seed);
  const green = String(seed % 3);
  const half = String(Math.floor(seed / 3) % 2);
  const grown = tree !== 'broad' ? `${tree}-${green}` : bloom === null ? `broad-${green}-${half}` : bloom.color === PINK ? `pink-${half}` : bloom.color === WHITE ? 'white-0' : 'citrus-0';
  return kind === 'street' ? ['pit', grown] : [grown];
}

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

/** Stands up what grows or stands on a scenery tile, about its foot. */
export const showGreenery = (scene: Phaser.Scene, c: number, r: number): Phaser.GameObjects.Container =>
  show(scene, greeneryAt(c, r).map((name) => find('greens', name)), (g) => {
    drawCityTree(g, c, r);
  });

/** Stands up a street lamp, about its foot. */
export const showLamp = (scene: Phaser.Scene): Phaser.GameObjects.Container =>
  show(scene, [find('greens', 'lamp')], (g) => {
    drawStreetLamp(g, -0.5, -0.5);
  });

/** Lets go of the pictures of the buildings in a block that is no longer near. */
export function dropPictures(scene: Phaser.Scene, block: string): void {
  for (const b of CITY_BUILDINGS) {
    if (`${String(Math.floor(b.box.c1 / CHUNK))},${String(Math.floor(b.box.r1 / CHUNK))}` !== block) continue;
    const key = pictureOf(b)?.key;
    if (key !== undefined && scene.textures.exists(key)) scene.textures.remove(key);
  }
}
