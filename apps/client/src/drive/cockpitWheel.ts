// The steering wheel in walnut, leather and brass with the council's wax seal on its hub, and the driver's hands and
// robe sleeves holding it. Drawn each frame, since all of it turns.
import { mix } from '../game/palette.js';
import type { CockpitLayout } from './cockpitLayout.js';
import { councilMark, css, fillShape, linear, smooth, TRIM, type CabinLight, type Ctx, type Pt } from './cockpitPaint.js';
import type { CockpitState } from './types.js';

type Robe = CockpitState['robe'];

// The hands' colours in the guardians' own art.
const SKIN = 0xe8c4a8;
const SKIN_SHADE = 0xb8948a;

/** The wheel's parts that light falls on, kept between frames while the cabin stays the same. */
export interface WheelPaint {
  readonly rim: CanvasGradient;
  readonly wood: CanvasGradient;
  readonly gloss: CanvasGradient;
  readonly brass: CanvasGradient;
  readonly hub: CanvasGradient;
}

/** Mixes the wheel's paints for this light; they lie still while the wheel turns under them. */
export function wheelPaint(ctx: Ctx, l: CockpitLayout, light: CabinLight): WheelPaint {
  const { r } = l.wheel;
  const t = light.tone;
  return {
    rim: linear(ctx, 0, -r, 0, r * 0.7, [[0, css(t(mix(TRIM.leatherLit, light.sky, 0.22 * light.shine)))], [0.28, css(t(TRIM.leather))], [1, css(t(TRIM.leatherDark))]]),
    wood: linear(ctx, 0, -r, 0, r * 0.7, [[0, css(t(mix(TRIM.walnutLit, light.sky, 0.18 * light.shine)))], [0.25, css(t(TRIM.walnut))], [1, css(t(TRIM.walnutDark))]]),
    gloss: linear(ctx, -r * 0.5, -r, r * 0.2, 0, [[0, css(light.sky, 0.7 * light.shine)], [0.7, css(light.sky, 0.12 * light.shine)], [1, css(light.sky, 0)]]),
    brass: linear(ctx, 0, -r * 0.35, 0, r * 0.35, [[0, css(t(TRIM.brassLit))], [0.4, css(t(TRIM.brass))], [1, css(t(TRIM.brassDark))]]),
    hub: linear(ctx, 0, -r * 0.3, 0, r * 0.3, [[0, css(t(TRIM.leatherLit))], [0.5, css(t(TRIM.leather))], [1, css(t(TRIM.leatherDark))]]),
  };
}

// Where the leather grips give way to walnut, as angles from the top of the wheel.
const WOOD = [[-0.62, 0.62], [2.2, 4.08]] as const;
const SPOKES = [Math.PI * 0.54, Math.PI, Math.PI * 1.46] as const;
const TILT = 0.95;

