import { CAR_TOP_SPEED } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { cabinShape, cockpitLayout, type Round } from '../src/drive/cockpitLayout.js';
import { CabinMotion, revsAt, type Driving } from '../src/drive/cockpitMotion.js';
import { Rain } from '../src/drive/cockpitRain.js';
import type { Rect } from '../src/drive/types.js';

const PAGES = [
  [1440, 900], [1920, 1080], [1180, 680], [2560, 1080], [1024, 768], [768, 1024],
  [844, 390], [667, 375], [390, 844], [375, 667], [360, 640],
] as const;

const FRAME = 1 / 60;

const around = ({ x, y, r }: Round): Rect => ({ x: x - r, y: y - r, w: r * 2, h: r * 2 });
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, w: number, h: number): boolean => a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h;

describe('cabinShape', () => {
  it('tells windows, phones on their side and phones held upright apart', () => {
    expect(cabinShape(1440, 900)).toBe('wide');
    expect(cabinShape(768, 1024)).toBe('wide');
    expect(cabinShape(844, 390)).toBe('short');
    expect(cabinShape(667, 375)).toBe('short');
    expect(cabinShape(390, 844)).toBe('tall');
  });
});

describe.each(PAGES)('cockpitLayout at %i by %i', (w, h) => {
  const l = cockpitLayout(w, h);
  const dials = l.dials.map(around);

  it('keeps the dials and the map on the page, above the drive buttons and apart from each other', () => {
    const parts = [...dials, l.gps];
    for (const part of parts) {
      expect(inside(part, w, h)).toBe(true);
      expect(part.y + part.h).toBeLessThanOrEqual(l.clear);
      expect(parts.filter((other) => overlap(part, other))).toEqual([part]);
    }
  });

  it('shows both dials whole inside the rim of the wheel, on the right-hand side of the car', () => {
    expect(l.wheel.x).toBeGreaterThan(w / 2);
    for (const d of l.dials) expect(Math.hypot(d.x - l.wheel.x, d.y - l.wheel.y) + d.r).toBeLessThan(l.wheel.r * 0.95);
  });

  it('leaves the road ahead clear from the horizon down to the bonnet', () => {
    const horizon = l.horizon * h;
    const road = l.crest - horizon;
    expect(road).toBeGreaterThan(h * 0.14);
    expect(l.gps.y - horizon).toBeGreaterThan(h * 0.14);
    expect(l.wheel.y - l.wheel.r - horizon).toBeGreaterThan(h * 0.14);
  });

  it('hangs the mirrors on the page, clear of the map, the dials and the compass', () => {
    expect(l.mirrors.length).toBeGreaterThan(0);
    for (const m of l.mirrors) {
      expect(inside(m, w, h)).toBe(true);
      for (const other of [...dials, l.gps, l.compass]) expect(overlap(m, other)).toBe(false);
    }
  });
});

