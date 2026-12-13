// What stands on the dashboard beside the map, a different thing in each car: some of it only decoration, some of it
// working. Each is drawn in drawing units, standing on the origin and reaching up.
import { mix } from '../game/palette.js';
import type { CabinLook } from './cockpitLooks.js';
import type { CockpitLayout } from './cockpitLayout.js';
import { councilMark, css, fillShape, linear, metal, radial, smooth, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { bolt } from './cockpitPanel.js';

const FULL = Math.PI * 2;

/** What moves the things on the dashboard. */
export interface Going {
  readonly seconds: number;
  /** How far the charm on the mirror swings, in radians; loose things lean with it. */
  readonly swing: number;
  readonly revs: number;
  readonly kmh: number;
  readonly heading: number;
  /** Tiles driven since getting in. */
  readonly ridden: number;
  readonly font: string;
}

/** What the taxi's meter reads, in sats, after `ridden` tiles. */
export const fareAfter = (ridden: number): number => 21 + Math.floor(Math.max(0, ridden) / 4);

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, FULL);
  ctx.fill();
}

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, lean = 0): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, lean, 0, FULL);
  ctx.fill();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, corner: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, corner);
  ctx.fill();
}

function shape(ctx: Ctx, pts: readonly Pt[], fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  smooth(ctx, pts, true);
  ctx.fill();
}

const shadow = (ctx: Ctx, half: number): void => {
  oval(ctx, 4, -1, half, 5.5, css(TRIM.ink, 0.3));
};

