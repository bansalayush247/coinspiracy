import { describe, expect, it } from 'vitest';
import { HungSigns, type SignLimits } from '../src/drive/hungSigns.js';
import type { StreetSign } from '../src/drive/signs.js';
import type { GpuPicture } from '../src/drive/types.js';

const LIMITS: SignLimits = { far: 70, near: 20, kept: 2, small: 1, sharp: 5 };

function sign(key: string, x: number): StreetSign {
  return { key, width: 10, height: 4, paint: () => undefined, corners: [[x, 0, 2], [x, 0, 2], [x, 0, 1], [x, 0, 1]] };
}

function street(signs: readonly StreetSign[], limits = LIMITS) {
  const alive = new Set<GpuPicture>();
  const drawn: { key: string; sharpness: number; picture: GpuPicture }[] = [];
  let latest: { key: string; sharpness: number } | null = null;
  const hung = new HungSigns(
    {
      picture: () => {
        const picture = { width: 1, height: 1 };
        alive.add(picture);
        if (latest !== null) drawn.push({ ...latest, picture });
        return picture;
      },
      free: (picture) => { alive.delete(picture); },
    },
    signs,
    limits,
    ({ key }, sharpness) => {
      latest = { key, sharpness };
      return {} as HTMLCanvasElement;
    },
  );
  return { hung, alive, drawn };
}

describe('the pictures of the signs in sight', () => {
  it('paints one picture a frame, the nearest sign first', () => {
    const { hung, drawn } = street([sign('b', 8), sign('a', 3)]);
    for (let i = 0; i < 6; i++) hung.inSight(0, 0, i);
    expect(drawn.map(({ key, sharpness }) => `${key}${String(sharpness)}`)).toEqual(['a1', 'a5', 'b1', 'b5']);
  });

  it('leaves out signs that are too far away', () => {
    const { hung } = street([sign('a', 3), sign('b', 90)]);
    for (let i = 0; i < 4; i++) hung.inSight(0, 0, i);
    expect(hung.inSight(0, 0, 5)).toHaveLength(1);
  });

  it('never shows a picture it has let go of', () => {
    const signs = Array.from({ length: 8 }, (_, i) => sign(`s${String(i)}`, i * 15));
    const { hung, alive } = street(signs);
    let released = 0;
    for (let i = 0; i < 400; i++) {
      const before = alive.size;
      const shown = hung.inSight(i * 0.3, 0, i / 60);
      if (alive.size < before) released++;
      expect(shown.every(({ picture }) => alive.has(picture))).toBe(true);
    }
    expect(released + alive.size).toBeGreaterThan(signs.length);
  });

  it('keeps every sharp picture that is needed now, even if there are more than it would like', () => {
    const { hung, alive } = street([sign('a', 1), sign('b', 2), sign('c', 3)]);
    for (let i = 0; i < 10; i++) hung.inSight(0, 0, i);
    expect(alive.size).toBe(6);
  });
});
