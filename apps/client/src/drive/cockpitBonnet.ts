// The bonnet beyond the windscreen, in the car's own paint: the sky lies on it, and reflections slide back over it as
// the car moves. The driver sits to the right of the car's middle, so it stretches further to the left.
import { mix } from '../game/palette.js';
import { cowlAt, type CockpitLayout } from './cockpitLayout.js';
import { councilMark, css, fillShape, linear, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { roomFor } from './look.js';

const FRONT = [0.2, 0.665] as const;
const FOOT = [-0.24, 0.94] as const;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// A point on the bonnet: `back` from its front edge (0) to the windscreen (1), `across` from its left wing (-1) to its right (1).
function onBonnet(l: CockpitLayout, back: number, across: number): Pt {
  const t = (across + 1) / 2;
  const corner = Math.max(0, (Math.abs(across) - 0.62) / 0.38) ** 2.4;
  const frontX = lerp(FRONT[0], FRONT[1], t) * l.w;
  const frontY = l.crest + (across * across * 6 + corner * 12) * l.u;
  const footX = lerp(FOOT[0], FOOT[1], t) * l.w;
  const footY = cowlAt(l, footX) + 14 * l.u;
  const bulge = Math.sin(Math.PI * back) * corner * 9 * l.u;
  return [lerp(frontX, footX, back) + bulge * Math.sign(across), lerp(frontY, footY, back) - bulge];
}

const across = (l: CockpitLayout, back: number, from = -1, to = 1, lift = 0): Pt[] =>
  Array.from({ length: 65 }, (_, i) => {
    const t = lerp(from, to, i / 64);
    const [x, y] = onBonnet(l, back, t);
    return [x, y - lift * (1 - t * t)];
  });

const down = (l: CockpitLayout, t: number, from = 0, to = 1): Pt[] => Array.from({ length: 17 }, (_, i) => onBonnet(l, lerp(from, to, i / 16), t));

/** The bonnet's outline on the page. */
export function bonnetOutline(l: CockpitLayout): Path2D {
  const path = new Path2D();
  // Its foot runs on down behind the dashboard and the doors, so that nothing shows between.
  const foot = across(l, 1).map(([x, y]) => [x, y + 40 * l.u] as const);
  const pts = [...across(l, 0), ...down(l, 1), ...foot.reverse(), ...down(l, -1).reverse()];
  pts.forEach(([x, y], i) => {
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  return path;
}

/**
 * The bonnet's left wing where it leaves the front of the cabin for the side window: how high it stands there, and how far
 * along the side wall it goes before a door `sill` high hides it.
 */
export function wingBeside(l: CockpitLayout, sill: number): { readonly height: number; readonly until: number } {
  const edge = l.sheet.x0;
  const line = down(l, -1);
  const i = line.findIndex(([x]) => x <= edge);
  const [near, far] = [line[i - 1], line[i]];
  if (near === undefined || far === undefined) return { height: sill, until: 0 };
  const height = near[1] + ((far[1] - near[1]) * (edge - near[0])) / (far[0] - near[0]);
  const { x: mid, far: front } = roomFor(l.w, l.h, l.fov, l.horizon);
  // The same way out from the eye meets the wall nearer than it meets the front.
  const [foot] = line.at(-1) ?? [edge];
  return { height, until: front * (1 - (mid - edge) / (mid - foot)) };
}

// A raised line running down the bonnet: lit on the side toward the sun, in shadow on the other.
function crease(ctx: Ctx, l: CockpitLayout, at: number, width: number, cab: Cabin): void {
  const side = (from: number, to: number, fill: string): void => {
    fillShape(ctx, fill, [...down(l, at + from, 0.02), ...down(l, at + to, 0.02).reverse()]);
  };
  side(-width, 0, css(cab.sky, 0.2 * cab.shine));
  side(-width * 0.3, 0, css(0xffffff, 0.3 * cab.shine));
  side(0, width * 1.3, css(TRIM.ink, 0.17));
}

/** The car's own paint with the sky lying on it, from the front edge of the bonnet down to the windscreen's foot. */
export function bodyPaint(ctx: Ctx, l: CockpitLayout, carColor: number, cab: Cabin): CanvasGradient {
  const body = cab.tone(carColor);
  return linear(ctx, 0, l.crest, 0, cowlAt(l, l.w * 0.1) + 14 * l.u, [
    [0, css(mix(body, cab.tone(cab.sky), 0.5))],
    [0.16, css(mix(body, cab.tone(0xffffff), 0.2))],
    [0.5, css(body)],
    [1, css(mix(body, cab.tone(TRIM.ink), 0.5))],
  ]);
}

/** How strongly the sun whitens the far wing. */
export const WING_LIT = 0.16;

/** Paints the bonnet in the car's colour. */
export function paintBonnet(ctx: Ctx, l: CockpitLayout, outline: Path2D, carColor: number, cab: Cabin): void {
  const { u, w, crest, sheet } = l;
  const all = [sheet.x0, crest - 4 * u, sheet.x1 - sheet.x0, l.cowl - crest + 80 * u] as const;
  ctx.save();
  ctx.clip(outline);
  ctx.fillStyle = bodyPaint(ctx, l, carColor, cab);
  ctx.fillRect(...all);
  // The far wing catches the sun and the near one falls away from it.
  ctx.fillStyle = linear(ctx, w * 0.05, 0, w * 0.95, 0, [[0, css(0xffffff, WING_LIT * cab.shine)], [0.35, css(0xffffff, 0)], [0.6, css(TRIM.ink, 0)], [1, css(TRIM.ink, 0.28)]]);
  ctx.fillRect(...all);
  crease(ctx, l, -0.4, 0.045, cab);
  crease(ctx, l, 0.4, 0.045, cab);
  for (const t of [-0.84, 0.84]) {
    fillShape(ctx, css(TRIM.ink, 0.5), [...down(l, t - 0.004), ...down(l, t + 0.004).reverse()]);
    fillShape(ctx, css(0xffffff, 0.22 * cab.shine), [...down(l, t + 0.004), ...down(l, t + 0.01).reverse()]);
  }
  // The front edge turns down out of sight, so its last line is the brightest.
  fillShape(ctx, css(mix(cab.sky, 0xffffff, 0.5), 0.75 * cab.shine), [...across(l, 0), ...across(l, 0.03).reverse()]);
  ctx.restore();
  // On a phone held sideways the map would stand in front of it.
  if (l.shape !== 'short' && cab.look.charm === 'council') mascot(ctx, l, cab);
}

// The council's mark in brass, standing on the nose of the car.
function mascot(ctx: Ctx, l: CockpitLayout, cab: Cabin): void {
  const { u } = l;
  const [x, y] = onBonnet(l, 0.06, 0);
  const size = 8.5 * u;
  fillShape(ctx, css(TRIM.ink, 0.3), [[x - 8 * u, y + 2 * u], [x + 8 * u, y + 2 * u], [x + 13 * u, y + 9 * u], [x - 11 * u, y + 9 * u]]);
  fillShape(ctx, css(cab.tone(cab.trim.metalDark)), [[x - 6 * u, y + 3 * u], [x - 2.2 * u, y - 4 * u], [x + 2.2 * u, y - 4 * u], [x + 6 * u, y + 3 * u]]);
  councilMark(ctx, x, y - 11 * u, size * 1.16, css(cab.tone(TRIM.ink), 0.55), css(cab.tone(TRIM.ink), 0.55), css(TRIM.ink, 0));
  councilMark(ctx, x, y - 11 * u, size, css(cab.tone(cab.trim.metalLit)), css(cab.tone(cab.trim.metal)), css(cab.tone(TRIM.ink)));
}

/** Draws the reflections sliding over the bonnet, `travelled` tiles into the drive. */
export function drawBonnetShine(ctx: Ctx, l: CockpitLayout, outline: Path2D, travelled: number, cab: Cabin): void {
  ctx.save();
  ctx.clip(outline);
  for (let i = 0; i < 3; i++) {
    const way = (((travelled * 0.22 + i / 3) % 1) + 1) % 1;
    const at = way ** 1.7;
    const thick = 0.05 + at * 0.16;
    const alpha = Math.sin(Math.PI * way) * (i === 1 ? 0.13 : 0.085) * (0.4 + cab.shine * 0.6);
    fillShape(ctx, css(cab.sky, alpha), [...across(l, at, -1, 1, 5 * l.u), ...across(l, at + thick, -1, 1, 5 * l.u).reverse()]);
  }
  ctx.restore();
}
