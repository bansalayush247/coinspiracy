// The bonnet beyond the windscreen, in the car's own paint: the sky lies on it, and reflections slide back over it as
// the car moves. The driver sits to the right of the car's middle, so it stretches further to the left.
import { mix } from '../game/palette.js';
import { cowlAt, type CockpitLayout } from './cockpitLayout.js';
import { councilMark, css, fillShape, linear, TRIM, type CabinLight, type Ctx, type Pt } from './cockpitPaint.js';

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
  const pts = [...across(l, 0), ...down(l, 1), ...across(l, 1).reverse(), ...down(l, -1).reverse()];
  pts.forEach(([x, y], i) => {
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  return path;
}

// A raised line running down the bonnet: lit on the side toward the sun, in shadow on the other.
function crease(ctx: Ctx, l: CockpitLayout, at: number, width: number, light: CabinLight): void {
  const side = (from: number, to: number, fill: string): void => {
    fillShape(ctx, fill, [...down(l, at + from, 0.02), ...down(l, at + to, 0.02).reverse()]);
  };
  side(-width, 0, css(light.sky, 0.2 * light.shine));
  side(-width * 0.3, 0, css(0xffffff, 0.3 * light.shine));
  side(0, width * 1.3, css(TRIM.ink, 0.17));
}

/** Paints the bonnet in the car's colour. */
export function paintBonnet(ctx: Ctx, l: CockpitLayout, outline: Path2D, carColor: number, light: CabinLight): void {
  const { u, w, crest } = l;
  const body = light.tone(carColor);
  const foot = cowlAt(l, w * 0.1) + 14 * u;
  ctx.save();
  ctx.clip(outline);
  ctx.fillStyle = linear(ctx, 0, crest, 0, foot, [
    [0, css(mix(body, light.tone(light.sky), 0.5))],
    [0.16, css(mix(body, light.tone(0xffffff), 0.2))],
    [0.5, css(body)],
    [1, css(mix(body, light.tone(TRIM.ink), 0.5))],
  ]);
  ctx.fillRect(0, crest - 4 * u, w, foot - crest + 8 * u);
  // The far wing catches the sun and the near one falls away from it.
  ctx.fillStyle = linear(ctx, w * 0.05, 0, w * 0.95, 0, [[0, css(0xffffff, 0.16 * light.shine)], [0.35, css(0xffffff, 0)], [0.6, css(TRIM.ink, 0)], [1, css(TRIM.ink, 0.28)]]);
  ctx.fillRect(0, crest - 4 * u, w, foot - crest + 8 * u);
  crease(ctx, l, -0.4, 0.045, light);
  crease(ctx, l, 0.4, 0.045, light);
  for (const t of [-0.84, 0.84]) {
    fillShape(ctx, css(TRIM.ink, 0.5), [...down(l, t - 0.004), ...down(l, t + 0.004).reverse()]);
    fillShape(ctx, css(0xffffff, 0.22 * light.shine), [...down(l, t + 0.004), ...down(l, t + 0.01).reverse()]);
  }
  // The front edge turns down out of sight, so its last line is the brightest.
  fillShape(ctx, css(mix(light.sky, 0xffffff, 0.5), 0.75 * light.shine), [...across(l, 0), ...across(l, 0.03).reverse()]);
  ctx.restore();
  // On a phone held sideways the map would stand in front of it.
  if (l.shape !== 'short') mascot(ctx, l, light);
}

// The council's mark in brass, standing on the nose of the car.
function mascot(ctx: Ctx, l: CockpitLayout, light: CabinLight): void {
  const { u } = l;
  const [x, y] = onBonnet(l, 0.06, 0);
  const size = 8.5 * u;
  fillShape(ctx, css(TRIM.ink, 0.3), [[x - 8 * u, y + 2 * u], [x + 8 * u, y + 2 * u], [x + 13 * u, y + 9 * u], [x - 11 * u, y + 9 * u]]);
  fillShape(ctx, css(light.tone(TRIM.brassDark)), [[x - 6 * u, y + 3 * u], [x - 2.2 * u, y - 4 * u], [x + 2.2 * u, y - 4 * u], [x + 6 * u, y + 3 * u]]);
  councilMark(ctx, x, y - 11 * u, size * 1.16, css(light.tone(TRIM.ink), 0.55), css(light.tone(TRIM.ink), 0.55), css(TRIM.ink, 0));
  councilMark(ctx, x, y - 11 * u, size, css(light.tone(TRIM.brassLit)), css(light.tone(TRIM.brass)), css(light.tone(TRIM.ink)));
}

/** Draws the reflections sliding over the bonnet, `travelled` tiles into the drive. */
export function drawBonnetShine(ctx: Ctx, l: CockpitLayout, outline: Path2D, travelled: number, light: CabinLight): void {
  ctx.save();
  ctx.clip(outline);
  for (let i = 0; i < 3; i++) {
    const way = (((travelled * 0.22 + i / 3) % 1) + 1) % 1;
    const at = way ** 1.7;
    const thick = 0.05 + at * 0.16;
    const alpha = Math.sin(Math.PI * way) * (i === 1 ? 0.13 : 0.085) * (0.4 + light.shine * 0.6);
    fillShape(ctx, css(light.sky, alpha), [...across(l, at, -1, 1, 5 * l.u), ...across(l, at + thick, -1, 1, 5 * l.u).reverse()]);
  }
  ctx.restore();
}
