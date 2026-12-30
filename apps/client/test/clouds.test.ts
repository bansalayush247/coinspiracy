import { describe, expect, it } from 'vitest';
import { CLOUD_FLOATS, CLOUD_SHEET, cloudBank, cloudPlan } from '../src/drive/clouds.js';

const PER_CLOUD = 6 * CLOUD_FLOATS;

const clouds = (): number[][] => {
  const bank = [...cloudBank()];
  return Array.from({ length: bank.length / PER_CLOUD }, (_, i) => bank.slice(i * PER_CLOUD, (i + 1) * PER_CLOUD));
};

const corner = (cloud: readonly number[], at: number): number[] => cloud.slice(at * CLOUD_FLOATS, (at + 1) * CLOUD_FLOATS);

describe('the clouds round the sky', () => {
  it('are whole, and the same on every device', () => {
    expect(cloudBank().length % PER_CLOUD).toBe(0);
    expect(cloudBank()).toEqual(cloudBank());
  });

  it('use every cloud on the sheet', () => {
    const cells = clouds().map((cloud) => {
      const [, , , , , , u = 0, v = 0] = corner(cloud, 3);
      return `${String(Math.round(u * CLOUD_SHEET.across))},${String(Math.round(v * CLOUD_SHEET.down))}`;
    });
    expect(new Set(cells).size).toBe(CLOUD_SHEET.across * CLOUD_SHEET.down);
  });

  it('are drawn from the farthest to the nearest', () => {
    const deep = clouds().map((cloud) => corner(cloud, 0)[3] ?? 0);
    expect(deep).toEqual([...deep].sort((a, b) => b - a));
  });

  it('never stand the same cloud next to itself', () => {
    const depths = new Set(clouds().map((cloud) => corner(cloud, 0)[3]));
    for (const depth of depths) {
      const row = clouds().filter((cloud) => corner(cloud, 0)[3] === depth);
      const cells = row.map((cloud) => corner(cloud, 0).slice(6).join());
      cells.forEach((cell, i) => {
        expect(cell).not.toBe(cells[(i + 1) % cells.length]);
      });
    }
  });

  it('take a quarter of the memory on a slow device', () => {
    const [full, low] = [cloudPlan(false).size, cloudPlan(true).size];
    expect(full).toEqual([CLOUD_SHEET.across * CLOUD_SHEET.width, CLOUD_SHEET.down * CLOUD_SHEET.height]);
    expect(low.map((side) => side * 2)).toEqual(full);
  });
});