/** Draws the wheel turned by `angle`, held by hands that have moved round by `grip` (radians, positive to the right). */
export function drawWheel(ctx: Ctx, l: CockpitLayout, light: CabinLight, paint: WheelPaint, angle: number, grip: number, shake: number, robe: Robe): void {
  const { x, y, r } = l.wheel;
  const k = r / 190;
  const thick = 21 * k;
  ctx.save();
  ctx.translate(x, y + shake);
  ctx.scale(1, TILT);
  // The wheel's shadow on the dials and the dashboard behind it.
  ring(ctx, r, thick * 1.1, css(TRIM.ink, 0.3), 0, Math.PI * 2, 5 * k, 9 * k);

  ctx.save();
  ctx.rotate(angle);
  for (const a of SPOKES) spoke(ctx, a, r, k, paint, light);
  ctx.restore();
  hub(ctx, r, k, angle, paint, light);

  ring(ctx, r, thick + 3 * k, css(light.tone(TRIM.ink)), 0, Math.PI * 2);
  ring(ctx, r, thick, paint.rim, 0, Math.PI * 2);
  const turn = angle - Math.PI / 2;
  for (const [from, to] of WOOD) {
    ring(ctx, r, thick, paint.wood, from + turn, to + turn);
    for (const [at, width, alpha] of [[0.34, 1.1, 0.4], [0.02, 0.8, 0.3], [-0.17, 1.4, 0.34], [-0.3, 0.7, 0.4]] as const) {
      ring(ctx, r + thick * at, width * k, css(light.tone(TRIM.walnutDark), alpha), from + turn, to + turn);
    }
  }
  // Stitches along the inside of the leather, turning with it.
  ctx.strokeStyle = css(light.tone(TRIM.thread), 0.8);
  ctx.lineWidth = 1.5 * k;
  ctx.setLineDash([5 * k, 3.6 * k]);
  ctx.beginPath();
  for (const [from, to] of [[WOOD[0][1], WOOD[1][0]], [WOOD[1][1], WOOD[0][0] + Math.PI * 2]] as const) {
    const at = from + turn + 0.03;
    ctx.moveTo(Math.cos(at) * (r - thick * 0.26), Math.sin(at) * (r - thick * 0.26));
    ctx.arc(0, 0, r - thick * 0.26, at, to + turn - 0.03);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // Light along the crown of the rim, and the shade on its underside.
  ring(ctx, r + thick * 0.14, thick * 0.2, paint.gloss, Math.PI * 1.02, Math.PI * 1.98);
  ring(ctx, r - thick * 0.38, thick * 0.22, css(TRIM.ink, 0.26), 0, Math.PI * 2);
  for (const [from, to] of WOOD) for (const a of [from, to]) joint(ctx, a + turn, r, thick, k, light);
  ctx.restore();

  hand(ctx, l, light, -1, grip, shake, robe);
  hand(ctx, l, light, 1, grip, shake, robe);
}

function ring(ctx: Ctx, r: number, thick: number, stroke: string | CanvasGradient, from: number, to: number, dx = 0, dy = 0): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.arc(dx, dy, r, from, to);
  ctx.stroke();
}

// A brass ring where leather meets wood.
function joint(ctx: Ctx, a: number, r: number, thick: number, k: number, light: CabinLight): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const bar = (width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(c * (r - thick * 0.54), s * (r - thick * 0.54));
    ctx.lineTo(c * (r + thick * 0.54), s * (r + thick * 0.54));
    ctx.stroke();
  };
  bar(6 * k, css(light.tone(TRIM.ink), 0.65));
  bar(4 * k, css(light.tone(TRIM.brass)));
  bar(1.3 * k, css(light.tone(TRIM.brassLit)));
}

// A spoke of three slim brass rods, so the dials still show between them when the wheel is turned.
function spoke(ctx: Ctx, a: number, r: number, k: number, paint: WheelPaint, light: CabinLight): void {
  const c = Math.cos(a - Math.PI / 2);
  const s = Math.sin(a - Math.PI / 2);
  const rods = (width: number, stroke: string | CanvasGradient, lift: number): void => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    for (const side of [-1, 0, 1]) {
      const near = side * 6.5 * k;
      const far = side * 11.5 * k;
      ctx.moveTo(r * 0.24 * c - near * s, r * 0.24 * s + near * c + lift * k);
      ctx.lineTo(r * 0.96 * c - far * s, r * 0.96 * s + far * c + lift * k);
    }
    ctx.stroke();
  };
  rods(6.4, css(light.tone(TRIM.ink), 0.7), 0.4);
  // The metal's light lies still while the spoke turns through it.
  rods(4, paint.brass, 0);
  rods(1.1, css(light.tone(TRIM.brassLit), 0.75), -0.9);
}

function hub(ctx: Ctx, r: number, k: number, angle: number, paint: WheelPaint, light: CabinLight): void {
  const disc = (radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(r * 0.315, css(light.tone(TRIM.ink), 0.8));
  disc(r * 0.3, paint.hub);
  ctx.save();
  ctx.rotate(angle);
  ctx.strokeStyle = css(light.tone(TRIM.thread), 0.85);
  ctx.lineWidth = 1.5 * k;
  ctx.setLineDash([5 * k, 3.4 * k]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.262, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  waxSeal(ctx, r * 0.19, light);
  ctx.restore();
}

// A blob of red wax pressed with the council's mark.
function waxSeal(ctx: Ctx, r: number, light: CabinLight): void {
  const rim: Pt[] = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const reach = r * (1 + 0.07 * Math.sin(i * 2.3) + 0.045 * Math.sin(i * 5.1 + 1));
    return [Math.cos(a) * reach, Math.sin(a) * reach];
  });
  const blob = (dy: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    smooth(ctx, rim.map(([x, y]) => [x, y + dy] as const), true);
    ctx.fill();
  };
  blob(r * 0.09, css(light.tone(0x5d1a14)));
  blob(0, css(light.tone(TRIM.wax)));
  ctx.strokeStyle = css(light.tone(0xe9745c), 0.9);
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.74, Math.PI * 0.95, Math.PI * 1.75);
  ctx.stroke();
  ctx.strokeStyle = css(light.tone(0x7c2318), 0.9);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.74, 0, Math.PI * 0.8);
  ctx.stroke();
  councilMark(ctx, 0, 0, r * 0.52, css(light.tone(0xf08d6f)), css(light.tone(0x9a2d1f)), css(light.tone(0x4a130d)));
}

