// What is let into the dashboard's strip: the air vents and the radio, in the kind each car has. Painted once per window
// size, time of day and car; what the radio shows is drawn over it each frame.
import { mix } from '../game/palette.js';
import type { Round } from './cockpitLayout.js';
import { css, fillShape, linear, metal, radial, TRIM, type Cabin, type Ctx } from './cockpitPaint.js';
import type { Rect } from './types.js';

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function box(ctx: Ctx, { x, y, w, h }: Rect, grow: number, corner: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, corner);
  ctx.fill();
}

/** Paints an air vent. */
export function paintVent(ctx: Ctx, v: Round, cab: Cabin, u: number): void {
  const kind = cab.look.vents;
  if (kind === 'slots' || kind === 'grilles') paintBoxVent(ctx, v, cab, u, kind === 'slots');
  else paintRoundVent(ctx, v, cab, u, kind === 'jets');
}

// A metal ring with the dark behind it, and either louvres across it or blades round a cone, like a jet engine's.
function paintRoundVent(ctx: Ctx, { x, y, r }: Round, cab: Cabin, u: number, jet: boolean): void {
  const { trim, tone } = cab;
  disc(ctx, x, y, r + 3 * u, css(TRIM.ink, 0.45));
  disc(ctx, x, y, r, metal(ctx, cab, x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8));
  if (jet) disc(ctx, x, y, r - 3.4 * u, css(tone(trim.thread)));
  const hole = r - (jet ? 5 : 4) * u;
  disc(ctx, x, y, hole, css(tone(0x0d0912)));
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, hole - 0.6 * u, 0, Math.PI * 2);
  ctx.clip();
  const lit = css(tone(mix(trim.coverLit, 0x5a5a62, 0.5)));
  const mid = css(tone(mix(trim.cover, 0x2a2a30, 0.5)));
  const dark = css(tone(mix(trim.coverDark, TRIM.ink, 0.5)));
  if (jet) {
    const blades = 9;
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2;
      const at = (far: number, turn: number): readonly [number, number] => [x + Math.cos(a + turn) * r * far, y + Math.sin(a + turn) * r * far];
      fillShape(ctx, mid, [at(0.2, 0), at(0.95, 0.12), at(0.95, 0.52), at(0.2, 0.6)]);
      fillShape(ctx, lit, [at(0.2, 0), at(0.95, 0.12), at(0.95, 0.2), at(0.2, 0.2)]);
    }
  } else {
    const slats = 5;
    const gap = (hole * 2) / slats;
    for (let i = 0; i < slats; i++) {
      const sy = y - hole + gap * (i + 0.5);
      ctx.fillStyle = linear(ctx, 0, sy - gap * 0.36, 0, sy + gap * 0.2, [[0, lit], [0.3, mid], [1, dark]]);
      ctx.fillRect(x - r, sy - gap * 0.34, r * 2, gap * 0.56);
    }
    ctx.fillStyle = dark;
    ctx.fillRect(x - 1.6 * u, y - r, 3.2 * u, r * 2);
  }
  disc(ctx, x, y, r, radial(ctx, x, y + r * 0.25, r, [[0, css(TRIM.ink, 0)], [0.65, css(TRIM.ink, 0.08)], [1, css(TRIM.ink, 0.62)]]));
  ctx.restore();
  const cone = (jet ? 6.4 : 4.2) * u;
  disc(ctx, x, y, cone, metal(ctx, cab, x - cone, y - cone, x + cone, y + cone));
}

