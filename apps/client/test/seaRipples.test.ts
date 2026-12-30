import { describe, expect, it, vi } from 'vitest';
import { lightAndShade } from '../src/game/seaRipples.js';

vi.mock('phaser', () => ({ default: {} }));

describe('the ripples on an island’s sea', () => {
  it('turn dark greys into shade, light ones into light, and leave middle grey clear', () => {
    const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 127, 128, 127, 255, 64, 64, 64, 255]);
    lightAndShade(pixels);
    expect([...pixels.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...pixels.slice(4, 8)]).toEqual([255, 255, 255, 255]);
    expect(pixels[11]).toBeLessThan(2);
    expect(pixels[12]).toBe(0);
    expect(pixels[15]).toBeGreaterThan(120);
    expect(pixels[15]).toBeLessThan(135);
  });
});
