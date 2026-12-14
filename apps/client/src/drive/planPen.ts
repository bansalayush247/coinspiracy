// Keeps the city's flat drawings so that any part of them can be laid out as a plan. They are drawn for a tilted camera;
// a point on the ground has exactly one place on the screen, so undoing the tilt puts kerbs, boards and road paint back on
// the map, seen straight from above.
import type { G } from '../city/scrapShapes.js';
import type { Ctx } from '../game/groundPaint.js';
import { TILE_H, TILE_W, screenToWorld } from '../game/iso.js';
import { cssColor } from '../game/palette.js';
import type { Pen } from '../game/pen.js';
import { withWorldPoints, type ScreenPt, type SolidShapes } from '../game/solid.js';

// One filled shape or one set of lines, in screen pixels, with the tiles it reaches over.
interface Mark {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly color: string;
  readonly alpha: number;
  /** How wide its lines are, or null for a filled shape. */
  readonly width: number | null;
  readonly lines: readonly (readonly ScreenPt[])[];
}

const ROUND_STEPS = 24;
const ring = (x: number, y: number, width: number, height: number): ScreenPt[] => Array.from({ length: ROUND_STEPS }, (_, i) => {
  const a = (i / ROUND_STEPS) * Math.PI * 2;
  return { x: x + (Math.cos(a) * width) / 2, y: y + (Math.sin(a) * height) / 2 };
});

/** A drawing target that remembers whatever lies on the ground and paints it from above, in tiles. */
export class PlanPen implements Pen {
  readonly #marks: Mark[] = [];
  readonly #raised = new Set<ScreenPt>();
  #fill = { color: '#000000', alpha: 1 };
  #line = { color: '#000000', alpha: 1, width: 1 };
  #path: ScreenPt[][] = [];

  /** What the art helpers hand over whole. Only outlines lying on the ground belong on a plan. */
  readonly solid: SolidShapes = {
    box: () => undefined,
    drum: () => undefined,
    sheet: () => undefined,
    slab: () => undefined,
    tuft: () => undefined,
    face: (color, pts, alpha) => {
      if (!pts.some((p) => this.#raised.has(p))) this.#keep([pts], { color: cssColor(color), alpha }, null);
    },
  };

  /** Runs some drawings and keeps what they put on the ground. */
  constructor(draw: (g: G) => void) {
    withWorldPoints((p, _x, _y, z) => {
      if (z !== 0) this.#raised.add(p);
    }, () => {
      draw(this as unknown as G);
    });
    this.#raised.clear();
  }

  /** Paints what lies in the `size` by `size` tiles from `c0`, `r0` onto a canvas measured in tiles. */
  paint(ctx: Ctx, c0: number, r0: number, size: number): void {
    ctx.save();
    ctx.transform(1 / TILE_W, -1 / TILE_W, 1 / TILE_H, 1 / TILE_H, 0, 0);
    for (const { x0, y0, x1, y1, color, alpha, width, lines } of this.#marks) {
      if (x1 < c0 || y1 < r0 || x0 > c0 + size || y0 > r0 + size) continue;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const line of lines) {
        line.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
      }
      if (width === null) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  clear(): this {
    this.#marks.length = 0;
    return this;
  }

  fillStyle(color: number, alpha = 1): this {
    this.#fill = { color: cssColor(color), alpha };
    return this;
  }

  lineStyle(width: number, color: number, alpha = 1): this {
    this.#line = { color: cssColor(color), alpha, width };
    return this;
  }

  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): this {
    return this.#keep([[{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }]], this.#fill, null);
  }

  fillEllipse(x: number, y: number, width: number, height: number): this {
    return this.#keep([ring(x, y, width, height)], this.#fill, null);
  }

  strokeEllipse(x: number, y: number, width: number, height: number): this {
    const around = ring(x, y, width, height);
    return this.#keep([[...around, ...around.slice(0, 1)]], this.#line, this.#line.width);
  }

  fillCircle(x: number, y: number, radius: number): this {
    return this.fillEllipse(x, y, radius * 2, radius * 2);
  }

  strokeCircle(x: number, y: number, radius: number): this {
    return this.strokeEllipse(x, y, radius * 2, radius * 2);
  }

  lineBetween(x0: number, y0: number, x1: number, y1: number): this {
    return this.#keep([[{ x: x0, y: y0 }, { x: x1, y: y1 }]], this.#line, this.#line.width);
  }

  beginPath(): this {
    this.#path = [];
    return this;
  }

  moveTo(x: number, y: number): this {
    this.#path.push([{ x, y }]);
    return this;
  }

  lineTo(x: number, y: number): this {
    const line = this.#path.at(-1);
    if (line === undefined) this.#path.push([{ x, y }]);
    else line.push({ x, y });
    return this;
  }

  closePath(): this {
    const line = this.#path.at(-1);
    const [first] = line ?? [];
    if (line !== undefined && first !== undefined) line.push(first);
    return this;
  }

  fillPath(): this {
    return this.#keep(this.#path, this.#fill, null);
  }

  strokePath(): this {
    return this.#keep(this.#path, this.#line, this.#line.width);
  }

  #keep(lines: readonly (readonly ScreenPt[])[], { color, alpha }: { readonly color: string; readonly alpha: number }, width: number | null): this {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of lines.flat()) {
      const { x, y } = screenToWorld(p.x, p.y);
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
    const half = (width ?? 0) / TILE_H;
    this.#marks.push({ x0: x0 - half, y0: y0 - half, x1: x1 + half, y1: y1 + half, color, alpha, width, lines });
    return this;
  }
}
