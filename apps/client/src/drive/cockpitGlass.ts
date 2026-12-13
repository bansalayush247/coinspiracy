// What lies between the driver and the city: the names of landmarks and players, and a glint on the windscreen.
import type { CockpitLayout } from './cockpitLayout.js';
import { css, fillShape, TRIM, type Cabin, type Ctx } from './cockpitPaint.js';
import type { Rect, Tag } from './types.js';

const MAX_WIDTHS = 240;

/** Names floating over the city, each in a pill above the point it belongs to. */
export class Names {
  readonly #widths = new Map<string, number>();

  /** Forgets measured texts, when the lettering's size changes. */
  clear(): void {
    this.#widths.clear();
  }

  /** Draws the tags; one that would cover an earlier one moves up above it. */
  draw(ctx: Ctx, l: CockpitLayout, font: string, tags: readonly Tag[]): void {
    const { u } = l;
    const size = Math.max(11, 12.5 * u);
    const height = size * 1.75;
    const tip = size * 0.42;
    ctx.font = `600 ${size}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placed: Rect[] = [];
    for (const tag of tags) {
      if (tag.alpha <= 0.02) continue;
      const w = this.#width(ctx, tag.text) + size * 1.5;
      const x = Math.max(6, Math.min(l.w - w - 6, tag.x - w / 2));
      let y = tag.y - tip - height;
      for (let tries = 0; tries < 3; tries++) {
        const top = y;
        const hit = placed.find((p) => x < p.x + p.w + 3 && x + w + 3 > p.x && top < p.y + p.h + 3 && top + height + 3 > p.y);
        if (hit === undefined) break;
        y = hit.y - height - 4;
      }
      placed.push({ x, y, w, h: height });
      ctx.globalAlpha = tag.alpha;
      ctx.beginPath();
      ctx.roundRect(x, y, w, height, height / 2);
      ctx.fillStyle = 'rgba(24, 15, 36, 0.84)';
      ctx.fill();
      ctx.strokeStyle = tag.accent;
      ctx.lineWidth = Math.max(1, 1.3 * u);
      ctx.stroke();
      const px = Math.max(x + height / 2, Math.min(x + w - height / 2, tag.x));
      fillShape(ctx, tag.accent, [[px - tip * 0.8, y + height], [px + tip * 0.8, y + height], [px, y + height + tip]]);
      ctx.fillStyle = css(TRIM.cream);
      ctx.fillText(tag.text, x + w / 2, y + height / 2 + 0.5);
    }
    ctx.globalAlpha = 1;
  }

  #width(ctx: Ctx, text: string): number {
    const known = this.#widths.get(text);
    if (known !== undefined) return known;
    if (this.#widths.size >= MAX_WIDTHS) this.#widths.clear();
    const width = ctx.measureText(text).width;
    this.#widths.set(text, width);
    return width;
  }
}

/** Two slanting glints on the windscreen. */
export function drawSheen(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { w, roof, cowl } = l;
  const slant = (cowl - roof) * 0.42;
  for (const [from, width, alpha] of [[0.2, 0.09, 0.045], [0.315, 0.022, 0.04]] as const) {
    const x = w * from;
    fillShape(ctx, css(cab.sky, alpha * cab.shine), [[x + slant, roof], [x + slant + w * width, roof], [x + w * width, cowl], [x, cowl]]);
  }
}
