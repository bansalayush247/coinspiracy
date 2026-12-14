// What floats over people in the street view: their health, stars when knocked out, a shield, the dots of somebody talking,
// and the words, hearts, notes and paper that fly off them.
import { css, type Ctx } from './cockpitPaint.js';

/** Something that flies up from someone and fades: a word, a heart or a burst of paper. */
export interface Pop {
  readonly kind: 'word' | 'heart' | 'paper';
  readonly text: string;
  readonly color: string;
  /** Its size in CSS pixels seen from three tiles away. */
  readonly size: number;
  /** Where it starts, in tiles. */
  readonly x: number;
  readonly y: number;
  readonly up: number;
  /** How far to one side it drifts, -1 to 1. */
  readonly side: number;
  /** When it starts and how long it lasts, in the page's milliseconds. */
  readonly from: number;
  readonly ms: number;
}

/** A pop on the page: where it starts, how many pixels a tile takes there, and how much of its time has gone. */
export interface PopMark {
  readonly pop: Pop;
  readonly x: number;
  readonly y: number;
  readonly tile: number;
  readonly t: number;
}

/** What to show over one person: where their feet and the top of their head are, and how many pixels a tile takes there. */
export interface PersonMark {
  readonly x: number;
  readonly foot: number;
  readonly head: number;
  readonly tile: number;
  /** 0 to 1, or null when there is nothing to tell. */
  readonly health: number | null;
  readonly stars: boolean;
  readonly shielded: boolean;
  readonly talking: boolean;
}

const INK = '#2a1a33';
const PAPER = [0xff7f6a, 0xffd27a, 0x5fd3b0, 0xa983ff, 0x7fc8ff] as const;
const PIECES = 30;
// What a pop's size is measured at: this many pixels to a tile.
const USUAL_TILE = 260;

const healthColor = (k: number): string => (k > 0.6 ? '#5fd38a' : k > 0.3 ? '#ffb347' : '#ff5a4a');

function drawPerson(ctx: Ctx, { x, foot, head, tile, health, stars, shielded, talking }: PersonMark, font: string, seconds: number, calm: boolean): void {
  if (shielded) {
    const [rx, ry] = [tile * 0.3, (foot - head) * 0.6];
    ctx.globalAlpha = calm ? 0.5 : 0.4 + Math.sin(seconds * 3.8) * 0.15;
    ctx.beginPath();
    ctx.ellipse(x, (foot + head) / 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(127, 224, 255, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#bff1ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (health !== null) {
    const w = 44;
    ctx.fillStyle = 'rgba(42, 26, 51, 0.85)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2 - 2, head - 12, w + 4, 8, 3);
    ctx.fill();
    ctx.fillStyle = healthColor(health);
    ctx.beginPath();
    ctx.roundRect(x - w / 2, head - 10, Math.max(2, w * health), 4, 2);
    ctx.fill();
  }
  if (stars) {
    ctx.font = `700 ${Math.max(12, tile * 0.1)}px ${font}`;
    for (let i = 0; i < 3; i++) {
      const a = (calm ? 0 : seconds * 4) + (i / 3) * Math.PI * 2;
      word(ctx, '★', x + Math.cos(a) * tile * 0.22, foot - tile * 0.3 + Math.sin(a) * tile * 0.07, '#ffd27a');
    }
  }
  if (talking) {
    const lit = calm ? 3 : Math.floor(seconds * 4.5) % 3;
    const y = head - 34;
    ctx.beginPath();
    ctx.roundRect(x - 20, y - 11, 40, 22, 8);
    ctx.fillStyle = 'rgba(255, 246, 230, 0.96)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(x + (i - 1) * 10, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = lit === 3 || lit === i ? INK : 'rgba(42, 26, 51, 0.3)';
      ctx.fill();
    }
  }
}

function word(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function heart(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  const r = size / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 1.1);
  ctx.bezierCurveTo(x - r * 2, y - r * 0.2, x - r, y - r * 1.5, x, y - r * 0.5);
  ctx.bezierCurveTo(x + r, y - r * 1.5, x + r * 2, y - r * 0.2, x, y + r * 1.1);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawPop(ctx: Ctx, { pop, x, y, tile, t }: PopMark, font: string, calm: boolean): void {
  const size = Math.max(11, Math.min(64, (pop.size * tile) / USUAL_TILE));
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.2);
  if (pop.kind === 'paper') {
    if (calm) return;
    const s = (t * pop.ms) / 1000;
    for (let i = 0; i < PIECES; i++) {
      const a = (i / PIECES) * Math.PI * 2;
      const [vx, vy] = [Math.cos(a) * (0.35 + (i % 3) * 0.2), 1.5 + (i % 5) * 0.22];
      ctx.save();
      ctx.translate(x + vx * s * tile, y - (vy * s - 1.9 * s * s) * tile);
      ctx.rotate(((i % 7) - 3) * 4 * s);
      ctx.fillStyle = css(PAPER[i % PAPER.length] ?? PAPER[0]);
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }
    return;
  }
  const rise = calm ? 0 : t * (2 - t) * 0.3 * tile;
  const [px, py] = [x + pop.side * (0.16 + (calm ? 0 : t * 0.07)) * tile, y - rise];
  if (pop.kind === 'heart') heart(ctx, px, py, size, pop.color);
  else {
    const grow = calm ? 1 : Math.min(1, 0.4 + t * 8);
    ctx.font = `900 ${size * grow}px ${font}`;
    word(ctx, pop.text, px, py, pop.color);
  }
}

/** Draws everything that floats over people this frame. */
export function drawMarks(ctx: Ctx, people: readonly PersonMark[], pops: readonly PopMark[], font: string, seconds: number, calm: boolean): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const person of people) drawPerson(ctx, person, font, seconds, calm);
  for (const pop of pops) drawPop(ctx, pop, font, calm);
  ctx.globalAlpha = 1;
}
