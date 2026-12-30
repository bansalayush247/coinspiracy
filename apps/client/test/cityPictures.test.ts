import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { tileAt } from '@byzantine-council/shared';
import { CHUNK, CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_WIDTH } from '@byzantine-council/shared/city';
import cityPlaces from '../src/art/city/places.json' with { type: 'json' };
import greenPlaces from '../src/art/greens/places.json' with { type: 'json' };
import { dropPictures, flowerBedAt, greeneryAt, holdPictures, keepPictures, pictureOf, releasePictures } from '../src/city/cityPictures.js';
import { tipPieces } from '../src/city/gullmoorArt.js';
import { TILE_H, TILE_W, worldToScreen } from '../src/game/iso.js';
import type { Place } from '../src/game/pictures.js';

vi.mock('phaser', () => ({ default: {} }));

const scenery = Array.from({ length: CITY_WIDTH * CITY_HEIGHT }, (_, i) => ({ c: i % CITY_WIDTH, r: Math.floor(i / CITY_WIDTH) })).filter(({ c, r }) => tileAt(CITY_MAP, c, r) === 'T');
const beds = Array.from({ length: CITY_WIDTH * CITY_HEIGHT }, (_, i) => flowerBedAt(i % CITY_WIDTH, Math.floor(i / CITY_WIDTH))).filter((name) => name !== null);
const REACH = 1.6;

describe('city pictures', () => {
  it('has a picture for every building but the gatehouse, over the ground it stands on', () => {
    for (const b of CITY_BUILDINGS.filter((x) => x.kind !== 'gatehouse')) {
      const place = pictureOf(b)?.place;
      expect(place, `building ${b.seed}`).toBeDefined();
      if (place === undefined) continue;
      const { c0, r0, c1, r1 } = b.box;
      const [left, right] = [worldToScreen(c0, r1 + 1).x, worldToScreen(c1 + 1, r0).x];
      const bottom = worldToScreen(c1 + 1, r1 + 1).y;
      expect(Math.abs(place.x - left)).toBeLessThan(TILE_W * REACH);
      expect(Math.abs(place.x + place.w - right)).toBeLessThan(TILE_W * REACH);
      expect(Math.abs(place.y + place.h - bottom)).toBeLessThan(TILE_H * REACH * 2);
    }
  });

  it('has a picture for every part of the gatehouse lot, round the part itself', () => {
    const parts = Array.from({ length: 9 }, (_, i) => tipPieces(i % 3, Math.floor(i / 3), () => 0)).flat().filter((p) => p.picture !== undefined);
    expect(parts.length).toBeGreaterThan(0);
    for (const { picture = '', left, right, bottom } of parts) {
      const place = (cityPlaces as Record<string, Place>)[picture];
      expect(place, picture).toBeDefined();
      if (place === undefined) continue;
      expect(place.x, picture).toBeGreaterThan(left - TILE_W);
      expect(place.x, picture).toBeLessThan(right);
      expect(Math.abs(place.y + place.h - bottom), picture).toBeLessThan(TILE_H * REACH * 2);
    }
  });

  it('has every picture the scenery tiles ask for', () => {
    expect(scenery.length).toBeGreaterThan(0);
    for (const { c, r } of scenery) for (const name of [...greeneryAt(c, r), 'lamp']) expect(greenPlaces).toHaveProperty([name]);
    expect(beds.length).toBeGreaterThan(0);
    for (const name of beds) expect(greenPlaces).toHaveProperty([name]);
  });

  it('uses every tree and beach picture there is', () => {
    const used = new Set(['lamp', ...beds, ...scenery.flatMap(({ c, r }) => greeneryAt(c, r))]);
    expect(Object.keys(greenPlaces).filter((name) => !used.has(name))).toEqual([]);
  });

  it('never stands two alike side by side', () => {
    for (const { c, r } of scenery) {
      const alike = scenery.filter((t) => (t.c !== c || t.r !== r) && greeneryAt(t.c, t.r).at(-1) === greeneryAt(c, r).at(-1));
      for (const t of alike) expect(Math.hypot(t.c - c, t.r - r), `${c},${r} and ${t.c},${t.r}`).toBeGreaterThan(5);
    }
  });
});

describe('keeping building pictures', () => {
  const blockOf = ({ box }: (typeof CITY_BUILDINGS)[number]): string => `${String(Math.floor(box.c1 / CHUNK))},${String(Math.floor(box.r1 / CHUNK))}`;
  const shown = CITY_BUILDINGS.filter((b) => b.kind !== 'gatehouse').map((b) => ({ block: blockOf(b), key: pictureOf(b)?.key ?? '' }));
  const blocks = [...new Set(shown.map(({ block }) => block))];
  const [near = '', far = ''] = blocks;
  const inBlock = (block: string): string[] => shown.filter((b) => b.block === block).map(({ key }) => key);
  const sceneWith = (keys: Iterable<string>): { readonly scene: Phaser.Scene; readonly left: Set<string> } => {
    const left = new Set(keys);
    return { left, scene: { textures: { exists: (key: string) => left.has(key), remove: (key: string) => left.delete(key) } } as unknown as Phaser.Scene };
  };

  it('lets go of a block as the city leaves it behind', () => {
    const { scene, left } = sceneWith([...inBlock(near), ...inBlock(far)]);
    keepPictures(near);
    dropPictures(scene, near);
    expect([...left]).toEqual(inBlock(far));
  });

  it('keeps them all while the ferry shows the shore, though the city closes, then lets go of them', () => {
    const { scene, left } = sceneWith(shown.map(({ key }) => key));
    keepPictures(near);
    holdPictures();
    dropPictures(scene, near);
    expect(left.size).toBe(new Set(shown.map(({ key }) => key)).size);
    releasePictures(scene);
    expect(left.size).toBe(0);
  });

  it('leaves the city it lands in the blocks it has open', () => {
    const { scene, left } = sceneWith(shown.map(({ key }) => key));
    holdPictures();
    keepPictures(near);
    releasePictures(scene);
    expect([...left].sort()).toEqual(inBlock(near).sort());
    dropPictures(scene, near);
  });

  it('does nothing at the end of a crossing that never held them', () => {
    const { scene, left } = sceneWith(inBlock(far));
    releasePictures(scene);
    expect([...left]).toEqual(inBlock(far));
  });
});