describe('CabinMotion', () => {
  const still: Driving = { seconds: 0, heading: 0, speed: 0, steer: 0, throttle: 0 };

  function drive(motion: CabinMotion, from: number, seconds: number, at: (t: number) => Partial<Driving>, calm = false): number {
    const frames = Math.round(seconds / FRAME);
    for (let i = 1; i <= frames; i++) motion.step({ ...still, seconds: from + i * FRAME, ...at(i * FRAME) }, calm);
    return from + seconds;
  }

  it('settles the needle on the speed the drive bar shows', () => {
    const motion = new CabinMotion();
    drive(motion, 0, 2, () => ({ speed: CAR_TOP_SPEED, throttle: 1 }));
    expect(motion.kmh).toBeCloseTo(motion.reading(CAR_TOP_SPEED), 1);
    expect(motion.travelled).toBeCloseTo(CAR_TOP_SPEED * 2, 0);
  });

  it('turns the wheel further than the hands, and brings both back to the middle', () => {
    const motion = new CabinMotion();
    const t = drive(motion, 0, 1, () => ({ steer: 1, speed: 3 }));
    expect(motion.grip).toBeGreaterThan(0);
    expect(motion.wheel).toBeGreaterThan(motion.grip);
    drive(motion, t, 2, () => ({ steer: 0, speed: 3 }));
    expect(motion.wheel).toBeCloseTo(0, 3);
    expect(motion.grip).toBeCloseTo(0, 3);
  });

  it('leaves the wheel of a car standing still just as it was, whatever is held', () => {
    const parked = new CabinMotion();
    drive(parked, 0, 1, () => ({ steer: -1 }));
    expect(parked.wheel).toBe(0);
    expect(parked.grip).toBe(0);
    const stopped = new CabinMotion();
    const t = drive(stopped, 0, 1, () => ({ steer: 1, speed: 3 }));
    const { wheel, grip } = stopped;
    drive(stopped, t, 2, () => ({ steer: -1 }));
    expect(stopped.wheel).toBe(wheel);
    expect(stopped.grip).toBe(grip);
    stopped.straighten();
    expect(stopped.wheel).toBe(0);
    expect(stopped.grip).toBe(0);
  });

  it('swings the charm away from a turn, and keeps it still for players who want less motion', () => {
    const turning = (t: number): Partial<Driving> => ({ speed: 4, heading: t * 2 });
    const lively = new CabinMotion();
    drive(lively, 0, 0.3, turning);
    expect(lively.swing).toBeLessThan(-0.05);
    const calm = new CabinMotion();
    drive(calm, 0, 0.3, turning, true);
    expect(calm.swing).toBe(0);
  });

  it('flashes the indicator while the wheel is held over, not for a tap', () => {
    const motion = new CabinMotion();
    let t = drive(motion, 0, 0.1, () => ({ steer: -1, speed: 3 }));
    t = drive(motion, t, 0.1, () => ({ steer: 0, speed: 3 }));
    expect(motion.signal).toBe(0);
    t = drive(motion, t, 0.5, () => ({ steer: -1, speed: 3 }));
    expect(motion.signal).toBe(-1);
    drive(motion, t, 1, () => ({ steer: 0, speed: 3 }));
    expect(motion.signal).toBe(0);
  });

  it('signals nothing for a driver who only looks out of a parked car', () => {
    const motion = new CabinMotion();
    drive(motion, 0, 1, () => ({ steer: -1 }));
    expect(motion.signal).toBe(0);
  });

  it('takes no leap when the clock jumps', () => {
    const motion = new CabinMotion();
    motion.step({ ...still, speed: 4 }, false);
    motion.step({ ...still, speed: 4, seconds: 90 }, false);
    expect(motion.travelled).toBeLessThan(0.5);
  });
});

describe('revsAt', () => {
  it('idles at a standstill and never runs past the end of the dial', () => {
    expect(revsAt(0, 0)).toBeLessThan(1);
    for (let speed = -CAR_TOP_SPEED; speed <= CAR_TOP_SPEED; speed += 0.05) {
      expect(revsAt(speed, 1)).toBeGreaterThan(0);
      expect(revsAt(speed, 1)).toBeLessThan(7);
    }
  });

  it('drops back each time the car changes up', () => {
    const revs = Array.from({ length: 80 }, (_, i) => revsAt((CAR_TOP_SPEED * (i + 2)) / 82, 0));
    const changes = revs.filter((r, i) => r < (revs[i - 1] ?? 0)).length;
    expect(changes).toBe(2);
  });
});

describe('Rain', () => {
  it('sweeps the wipers while it rains and parks them once it stops', () => {
    const l = cockpitLayout(1440, 900);
    const rain = new Rain();
    expect(rain.sweep).toBe(0);
    let furthest = 0;
    for (let t = 0; t < 2; t += FRAME) {
      rain.step(l, true, 0, FRAME, false);
      furthest = Math.max(furthest, rain.sweep);
    }
    expect(furthest).toBeGreaterThan(0.98);
    for (let t = 0; t < 3; t += FRAME) rain.step(l, false, 0, FRAME, false);
    expect(rain.sweep).toBe(0);
  });
});
