import { describe, expect, it } from 'vitest';
import { tileAt } from '@byzantine-council/shared';
import { FERRY_ISLANDS, FERRY_TUNING, ferryMap } from '@byzantine-council/shared/city';
import { FERRY_PORTS } from '../src/ferry/routes.js';
import { worldToScreen } from '../src/game/iso.js';
import { HEADINGS, cruisePace, legFor, lookFrom, shipAt, sightOf, voyageAt } from '../src/ferry/voyage.js';

const STEPS = Array.from({ length: 201 }, (_, i) => i / 200);
const KINDS = ['out', 'in'] as const;

describe('voyageAt', () => {
  it('starts at rest in one berth and ends at rest in the other', () => {
    expect(voyageAt(0)).toEqual({ kind: 'out', along: 0, speed: 0, mist: 0 });
    const end = voyageAt(1);
    expect(end.kind).toBe('in');
    expect(end.along).toBeCloseTo(1, 6);
    expect(end.speed).toBe(0);
    expect(end.mist).toBe(0);
  });

  it('never sails backwards on either leg', () => {
    for (const kind of KINDS) {
      const along = STEPS.map(voyageAt).filter((m) => m.kind === kind).map((m) => m.along);
      for (let i = 1; i < along.length; i++) expect(along[i]).toBeGreaterThanOrEqual(along[i - 1] ?? 0);
    }
  });

  it('hides the change of legs in thick mist and clears on both sides', () => {
    expect(voyageAt(0.4999).mist).toBe(1);
    expect(voyageAt(0.5).mist).toBe(1);
    expect(voyageAt(0.5 - FERRY_TUNING.sail.mistShare - 0.02).mist).toBe(0);
    expect(voyageAt(0.5 + FERRY_TUNING.sail.mistShare + 0.02).mist).toBe(0);
  });

  it('holds full speed through the mist', () => {
    expect(voyageAt(0.499).speed).toBe(1);
    expect(voyageAt(0.501).speed).toBe(1);
  });

  it('sails through the mist at the pace it is said to cruise at', () => {
    const step = 0.001;
    const tiles = (voyageAt(0.48).along - voyageAt(0.48 - step).along) * FERRY_TUNING.sail.legTiles;
    expect(tiles / ((step * FERRY_TUNING.tripMs) / 1000)).toBeCloseTo(cruisePace(), 3);
  });

  it('clamps progress outside the crossing', () => {
    expect(voyageAt(-1)).toEqual(voyageAt(0));
    expect(voyageAt(2)).toEqual(voyageAt(1));
  });
});

describe('legs', () => {
  it('run from the berth to open sea and back along the ship’s heading', () => {
    for (const port of FERRY_PORTS) {
      for (const kind of KINDS) {
        const leg = legFor(port, kind);
        const dir = HEADINGS[leg.heading];
        const course = (leg.to.x - leg.from.x) * dir.x + (leg.to.y - leg.from.y) * dir.y;
        expect(course).toBeCloseTo(FERRY_TUNING.sail.legTiles, 6);
        expect(shipAt(leg, 0)).toEqual(leg.from);
        expect(shipAt(leg, 1).x).toBeCloseTo(leg.to.x, 6);
        expect(shipAt(leg, 1).y).toBeCloseTo(leg.to.y, 6);
      }
    }
  });

  it('keep the towns’ ferry on water the whole way', () => {
    const { length } = FERRY_TUNING.hull;
    for (const port of FERRY_ISLANDS) {
      const berth = FERRY_TUNING.stops[port].ship;
      for (const kind of KINDS) {
        const leg = legFor(port, kind);
        const dir = HEADINGS[leg.heading];
        const half = (length * FERRY_TUNING.sail.shipScale) / 2;
        for (const k of STEPS) {
          const at = shipAt(leg, k);
          for (const u of [-half, 0, half]) {
            const tile = tileAt(ferryMap(port), Math.floor(berth.x + at.x + dir.x * u), Math.floor(berth.y + at.y + dir.y * u));
            expect(['~', ''], `${port} ${kind} at ${String(k)}`).toContain(tile);
          }
        }
      }
    }
  });

  it('look toward the shore while the ship is near it', () => {
    for (const port of FERRY_PORTS) {
      expect(lookFrom(legFor(port, 'out'), 0).y).toBeLessThan(0);
      expect(lookFrom(legFor(port, 'in'), 1).y).toBeLessThan(0);
    }
  });
});

describe('sightOf', () => {
  const SCREENS = [[1422, 889], [749, 1620]] as const;

  it('takes in all the camera sees at every moment of a leg', () => {
    for (const [width, height] of SCREENS) {
      for (const port of FERRY_PORTS) {
        for (const kind of KINDS) {
          const leg = legFor(port, kind);
          const sight = sightOf(leg, width, height);
          for (const k of STEPS) {
            const [at, look] = [shipAt(leg, k), lookFrom(leg, k)];
            const eye = worldToScreen(at.x + look.x, at.y + look.y);
            expect(eye.x - width / 2).toBeGreaterThan(sight.left - 1);
            expect(eye.x + width / 2).toBeLessThan(sight.right + 1);
            expect(eye.y - height / 2).toBeGreaterThan(sight.top - 1);
            expect(eye.y + height / 2).toBeLessThan(sight.bottom + 1);
          }
        }
      }
    }
  });

  it('is no larger than the camera and its path need', () => {
    const leg = legFor('city', 'out');
    const { left, right } = sightOf(leg, 1000, 1000);
    const path = worldToScreen(FERRY_TUNING.sail.legTiles, 0).x;
    expect(right - left).toBeLessThan(1000 + path * 1.5);
  });
});
