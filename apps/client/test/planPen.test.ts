import { describe, expect, it } from 'vitest';
import { PlanPen } from '../src/drive/planPen.js';
import { TILE_H, TILE_W, worldToScreen } from '../src/game/iso.js';
import type { Ctx } from '../src/game/groundPaint.js';
import { solidOf, tellWorldPoint, type ScreenPt } from '../src/game/solid.js';

interface Drawn {
  readonly kind: 'fill' | 'stroke';
  readonly points: { x: number; y: number }[];
}

// Keeps what a plan paints, its points taken through the canvas's own transform.
function canvas(): { ctx: Ctx; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  let tilt = [1, 0, 0, 1, 0, 0];
  let points: { x: number; y: number }[] = [];
  const put = (x: number, y: number): void => {
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = tilt;
    points.push({ x: a * x + c * y + e, y: b * x + d * y + f });
  };
  const ctx = {
    save: () => undefined,
    restore: () => undefined,
    transform: (...m: number[]) => {
      tilt = m;
    },
    beginPath: () => {
      points = [];
    },
    moveTo: put,
    lineTo: put,
    fill: () => drawn.push({ kind: 'fill', points }),
    stroke: () => drawn.push({ kind: 'stroke', points }),
  };
  return { ctx: ctx as unknown as Ctx, drawn };
}

function project(x: number, y: number, z = 0): ScreenPt {
  const flat = worldToScreen(x, y);
  const p = { x: flat.x, y: flat.y - z };
  tellWorldPoint(p, x, y, z);
  return p;
}

const square = (x: number, y: number, z = 0): ScreenPt[] => [project(x, y, z), project(x + 1, y, z), project(x + 1, y + 1, z), project(x, y + 1, z)];

describe('laying flat drawings out as a plan', () => {
  it('puts a shape on the ground back on the tiles it was drawn for', () => {
    const pen = new PlanPen((g) => {
      solidOf(g)?.face(0xffffff, square(61, 30), 1);
    });
    const { ctx, drawn } = canvas();
    pen.paint(ctx, 56, 24, 16);
    const corners = [[61, 30], [62, 30], [62, 31], [61, 31]] as const;
    expect(drawn).toHaveLength(1);
    drawn[0]?.points.forEach((p, i) => {
      expect(p.x).toBeCloseTo(corners[i]?.[0] ?? -1, 9);
      expect(p.y).toBeCloseTo(corners[i]?.[1] ?? -1, 9);
    });
  });

  it('turns a round thing drawn flat back into a circle', () => {
    const pen = new PlanPen((g) => {
      const { x, y } = worldToScreen(10, 12);
      g.fillStyle(0x222222, 1);
      g.fillEllipse(x, y, TILE_W, TILE_H);
    });
    const { ctx, drawn } = canvas();
    pen.paint(ctx, 8, 8, 8);
    const reach = (drawn[0]?.points ?? []).map((p) => Math.hypot(p.x - 10, p.y - 12));
    expect(Math.max(...reach) - Math.min(...reach)).toBeLessThan(1e-9);
  });

  it('leaves out faces that stand up from the ground', () => {
    const pen = new PlanPen((g) => {
      solidOf(g)?.face(0xffffff, [project(5, 5), project(6, 5), project(6, 5, -3), project(5, 5, -3)], 1);
    });
    const { ctx, drawn } = canvas();
    pen.paint(ctx, 0, 0, 16);
    expect(drawn).toHaveLength(0);
  });

  it('paints only what reaches into the square asked for', () => {
    const pen = new PlanPen((g) => {
      for (const c of [1, 9]) solidOf(g)?.face(0xffffff, square(c, 2), 1);
      g.lineStyle(2, 0, 1);
      const [a, b] = [worldToScreen(3, 2), worldToScreen(3, 6)];
      g.lineBetween(a.x, a.y, b.x, b.y);
    });
    const { ctx, drawn } = canvas();
    pen.paint(ctx, 0, 0, 4);
    expect(drawn.map((d) => d.kind)).toStrictEqual(['fill', 'stroke']);
  });
});
