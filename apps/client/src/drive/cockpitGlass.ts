// What hangs between the driver and the city: the names of landmarks and players, a glint on the windscreen, and the
// council's brass charm on its cord under the mirror.
import type { CockpitLayout } from './cockpitLayout.js';
import { brass, councilMark, css, fillShape, TRIM, type CabinLight, type Ctx } from './cockpitPaint.js';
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
export function drawSheen(ctx: Ctx, l: CockpitLayout, light: CabinLight): void {
  const { w, roof, cowl } = l;
  const slant = (cowl - roof) * 0.42;
  for (const [from, width, alpha] of [[0.2, 0.09, 0.045], [0.315, 0.022, 0.04]] as const) {
    const x = w * from;
    fillShape(ctx, css(light.sky, alpha * light.shine), [[x + slant, roof], [x + slant + w * width, roof], [x + w * width, cowl], [x, cowl]]);
  }
}

/** Draws the charm hanging from the mirror at `swing` radians from straight down. */
export function drawCharm(ctx: Ctx, l: CockpitLayout, light: CabinLight, swing: number): void {
  const [m] = l.mirrors;
  if (m === undefined) return;
  const { u } = l;
  const r = 10.5 * u;
  const drop = 34 * u;
  ctx.save();
  ctx.translate(m.x + m.w * 0.5, m.y + m.h + 9 * u);
  ctx.rotate(swing);
  ctx.strokeStyle = css(light.tone(0x3b1f2a));
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, drop);
  ctx.stroke();
  const disc = (y: number, radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(drop * 0.6, 3.6 * u, css(light.tone(TRIM.wax)));
  disc(drop * 0.6 - 0.9 * u, 1.3 * u, css(light.tone(0xf39a82)));
  const y = drop + r;
  disc(y, r + 1.4 * u, css(light.tone(TRIM.ink), 0.75));
  disc(y, r, brass(ctx, light, -r * 0.7, y - r * 0.8, r * 0.7, y + r * 0.8));
  disc(y, r * 0.8, css(light.tone(0xc08a33)));
  councilMark(ctx, 0, y, r * 0.62, css(light.tone(TRIM.brassLit)), css(light.tone(TRIM.coral)), css(light.tone(TRIM.ink)));
  ctx.restore();
}
