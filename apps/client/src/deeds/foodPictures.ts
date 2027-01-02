// What is cooked, served and eaten, and the tools it is done with, as pictures rendered in Blender (see
// tools/blender/pantry.py): a sheet for every dish, with a picture for each stage it goes through and one for the shadow
// it throws on what it stands on. A sheet is fetched when its dish is first made.
import type Phaser from 'phaser';
import places from '../art/food/places.json' with { type: 'json' };
import { withPicture } from '../game/pictures.js';

const URLS = import.meta.glob<string>('../art/food/*.webp', { eager: true, query: '?url', import: 'default' });

/** The dishes that have pictures. */
export type FoodSheet = keyof typeof places.sheets;

/** Every dish that has pictures. */
export const FOOD_SHEETS = Object.keys(places.sheets) as readonly FoodSheet[];

/** How many pixels of a sheet make one world pixel. */
export const FOOD_SCALE = places.scale;

/** A picture's corner and size on its sheet, and how far from the dish's origin that corner goes, all in sheet pixels. */
export interface FoodFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly dx: number;
  readonly dy: number;
}

const FRAMES: Readonly<Record<FoodSheet, ReadonlyMap<string, FoodFrame>>> = Object.fromEntries(
  Object.entries(places.sheets).map(([sheet, frames]) => [
    sheet,
    new Map(Object.entries(frames).map(([name, [x = 0, y = 0, w = 0, h = 0, dx = 0, dy = 0]]) => [name, { x, y, w, h, dx, dy }])),
  ]),
) as unknown as Record<FoodSheet, ReadonlyMap<string, FoodFrame>>;

/** One picture of a dish, or null if there is none of that name. */
export const foodFrame = (sheet: FoodSheet, name: string): FoodFrame | null => FRAMES[sheet].get(name) ?? null;

/** Where the game keeps a sheet among its textures. */
export const foodKey = (sheet: FoodSheet): string => `food-${sheet}`;

/** Calls `ready` once a dish's pictures can be shown, unless nobody wants them any more by then. */
export function withFood(scene: Phaser.Scene, sheet: FoodSheet, wanted: () => boolean, ready: () => void): void {
  const url = URLS[`../art/food/${sheet}.webp`];
  if (url === undefined) return;
  withPicture(scene, foodKey(sheet), url, wanted, () => {
    const texture = scene.textures.get(foodKey(sheet));
    for (const [name, f] of FRAMES[sheet]) if (!texture.has(name)) texture.add(name, 0, f.x, f.y, f.w, f.h);
    ready();
  });
}

/** How many steps a cup or bowl is emptied in, from the brim to the last drop. */
const LEVELS = 6;

/** The picture of a cup or bowl filled to a share from 0 to 1. */
export const levelPicture = (share: number): string => `level-${String(Math.round(Math.max(0, Math.min(1, share)) * LEVELS))}`;

/** The picture of a slice of bread in the air, `turns` whole turns after it left the pan. */
export function turnPicture(turns: number): string {
  const step = Math.round((((turns % 1) + 1) % 1) * 12) % 12;
  return `turn-${String(step * 30)}`;
}