const THINGS: Readonly<Record<CabinLook['shelf'], (ctx: Ctx, cab: Cabin, now: Going) => void>> = {
  letter: (ctx, { tone }) => {
    // A sealed letter for the council, propped against the glass.
    shadow(ctx, 44);
    ctx.save();
    ctx.rotate(-0.05);
    box(ctx, -40, -50, 80, 50, 2.5, linear(ctx, 0, -50, 0, 0, [[0, css(tone(0xfff6e0))], [1, css(tone(0xe2cfa6))]]));
    ctx.strokeStyle = css(tone(0xa88c5c), 0.8);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(side * 39, -1);
      ctx.lineTo(side * 8, -26);
    }
    ctx.stroke();
    fillShape(ctx, css(tone(0xf1e1bd)), [[-40, -50], [40, -50], [0, -18]]);
    ctx.beginPath();
    ctx.moveTo(-40, -50);
    ctx.lineTo(0, -18);
    ctx.lineTo(40, -50);
    ctx.stroke();
    disc(ctx, 0, -18.4, 8.6, css(tone(0x5d1a14)));
    disc(ctx, 0, -19.4, 8.2, css(tone(TRIM.wax)));
    councilMark(ctx, 0, -19.4, 4.4, css(tone(0xf08d6f)), css(tone(0x9a2d1f)), css(tone(0x4a130d)));
    ctx.restore();
  },
  gauges: (ctx, cab, { revs, kmh, seconds }) => {
    // Three little gauges in a pod: boost, oil and water.
    const { tone, trim, look } = cab;
    const dark = cab.night > 0.6;
    shadow(ctx, 72);
    const reads = [Math.min(1, revs / 5.2), 0.46 + Math.min(0.2, kmh / 200) + Math.sin(seconds * 2.1) * 0.01, 0.55];
    for (const [i, read] of reads.entries()) {
      const x = (i - 1) * 45;
      box(ctx, x - 21, -24, 42, 24, 4, css(tone(trim.coverDark)));
      disc(ctx, x, -24, 22, linear(ctx, x - 14, -44, x + 14, -4, [[0, css(tone(trim.coverLit))], [0.5, css(tone(trim.cover))], [1, css(tone(trim.coverDark))]]));
      disc(ctx, x, -24, 18.6, css(tone(trim.thread)));
      disc(ctx, x, -24, 17, css(dark ? mix(look.face.haze, 0x140c1b, 0.9) : tone(look.face.mid)));
      ctx.strokeStyle = css(dark ? look.face.glow : tone(look.face.ink), 0.9);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let j = 0; j <= 6; j++) {
        const a = Math.PI * (0.8 + (j / 6) * 1.4);
        ctx.moveTo(x + Math.cos(a) * 12.4, -24 + Math.sin(a) * 12.4);
        ctx.lineTo(x + Math.cos(a) * 15.4, -24 + Math.sin(a) * 15.4);
      }
      ctx.stroke();
      const a = Math.PI * (0.8 + read * 1.4);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      fillShape(ctx, css(dark ? look.face.glow : tone(look.face.needle)), [[x - s * 1.5, -24 + c * 1.5], [x + c * 13, -24 + s * 13], [x + s * 1.5, -24 - c * 1.5]]);
      disc(ctx, x, -24, 3, css(tone(trim.metal)));
    }
  },
  cactus: (ctx, { tone }, { swing }) => {
    shadow(ctx, 24);
    fillShape(ctx, linear(ctx, -17, 0, 17, 0, [[0, css(tone(0xffffff))], [0.55, css(tone(0xe3eaf0))], [1, css(tone(0x9fadbb))]]), [[-17, -25], [17, -25], [13, 0], [-13, 0]]);
    box(ctx, -18.5, -29, 37, 6, 2.5, linear(ctx, -18, 0, 18, 0, [[0, css(tone(0xffffff))], [1, css(tone(0xb4c1cd))]]));
    ctx.save();
    ctx.translate(0, -28);
    ctx.rotate(swing * 0.15);
    oval(ctx, 0, -15, 16, 18, linear(ctx, -16, -20, 16, 0, [[0, css(tone(0x9ad08a))], [0.5, css(tone(0x5aa065))], [1, css(tone(0x2f6b4d))]]));
    ctx.strokeStyle = css(tone(0x2f6b4d), 0.7);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const bend of [-11, -5.5, 0, 5.5, 11]) {
      ctx.moveTo(bend * 0.3, -32.4);
      ctx.quadraticCurveTo(bend * 1.5, -15, bend * 0.5, 2);
    }
    ctx.stroke();
    ctx.fillStyle = css(tone(0xf7fbe8));
    for (let i = 0; i < 15; i++) ctx.fillRect((((i * 7) % 5) - 2) * 5.4 + (i % 2), -28 + ((i * 11) % 7) * 4, 1.3, 2.4);
    for (let i = 0; i < 5; i++) oval(ctx, 3 + Math.cos((i / 5) * FULL) * 4, -33 + Math.sin((i / 5) * FULL) * 2.8, 3.6, 2.7, css(tone(0xff7fae)));
    disc(ctx, 3, -33, 2, css(tone(0xffd65c)));
    ctx.restore();
  },
  meter: (ctx, cab, { ridden, font, seconds }) => {
    // The fare, counting up in sats.
    const { tone, trim } = cab;
    shadow(ctx, 66);
    box(ctx, -60, -52, 120, 52, 7, linear(ctx, 0, -52, 0, 0, [[0, css(tone(0x5a5e68))], [0.12, css(tone(0x34373f))], [1, css(tone(0x191b20))]]));
    box(ctx, -53, -45, 106, 29, 4, css(tone(0x120506)));
    const glow = 0xff4a36;
    ctx.save();
    ctx.shadowColor = css(glow, 0.9);
    ctx.shadowBlur = 5;
    ctx.fillStyle = css(glow);
    ctx.textBaseline = 'middle';
    ctx.font = `800 24px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(fareAfter(ridden)), 47, -29.5);
    ctx.textAlign = 'left';
    ctx.font = `800 19px ${font}`;
    ctx.fillText('₿', -47, -29.5);
    ctx.restore();
    disc(ctx, -22, -30, 2.2, css(glow, Math.floor(seconds * 1.6) % 2 === 0 ? 1 : 0.25));
    for (const [i, color] of [0xf7c52c, 0xe9e4d8, 0xe9e4d8, 0xe05a44].entries()) box(ctx, -51 + i * 27, -11.5, 21, 7, 2, css(tone(color)));
    // The flag that says whether the cab is free, folded down while it carries somebody.
    box(ctx, 60, -42, 5, 22, 2, metal(ctx, cab, 60, 0, 65, 0));
    fillShape(ctx, css(tone(0xf7c52c)), [[64, -36], [80, -33], [80, -21], [64, -24]]);
    ctx.strokeStyle = css(tone(trim.coverDark), 0.8);
    ctx.lineWidth = 1;
    ctx.strokeRect(-53, -45, 106, 29);
  },
  level: (ctx, cab, { heading, swing, kmh, seconds }) => {
    // A ball compass, and a little horizon that leans with the car.
    const { tone, trim } = cab;
    shadow(ctx, 62);
    box(ctx, -58, -46, 116, 46, 8, linear(ctx, 0, -46, 0, 0, [[0, css(tone(trim.panelLit))], [0.14, css(tone(trim.panel))], [1, css(tone(trim.panelDark))]]));
    for (const x of [-52, 52]) for (const y of [-40.5, -5.5]) bolt(ctx, cab, x, y, 2.4);
    const dome = (x: number, inside: () => void): void => {
      disc(ctx, x, -23, 19.6, css(tone(trim.thread)));
      disc(ctx, x, -23, 18, css(tone(0x10140f)));
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, -23, 16.8, 0, FULL);
      ctx.clip();
      ctx.translate(x, -23);
      inside();
      ctx.restore();
      ctx.fillStyle = css(0xffffff, 0.16 * cab.shine + 0.04);
      ctx.beginPath();
      ctx.ellipse(x - 4, -31, 9, 5, -0.5, 0, FULL);
      ctx.fill();
    };
    dome(-25, () => {
      ctx.fillStyle = css(tone(0x22301f));
      ctx.fillRect(-18, -18, 36, 36);
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [i, name] of ['E', 'S', 'W', 'N'].entries()) {
        const off = Math.atan2(Math.sin((i * Math.PI) / 2 - heading), Math.cos((i * Math.PI) / 2 - heading));
        if (Math.abs(off) > 1.4) continue;
        ctx.fillStyle = name === 'N' ? css(trim.thread) : css(tone(0xf1f4e4), 0.6 + 0.4 * Math.cos(off));
        ctx.fillText(name, Math.sin(off) * 17, -2);
      }
      ctx.fillStyle = css(tone(0xf1f4e4), 0.7);
      for (let i = 0; i < 24; i++) {
        const off = Math.atan2(Math.sin((i / 24) * FULL - heading), Math.cos((i / 24) * FULL - heading));
        if (Math.abs(off) < 1.4) ctx.fillRect(Math.sin(off) * 17 - 0.5, 6, 1, 4);
      }
      ctx.fillStyle = css(trim.thread);
      ctx.fillRect(-0.7, -17, 1.4, 7);
    });
    dome(25, () => {
      ctx.rotate(Math.max(-0.5, Math.min(0.5, swing * 0.8)) + Math.sin(seconds * 9) * Math.min(0.012, kmh * 0.0005));
      ctx.fillStyle = css(tone(0x7fb7d6));
      ctx.fillRect(-26, -26, 52, 26);
      ctx.fillStyle = css(tone(0x7a5a36));
      ctx.fillRect(-26, 0, 52, 26);
      ctx.fillStyle = css(tone(0xffffff));
      ctx.fillRect(-26, -0.7, 52, 1.4);
      for (const y of [-7, 7]) ctx.fillRect(-5, y - 0.5, 10, 1);
    });
  },
  plant: (ctx, cab, { swing, seconds, kmh }) => {
    const { tone } = cab;
    shadow(ctx, 46);
    // A parcel still to be delivered, tied with string.
    box(ctx, 10, -30, 46, 30, 2, linear(ctx, 0, -30, 0, 0, [[0, css(tone(0xd9ab74))], [1, css(tone(0xa87a48))]]));
    ctx.fillStyle = css(tone(0xfff4dc));
    ctx.fillRect(31, -30, 2.2, 30);
    ctx.fillRect(10, -17, 46, 2.2);
    // A pot with leaves trailing over its edge, stirring as the van goes along.
    const stir = swing * 0.35 + Math.sin(seconds * 1.7) * 0.02 * Math.min(1, kmh / 10);
    const leaf = (x: number, y: number, a: number, size: number, color: number): void => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + stir);
      shape(ctx, [[0, 0], [size * 0.36, -size * 0.45], [0, -size], [-size * 0.36, -size * 0.45]], css(tone(color)));
      ctx.strokeStyle = css(tone(mix(color, 0xffffff, 0.4)), 0.7);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0, -size * 0.85);
      ctx.stroke();
      ctx.restore();
    };
    for (const [a, size, color] of [[-1.15, 30, 0x2f7a52], [1.05, 28, 0x2f7a52], [-0.62, 38, 0x3f9763], [0.58, 37, 0x3f9763], [-0.12, 44, 0x58b376], [0.24, 33, 0x7cc98d]] as const) leaf(-24, -25, a, size, color);
    fillShape(ctx, linear(ctx, -42, 0, -6, 0, [[0, css(tone(0xe89468))], [0.5, css(tone(0xcf7046))], [1, css(tone(0x94452a))]]), [[-41, -24], [-7, -24], [-12, 0], [-36, 0]]);
    box(ctx, -43, -29, 38, 7, 2, linear(ctx, -43, 0, -5, 0, [[0, css(tone(0xf2a57c))], [1, css(tone(0xa65232))]]));
    for (const [x, y, a, size] of [[-38, -25, -2.5, 15], [-28, -24, -2.95, 17], [-14, -24, 2.7, 16]] as const) leaf(x, y, a, size, 0x4aa368);
  },
  hat: (ctx, { tone }, { swing }) => {
    // Somebody's good hat.
    shadow(ctx, 66);
    ctx.save();
    ctx.rotate(swing * 0.04);
    const felt = linear(ctx, 0, -52, 0, 0, [[0, css(tone(0xe0bd8c))], [0.6, css(tone(0xb98a55))], [1, css(tone(0x7d5730))]]);
    shape(ctx, [[-64, -20], [-40, -10], [0, -4], [40, -10], [64, -20], [44, -2], [0, 3], [-44, -2]], css(tone(0x6d4a28)));
    shape(ctx, [[-30, -10], [-29, -34], [-22, -51], [-8, -48], [0, -44], [8, -48], [22, -51], [29, -34], [30, -10], [0, -5]], felt);
    shape(ctx, [[-13, -47], [0, -43], [13, -47], [6, -33], [0, -28], [-6, -33]], css(tone(0x8a6237), 0.55));
    fillShape(ctx, css(tone(0x4a2412)), [[-30.5, -18], [0, -13], [30.5, -18], [30.5, -10], [0, -5], [-30.5, -10]]);
    box(ctx, 13, -16.5, 8, 7, 1.5, css(tone(0xf1f3f5)));
    shape(ctx, [[-66, -22], [-46, -13], [-28, -10], [0, -6], [28, -10], [46, -13], [66, -22], [48, -5], [0, 1], [-48, -5]], linear(ctx, 0, -20, 0, 2, [[0, css(tone(0xe3c193))], [1, css(tone(0x9f7443))]]));
    ctx.restore();
  },
  dog: (ctx, { tone }, { seconds, swing, kmh }) => {
    // A flocked dog whose head never stops nodding while the car moves.
    const coat = 0xc98245;
    const lit = css(tone(0xe6a869));
    const fur = css(tone(coat));
    const dim = css(tone(0x8a5226));
    shadow(ctx, 46);
    shape(ctx, [[-12, -20], [14, -25], [36, -20], [43, -8], [38, 0], [-16, 0], [-21, -9]], linear(ctx, 0, -26, 0, 0, [[0, lit], [0.5, fur], [1, dim]]));
    oval(ctx, 30, -6, 12, 7, css(tone(0xb7713a)));
    shape(ctx, [[38, -14], [50, -23], [53, -20], [42, -8]], fur);
    for (const x of [-24, -8]) {
      box(ctx, x - 9, -8, 22, 8, 4, css(tone(0xd9935a)));
      disc(ctx, x - 6, -4, 4.4, css(tone(0xf7ead2)));
    }
    ctx.save();
    ctx.translate(-14, -24);
    ctx.rotate(Math.sin(seconds * 6.2) * Math.min(0.13, 0.018 + kmh * 0.006) + swing * 0.3);
    box(ctx, -5, -4, 12, 8, 3, css(tone(0xd9302a)));
    shape(ctx, [[10, -26], [18, -19], [16, -2], [9, -4]], dim);
    shape(ctx, [[-18, -13], [-12, -27], [2, -30], [13, -23], [12, -7], [1, -1], [-12, -2]], linear(ctx, 0, -30, 0, 0, [[0, lit], [0.6, fur], [1, dim]]));
    shape(ctx, [[-27, -9], [-22, -15], [-11, -14], [-7, -6], [-14, 0], [-25, -2]], css(tone(0xf7ead2)));
    oval(ctx, -26, -11.4, 3.8, 3, css(tone(0x2a1712)));
    disc(ctx, -8, -19, 2.7, css(tone(0x24140f)));
    disc(ctx, -8.9, -20, 0.9, css(0xffffff, 0.9));
    shape(ctx, [[0, -27], [8, -25], [9, -9], [3, -3], [-2, -10]], css(tone(0x7a4520)));
    ctx.restore();
  },
};

/** Draws what this car has on its dashboard, where the page has room for it. */
export function drawShelf(ctx: Ctx, l: CockpitLayout, cab: Cabin, now: Going): void {
  if (l.shelf === null) return;
  const { x, y, w, h } = l.shelf;
  const k = h / SHELF.h;
  ctx.save();
  ctx.translate(x + w / 2, y + h);
  ctx.scale(k, k);
  if (cab.night > 0.6) {
    ctx.fillStyle = radial(ctx, 0, -20, 80, [[0, css(cab.look.face.haze, 0.1)], [1, css(cab.look.face.haze, 0)]]);
    ctx.fillRect(-80, -90, 160, 96);
  }
  THINGS[cab.look.shelf](ctx, cab, now);
  ctx.restore();
}

/** The room these things are drawn for, in drawing units; the layout keeps a place of this shape clear. */
export const SHELF = { w: 172, h: 76 } as const;
