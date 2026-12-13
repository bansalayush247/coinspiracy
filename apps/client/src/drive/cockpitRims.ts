// The parts a steering wheel is put together from: its rim, spokes and hub, in the kinds the city's cars have. Angles run
// clockwise from the top of the wheel, and everything is drawn round the hub at the origin.
import { mix } from '../game/palette.js';
import type { WheelLook } from './cockpitLooks.js';
import { councilMark, css, fillShape, linear, smooth, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { bolt } from './cockpitPanel.js';

const FULL = Math.PI * 2;

/** The wheel's parts that light falls on, kept between frames while the cabin stays the same. */
export interface WheelPaint {
  readonly rim: CanvasGradient;
  readonly panel: CanvasGradient;
  readonly gloss: CanvasGradient;
  readonly metal: CanvasGradient;
  /** Broad brushed plates, which would show as plain white in the light that suits a thin rod. */
  readonly plate: CanvasGradient;
  readonly hub: CanvasGradient;
}

/** Mixes the paints for a wheel of radius `r`; they lie still while the wheel turns under them. */
export function wheelPaint(ctx: Ctx, r: number, cab: Cabin): WheelPaint {
  const { trim, tone, sky, shine } = cab;
  const down = (top: number, mid: number, foot: number, by: number): CanvasGradient =>
    linear(ctx, 0, -r, 0, r * 0.7, [[0, css(tone(mix(top, sky, by * shine)))], [0.27, css(tone(mid))], [1, css(tone(foot))]]);
  return {
    rim: down(trim.coverLit, trim.cover, trim.coverDark, 0.22),
    panel: down(trim.panelLit, trim.panel, trim.panelDark, 0.18),
    gloss: linear(ctx, -r * 0.5, -r, r * 0.2, 0, [[0, css(sky, 0.7 * shine)], [0.7, css(sky, 0.12 * shine)], [1, css(sky, 0)]]),
    metal: linear(ctx, 0, -r * 0.35, 0, r * 0.35, [[0, css(tone(trim.metalLit))], [0.4, css(tone(trim.metal))], [1, css(tone(trim.metalDark))]]),
    plate: linear(ctx, 0, -r, 0, r, [[0, css(tone(mix(trim.metal, trim.metalLit, 0.35)))], [0.3, css(tone(trim.metal))], [0.52, css(tone(mix(trim.metal, trim.metalLit, 0.45)))], [1, css(tone(trim.metalDark))]]),
    hub: linear(ctx, 0, -r * 0.3, 0, r * 0.3, [[0, css(tone(trim.coverLit))], [0.5, css(tone(trim.cover))], [1, css(tone(trim.coverDark))]]),
  };
}

/** How far out the rim lies `a` radians round from the wheel's own top, as a share of its radius. */
export function rimReach({ flat, square }: Pick<WheelLook, 'flat' | 'square'>, a: number): number {
  const s = Math.sin(a);
  const c = -Math.cos(a);
  let reach = square === 2 ? 1 : 0.97 / (Math.abs(s) ** square + Math.abs(c) ** square) ** (1 / square);
  if (flat > 0 && c > 0) reach = Math.min(reach, (1 - flat) / c);
  return reach;
}

/** The wheel being drawn: its look and paints, its radius, one drawing unit, and how far it is turned. */
export interface Turned {
  readonly ctx: Ctx;
  readonly cab: Cabin;
  readonly look: WheelLook;
  readonly paint: WheelPaint;
  readonly r: number;
  readonly k: number;
  readonly angle: number;
}

// Lays a line along the rim, `out` from its middle line, between two angles on the wheel.
function trace({ ctx, look, r, angle }: Turned, out: number, from = 0, to = FULL): void {
  if (look.flat === 0 && look.square === 2) {
    ctx.moveTo(Math.sin(from + angle) * (r + out), -Math.cos(from + angle) * (r + out));
    ctx.arc(0, 0, r + out, from + angle - Math.PI / 2, to + angle - Math.PI / 2);
    return;
  }
  const steps = Math.max(8, Math.ceil(((to - from) / FULL) * 96));
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    const reach = r * rimReach(look, a) + out;
    const [x, y] = [Math.sin(a + angle) * reach, -Math.cos(a + angle) * reach];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (to - from >= FULL) ctx.closePath();
}

function ring(w: Turned, thick: number, stroke: string | CanvasGradient, out = 0, from = 0, to = FULL): void {
  const { ctx } = w;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = thick;
  ctx.beginPath();
  trace(w, out, from, to);
  ctx.stroke();
}

// Runs `paint` in a frame standing on the rim at `a`: x clockwise along it, y in toward the hub.
function onRim({ ctx, look, r, angle }: Turned, a: number, paint: () => void): void {
  ctx.save();
  ctx.rotate(a + angle);
  ctx.translate(0, -r * rimReach(look, a));
  paint();
  ctx.restore();
}

/** The shadow the rim throws on the dials and the dashboard behind it. */
export function drawRimShadow(w: Turned): void {
  const { ctx, k, look } = w;
  ctx.save();
  ctx.translate(5 * k, 9 * k);
  ring(w, look.thick * k * 1.1, css(TRIM.ink, 0.3));
  ctx.restore();
}

// Where wood, or the second colour of a rim in two halves, takes over from the covers.
const WOOD = [[-0.62, 0.62], [2.2, 4.08]] as const;

/** Draws the rim over the spokes. */
export function drawRim(w: Turned): void {
  const { ctx, cab, k, paint, look } = w;
  const { trim, tone } = cab;
  const thick = look.thick * k;
  ring(w, thick + 3 * k, css(tone(mix(trim.coverDark, TRIM.ink, 0.75))));
  switch (look.rim) {
    case 'wood':
      ring(w, thick, paint.rim);
      for (const [from, to] of WOOD) {
        ring(w, thick, paint.panel, 0, from, to);
        for (const [at, width, alpha] of [[0.34, 1.1, 0.4], [0.02, 0.8, 0.3], [-0.17, 1.4, 0.34], [-0.3, 0.7, 0.4]] as const) ring(w, width * k, css(tone(trim.panelDark), alpha), thick * at, from, to);
      }
      sew(w, [[WOOD[0][1], WOOD[1][0]], [WOOD[1][1], WOOD[0][0] + FULL]]);
      break;
    case 'leather':
      ring(w, thick, paint.rim);
      // Fatter grips where the thumbs rest, and a mark that shows which way is straight on.
      for (const side of [-1, 1]) ring(w, thick * 1.16, paint.rim, 0, side * 1.05 - 0.2, side * 1.05 + 0.2);
      sew(w, [[0.1, FULL - 0.1]]);
      ring(w, thick * 1.02, css(tone(trim.thread)), 0, -0.065, 0.065);
      ring(w, 2 * k, css(0xffffff, 0.35 * cab.shine), thick * 0.2, -0.065, 0.065);
      break;
    case 'smooth':
      ring(w, thick, paint.rim);
      ring(w, thick, paint.panel, 0, 2.15, 4.13);
      ring(w, 1.6 * k, css(mix(trim.thread, 0xffffff, 0.3), 0.55 + 0.45 * cab.night), -thick * 0.36);
      break;
    case 'beads':
      beads(w, thick);
      break;
    case 'grips':
      ring(w, thick, css(tone(0x26292a)));
      ring(w, thick, linear(ctx, 0, -w.r, 0, w.r, [[0, css(cab.sky, 0.26 * cab.shine)], [0.3, css(cab.sky, 0)], [1, css(TRIM.ink, 0.35)]]));
      // Moulded blocks to hold on to, on both sides and along the foot.
      for (const [from, to] of [[0.55, 1.75], [2.45, 3.83], [FULL - 1.75, FULL - 0.55]] as const) {
        for (let a = from; a <= to; a += 0.1) {
          onRim(w, a, () => {
            ctx.fillStyle = css(tone(0x4c5251));
            ctx.beginPath();
            ctx.roundRect(-6 * k, -thick * 0.46, 12 * k, thick * 0.92, 4 * k);
            ctx.fill();
          });
        }
      }
      for (const a of [0.42, -0.42, 1.9, -1.9]) ring(w, thick * 1.02, css(tone(trim.thread)), 0, a - 0.035, a + 0.035);
      break;
    case 'enamel': {
      const cream = linear(ctx, 0, -w.r, 0, w.r, [[0, css(tone(0xffffff))], [0.35, css(tone(0xf8efd9))], [1, css(tone(0xb9ac8e))]]);
      ring(w, thick, cream);
      // Finger notches along the inside.
      for (let a = 0.16; a < FULL; a += 0.21) {
        onRim(w, a, () => {
          ctx.fillStyle = cream;
          ctx.beginPath();
          ctx.ellipse(0, thick * 0.44, 10 * k, 4.6 * k, 0, 0, FULL);
          ctx.fill();
          ctx.strokeStyle = css(tone(0x8f8262), 0.5);
          ctx.lineWidth = 1 * k;
          ctx.beginPath();
          ctx.ellipse(0, thick * 0.44, 10 * k, 4.6 * k, 0, 0.1, Math.PI - 0.1);
          ctx.stroke();
        });
      }
      break;
    }
    case 'laced':
      ring(w, thick, paint.rim);
      // A thong wound round and round it, with the edge of the cover showing between.
      ctx.lineCap = 'round';
      for (const [width, color, drop] of [[4.4, css(tone(trim.coverDark), 0.8), 1.6], [2.8, css(tone(trim.thread)), 0]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * k;
        ctx.beginPath();
        for (let a = 0; a < FULL - 0.04; a += FULL / 46) {
          const reach = w.r - thick * 0.14 + drop * k;
          const half = thick * 0.28;
          ctx.moveTo(Math.sin(a + w.angle) * (reach + half), -Math.cos(a + w.angle) * (reach + half));
          ctx.lineTo(Math.sin(a + 0.07 + w.angle) * (reach - half), -Math.cos(a + 0.07 + w.angle) * (reach - half));
        }
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      break;
    case 'halves':
      ring(w, thick, linear(ctx, 0, -w.r, 0, w.r, [[0, css(tone(0xfffdf2))], [0.4, css(tone(0xf3e6c6))], [1, css(tone(0xb7a47c))]]));
      ring(w, thick, linear(ctx, 0, -w.r, 0, w.r, [[0, css(tone(0xffab57))], [0.4, css(tone(0xea6a1c))], [1, css(tone(0x9a3c10))]]), 0, 1.35, FULL - 1.35);
      for (const a of [1.35, -1.35]) joint(w, a, thick);
      break;
  }
  if (look.rim !== 'beads') {
    // Light along the crown of the rim, lying still while it turns, and the shade on its underside.
    const still = { ...w, angle: 0, look: look.flat === 0 ? look : { ...look, flat: 0 } };
    ring(still, thick * 0.2, paint.gloss, thick * 0.14, -1.5, 1.5);
    ring(w, thick * 0.22, css(TRIM.ink, look.rim === 'smooth' || look.rim === 'enamel' || look.rim === 'halves' ? 0.12 : 0.26), -thick * 0.38);
  }
  if (look.rim === 'wood') for (const [from, to] of WOOD) for (const a of [from, to]) joint(w, a, thick);
}

// Stitches along the inside of the covers, turning with them.
function sew(w: Turned, runs: readonly (readonly [number, number])[]): void {
  const { ctx, cab, k, look } = w;
  ctx.strokeStyle = css(cab.tone(cab.trim.thread), 0.8);
  ctx.lineWidth = 1.5 * k;
  ctx.setLineDash([5 * k, 3.6 * k]);
  ctx.beginPath();
  for (const [from, to] of runs) trace(w, -look.thick * k * 0.26, from + 0.03, to - 0.03);
  ctx.stroke();
  ctx.setLineDash([]);
}

// A cover of wooden beads threaded round the rim, every fourth one dark.
function beads(w: Turned, thick: number): void {
  const { ctx, cab, r, angle } = w;
  const { tone } = cab;
  ring(w, thick * 0.6, css(tone(0x2c1c12)));
  const count = 52;
  const size = (Math.PI * r) / count;
  for (const [dark, color] of [[false, 0xcf9a5c], [true, 0x6f3f20]] as const) {
    for (const [shift, share, fill] of [[0, 1, css(tone(mix(color, TRIM.ink, 0.4)))], [0.14, 0.82, css(tone(color))], [0.4, 0.34, css(mix(tone(color), cab.sky, 0.35 + 0.35 * cab.shine))]] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        if ((i % 4 === 0) !== dark) continue;
        const a = (i / count) * FULL + angle;
        const [x, y] = [Math.sin(a) * r - shift * size, -Math.cos(a) * r - shift * size];
        ctx.moveTo(x + size * share, y);
        ctx.arc(x, y, size * share, 0, FULL);
      }
      ctx.fill();
    }
  }
}

// A metal ring where one part of the rim meets the next.
function joint(w: Turned, a: number, thick: number): void {
  const { ctx, cab, k } = w;
  onRim(w, a, () => {
    for (const [half, color] of [[3, css(cab.tone(TRIM.ink), 0.65)], [2, css(cab.tone(cab.trim.metal))], [0.65, css(cab.tone(cab.trim.metalLit))]] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(-half * k, -thick * 0.54, half * 2 * k, thick * 1.08);
    }
  });
}

/** Draws the spokes, slim enough that the dials still show between them when the wheel is turned. */
export function drawSpokes(w: Turned): void {
  const { ctx, cab, r, k, paint, look, angle } = w;
  const { tone, trim } = cab;
  for (const at of look.spokes) {
    const a = at + angle;
    const [c, s] = [Math.sin(a), -Math.cos(a)];
    const far = r * rimReach(look, at) * 0.97;
    // A point `out` along the spoke and `side` across it.
    const put = (out: number, side: number): Pt => [c * out - s * side, s * out + c * side];
    const blade = (near: number, wide: number, fill: string | CanvasGradient, from = r * 0.2, to = far): void => {
      fillShape(ctx, fill, [put(from, -near), put(to, -wide), put(to, wide), put(from, near)]);
    };
    switch (look.spoke) {
      case 'rods':
        for (const [width, stroke, lift] of [[6.4, css(tone(TRIM.ink), 0.7), 0.4], [4, paint.metal, 0], [1.1, css(tone(trim.metalLit), 0.75), -0.9]] as const) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width * k;
          ctx.beginPath();
          for (const side of [-1, 0, 1]) {
            const [x0, y0] = put(r * 0.24, side * 6.5 * k);
            const [x1, y1] = put(far, side * 11.5 * k);
            ctx.moveTo(x0, y0 + lift * k);
            ctx.lineTo(x1, y1 + lift * k);
          }
          ctx.stroke();
        }
        break;
      case 'blades':
        blade(19 * k, 15 * k, css(tone(mix(trim.coverDark, TRIM.ink, 0.5))));
        blade(16 * k, 12 * k, paint.hub);
        blade(7 * k, 4.5 * k, css(tone(TRIM.ink), 0.7), r * 0.36, far * 0.9);
        blade(5.6 * k, 3.2 * k, paint.plate, r * 0.37, far * 0.89);
        break;
      case 'bar':
        blade(22 * k, 13 * k, css(tone(mix(trim.coverDark, TRIM.ink, 0.45))));
        blade(19 * k, 10.6 * k, paint.hub);
        // Two rocker switches under the thumbs.
        for (const out of [0.5, 0.66]) {
          blade(5.8 * k, 5.2 * k, css(tone(TRIM.ink), 0.55), r * out, r * (out + 0.12));
          blade(4.4 * k, 3.9 * k, paint.metal, r * (out + 0.012), r * (out + 0.108));
        }
        break;
      case 'drilled': {
        blade(15 * k, 12.5 * k, css(tone(TRIM.ink), 0.6));
        blade(13.4 * k, 11 * k, paint.plate);
        for (const [out, size] of [[0.44, 6.4], [0.6, 5.8], [0.75, 5.2]] as const) {
          const [x, y] = put(r * out, 0);
          for (const [grow, fill] of [[1.1, css(tone(trim.metalDark))], [0, css(tone(mix(trim.coverDark, TRIM.ink, 0.6)))]] as const) {
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.arc(x, y, (size + grow) * k, 0, FULL);
            ctx.fill();
          }
        }
        break;
      }
    }
  }
}

/** Draws the hub with whatever this car has on it. */
export function drawHub(w: Turned): void {
  const { ctx, cab, r, k, paint, look, angle } = w;
  const { tone, trim } = cab;
  const disc = (size: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r * size, 0, FULL);
    ctx.fill();
  };
  const slab = (half: number, tall: number, corner: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(-r * half, -r * tall, r * half * 2, r * tall * 2, r * corner);
    ctx.fill();
  };
  const dark = css(tone(mix(trim.coverDark, TRIM.ink, 0.7)), 0.85);
  ctx.save();
  switch (look.hub) {
    case 'seal':
      disc(0.315, dark);
      disc(0.3, paint.hub);
      ctx.rotate(angle);
      ctx.strokeStyle = css(tone(trim.thread), 0.85);
      ctx.lineWidth = 1.5 * k;
      ctx.setLineDash([5 * k, 3.4 * k]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.262, 0, FULL);
      ctx.stroke();
      ctx.setLineDash([]);
      waxSeal(ctx, r * 0.19, cab);
      break;
    case 'flag': {
      ctx.rotate(angle);
      slab(0.27, 0.23, 0.1, dark);
      slab(0.255, 0.215, 0.09, paint.hub);
      // A chequered shield.
      const [hw, hh] = [r * 0.1, r * 0.12];
      const shield: readonly Pt[] = [[-hw, -hh], [hw, -hh], [hw, hh * 0.25], [0, hh], [-hw, hh * 0.25]];
      fillShape(ctx, css(tone(trim.metal)), shield.map(([x, y]) => [x * 1.16, y * 1.14] as const));
      ctx.save();
      ctx.beginPath();
      shield.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = css(tone(0xf4f4f6));
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      const cell = hw / 2;
      ctx.fillStyle = css(tone(0x141418));
      for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) if ((row + col) % 2 === 0) ctx.fillRect(-hw + col * cell, -hh + row * cell, cell, cell);
      fillShape(ctx, css(tone(trim.thread)), [[-hw, -hh], [hw, -hh], [hw, -hh + cell * 0.9], [-hw, -hh + cell * 0.9]]);
      ctx.restore();
      break;
    }
    case 'ring':
      ctx.rotate(angle);
      slab(0.33, 0.17, 0.15, dark);
      slab(0.318, 0.158, 0.14, paint.hub);
      for (const [width, alpha] of [[6, 0.16 + 0.2 * cab.night], [2.4, 0.9]] as const) {
        ctx.strokeStyle = css(mix(trim.thread, 0xffffff, width < 3 ? 0.35 : 0), alpha);
        ctx.lineWidth = width * k;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.07, 0, FULL);
        ctx.stroke();
      }
      break;
    case 'checks': {
      disc(0.3, dark);
      disc(0.286, paint.hub);
      ctx.rotate(angle);
      disc(0.2, css(tone(0x2a2118)));
      disc(0.188, css(tone(0xf7c52c)));
      const cell = r * 0.052;
      ctx.fillStyle = css(tone(0x1c1a18));
      for (let row = 0; row < 2; row++) for (let col = -3; col < 3; col++) if ((row + col) % 2 === 0) ctx.fillRect(col * cell, (row - 1) * cell, cell, cell);
      break;
    }
    case 'bolts':
      ctx.rotate(angle);
      slab(0.28, 0.25, 0.07, dark);
      slab(0.265, 0.235, 0.06, paint.hub);
      for (const x of [-1, 1]) for (const y of [-1, 1]) bolt(ctx, cab, x * r * 0.21, y * r * 0.18, 5 * k);
      // A compass rose.
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        fillShape(ctx, css(tone(i === 0 ? trim.thread : trim.metalLit)), [[0, -r * 0.14], [r * 0.03, -r * 0.03], [0, 0]]);
        fillShape(ctx, css(tone(i === 0 ? mix(trim.thread, TRIM.ink, 0.3) : trim.metal)), [[0, -r * 0.14], [-r * 0.03, -r * 0.03], [0, 0]]);
        ctx.restore();
      }
      break;
    case 'horn':
      ctx.rotate(angle);
      // The horn ring: half a hoop of bright metal inside the rim.
      for (const [width, stroke] of [[8, css(tone(TRIM.ink), 0.45)], [5.4, paint.metal]] as const) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width * k;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.5, Math.PI * 0.1, Math.PI * 0.9);
        ctx.stroke();
      }
      disc(0.235, dark);
      disc(0.222, paint.metal);
      disc(0.19, paint.hub);
      // The sun going down over the sea.
      fillShape(ctx, css(tone(0xffe3a0)), Array.from({ length: 17 }, (_, i) => [Math.cos(Math.PI * (1 + i / 16)) * r * 0.085, Math.sin(Math.PI * (1 + i / 16)) * r * 0.085 + r * 0.01] as const));
      for (const [y, half] of [[0.035, 0.12], [0.068, 0.085], [0.1, 0.045]] as const) {
        ctx.fillStyle = css(tone(0xfdf7e6));
        ctx.fillRect(-r * half, r * y, r * half * 2, 3.4 * k);
      }
      break;
    case 'star':
      disc(0.275, dark);
      disc(0.262, paint.metal);
      disc(0.225, paint.hub);
      ctx.rotate(angle);
      for (let i = 0; i < 5; i++) {
        const at = (turn: number, reach: number): Pt => [Math.sin(((i + turn) / 5) * FULL) * r * reach, -Math.cos(((i + turn) / 5) * FULL) * r * reach];
        fillShape(ctx, css(tone(trim.metalLit)), [[0, 0], at(-0.5, 0.072), at(0, 0.175)]);
        fillShape(ctx, css(tone(trim.metalDark)), [[0, 0], at(0, 0.175), at(0.5, 0.072)]);
      }
      break;
    case 'flower':
      disc(0.262, dark);
      disc(0.25, css(tone(0xf3e6c6)));
      disc(0.222, css(tone(0xea6a1c)));
      ctx.rotate(angle);
      ctx.fillStyle = css(tone(0xfff6dd));
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * FULL);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.112, r * 0.05, r * 0.075, 0, 0, FULL);
        ctx.fill();
        ctx.restore();
      }
      disc(0.058, css(tone(0xf7b733)));
      break;
  }
  ctx.restore();
}

// A blob of red wax pressed with the council's mark.
function waxSeal(ctx: Ctx, r: number, cab: Cabin): void {
  const rim: Pt[] = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * FULL;
    const reach = r * (1 + 0.07 * Math.sin(i * 2.3) + 0.045 * Math.sin(i * 5.1 + 1));
    return [Math.cos(a) * reach, Math.sin(a) * reach];
  });
  const blob = (dy: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    smooth(ctx, rim.map(([x, y]) => [x, y + dy] as const), true);
    ctx.fill();
  };
  blob(r * 0.09, css(cab.tone(0x5d1a14)));
  blob(0, css(cab.tone(TRIM.wax)));
  for (const [color, from, to] of [[0xe9745c, Math.PI * 0.95, Math.PI * 1.75], [0x7c2318, 0, Math.PI * 0.8]] as const) {
    ctx.strokeStyle = css(cab.tone(color), 0.9);
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, from, to);
    ctx.stroke();
  }
  councilMark(ctx, 0, 0, r * 0.52, css(cab.tone(0xf08d6f)), css(cab.tone(0x9a2d1f)), css(cab.tone(0x4a130d)));
}
