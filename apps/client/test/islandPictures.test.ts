import { describe, expect, it, vi } from 'vitest';
import { ART_SCALE, TILE_H, TILE_W, worldToScreen } from '../src/game/iso.js';
import { BANK, ISLAND_COURTS, propPieces } from '../src/explore/islandArt.js';
import { inSea, islandProps } from '../src/explore/islandLayout.js';
import { ISLAND_WALLS, PREVIEW_ISLAND, type PreviewIslandId } from '../src/explore/islandObjectives.js';
import { BUILDING_PIECE, islandPictures, pieceName } from '../src/explore/islandPictures.js';

vi.mock('phaser', () => ({ default: {} }));

const ISLANDS: readonly PreviewIslandId[] = ['mint', 'signing', 'council', 'watchtower', 'reef'];
const PAINTED_INTO_GROUND = new Set(['flowers', 'starfish']);
const SHEET_WIDE = 2048;
const FOOT_SLACK = 8;
const reachBelow = (kind: string): number => TILE_H * (kind === 'table' ? 3 : 2);

const picturesOf = (island: PreviewIslandId) => {
  const pictures = islandPictures(island);
  if (pictures === null) throw new Error(`no pictures for ${island}`);
  return pictures;
};
const boxOf = (piece: readonly number[] = []) => {
  const [ax = 0, ay = 0, w = 0, h = 0, x = 0, y = 0] = piece;
  return { ax, ay, w, h, x, y };
};
const piecesOf = (island: PreviewIslandId) => islandProps(island).flatMap((prop, i) => propPieces(prop).map((piece, k) => ({ prop, piece, name: pieceName(i, k) })));

describe.each(ISLANDS)('pictures of the %s island', (island) => {
  it('has one for every piece of every prop that stands up, and no others', () => {
    const wanted = piecesOf(island).filter(({ prop }) => !PAINTED_INTO_GROUND.has(prop.kind)).map(({ name }) => name);
    if (ISLAND_COURTS[island] !== null && ISLAND_WALLS[island].length > 0) wanted.push(BUILDING_PIECE);
    expect(Object.keys(picturesOf(island).pieces).sort()).toEqual(wanted.sort());
  });

  it('stands every piece over the spot its drawing stands on', () => {
    const { pieces } = picturesOf(island);
    for (const { prop, piece, name } of piecesOf(island)) {
      if (PAINTED_INTO_GROUND.has(prop.kind)) continue;
      const { x, y, w, h } = boxOf(pieces[name]);
      const foot = worldToScreen(piece.x, piece.y);
      const ground = foot.y + (inSea(prop) ? BANK * ART_SCALE : 0);
      expect(foot.x, `${prop.kind} ${name}`).toBeGreaterThan(x - FOOT_SLACK);
      expect(foot.x, `${prop.kind} ${name}`).toBeLessThan(x + w + FOOT_SLACK);
      expect(ground, `${prop.kind} ${name}`).toBeGreaterThan(y - FOOT_SLACK);
      expect(y + h, `${prop.kind} ${name}`).toBeLessThan(ground + reachBelow(prop.kind));
    }
  });

  it('keeps the pieces apart on the sheet', () => {
    const boxes = Object.values(picturesOf(island).pieces).map(boxOf);
    for (const [i, a] of boxes.entries()) {
      expect(a.ax).toBeGreaterThanOrEqual(0);
      expect(a.ay).toBeGreaterThanOrEqual(0);
      expect(a.ax + a.w).toBeLessThanOrEqual(SHEET_WIDE);
      for (const b of boxes.slice(i + 1)) expect(a.ax + a.w <= b.ax || b.ax + b.w <= a.ax || a.ay + a.h <= b.ay || b.ay + b.h <= a.ay).toBe(true);
    }
  });

  it('lays the ground under everywhere a guardian can walk', () => {
    const { place } = picturesOf(island).ground;
    const { center, walkRadius } = PREVIEW_ISLAND;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const at = worldToScreen(center.x + Math.cos(a) * walkRadius.x, center.y + Math.sin(a) * walkRadius.y);
      expect(at.x).toBeGreaterThan(place.x);
      expect(at.x).toBeLessThan(place.x + place.w);
      expect(at.y).toBeGreaterThan(place.y);
      expect(at.y).toBeLessThan(place.y + place.h);
    }
    expect(place.w).toBeLessThan((PREVIEW_ISLAND.drawRadius.x + PREVIEW_ISLAND.drawRadius.y) * TILE_W);
  });
});
