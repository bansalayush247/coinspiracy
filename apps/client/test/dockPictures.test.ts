import { describe, expect, it, vi } from 'vitest';
import { ISLAND_PIER } from '../src/explore/islandArt.js';
import { DOCK_PIECES, DOCK_SCALE, type DockPiece } from '../src/ferry/dockPictures.js';
import { CITY_PIER } from '../src/ferry/ferryDock.js';
import { TILE_H, TILE_W } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

const boxOf = (piece: DockPiece) => {
  const [ax = 0, ay = 0, w = 0, h = 0, dx = 0, dy = 0] = DOCK_PIECES[piece].map((v) => v / DOCK_SCALE);
  return { ax, ay, w, h, dx, dy };
};
const DECKS = [
  ['city-deck', CITY_PIER],
  ['island-deck', ISLAND_PIER],
] as const;

describe('dock pictures', () => {
  it.each(DECKS)('covers every board of the pier with the %s', (piece, { width, height }) => {
    const { w, h, dx, dy } = boxOf(piece);
    expect(dx).toBeLessThanOrEqual((-height * TILE_W) / 2 + 1);
    expect(dx + w).toBeGreaterThanOrEqual((width * TILE_W) / 2 - 1);
    expect(dy).toBeLessThanOrEqual(1);
    expect(dy + h).toBeGreaterThanOrEqual(((width + height) * TILE_H) / 2);
  });

  it('stands the board on its foot, its middle over it', () => {
    const { w, h, dx, dy } = boxOf('board');
    expect(Math.abs(dx + w / 2)).toBeLessThan(4);
    expect(dy).toBeLessThan(-200);
    expect(dy + h).toBeGreaterThanOrEqual(0);
  });

  it('keeps the pieces apart on the sheet', () => {
    const boxes = (Object.keys(DOCK_PIECES) as DockPiece[]).map(boxOf);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.ax + a.w <= b.ax || b.ax + b.w <= a.ax || a.ay + a.h <= b.ay || b.ay + b.h <= a.ay).toBe(true);
  });
});
