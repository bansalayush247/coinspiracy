// The steering wheel, and the driver's hands and robe sleeves holding it. Drawn each frame, since all of it turns.
import { mix } from '../game/palette.js';
import type { CockpitLayout } from './cockpitLayout.js';
import { css, fillShape, linear, smooth, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { drawHub, drawRim, drawRimShadow, drawSpokes, rimReach, type Turned, type WheelPaint } from './cockpitRims.js';
import type { CockpitState } from './types.js';

type Robe = CockpitState['robe'];

// What the hands turn to in the shade and in the light, and at the nails.
const SHADE = [0x4e2c34, 0.32] as const;
const LIGHT = [0xffe6d2, 0.2] as const;
const NAIL = [0xffe0d6, 0.42] as const;
// The wheel leans back from the driver, so it looks this much shorter than it is wide.
const TILT = 0.95;

/** Draws the wheel turned by `angle`, held by hands in the colour `skin` that have moved round by `grip` (radians, positive to the right). */
export function drawWheel(ctx: Ctx, l: CockpitLayout, cab: Cabin, paint: WheelPaint, angle: number, grip: number, shake: number, robe: Robe, skin: number): void {
  const { x, y, r } = l.wheel;
  const wheel: Turned = { ctx, cab, look: cab.look.wheel, paint, r, k: r / 190, angle };
  ctx.save();
  ctx.translate(x, y + shake);
  ctx.scale(1, TILT);
  drawRimShadow(wheel);
  drawSpokes(wheel);
  drawHub(wheel);
  drawRim(wheel);
  ctx.restore();
  hand(ctx, l, cab, -1, angle, grip, shake, robe, skin);
  hand(ctx, l, cab, 1, angle, grip, shake, robe, skin);
}

// One hand on the rim with its sleeve. The hand is worked out with the rim running left to right under it: x toward the
// top of the wheel, y in toward the hub.
function hand(ctx: Ctx, l: CockpitLayout, cab: Cabin, side: -1 | 1, angle: number, grip: number, shake: number, robe: Robe, skin: number): void {
  const { x, y, r } = l.wheel;
  const k = r / 190;
  const a = side * 0.9 + grip;
  const reach = r * rimReach(cab.look.wheel, a - angle);
  const px = x + Math.sin(a) * reach;
  const py = y + shake - Math.cos(a) * reach * TILT;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(a);
  ctx.scale(-side * k * 1.08, k * 1.08);
  paintHand(ctx, cab, skin);
  ctx.restore();
  sleeve(ctx, l, cab, side, [px, py], a, k, robe);
}

function paintHand(ctx: Ctx, cab: Cabin, color: number): void {
  const skin = cab.tone(color);
  const dark = cab.tone(mix(color, ...SHADE));
  const line = css(cab.tone(mix(mix(color, ...SHADE), TRIM.ink, 0.5)), 0.85);
  const blob = (pts: readonly Pt[], fill: string | CanvasGradient): void => {
    ctx.beginPath();
    smooth(ctx, pts, true);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // A soft shadow on the rim.
  blob([[44, -4], [30, 18], [-8, 24], [-50, 26], [-58, -6], [-20, -22], [22, -26]], css(TRIM.ink, 0.3));
  // Fingers curling away over the outside of the rim, little finger first.
  for (const [x, reach, half, lean] of [[-30, 21, 8, -0.2], [-12, 28, 9.3, -0.07], [7.5, 31, 9.8, 0.05], [27, 28.5, 9.6, 0.17]] as const) {
    ctx.save();
    ctx.translate(x, 4);
    ctx.rotate(lean);
    ctx.fillStyle = linear(ctx, 0, -reach - 4, 0, 4, [[0, css(mix(dark, cab.tone(TRIM.ink), 0.16))], [0.3, css(dark)], [0.62, css(skin)], [1, css(skin)]]);
    ctx.beginPath();
    ctx.roundRect(-half, -reach - 4, half * 2, reach + 12, [half * 0.96, half * 0.96, 2, 2]);
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // The joint where the finger bends out of sight.
    ctx.strokeStyle = css(dark, 0.9);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-half * 0.55, -reach * 0.58);
    ctx.quadraticCurveTo(0, -reach * 0.68, half * 0.55, -reach * 0.58);
    ctx.stroke();
    ctx.restore();
  }
  // The back of the hand, with the light on its upper side.
  const back: readonly Pt[] = [[37, -3], [34, 7], [18, 13], [-6, 17], [-34, 23], [-68, 25], [-72, -9], [-46, -14], [-30, -7], [-21, -9.5], [-11, -7.5], [-2, -10.5], [8, -8.5], [18, -10.5], [28, -8]];
  blob(back, linear(ctx, 20, -13, -14, 24, [[0, css(mix(skin, cab.tone(LIGHT[0]), LIGHT[1]))], [0.45, css(skin)], [1, css(dark)]]));
  ctx.strokeStyle = css(dark, 0.75);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const x of [-21, -2, 18]) {
    ctx.moveTo(x, -8);
    ctx.quadraticCurveTo(x - 3, -3, x - 8, 1);
  }
  ctx.stroke();
  // The thumb lies along the rim toward the top of the wheel.
  const thumb: readonly Pt[] = [[-32, 17], [-12, 4], [12, 0.5], [32, -0.5], [44, 2], [47, 7.5], [42, 13], [26, 14], [8, 17], [-12, 23]];
  blob(thumb.map(([x, y]) => [x, y + 2.4] as const), css(TRIM.ink, 0.22));
  blob(thumb, linear(ctx, 0, -2, 0, 22, [[0, css(mix(skin, cab.tone(LIGHT[0]), LIGHT[1]))], [0.5, css(skin)], [1, css(dark)]]));
  blob([[36.5, 3.6], [43, 4.4], [43.6, 8.6], [37.4, 10]], css(mix(skin, cab.tone(NAIL[0]), NAIL[1])));
}

