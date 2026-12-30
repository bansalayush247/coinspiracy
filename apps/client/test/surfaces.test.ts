import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import listed from '../src/art/surfaces/surfaces.json' with { type: 'json' };
import { LAP_TILES, MATERIALS, WALL_TURNS, alongWay, packHouse, packWall, packWay } from '../src/drive/mesh.js';
import { GUTTER, LEVEL, SURFACES, SURFACE_SIZE, halved, layerOf, lean, nothingOn, sheetOf, sheetWide, takeApart, takeWeather } from '../src/drive/surfaces.js';
import { STREETS } from '../src/drive/streetShader.js';
import { GROUND_KINDS } from '../src/drive/types.js';
import { MADE, sheetUnder } from '../src/drive/wallShader.js';
import type { Material } from '../src/game/solid.js';

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '../src/art/surfaces');
const SIZE = 4;
const CHANNELS = 4;
const SPOTS = SIZE * SIZE;
const AT_AN_ANGLE = Math.round(127 / Math.SQRT2);

const sheetOfGreys = (grey: (panel: number, x: number, y: number) => number): Uint8ClampedArray => {
  const wide = sheetWide(SIZE);
  const out = new Uint8ClampedArray(wide * SIZE * CHANNELS).fill(255);
  for (let y = 0; y < SIZE; y++) {
    for (let panel = 0; panel < 3; panel++) {
      for (let x = 0; x < SIZE; x++) {
        const at = (y * wide + panel * (SIZE + GUTTER) + x) * CHANNELS;
        out.fill(grey(panel, x, y), at, at + 3);
      }
    }
  }
  return out;
};
const channel = (layer: Uint8Array, k: number): number[] => Array.from({ length: layer.length / CHANNELS }, (_, i) => layer[i * CHANNELS + k] ?? -1);
const leant = (heights: Uint8Array, deep: readonly [number, number]): Uint8Array => {
  const layer = new Uint8Array(SPOTS * CHANNELS);
  lean(heights, SIZE, deep, 0, SIZE, layer);
  return layer;
};

describe('unpacking a sheet', () => {
  it('takes its height, tone and mask apart a few rows at a time', () => {
    const pixels = sheetOfGreys((panel, x, y) => panel * 100 + y * SIZE + x);
    const [heights, layer] = [new Uint8Array(SPOTS), new Uint8Array(SPOTS * CHANNELS)];
    const half = pixels.length / 2;
    takeApart(pixels.slice(0, half), SIZE, 0, heights, layer);
    takeApart(pixels.slice(half), SIZE, SIZE / 2, heights, layer);
    const each = Array.from({ length: SPOTS }, (_, i) => i);
    expect([...heights]).toEqual(each);
    expect(channel(layer, 2)).toEqual(each.map((i) => 100 + i));
    expect(channel(layer, 3)).toEqual(each.map((i) => 200 + i));
  });

  it('keeps the three patterns of the weather side by side', () => {
    const layer = new Uint8Array(SPOTS * CHANNELS);
    takeWeather(sheetOfGreys((panel, x) => panel * 50 + x), SIZE, 0, layer);
    expect([...layer.slice(CHANNELS, CHANNELS * 2)]).toEqual([1, 51, 101, 0]);
  });

  it('halves a layer by the mean of every four spots', () => {
    const layer = new Uint8Array(SPOTS * CHANNELS).map((_, i) => (Math.floor(i / CHANNELS) % 2 === 0 ? 10 : 20));
    const half = halved(layer, SIZE);
    expect(half).toHaveLength((SPOTS / 4) * CHANNELS);
    expect(new Set(half)).toEqual(new Set([15]));
  });
});

