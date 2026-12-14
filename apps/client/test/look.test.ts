import { CAR_TOP_SPEED } from '@byzantine-council/shared/city';
import { describe, expect, it } from 'vitest';
import { cockpitLayout } from '../src/drive/cockpitLayout.js';
import { toPage } from '../src/drive/lens.js';
import { Head, afterTurn, asideBy, mostTurn, rectAfterTurn, roomFor, wantedTurn, type Looking } from '../src/drive/look.js';
import type { Eye } from '../src/drive/types.js';

const PAGES = [[1440, 900], [1920, 1080], [2560, 1080], [1024, 768], [768, 1024], [844, 390], [667, 375], [390, 844], [360, 640]] as const;
const FOV = cockpitLayout(1440, 900).fov;
const FRAME = 1 / 60;

const ahead: Looking = { steer: 0, throttle: 0, speed: 0, aside: 0, drag: null };
const driving = (more: Partial<Looking>): Looking => ({ ...ahead, throttle: 1, speed: CAR_TOP_SPEED, ...more });

function turnFor(head: Head, now: Looking, seconds: number, frame = FRAME): number {
  for (let t = 0; t < seconds - frame / 2; t += frame) head.step(now, FOV, frame, false);
  return head.turn;
}

describe('wantedTurn', () => {
  it('looks straight ahead down a straight road', () => {
    expect(wantedTurn(driving({}), FOV, false)).toBe(0);
  });

  it('looks into a bend, to the side the car turns to, and keeps the road in view', () => {
    const left = wantedTurn(driving({ steer: -1 }), FOV, false);
    const right = wantedTurn(driving({ steer: 1 }), FOV, false);
    expect(left).toBeLessThan(-0.3);
    expect(right).toBeCloseTo(-left);
    expect(right).toBeLessThan(FOV / 2);
  });

  it('looks out of the side window when a car standing still is told to turn', () => {
    expect(wantedTurn({ ...ahead, steer: -1 }, FOV, false)).toBeCloseTo(-asideBy(FOV));
    expect(wantedTurn({ ...ahead, steer: 1 }, FOV, false)).toBeCloseTo(asideBy(FOV));
  });

  it('keeps facing the way ahead when a car with the gas down is held up', () => {
    expect(wantedTurn({ ...ahead, steer: -1, throttle: 1 }, FOV, false)).toBeCloseTo(0);
  });

  it('looks out of a side window at any speed when asked, and as far as the view is dragged', () => {
    expect(wantedTurn(driving({ steer: 1, aside: -1 }), FOV, false)).toBeCloseTo(-asideBy(FOV));
    expect(wantedTurn(driving({ drag: 0.5 }), FOV, false)).toBeCloseTo(asideBy(FOV) / 2);
    expect(wantedTurn(driving({ drag: -9 }), FOV, false)).toBeCloseTo(-mostTurn(FOV));
  });

  it('leaves the view alone in bends for players who want less motion, but still looks where they ask', () => {
    expect(wantedTurn(driving({ steer: -1 }), FOV, true)).toBeCloseTo(0);
    expect(wantedTurn(driving({ aside: 1 }), FOV, true)).toBeCloseTo(asideBy(FOV));
  });
});

describe('Head', () => {
  it('hardly moves for a tap on the wheel, and follows a held one within half a second', () => {
    const bend = wantedTurn(driving({ steer: 1 }), FOV, false);
    expect(turnFor(new Head(), driving({ steer: 1 }), 0.08)).toBeLessThan(bend * 0.15);
    expect(turnFor(new Head(), driving({ steer: 1 }), 0.5)).toBeGreaterThan(bend * 0.8);
  });

  it('never swings past where it is going, and faces forward again exactly', () => {
    const head = new Head();
    const to = wantedTurn(driving({ aside: -1 }), FOV, false);
    for (let i = 0; i < 180; i++) expect(head.step(driving({ aside: -1 }), FOV, FRAME, false)).toBeGreaterThanOrEqual(to - 1e-9);
    expect(head.turn).toBeCloseTo(to, 3);
    for (let i = 0; i < 180; i++) expect(head.step(driving({}), FOV, FRAME, false)).toBeLessThanOrEqual(1e-9);
    expect(head.turn).toBe(0);
  });

  it('turns alike on a slow screen and on a fast one', () => {
    const slow = turnFor(new Head(), driving({ steer: -1 }), 0.4, 1 / 20);
    const fast = turnFor(new Head(), driving({ steer: -1 }), 0.4, 1 / 120);
    expect(slow).toBeCloseTo(fast, 2);
  });

  it('faces forward at once on getting in', () => {
    const head = new Head();
    turnFor(head, driving({ aside: 1 }), 1);
    head.face();
    expect(head.turn).toBe(0);
    expect(head.step(driving({}), FOV, FRAME, false)).toBe(0);
  });
});