// A long slit with one fin in it, or a square grille of upright slats.
function paintBoxVent(ctx: Ctx, { x, y, r }: Round, cab: Cabin, u: number, slit: boolean): void {
  const { trim, tone } = cab;
  const at: Rect = slit ? { x: x - r * 1.25, y: y - r * 0.36, w: r * 2.5, h: r * 0.72 } : { x: x - r, y: y - r * 0.78, w: r * 2, h: r * 1.56 };
  const corner = slit ? at.h / 2 : 6 * u;
  box(ctx, at, 2.6 * u, corner + 2.6 * u, css(TRIM.ink, 0.4));
  box(ctx, at, 0, corner, metal(ctx, cab, 0, at.y, 0, at.y + at.h));
  box(ctx, at, -2.6 * u, Math.max(1, corner - 2.6 * u), css(tone(0x0c0b10)));
  const lit = css(tone(mix(trim.coverLit, 0x8a8a92, 0.3)));
  const dark = css(tone(mix(trim.coverDark, TRIM.ink, 0.4)));
  if (slit) {
    ctx.fillStyle = lit;
    ctx.fillRect(at.x + 8 * u, y - 1.3 * u, at.w - 16 * u, 2.2 * u);
    for (let i = 1; i < 8; i++) {
      ctx.fillStyle = css(tone(trim.coverLit), 0.25);
      ctx.fillRect(at.x + (at.w * i) / 8, at.y + 4 * u, 1 * u, at.h - 8 * u);
    }
    box(ctx, { x: x + r * 0.35, y: y - 4 * u, w: 13 * u, h: 8 * u }, 0, 3 * u, metal(ctx, cab, 0, y - 4 * u, 0, y + 4 * u));
    return;
  }
  const slats = 7;
  const gap = (at.w - 8 * u) / slats;
  for (let i = 0; i < slats; i++) {
    const sx = at.x + 4 * u + gap * i;
    ctx.fillStyle = linear(ctx, sx, 0, sx + gap, 0, [[0, dark], [0.24, lit], [0.5, dark], [1, css(TRIM.ink, 0.2)]]);
    ctx.fillRect(sx, at.y + 4 * u, gap, at.h - 8 * u);
  }
  ctx.fillStyle = metal(ctx, cab, 0, y - 2.4 * u, 0, y + 2.4 * u);
  ctx.fillRect(at.x + 4 * u, y - 2 * u, at.w - 8 * u, 4 * u);
  box(ctx, { x: x - 4 * u, y: y - 7 * u, w: 8 * u, h: 14 * u }, 0, 3 * u, metal(ctx, cab, x - 4 * u, 0, x + 4 * u, 0));
}

/** The radio's lit window, between whatever works it. */
export function radioScreen(m: Rect, u: number, kind: Cabin['look']['radio']): Rect {
  switch (kind) {
    case 'touch':
      return { x: m.x + 42 * u, y: m.y + 8 * u, w: m.w - 84 * u, h: m.h - 16 * u };
    case 'keys':
      return { x: m.x + 9 * u, y: m.y + 8 * u, w: m.w - 90 * u, h: m.h - 16 * u };
    case 'grille':
      return { x: m.x + 64 * u, y: m.y + 8 * u, w: m.w - 106 * u, h: m.h - 16 * u };
    default:
      return { x: m.x + 48 * u, y: m.y + 8 * u, w: m.w - 96 * u, h: m.h - 16 * u };
  }
}

