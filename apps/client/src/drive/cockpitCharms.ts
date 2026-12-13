// What hangs from the mirror, a different thing in each car. Each is drawn straight down from where its cord is tied, in
// drawing units, and swings as one.
import { mix } from '../game/palette.js';
import type { CabinLook } from './cockpitLooks.js';
import type { CockpitLayout } from './cockpitLayout.js';
import { councilMark, css, fillShape, linear, metal, radial, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';

const FULL = Math.PI * 2;

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, FULL);
  ctx.fill();
}

function cord(ctx: Ctx, cab: Cabin, pts: readonly Pt[], color: number, width = 2): void {
  ctx.strokeStyle = css(cab.tone(color));
  ctx.lineWidth = width;
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

// A soft die: its lit front, the side turned away, and this many pips.
function die(ctx: Ctx, cab: Cabin, y: number, lean: number, pips: readonly Pt[]): void {
  ctx.save();
  ctx.translate(0, y);
  ctx.rotate(lean);
  const s = 11;
  fillShape(ctx, css(cab.tone(0x8f1716)), [[s - 1, -s + 1], [s + 5, -s + 4], [s + 5, s - 4], [s - 1, s - 1]]);
  ctx.fillStyle = linear(ctx, -s, -s, s, s, [[0, css(cab.tone(0xff6a5f))], [0.5, css(cab.tone(0xe02f2c))], [1, css(cab.tone(0xb52020))]]);
  ctx.beginPath();
  ctx.roundRect(-s, -s, s * 2, s * 2, 5);
  ctx.fill();
  for (const [px, py] of pips) disc(ctx, px * 5.6, py * 5.6, 2.1, css(cab.tone(0xffffff)));
  ctx.restore();
}

const CHARMS: Readonly<Record<CabinLook['charm'], (ctx: Ctx, cab: Cabin, seconds: number) => void>> = {
  council: (ctx, cab) => {
    const { tone } = cab;
    cord(ctx, cab, [[0, 0], [0, 34]], 0x3b1f2a);
    disc(ctx, 0, 20.4, 3.6, css(tone(TRIM.wax)));
    disc(ctx, 0, 19.5, 1.3, css(tone(0xf39a82)));
    disc(ctx, 0, 44.5, 11.9, css(tone(TRIM.ink), 0.75));
    disc(ctx, 0, 44.5, 10.5, metal(ctx, cab, -7.4, 36, 7.4, 53));
    disc(ctx, 0, 44.5, 8.4, css(tone(0xc08a33)));
    councilMark(ctx, 0, 44.5, 6.5, css(tone(TRIM.brassLit)), css(tone(TRIM.coral)), css(tone(TRIM.ink)));
  },
  dice: (ctx, cab) => {
    cord(ctx, cab, [[0, 0], [-10, 26]], 0xf2f2f4, 1.6);
    cord(ctx, cab, [[0, 0], [13, 42]], 0xf2f2f4, 1.6);
    ctx.save();
    ctx.translate(13, 0);
    die(ctx, cab, 52, -0.16, [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]);
    ctx.restore();
    ctx.save();
    ctx.translate(-11, 0);
    die(ctx, cab, 36, 0.2, [[-1, -1], [0, 0], [1, 1]]);
    ctx.restore();
  },
  crane: (ctx, cab) => {
    const fold = (color: number, pts: readonly Pt[]): void => {
      fillShape(ctx, css(cab.tone(color)), pts);
    };
    cord(ctx, cab, [[0, 0], [0, 40]], 0x56677a, 1.3);
    // A bird folded from one red sheet: far wing, tail, neck and beak, body, near wing.
    fold(0xa92a35, [[-2, 50], [16, 22], [12, 51]]);
    fold(0xc93a43, [[6, 52], [34, 37], [10, 60]]);
    fold(0xd9464c, [[-6, 52], [-26, 30], [-10, 60]]);
    fold(0x8f1f2b, [[-26, 30], [-35, 37], [-22, 36]]);
    fold(0xe9565a, [[-11, 51], [12, 51], [0, 66]]);
    fold(0xb8323c, [[0, 51], [12, 51], [0, 66]]);
    fold(0xff8079, [[-11, 53], [-13, 14], [1, 53]]);
    fold(0xf0625f, [[1, 53], [-13, 14], [11, 53]]);
  },
  marigolds: (ctx, cab) => {
    const bloom = (x: number, y: number, r: number, color: number): void => {
      disc(ctx, x, y + 0.8, r, css(cab.tone(mix(color, 0x7a2a00, 0.5))));
      for (let i = 0; i < 7; i++) disc(ctx, x + Math.cos((i / 7) * FULL) * r * 0.58, y + Math.sin((i / 7) * FULL) * r * 0.58, r * 0.44, css(cab.tone(i % 2 === 0 ? color : mix(color, 0xffffff, 0.16))));
      disc(ctx, x, y, r * 0.42, css(cab.tone(mix(color, 0x8a3200, 0.3))));
    };
    // A garland looped over the mirror's stalk, with a tassel of leaves where it meets.
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * 2 - 1;
      bloom(t * 25, 44 - 44 * Math.abs(t) ** 2.1, 5.2, i % 3 === 1 ? 0xffc928 : 0xff8a1a);
    }
    for (const side of [-1, 0, 1]) fillShape(ctx, css(cab.tone(side === 0 ? 0x4f9a45 : 0x3a7d38)), [[side * 3 - 2.4, 50], [side * 3 + 2.4, 50], [side * 7.5, 66]]);
    bloom(0, 51, 6, 0xffc928);
  },
  whistle: (ctx, cab) => {
    const { tone } = cab;
    cord(ctx, cab, [[0, 0], [0, 15]], 0xff8a2a, 2.6);
    // A climber's clip.
    for (const [width, color] of [[4.6, 0x1c1f1e], [2.8, 0xc9d0cc]] as const) {
      ctx.strokeStyle = css(tone(color));
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.roundRect(-6, 14, 12, 22, 6);
      ctx.stroke();
    }
    // The whistle: a drum with its mouthpiece and the slot the sound comes out of.
    ctx.fillStyle = linear(ctx, 0, 37, 0, 59, [[0, css(tone(0xffb36b))], [0.4, css(tone(0xff7d1a))], [1, css(tone(0xb24c06))]]);
    ctx.beginPath();
    ctx.arc(-3, 48, 10, 0, FULL);
    ctx.roundRect(-3, 38, 24, 9, 2);
    ctx.fill();
    ctx.fillStyle = css(tone(0x3a1c08));
    ctx.fillRect(5, 37.6, 5, 4);
    disc(ctx, -3, 48, 4.2, css(tone(0x7c3406)));
    disc(ctx, -2, 49, 2.6, css(tone(0xe8d3ae)));
  },
  shells: (ctx, cab) => {
    const { tone } = cab;
    cord(ctx, cab, [[0, 0], [0, 62]], 0xa98d5c, 1.6);
    for (const [y, color] of [[9, 0x4fa59a], [14.5, 0xf3e6cc], [20, 0xe8684a]] as const) disc(ctx, 0, y, 2.8, css(tone(color)));
    // A scallop, its ribs spreading from the hinge to a wavy edge.
    const shell = (y: number, r: number, color: number): void => {
      const rim = css(tone(mix(color, 0x8a4630, 0.45)));
      const at = (i: number, reach: number): Pt => [Math.cos(Math.PI * (0.04 + (i / 6) * 0.92)) * r * reach, y + Math.sin(Math.PI * (0.04 + (i / 6) * 0.92)) * r * reach];
      for (const [grow, fill] of [[1.3, rim], [0, css(tone(color))]] as const) {
        fillShape(ctx, fill, [[-r * 0.34 - grow, y - r * 0.3 - grow], [r * 0.34 + grow, y - r * 0.3 - grow], [r * 0.2, y + r * 0.1], [-r * 0.2, y + r * 0.1]]);
        ctx.beginPath();
        ctx.arc(0, y, r * 0.86 + grow, 0, FULL);
        ctx.save();
        ctx.clip();
        fillShape(ctx, fill, [[-r * 1.2, y - grow], [r * 1.2, y - grow], [r * 1.2, y + r * 1.2], [-r * 1.2, y + r * 1.2]]);
        ctx.restore();
        for (let i = 0; i <= 6; i++) disc(ctx, ...at(i, 0.8), r * 0.22 + grow, fill);
      }
      for (let i = 0; i <= 6; i++) cord(ctx, cab, [[0, y], at(i, 0.94)], mix(color, i % 2 === 0 ? 0xffffff : 0x8a4630, i % 2 === 0 ? 0.55 : 0.32), 1.1);
    };
    shell(27, 11, 0xf2a88c);
    shell(44, 14, 0xf7d3b0);
    // A white feather at the foot.
    fillShape(ctx, css(tone(0xfffdf6)), [[0, 59], [4.4, 67], [3, 78], [0, 83], [-3, 78], [-4.4, 67]]);
    cord(ctx, cab, [[0, 59], [0, 82]], 0x9a8f78, 0.9);
  },
  horseshoe: (ctx, cab) => {
    const { tone } = cab;
    cord(ctx, cab, [[0, 0], [-11, 26]], 0x8a4a24, 2.2);
    cord(ctx, cab, [[0, 0], [11, 26]], 0x8a4a24, 2.2);
    const shoe = (width: number, stroke: string | CanvasGradient): void => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-10.5, 25);
      ctx.bezierCurveTo(-17, 40, -12, 55, 0, 55);
      ctx.bezierCurveTo(12, 55, 17, 40, 10.5, 25);
      ctx.stroke();
    };
    shoe(9, css(tone(0x2b2420)));
    shoe(6.8, linear(ctx, -14, 24, 14, 56, [[0, css(tone(0xe3e6ea))], [0.45, css(tone(0x9aa0a8))], [1, css(tone(0x5c626b))]]));
    for (const [x, y] of [[-12.8, 33], [-12.4, 42], [-6.6, 51.6], [12.8, 33], [12.4, 42], [6.6, 51.6]] as const) disc(ctx, x, y, 1.2, css(tone(0x2b2420)));
  },
  mirrorBall: (ctx, cab, seconds) => {
    const { tone } = cab;
    const [y, r] = [47, 15];
    cord(ctx, cab, [[0, 0], [0, 33]], 0xc9ccd2, 1.4);
    ctx.fillStyle = css(tone(0x8f949e));
    ctx.fillRect(-3, 29, 6, 5);
    disc(ctx, 0, y, r, radial(ctx, -5, y - 6, r * 1.7, [[0, css(tone(0xf6f8fb))], [0.5, css(tone(0x9aa2b0))], [1, css(tone(0x3c4250))]]));
    // Little mirrors in rows, a few of them flashing as the ball turns.
    const rows = 7;
    for (let row = 0; row < rows; row++) {
      const lat = ((row + 0.5) / rows - 0.5) * Math.PI;
      const wide = Math.cos(lat) * r;
      const tall = (Math.cos(lat) * Math.PI * r) / rows;
      const across = Math.max(3, Math.round(9 * Math.cos(lat)));
      for (let col = 0; col < across; col++) {
        const turn = ((((col + 0.5) / across + seconds * 0.06 + row * 0.13) % 1) - 0.5) * Math.PI;
        const flash = Math.sin(col * 5.3 + row * 3.7 + seconds * 2.2) ** 8;
        const tint = [0xffffff, 0xffc98f, 0x9fd0ff, 0xffa3c4][(col * 3 + row) % 4] ?? 0xffffff;
        const size = Math.cos(turn) * (wide / across) * 2.4;
        ctx.fillStyle = css(tone(tint), 0.14 + 0.62 * flash * (0.5 + 0.5 * cab.shine) + 0.16 * Math.cos(turn));
        ctx.fillRect(Math.sin(turn) * wide - size / 2, y + Math.sin(lat) * r - tall * 0.4, size, tall * 0.76);
      }
    }
    disc(ctx, -5, y - 6, 2.2, css(0xffffff, 0.55 * cab.shine));
  },
};

/** Draws what hangs from the mirror at `swing` radians from straight down. */
export function drawCharm(ctx: Ctx, l: CockpitLayout, cab: Cabin, swing: number, seconds: number): void {
  const [m] = l.mirrors;
  if (m === undefined) return;
  const { u } = l;
  ctx.save();
  ctx.translate(m.x + m.w * 0.5, m.y + m.h + 9 * u);
  ctx.rotate(swing);
  ctx.scale(u, u);
  CHARMS[cab.look.charm](ctx, cab, seconds);
  ctx.restore();
}