// One hand on the rim with its sleeve. The hand is worked out with the rim running left to right under it: x toward the
// top of the wheel, y in toward the hub.
function hand(ctx: Ctx, l: CockpitLayout, light: CabinLight, side: -1 | 1, grip: number, shake: number, robe: Robe): void {
  const { x, y, r } = l.wheel;
  const k = r / 190;
  const a = side * 0.9 + grip;
  const px = x + Math.sin(a) * r;
  const py = y + shake - Math.cos(a) * r * TILT;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(a);
  ctx.scale(-side * k * 1.08, k * 1.08);
  paintHand(ctx, light);
  ctx.restore();
  sleeve(ctx, l, light, side, [px, py], a, k, robe);
}

function paintHand(ctx: Ctx, light: CabinLight): void {
  const skin = light.tone(SKIN);
  const dark = light.tone(SKIN_SHADE);
  const line = css(light.tone(mix(SKIN_SHADE, TRIM.ink, 0.5)), 0.85);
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
    ctx.fillStyle = linear(ctx, 0, -reach - 4, 0, 4, [[0, css(mix(dark, light.tone(TRIM.ink), 0.16))], [0.3, css(dark)], [0.62, css(skin)], [1, css(skin)]]);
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
  blob(back, linear(ctx, 20, -13, -14, 24, [[0, css(mix(skin, light.tone(0xffffff), 0.2))], [0.45, css(skin)], [1, css(dark)]]));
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
  blob(thumb, linear(ctx, 0, -2, 0, 22, [[0, css(mix(skin, light.tone(0xffffff), 0.22))], [0.5, css(skin)], [1, css(dark)]]));
  blob([[36.5, 3.6], [43, 4.4], [43.6, 8.6], [37.4, 10]], css(mix(skin, light.tone(0xfff3ea), 0.6)));
}

// The robe's wide sleeve, from the wrist back to an elbow off the page.
function sleeve(ctx: Ctx, l: CockpitLayout, light: CabinLight, side: -1 | 1, at: Pt, a: number, k: number, robe: Robe): void {
  // The wrist sits behind the hand along the rim, and a little inside it.
  const back = 62 * k;
  const wx = at[0] + side * Math.cos(a) * back - Math.sin(a) * 4 * k;
  const wy = at[1] + side * Math.sin(a) * back + Math.cos(a) * 4 * k;
  const ex = l.wheel.x + side * 268 * k;
  const ey = Math.max(l.h + 40 * k, l.wheel.y + 190 * k);
  const len = Math.hypot(ex - wx, ey - wy);
  const ux = (ex - wx) / len;
  const uy = (ey - wy) / len;
  // Along the arm from the wrist, then across it: positive on top, where the light falls.
  const put = (along: number, across: number): Pt => [wx + ux * along + uy * across * side, wy + uy * along - ux * across * side];
  // The wide cuff hangs lower than the arm in it.
  const over = 37 * k;
  const under = -52 * k;
  const edge = (inset: number): Pt[] => Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return put(inset - (17 * Math.sin(Math.PI * t) ** 0.8 - (1 - t) * 9) * k, under + (over - under) * t);
  });
  const c = { lit: light.tone(robe.lit), dark: light.tone(robe.shadow), high: light.tone(robe.highlight) };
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
  fillShape(ctx, linear(ctx, bx0, by0, bx1, by1, [[0, css(light.tone(TRIM.brassLit))], [0.35, css(light.tone(TRIM.gold))], [1, css(light.tone(TRIM.brassDark))]]), [...edge(1.5 * k), ...edge(11 * k).reverse()]);
  fillShape(ctx, css(light.tone(TRIM.walnutDark), 0.55), [...edge(5.2 * k), ...edge(6.6 * k).reverse()]);
}
