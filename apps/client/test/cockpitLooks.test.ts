import { describe, expect, it } from 'vitest';
import { CAR_COLORS } from '../src/city/carArt.js';
import { cockpitLayout } from '../src/drive/cockpitLayout.js';
import { lookFor, type CabinLook } from '../src/drive/cockpitLooks.js';
import { rimReach } from '../src/drive/cockpitRims.js';
import { fareAfter, SHELF } from '../src/drive/cockpitShelf.js';

const LOOKS = CAR_COLORS.map(lookFor);
const TOP_HAND = 2.0;

const distance = (a: number, b: number): number => Math.hypot(...[16, 8, 0].map((s) => ((a >> s) & 255) - ((b >> s) & 255)));

describe('lookFor', () => {
  it('gives every car in the city a cabin of its own', () => {
    expect(LOOKS).toHaveLength(8);
    expect(new Set(LOOKS).size).toBe(LOOKS.length);
  });

  it.each(['panel', 'charm', 'shelf'] as const)('never repeats the %s from one car to another', (part) => {
    expect(new Set(LOOKS.map((look) => look[part])).size).toBe(LOOKS.length);
  });

  it('gives each car its own wheel', () => {
    expect(new Set(LOOKS.map((look) => look.wheel.hub)).size).toBe(LOOKS.length);
    expect(new Set(LOOKS.map((look) => look.wheel.rim)).size).toBe(LOOKS.length);
  });

  it('covers no two dashboards in colours that could be taken for each other', () => {
    for (const [i, a] of LOOKS.entries()) for (const b of LOOKS.slice(i + 1)) expect(distance(a.trim.cover, b.trim.cover)).toBeGreaterThan(30);
  });

  it('keeps the figures on every dial easy to read', () => {
    const light = (color: number): number => [16, 8, 0].reduce((sum, s, i) => {
      const v = ((color >> s) & 255) / 255;
      return sum + (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * ([0.2126, 0.7152, 0.0722][i] ?? 0);
    }, 0);
    const contrast = (a: number, b: number): number => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    for (const { face } of LOOKS) for (const ground of [face.lit, face.mid]) expect(contrast(face.ink, ground)).toBeGreaterThan(4.5);
  });

  it('falls back on the council’s cabin for a colour no car wears', () => {
    expect(lookFor(0x123456)).toBe(lookFor(0x8a5fd9));
  });
});

describe('rimReach', () => {
  it('is even all the way round a round wheel', () => {
    for (let a = 0; a < Math.PI * 2; a += 0.1) expect(rimReach({ flat: 0, square: 2 }, a)).toBe(1);
  });

  it('cuts the bottom off a flat one, and leaves the top as it was', () => {
    const flat = { flat: 0.2, square: 2 };
    expect(rimReach(flat, 0)).toBe(1);
    expect(rimReach(flat, Math.PI)).toBeCloseTo(0.8);
  });

  it.each(LOOKS.map((look): [string, CabinLook] => [look.wheel.hub, look]))('keeps the dials inside the %s wheel and the hands on its rim', (_, look) => {
    const { wheel, dials } = cockpitLayout(1440, 900);
    for (const d of dials) {
      const at = Math.atan2(d.x - wheel.x, wheel.y - d.y);
      expect(Math.hypot(d.x - wheel.x, d.y - wheel.y) + d.r).toBeLessThan(wheel.r * rimReach(look.wheel, at));
    }
    for (let a = -TOP_HAND; a <= TOP_HAND; a += 0.1) {
      expect(rimReach(look.wheel, a)).toBeGreaterThan(0.94);
      expect(rimReach(look.wheel, a)).toBeLessThan(1.1);
    }
  });
});

describe('the shelf on the dashboard', () => {
  it.each([[1440, 900], [1920, 1080], [1180, 680], [2560, 1080], [1024, 768], [768, 1024], [844, 390], [667, 375]] as const)('stands clear of the map and the mirrors at %i by %i', (w, h) => {
    const l = cockpitLayout(w, h);
    const shelf = l.shelf;
    expect(shelf).not.toBeNull();
    if (shelf === null) return;
    expect(shelf.w / shelf.h).toBeGreaterThan((SHELF.w / SHELF.h) * 0.95);
    for (const other of [l.gps, ...l.mirrors, l.compass]) {
      const apart = shelf.x >= other.x + other.w || other.x >= shelf.x + shelf.w || shelf.y >= other.y + other.h || other.y >= shelf.y + shelf.h;
      expect(apart).toBe(true);
    }
    expect(shelf.y - l.horizon * h).toBeGreaterThan(h * 0.14);
  });

  it('is left out on a phone held upright', () => {
    expect(cockpitLayout(390, 844).shelf).toBeNull();
  });
});

describe('fareAfter', () => {
  it('starts at the flag fall and only ever climbs', () => {
    expect(fareAfter(0)).toBe(21);
    expect(fareAfter(-3)).toBe(21);
    for (let ridden = 0; ridden < 60; ridden++) expect(fareAfter(ridden + 1)).toBeGreaterThanOrEqual(fareAfter(ridden));
    expect(fareAfter(40)).toBe(31);
  });
});