/** Paints the radio's face; the station needle and the sound bars are drawn each frame. */
export function paintRadio(ctx: Ctx, m: Rect, cab: Cabin, u: number): void {
  const { trim, tone, look } = cab;
  const s = radioScreen(m, u, look.radio);
  const mid = m.y + m.h / 2;
  box(ctx, { ...m, y: m.y + u }, 4 * u, 11 * u, css(TRIM.ink, 0.5));
  if (look.radio === 'touch') {
    // One sheet of black glass, with the buttons drawn on it.
    box(ctx, m, 1.4 * u, 10 * u, metal(ctx, cab, 0, m.y, 0, m.y + m.h));
    box(ctx, m, 0, 9 * u, linear(ctx, m.x, m.y, m.x + m.w, m.y + m.h, [[0, css(tone(0x2a313b))], [0.3, css(tone(0x11151b))], [1, css(tone(0x06080b))]]));
    const ink = css(cab.night > 0.6 ? look.face.glow : tone(0xe8eef4), 0.85);
    const [left, right] = [m.x + 21 * u, m.x + m.w - 21 * u];
    for (const [x, way] of [[left, -1], [right, 1]] as const) {
      for (const shift of [-3.4, 3.4]) fillShape(ctx, ink, [[x + (shift + way * 3.4) * u, mid], [x + (shift - way * 2.8) * u, mid - 6 * u], [x + (shift - way * 2.8) * u, mid + 6 * u]]);
    }
    return;
  }
  box(ctx, m, 2 * u, 9 * u, metal(ctx, cab, 0, m.y - 2 * u, 0, m.y + m.h + 2 * u));
  box(ctx, m, 0, 7.5 * u, linear(ctx, 0, m.y, 0, m.y + m.h, [[0, css(tone(trim.cover))], [1, css(tone(mix(trim.coverDark, TRIM.ink, 0.6)))]]));
  if (look.radio === 'knobs') for (const x of [m.x + 24 * u, m.x + m.w - 24 * u]) knob(ctx, x, mid, 15 * u, cab, u);
  if (look.radio === 'grille') {
    // Slots over the loudspeaker, and one knob for everything.
    for (let i = 0; i < 5; i++) {
      const y = m.y + (9 + i * 8.4) * u;
      box(ctx, { x: m.x + 9 * u, y, w: 46 * u, h: 4 * u }, 0, 2 * u, css(TRIM.ink, 0.8));
      box(ctx, { x: m.x + 9 * u, y: y + 4 * u, w: 46 * u, h: 0.9 * u }, 0, 0, css(cab.sky, 0.28 * cab.shine));
    }
    knob(ctx, m.x + m.w - 21 * u, mid, 14 * u, cab, u);
  }
  if (look.radio === 'keys') {
    // Six keys to press, one of them down.
    for (let i = 0; i < 6; i++) {
      const down = i === 4;
      const at = { x: m.x + m.w - (73 - (i % 3) * 23) * u, y: m.y + (i < 3 ? 8 : 28) * u + (down ? 1.4 * u : 0), w: 19 * u, h: 16 * u };
      box(ctx, at, 1.2 * u, 3.6 * u, css(TRIM.ink, 0.7));
      box(ctx, at, 0, 2.8 * u, linear(ctx, 0, at.y, 0, at.y + at.h, down
        ? [[0, css(tone(trim.thread))], [1, css(tone(mix(trim.thread, TRIM.ink, 0.35)))]]
        : [[0, css(tone(0xffffff))], [0.2, css(tone(TRIM.ivory))], [1, css(tone(0xb9aa8c))]]));
    }
  }
  box(ctx, s, 0, 4.5 * u, css(tone(0x0b0710)));
  ctx.strokeStyle = css(tone(trim.metalDark));
  ctx.lineWidth = 1.2 * u;
  ctx.stroke();
}

function knob(ctx: Ctx, x: number, y: number, r: number, cab: Cabin, u: number): void {
  const disc = (dy: number, radius: number, fill: string | CanvasGradient): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y + dy, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(2 * u, r + 1.5 * u, css(TRIM.ink, 0.6));
  disc(0, r, linear(ctx, x - r, y - r, x + r, y + r, [[0, css(cab.tone(TRIM.ivory))], [0.6, css(cab.tone(0xd9c7a2))], [1, css(cab.tone(0x8f7a58))]]));
  ctx.strokeStyle = css(cab.tone(0x9b8660), 0.8);
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.stroke();
  disc(0, r * 0.62, metal(ctx, cab, x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5));
  ctx.fillStyle = css(cab.tone(TRIM.ink), 0.8);
  ctx.fillRect(x - 1 * u, y - r * 0.56, 2 * u, r * 0.42);
}