describe('the way a sheet leans', () => {
  it('is nowhere on level ground', () => {
    const layer = leant(new Uint8Array(SPOTS).fill(90), [50, 50]);
    expect(new Set([...channel(layer, 0), ...channel(layer, 1)])).toEqual(new Set([LEVEL]));
  });

  it('is away from what rises, along the sheet and up it', () => {
    const steep = 255 / 10;
    const across = leant(new Uint8Array(SPOTS).map((_, i) => (i % SIZE) * 10), [steep, steep]);
    expect(across[CHANNELS]).toBe(LEVEL - AT_AN_ANGLE);
    expect(across[CHANNELS + 1]).toBe(LEVEL);
    const down = leant(new Uint8Array(SPOTS).map((_, i) => Math.floor(i / SIZE) * 10), [steep, steep]);
    expect(down[SIZE * CHANNELS + 1]).toBe(LEVEL + AT_AN_ANGLE);
  });

  it('looks across the edges, where the sheet begins again', () => {
    const ridge = new Uint8Array(SPOTS).map((_, i) => (i % SIZE === 0 ? 200 : 0));
    const layer = leant(ridge, [2, 2]);
    expect(layer[(SIZE - 1) * CHANNELS]).toBeLessThan(LEVEL);
    expect(LEVEL - (layer[(SIZE - 1) * CHANNELS] ?? 0)).toBe((layer[CHANNELS] ?? 0) - LEVEL);
    expect(layer[0]).toBe(LEVEL);
  });
});

describe('the sheets', () => {
  it('are each listed, on a layer of their own and made', () => {
    expect(Object.keys(listed).sort()).toEqual([...SURFACES].sort());
    expect(SURFACES.map(layerOf)).toEqual(SURFACES.map((_, i) => i));
    for (const name of SURFACES) expect(existsSync(join(FOLDER, `${name}.webp`)), name).toBe(true);
  });

  it('change nothing until they have come', () => {
    for (const name of SURFACES.filter((n) => n !== 'weather')) expect(nothingOn(name)).toEqual([LEVEL, LEVEL, LEVEL, 0]);
    expect(nothingOn('weather')).toEqual([LEVEL, 0, 0, 0]);
  });

  it('are laid a whole number of times round, so that walls may be moved along by them', () => {
    for (const name of SURFACES) for (const side of sheetOf(name).tiles) expect(Math.abs(LAP_TILES / side - Math.round(LAP_TILES / side)), name).toBeLessThan(1e-9);
  });

  it('have their pieces on whole pixels or none at all', () => {
    for (const name of SURFACES) {
      const { laid, tiles } = sheetOf(name);
      expect(laid.every((n) => Number.isInteger(n) && n <= SURFACE_SIZE), name).toBe(true);
      expect(tiles.every((n) => n > 0), name).toBe(true);
    }
  });

  it('lie under every material and every kind of ground', () => {
    const bare: readonly string[] = ['plain', 'weather'];
    const laid = Object.entries(MATERIALS).filter(([name, number]) => number < MATERIALS.room && name !== 'curtain' && name !== 'drips');
    for (const [name] of laid) expect(bare.some((b) => sheetUnder(name as Material) === sheetOf(b as 'plain')), name).toBe(false);
    expect(STREETS).toContain(`FLOOR_SHEET[${String(Object.keys(GROUND_KINDS).length)}]`);
    expect(MADE).toContain(`SHEET[${String(MATERIALS.room)}]`);
  });
});

describe('the way a wall faces', () => {
  it('fits a byte and comes back as the way its courses run', () => {
    for (let i = 0; i < WALL_TURNS; i++) {
      const a = (i / WALL_TURNS) * Math.PI * 2;
      const way = packWay(Math.cos(a), Math.sin(a));
      expect(way).toBeGreaterThan(0);
      expect(way).toBeLessThan(256);
      const [x, y] = alongWay(way);
      expect(x).toBeCloseTo(-Math.sin(a), 6);
      expect(y).toBeCloseTo(Math.cos(a), 6);
    }
  });

  it('is the same from both sides of a flat wall, and none for a floor', () => {
    expect(packWall(0, 1)).toBe(packWall(0, -1));
    expect(packWall(0.6, 0.8)).toBe(packWall(-0.6, -0.8));
    expect(packWall(1, 0)).toBe(packWall(-1, 0));
    expect(packWall(0, 0)).toBe(0);
  });

  it('goes with the number of its building and how far it is moved along', () => {
    expect(packHouse(3)).toBe(97);
    expect(packHouse(3, LAP_TILES + 2)).toBe(packHouse(3, 2));
    expect(packHouse(3, -1)).toBe(packHouse(3, LAP_TILES - 1));
    expect(Math.floor(packHouse(3, LAP_TILES - 0.01) / 32)).toBe(3);
  });
});
