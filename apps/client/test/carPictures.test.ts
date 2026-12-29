import { describe, expect, it, vi } from 'vitest';
import { CAR_COLORS, carHalfLength, carHalfWidth, styleForColor, TAXI_YELLOW, type CarStyle } from '../src/city/carArt.js';
import { CAR_LAYERS, carFrames, carSheetScale, nearestHeading, paintOf } from '../src/city/carPictures.js';
import { TILE_W } from '../src/game/iso.js';

vi.mock('phaser', () => ({ default: {} }));

const STYLES: readonly CarStyle[] = ['sedan', 'hatch', 'suv', 'van', 'pickup', 'taxi', 'bus'];
const DRIVEN = [...new Set(CAR_COLORS.map(styleForColor))];
const FULL_TURN = 32;
const QUARTER_TURNS = 4;
const SHADOW_REACH = 90;
const LARGEST_TEXTURE = 4096;

describe('which way a car is shown', () => {
  it('takes the nearest heading all the way round', () => {
    const step = (Math.PI * 2) / FULL_TURN;
    expect(nearestHeading(0, FULL_TURN)).toBe(0);
    expect(nearestHeading(Math.PI / 2, FULL_TURN)).toBe(8);
    expect(nearestHeading(-Math.PI / 2, FULL_TURN)).toBe(24);
    expect(nearestHeading(step * 0.49, FULL_TURN)).toBe(0);
    expect(nearestHeading(-step * 0.49, FULL_TURN)).toBe(0);
    expect(nearestHeading(-step * 0.51, FULL_TURN)).toBe(FULL_TURN - 1);
    expect(nearestHeading(Math.PI * 6 + step, FULL_TURN)).toBe(1);
  });

  it('has every lane heading for a bus', () => {
    expect([0, Math.PI / 2, Math.PI, -Math.PI / 2].map((h) => nearestHeading(h, QUARTER_TURNS))).toEqual([0, 1, 2, 3]);
  });
});

describe.each(STYLES)('the %s sheet', (style) => {
  it('has a picture of every layer for every heading', () => {
    const turns = style === 'bus' ? QUARTER_TURNS : FULL_TURN;
    expect(carFrames(style, 'paint')).toHaveLength(turns);
    expect(carFrames(style, 'body')).toHaveLength(turns);
    if (DRIVEN.includes(style)) expect(carFrames(style, 'driver')).toHaveLength(turns);
  });

  it('keeps its pictures apart and small enough for a phone', () => {
    const frames = CAR_LAYERS.flatMap((layer) => carFrames(style, layer));
    for (const [i, a] of frames.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(LARGEST_TEXTURE);
      expect(a.y + a.h).toBeLessThanOrEqual(LARGEST_TEXTURE);
      for (const b of frames.slice(i + 1)) {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    }
  });

  it('is as big as the body the game drives, around its middle', () => {
    const scale = carSheetScale(style);
    const reach = Math.hypot(carHalfLength(style), carHalfWidth(style)) * (TILE_W / Math.SQRT2);
    for (const { w, dx } of carFrames(style, 'paint')) {
      expect(dx / scale).toBeLessThan(0);
      expect((dx + w) / scale).toBeGreaterThan(0);
      expect(-dx / scale).toBeLessThan(reach + 8);
      expect((dx + w) / scale).toBeLessThan(reach + 8);
      expect(w / scale).toBeGreaterThan(carHalfWidth(style) * TILE_W * 0.9);
    }
    for (const { w, dx } of carFrames(style, 'body')) expect((dx + w) / scale).toBeLessThan(reach + SHADOW_REACH);
  });
});

describe('car paint', () => {
  it('keeps taxis yellow and everything else its own colour', () => {
    expect(paintOf('taxi', 0x123456)).toBe(TAXI_YELLOW);
    expect(paintOf('suv', 0x123456)).toBe(0x123456);
  });
});
