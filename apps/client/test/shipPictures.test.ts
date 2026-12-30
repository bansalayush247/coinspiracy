import { describe, expect, it, vi } from 'vitest';
import { FERRY_TUNING, MOORINGS, SHIP_ROUTES, type ShipRoute } from '@byzantine-council/shared/city';
import { DAY_BOAT, dayBoatAt } from '../src/beach/dayBoat.js';
import { BOAT_LOOKS } from '../src/city/docksLife.js';
import type { ShipHeading } from '../src/city/shipArt.js';
import { shipSheet, shipSheetName, type ShipFrame, type ShipSheet } from '../src/city/shipPictures.js';

vi.mock('phaser', () => ({ default: { Geom: { Rectangle: vi.fn() } } }));

const LARGE = ['cargo', 'ferry', 'cruise'];
const CROSSING: readonly ShipHeading[] = ['s', 'e', 'n'];

const sheetOf = (name: string | null): ShipSheet => {
  const sheet = name === null ? null : shipSheet(name);
  if (sheet === null) throw new Error(`no sheet ${String(name)}`);
  return sheet;
};
const headingsOf = ({ points }: ShipRoute): Set<ShipHeading> =>
  new Set(points.map((from, i) => {
    const to = points[(i + 1) % points.length] ?? from;
    if (Math.abs(to.x - from.x) > Math.abs(to.y - from.y)) return to.x > from.x ? 'e' : 'w';
    return to.y > from.y ? 's' : 'n';
  }));
const large = SHIP_ROUTES.map((route, seed) => ({ route, seed })).filter(({ route }) => LARGE.includes(route.kind));

describe('ship pictures', () => {
  it('gives each large ship off the city a design of its own, on every heading it sails', () => {
    const names = large.map(({ route, seed }) => shipSheetName(route.kind, seed));
    expect(new Set(names).size).toBe(LARGE.length);
    for (const { route, seed } of large) {
      const { frames } = sheetOf(shipSheetName(route.kind, seed));
      for (const heading of headingsOf(route)) expect(frames[heading], `${route.kind} ${heading}`).toBeDefined();
    }
  });

  it('has the guardians’ own ferry on every heading it is moored or sails on, near and far', () => {
    const far = shipSheetName('ferry', FERRY_TUNING.paint);
    const near = shipSheetName('ferry', FERRY_TUNING.paint, 'near');
    expect(near).not.toBe(far);
    expect(large.map(({ route, seed }) => shipSheetName(route.kind, seed))).not.toContain(far);
    for (const name of [far, near]) for (const heading of CROSSING) expect(sheetOf(name).frames[heading], heading).toBeDefined();
    expect(sheetOf(near).scale).toBeGreaterThan(sheetOf(far).scale);
  });

  it('falls back to the one sheet a ship has when it is seen from near, and to a drawing when it has none', () => {
    expect(shipSheetName('cargo', 0, 'near')).toBe(shipSheetName('cargo', 0));
    expect(shipSheetName('sailboat', 1)).toBeNull();
    expect(shipSheetName('ferry', 5)).toBeNull();
  });

  it('gives every boat off the city a design of its own, on every heading it sails', () => {
    const boats = SHIP_ROUTES.map((route, seed) => ({ route, seed })).filter(({ route }) => !LARGE.includes(route.kind));
    expect(boats.length).toBeGreaterThan(0);
    expect(new Set(boats.map(({ route, seed }) => shipSheetName(route.kind, seed))).size).toBe(boats.length);
    for (const { route, seed } of boats) for (const heading of headingsOf(route)) expect(sheetOf(shipSheetName(route.kind, seed)).frames[heading], `${route.kind} ${heading}`).toBeDefined();
  });

  it('moors six more fishing boats at the Reef Docks, none like another at sea or alongside', () => {
    const names = MOORINGS.map((_, i) => shipSheetName('fishing', BOAT_LOOKS[i] ?? -1));
    const sailing = SHIP_ROUTES.map((route, seed) => shipSheetName(route.kind, seed));
    expect(new Set([...names, ...sailing]).size).toBe(MOORINGS.length + SHIP_ROUTES.length);
    for (const [i, { heading }] of MOORINGS.entries()) expect(sheetOf(names[i] ?? null).frames[heading], String(names[i])).toBeDefined();
  });

  it('has the sailing boat of Beach Town on every heading it takes', () => {
    const { frames } = sheetOf(shipSheetName('sailboat', DAY_BOAT.seed));
    for (let s = 0; s < 200; s++) expect(frames[dayBoatAt(s).heading], dayBoatAt(s).heading).toBeDefined();
  });

  it('keeps the frames apart on each sheet, with the ship’s middle inside every one', () => {
    const boats = [...BOAT_LOOKS.map((seed) => shipSheetName('fishing', seed)), ...[3, 4].map((seed) => shipSheetName('fishing', seed)), ...[2, 3, 5, 7, 9].map((seed) => shipSheetName('sailboat', seed))];
    for (const name of [...boats, ...large.map(({ route, seed }) => shipSheetName(route.kind, seed)), shipSheetName('ferry', FERRY_TUNING.paint), shipSheetName('ferry', FERRY_TUNING.paint, 'near')]) {
      const frames = Object.values(sheetOf(name).frames).map(([x = 0, y = 0, w = 0, h = 0, dx = 0, dy = 0]: ShipFrame) => ({ x, y, w, h, dx, dy }));
      for (const [i, a] of frames.entries()) {
        expect(a.dx).toBeLessThan(0);
        expect(a.dy).toBeLessThan(0);
        expect(a.dx + a.w).toBeGreaterThan(0);
        expect(a.dy + a.h).toBeGreaterThan(0);
        for (const b of frames.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    }
  });
});