// The robe's wide sleeve, from the wrist back to an elbow off the page.
function sleeve(ctx: Ctx, l: CockpitLayout, cab: Cabin, side: -1 | 1, at: Pt, a: number, k: number, robe: Robe): void {
  // The wrist sits behind the hand along the rim, and a little inside it.
  const back = 62 * k;
  const wx = at[0] + side * Math.cos(a) * back - Math.sin(a) * 4 * k;
  const wy = at[1] + side * Math.sin(a) * back + Math.cos(a) * 4 * k;
  const ex = l.wheel.x + side * 268 * k;
  const ey = Math.max(l.h + 40 * k, l.wheel.y + 190 * k);
  const len = Math.hypot(ex - wx, ey - wy);
  const ux = (ex - wx) / len;
  const uy = (ey - wy) / len;
  // On past the page's foot, for when the head is turned and more of them shows.
  const end = len + 20 * k + Math.max(0, l.sheet.y1 - l.h) / Math.max(0.3, uy);
  // Along the arm from the wrist, then across it: positive on top, where the light falls.
  const put = (along: number, across: number): Pt => [wx + ux * along + uy * across * side, wy + uy * along - ux * across * side];
  // The wide cuff hangs lower than the arm in it.
  const over = 37 * k;
  const under = -52 * k;
  const edge = (inset: number): Pt[] => Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return put(inset - (17 * Math.sin(Math.PI * t) ** 0.8 - (1 - t) * 9) * k, under + (over - under) * t);
  });
  const c = { lit: cab.tone(robe.lit), dark: cab.tone(robe.shadow), high: cab.tone(robe.highlight) };
  // Shade the cuff throws on the hand.
  fillShape(ctx, css(TRIM.ink, 0.3), [...edge(-7 * k), ...edge(6 * k).reverse()]);
  const [gx0, gy0] = put(0, 44 * k);
  const [gx1, gy1] = put(0, -58 * k);
  ctx.fillStyle = linear(ctx, gx0, gy0, gx1, gy1, [[0, css(c.high)], [0.14, css(c.lit)], [0.5, css(mix(c.lit, c.dark, 0.3))], [0.85, css(c.dark)], [1, css(mix(c.dark, TRIM.ink, 0.25))]]);
  ctx.beginPath();
  edge(0).forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.quadraticCurveTo(...put(len * 0.45, 36 * k), ...put(len + 20 * k, 60 * k));
  ctx.lineTo(...put(end, 68 * k));
  ctx.lineTo(...put(end, -74 * k));
  ctx.lineTo(...put(len + 20 * k, -66 * k));
  ctx.bezierCurveTo(...put(len * 0.7, -52 * k), ...put(len * 0.34, -66 * k), ...put(9 * k, under));
  ctx.closePath();
  ctx.fill();
  // Folds running back from the cuff.
  for (const [from, to, width, alpha] of [[12, 8, 8, 0.45], [-10, -18, 10, 0.6], [-31, -46, 9, 0.7]] as const) {
    ctx.fillStyle = css(mix(c.dark, TRIM.ink, 0.12), alpha);
    const [x0, y0] = put(12 * k, from * k);
    const [x1, y1] = put(len * 0.46, (from + to) * 0.5 * k + 4 * k);
    const [x2, y2] = put(len + 10 * k, to * k + width * k);
    const [x3, y3] = put(len + 10 * k, to * k - width * k);
    const [x4, y4] = put(len * 0.46, (from + to) * 0.5 * k - 5 * k);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x1, y1, x2, y2);
    ctx.lineTo(x3, y3);
    ctx.quadraticCurveTo(x4, y4, x0, y0);
    ctx.fill();
  }
  // Gold braid round the cuff.
  const [bx0, by0] = put(0, over);
  const [bx1, by1] = put(0, under);
  fillShape(ctx, linear(ctx, bx0, by0, bx1, by1, [[0, css(cab.tone(TRIM.brassLit))], [0.35, css(cab.tone(TRIM.gold))], [1, css(cab.tone(TRIM.brassDark))]]), [...edge(1.5 * k), ...edge(11 * k).reverse()]);
  fillShape(ctx, css(cab.tone(TRIM.walnutDark), 0.55), [...edge(5.2 * k), ...edge(6.6 * k).reverse()]);
}
