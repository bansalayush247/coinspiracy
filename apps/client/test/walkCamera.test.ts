import { BUILDING_DOORS, CITY_MAP, CITY_HEIGHT, CITY_WIDTH } from '@byzantine-council/shared/city';
import { canStand } from '@byzantine-council/shared/pathfinding';
import { describe, expect, it } from 'vitest';
import { toPage } from '../src/drive/lens.js';
import { WalkCamera, clearBack, seenThrough, walkLens } from '../src/drive/walkCamera.js';
import { cityTop } from '../src/drive/walkGround.js';

const open = (): number => 0;
const FRAME = 1 / 60;
const PAGES = [[1440, 900], [2560, 1080], [768, 1024], [844, 390], [390, 844]] as const;

const turned = (ask: number, seconds: number, frame = FRAME): number => {
  const camera = new WalkCamera();
  camera.face(0);
  for (let t = 0; t < seconds - frame / 2; t += frame) camera.turn(ask, frame);
  return camera.heading;
};

describe('turning on foot', () => {
  it('turns left for left and right for right, the same way round as the keys', () => {
    expect(turned(-1, 0.5)).toBeLessThan(-0.5);
    expect(turned(1, 0.5)).toBeCloseTo(-turned(-1, 0.5), 6);
  });

  it('stops soon after the key is let go, and never turns by itself', () => {
    const camera = new WalkCamera();
    camera.face(0);
    for (let i = 0; i < 30; i++) camera.turn(1, FRAME);
    for (let i = 0; i < 60; i++) camera.turn(0, FRAME);
    const { heading } = camera;
    for (let i = 0; i < 60; i++) camera.turn(0, FRAME);
    expect(camera.heading).toBe(heading);
  });

  it('turns about as far on a slow screen as on a quick one', () => {
    expect(Math.abs(turned(1, 0.6, 1 / 30) - turned(1, 0.6, 1 / 120))).toBeLessThan(0.08);
  });

  it('looks the way the view is dragged, as in a car', () => {
    const camera = new WalkCamera();
    camera.face(0);
    camera.drag(-0.2);
    expect(camera.heading).toBeLessThan(0);
  });
});

describe('the eye behind somebody', () => {
  it('stands behind them, over their shoulder, with all of them on the page', () => {
    for (const [w, h] of PAGES) {
      const { fov, horizon } = walkLens(w, h);
      const { eye, solid } = new WalkCamera().follow(60, 60, 0, open, FRAME);
      const [foot, head] = [0, 0.8].map((z) => toPage(eye, fov, horizon, w, h, [60, 60, z]));
      expect(solid).toBe(1);
      expect(eye.y).toBeGreaterThan(62);
      expect(foot?.y).toBeLessThan(h);
      expect(head?.y).toBeGreaterThan(0);
      expect(foot?.x).toBeCloseTo(w / 2, 5);
    }
  });

  it('comes closer for a wall behind them and goes back once it is clear', () => {
    const wall = (_x: number, y: number): number => (y > 61 ? 5 : 0);
    const camera = new WalkCamera();
    const near = camera.follow(60, 60, 0, wall, FRAME).eye;
    expect(near.y).toBeLessThan(61);
    let { eye } = camera.follow(60, 60, 0, open, FRAME);
    expect(eye.y).toBeLessThan(61.2);
    for (let i = 0; i < 240; i++) ({ eye } = camera.follow(60, 60, 0, open, FRAME));
    expect(eye.y).toBeGreaterThan(62.4);
  });

  it('fades them out when the eye has no room behind them at all', () => {
    const wall = (_x: number, y: number): number => (y > 60.25 ? 5 : 0);
    expect(new WalkCamera().follow(60, 60, 0, wall, FRAME).solid).toBe(0);
  });

  it('sees through anyone who steps in between, and nobody beyond', () => {
    expect(seenThrough(0.5)).toBeLessThan(0.2);
    expect(seenThrough(2.5)).toBe(1);
  });

  it('looks over low walls', () => {
    expect(clearBack(60, 60, -Math.PI / 2, (_x, y) => (y > 61 ? 0.4 : 0))).toBe(1);
  });

  it('never ends up inside a building, wherever they stand and whichever way they look', () => {
    const camera = new WalkCamera();
    for (let y = 2; y < CITY_HEIGHT - 2; y += 3) {
      for (let x = 2; x < CITY_WIDTH - 2; x += 3) {
        const at = { x: x + 0.5, y: y + 0.5 };
        if (!canStand(CITY_MAP, at)) continue;
        for (let a = 0; a < 8; a++) {
          camera.face((a * Math.PI) / 4);
          const { eye } = camera.follow(at.x, at.y, 0, cityTop, FRAME);
          expect(cityTop(eye.x, eye.y), `at ${String(at.x)}, ${String(at.y)}`).toBeLessThanOrEqual(eye.z);
        }
      }
    }
  });

  it('keeps clear of the walls round every door', () => {
    for (const door of BUILDING_DOORS) expect(cityTop(door.at.x, door.at.y)).toBe(0);
  });
});
