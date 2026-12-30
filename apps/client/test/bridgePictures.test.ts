import { describe, expect, it, vi } from 'vitest';
import type { CitadelMap } from '@byzantine-council/shared';
import { CITY_MAP } from '@byzantine-council/shared/city';
import { BEACH_MAP } from '@byzantine-council/shared/hub';
import sheet from '../src/art/bridges/bridges.json' with { type: 'json' };
import { isCityBridgeRailExcluded } from '../src/city/citySeafront.js';
import { bridgeEdges, type BridgeSide } from '../src/game/bridgeArt.js';
import { bridgePictureName } from '../src/game/bridgePictures.js';

vi.mock('phaser', () => ({ default: {} }));

const edgesOf = (map: CitadelMap, exclude?: (c: number, r: number, side: BridgeSide) => boolean): { c: number; r: number; name: string | null; side: BridgeSide }[] =>
  Array.from({ length: map.width * map.height }, (_, i) => ({ c: i % map.width, r: Math.floor(i / map.width) })).flatMap(({ c, r }) =>
    bridgeEdges(map, c, r, exclude).map((edge) => ({ c, r, side: edge.side, name: bridgePictureName(c, r, edge) })),
  );
const city = edgesOf(CITY_MAP, isCityBridgeRailExcluded);
const beach = edgesOf(BEACH_MAP);

describe('bridge pictures', () => {
  it('has a picture for every railing in the city and on the beach', () => {
    expect(city.length).toBeGreaterThan(0);
    expect(beach.length).toBeGreaterThan(0);
    for (const { c, r, side, name } of [...city, ...beach]) expect(name, `${c},${r} ${side}`).not.toBeNull();
  });

  it('keeps every piece apart from the others on the sheet', () => {
    const frames = Object.entries(sheet.frames);
    for (const [a, [ax = 0, ay = 0, aw = 0, ah = 0]] of frames) {
      for (const [b, [bx = 0, by = 0, bw = 0, bh = 0]] of frames) {
        if (a !== b) expect(ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay, `${a} and ${b}`).toBe(true);
      }
    }
  });

  it('gives a long plain railing more than one look', () => {
    for (const edges of [city, beach]) {
      const plain = new Set(edges.map(({ name }) => name).filter((name) => name?.includes('plain-none') === true));
      expect(plain.size).toBeGreaterThan(1);
    }
  });
});
