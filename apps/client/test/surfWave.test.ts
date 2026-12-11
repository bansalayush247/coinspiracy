import { describe, expect, it } from 'vitest';
import { SURF, rising, runUp } from '../src/city/surfWave.js';

describe('runUp', () => {
  it('starts at the shoreline, peaks when the uprush ends and slides back by the end of the cycle', () => {
    expect(runUp(0)).toBe(0);
    expect(runUp(SURF.uprush)).toBeCloseTo(1, 6);
    expect(runUp(0.999_999)).toBeCloseTo(0, 4);
  });

  it('climbs faster than it slides back', () => {
    const quarterUp = runUp(SURF.uprush * 0.25);
    const quarterDown = 1 - runUp(SURF.uprush + (1 - SURF.uprush) * 0.25);
    expect(quarterUp).toBeGreaterThan(quarterDown);
  });

  it('repeats every cycle and stays between the shoreline and the full run-up', () => {
    for (let u = -2; u <= 2; u += 0.037) {
      expect(runUp(u)).toBeCloseTo(runUp(u + 1), 9);
      expect(runUp(u)).toBeGreaterThanOrEqual(0);
      expect(runUp(u)).toBeLessThanOrEqual(1);
    }
  });
});

describe('rising', () => {
  it('is true only during the uprush', () => {
    expect(rising(0.1)).toBe(true);
    expect(rising(SURF.uprush + 0.01)).toBe(false);
    expect(rising(1.1)).toBe(true);
  });
});