describe.each(PAGES)('the cabin on a page of %i by %i', (w, h) => {
  const l = cockpitLayout(w, h);
  const room = roomFor(w, h, l.fov, l.horizon);
  const turns = Array.from({ length: 41 }, (_, i) => ((i - 20) / 20) * mostTurn(l.fov));

  it('turns by the same numbers as the city outside it', () => {
    const eye: Eye = { x: 40, y: 25, z: 0.54, heading: 0.8, roll: 0 };
    for (const [far, right, up] of [[10, -4, 0.3], [6, 2, -0.4], [30, 11, 2]] as const) {
      const [cos, sin] = [Math.cos(eye.heading), Math.sin(eye.heading)];
      const point = [eye.x + cos * far - sin * right, eye.y + sin * far + cos * right, eye.z + up] as const;
      const before = toPage(eye, l.fov, l.horizon, w, h, point);
      for (const turn of turns) {
        const after = toPage({ ...eye, heading: eye.heading + turn }, l.fov, l.horizon, w, h, point);
        if (before === null || after === null) continue;
        const painted = afterTurn(room, turn, before.x, before.y);
        if (painted === null) continue;
        expect(painted.x).toBeCloseTo(after.x, 4);
        expect(painted.y).toBeCloseTo(after.y, 4);
      }
    }
  });

  it('is painted far enough past the page that no edge of it ever shows', () => {
    const { x0, y0, x1, y1 } = l.sheet;
    for (const turn of turns) {
      for (let i = 0; i <= 40; i++) {
        const x = x0 + ((x1 - x0) * i) / 40;
        const [top, foot] = [afterTurn(room, turn, x, y0), afterTurn(room, turn, x, y1)];
        if (top === null || foot === null || top.x < 0 || top.x > w) continue;
        expect(top.y).toBeLessThanOrEqual(0.5);
        expect(foot.y).toBeGreaterThanOrEqual(h - 0.5);
      }
    }
  });

  it('has side walls that reach as far back as anyone can look', () => {
    const behind = Math.PI / 2 + Math.atan2(l.wall - room.far, w / 2 - l.sheet.x0);
    expect(behind).toBeGreaterThan(mostTurn(l.fov) + l.fov / 2);
  });

  it('keeps every mirror’s glass inside its box, and leaves out those gone from the page', () => {
    for (const at of l.mirrors) {
      expect(rectAfterTurn(room, 0, at, w)).toEqual({ box: at, corners: null });
      for (const turn of turns) {
        const now = rectAfterTurn(room, turn, at, w);
        if (now === null || now.corners === null) continue;
        expect(now.box.x).toBeLessThan(w);
        expect(now.box.x + now.box.w).toBeGreaterThan(0);
        for (const [x, y] of now.corners) {
          expect(x).toBeGreaterThanOrEqual(now.box.x - 1e-6);
          expect(x).toBeLessThanOrEqual(now.box.x + now.box.w + 1e-6);
          expect(y).toBeGreaterThanOrEqual(now.box.y - 1e-6);
          expect(y).toBeLessThanOrEqual(now.box.y + now.box.h + 1e-6);
        }
      }
    }
    const [middle] = l.mirrors;
    if (middle !== undefined) expect(rectAfterTurn(room, mostTurn(l.fov), middle, w)).toBeNull();
  });
});
