import { CITY_BUILDINGS, frontDoorBySeed } from '@byzantine-council/shared/city';
import { describe, expect, it, vi } from 'vitest';
import { planFor, plateKind } from '../src/city/signArt.js';

vi.mock('phaser', () => ({ default: {} }));

describe('name plates', () => {
  const plates = CITY_BUILDINGS.flatMap((b) => {
    const door = frontDoorBySeed(b.seed);
    if (door === null) return [];
    const kind = plateKind(door);
    return kind === null ? [] : [{ door, kind }];
  });

  it('come in several kinds, for houses and for offices', () => {
    const kinds = (office: boolean): Set<string> => new Set(plates.filter(({ door }) => (door.room === 'office') === office).map(({ kind }) => kind));
    expect(kinds(false).size).toBeGreaterThanOrEqual(3);
    expect(kinds(true).size).toBeGreaterThanOrEqual(2);
  });

  it('stay the same from one look to the next', () => {
    for (const { door, kind } of plates) {
      expect(plateKind(door)).toBe(kind);
      expect(planFor(door).faces[0]?.edge).toBe(planFor(door).faces[0]?.edge);
    }
  });
});
