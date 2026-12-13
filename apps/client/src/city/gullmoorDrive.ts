// Gullmoor from behind the wheel: heaps, hummocks and the big scrap as simple shapes the driver's view can set on the road
// ahead, each `u` pixels wide and `v` pixels tall for every tile at its distance.
import { tileAt, type Vec2 } from '@byzantine-council/shared';
import { CITY_MAP, SCRAP, TIP_GROUND, type ScrapKind } from '@byzantine-council/shared/city';
import { rng } from '../game/groundPaint.js';
import { hummockKindAt, type HummockKind } from './tipHeaps.js';
import { AERIAL_LAMP, TURBINE } from './scrapyardArt.js';

type Ctx = CanvasRenderingContext2D;

/** One thing standing in Gullmoor: its middle in tiles and how to draw it with its foot at `x`, `y` on the screen. */
export interface DriveStanding extends Vec2 {
  readonly draw: (ctx: Ctx, x: number, y: number, u: number, v: number, seconds: number) => void;
}

interface Dome {
  readonly high: number;
  readonly light: string;
  readonly dark: string;
  readonly specks: readonly string[];
}

const RUBBISH: Dome = { high: 0.66, light: '#8f7a5e', dark: '#5d4c3c', specks: ['#e9e2d2', '#5b8fca', '#d45a4a', '#2f333b', '#e2bd4e', '#e9e2d2'] };
const HEATH: Dome = { high: 0.6, light: '#a874b4', dark: '#5c4668', specks: ['#c79bd0', '#7b8a48', '#8d5a9a'] };
const GORSE: Dome = { high: 0.62, light: '#6f8a44', dark: '#3c5634', specks: ['#f6cf3c', '#f2c22e', '#d99a26'] };
const STONE: Dome = { high: 0.5, light: '#b4ada2', dark: '#77716f', specks: ['#c9b25c', '#d9d6c4'] };
const MOOR: Readonly<Record<HummockKind, Dome>> = { heather: HEATH, gorse: GORSE, stones: STONE, menhir: { ...STONE, high: 1.5 }, thorn: HEATH, relic: HEATH, vent: STONE };

function dome({ high, light, dark, specks }: Dome, seed: number): DriveStanding['draw'] {
  return (ctx, x, y, u, v) => {
    const rand = rng(seed);
    const [half, top] = [u * (high > 1 ? 0.24 : 0.52), y - v * high];
    ctx.fillStyle = 'rgba(24, 20, 28, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y, half * 1.15, Math.max(1, v * 0.05), 0, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(x - half, top, x + half, y);
    body.addColorStop(0, light);
    body.addColorStop(1, dark);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(x - half, y);
    ctx.quadraticCurveTo(x - half * 0.8, top + (y - top) * 0.3, x - half * 0.2, top);
    ctx.quadraticCurveTo(x + half * 0.5, top, x + half * 0.72, top + (y - top) * 0.4);
    ctx.lineTo(x + half, y);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const k = rand();
      const size = Math.max(1, u * (0.04 + rand() * 0.05));
      ctx.fillStyle = specks[i % specks.length] ?? '#e9e2d2';
      ctx.fillRect(x + (rand() - 0.5) * half * 1.5 * (1 - k * 0.6), y - (0.08 + k * 0.8) * (y - top), size * 1.3, size);
    }
  };
}

const block = (wide: number, high: number, color: string, detail?: DriveStanding['draw']): DriveStanding['draw'] => (ctx, x, y, u, v, seconds) => {
  const [w, h] = [u * wide, v * high];
  ctx.fillStyle = 'rgba(24, 20, 28, 0.26)';
  ctx.fillRect(x - w * 0.54, y - 1, w * 1.08, Math.max(2, v * 0.06));
  const face = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  face.addColorStop(0, color);
  face.addColorStop(1, 'rgba(40, 32, 48, 0.4)');
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = face;
  ctx.globalAlpha *= 0.5;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.globalAlpha /= 0.5;
  detail?.(ctx, x, y, u, v, seconds);
};

const stroke = (ctx: Ctx, points: readonly (readonly [number, number])[], width: number, color: string): void => {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, width);
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
};

const CARS = ['#5c7f96', '#c47a4a', '#7f9a7d', '#9c4f42'] as const;

const SCRAP_VIEWS: Readonly<Record<ScrapKind, DriveStanding['draw']>> = {
  turbine: (ctx, x, y, u, v, seconds) => {
    const hub = y - v * TURBINE.height;
    ctx.fillStyle = '#e4e7e8';
    ctx.beginPath();
    ctx.moveTo(x - u * 0.15, y);
    ctx.lineTo(x - u * 0.07, hub);
    ctx.lineTo(x + u * 0.07, hub);
    ctx.lineTo(x + u * 0.15, y);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const a = seconds * TURBINE.speed * Math.PI * 2 + (i / 3) * Math.PI * 2;
      stroke(ctx, [[x, hub], [x + Math.cos(a) * u * TURBINE.blade, hub + Math.sin(a) * v * TURBINE.blade]], u * 0.09, '#f6f6f2');
    }
    ctx.fillStyle = '#c9cdd2';
    ctx.beginPath();
    ctx.arc(x, hub, Math.max(1.5, u * 0.12), 0, Math.PI * 2);
    ctx.fill();
  },
  aerial: (ctx, x, y, u, v, seconds) => {
    const [parts, high] = [8, AERIAL_LAMP];
    for (let i = 0; i < parts; i++) {
      const [w0, w1] = [u * (0.28 - i * 0.026), u * (0.28 - (i + 1) * 0.026)];
      const [y0, y1] = [y - (v * high * i) / parts, y - (v * high * (i + 1)) / parts];
      const color = i % 2 === 0 ? '#b8473b' : '#e8e1d3';
      for (const side of [-1, 1]) {
        stroke(ctx, [[x + side * w0, y0], [x + side * w1, y1]], u * 0.04, color);
        stroke(ctx, [[x + side * w0, y0], [x - side * w1, y1]], u * 0.02, color);
      }
    }
    ctx.fillStyle = seconds % 2.4 < 0.7 ? '#ff7a64' : '#8a342c';
    ctx.beginPath();
    ctx.arc(x, y - v * high, Math.max(1.5, u * 0.07), 0, Math.PI * 2);
    ctx.fill();
  },
  crane: block(1.3, 1, '#d98f2c', (ctx, x, y, u, v) => {
    stroke(ctx, [[x, y - v], [x - u * 1.7, y - v * 3.1], [x - u * 1.7, y - v * 2.1]], u * 0.07, '#b87420');
    ctx.fillStyle = '#5f6670';
    ctx.fillRect(x - u * 1.95, y - v * 2.1, u * 0.5, v * 0.12);
    ctx.fillStyle = '#86aebb';
    ctx.fillRect(x - u * 0.56, y - v * 0.92, u * 0.42, v * 0.4);
  }),
  baler: block(1.7, 1.25, '#547a5c', (ctx, x, y, u, v) => {
    ctx.fillStyle = '#1d1c20';
    ctx.fillRect(x - u * 0.4, y - v * 0.6, u * 0.6, v * 0.5);
  }),
  bus: block(3.3, 0.95, '#8aa694', (ctx, x, y, u, v) => {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 3 === 2 ? '#a9794c' : '#ffcf86';
      ctx.fillRect(x + u * (-1.5 + i * 0.5), y - v * 0.82, u * 0.4, v * 0.34);
    }
  }),
  boat: block(2.9, 0.8, '#4b8794', (ctx, x, y, u, v) => {
    ctx.fillStyle = '#a14a3c';
    ctx.fillRect(x - u * 1.45, y - v * 0.28, u * 2.9, v * 0.28);
    ctx.fillStyle = '#d9d5c6';
    ctx.fillRect(x - u * 1.1, y - v * 1.5, u * 0.8, v * 0.7);
    stroke(ctx, [[x + u * 0.3, y - v * 0.8], [x + u * 0.35, y - v * 2.9]], u * 0.07, '#8a6a46');
  }),
  wrecks: (ctx, x, y, u, v) => {
    for (const [i, color] of CARS.entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(x - u * (0.78 - (i % 2) * 0.05), y - v * 0.29 * (i + 1), u * 1.54, v * 0.27);
      ctx.fillStyle = '#27303a';
      ctx.fillRect(x - u * 0.5, y - v * (0.29 * (i + 1) - 0.03), u * 0.9, v * 0.1);
    }
  },
  tyres: block(0.9, 0.66, '#33333a'),
  bales: block(0.84, 1.1, '#7d7078'),
  brazier: block(0.34, 0.46, '#77513e', (ctx, x, y, u, v, seconds) => {
    ctx.fillStyle = '#ffa033';
    ctx.beginPath();
    ctx.moveTo(x - u * 0.14, y - v * 0.46);
    ctx.lineTo(x + Math.sin(seconds * 7) * u * 0.05, y - v * (0.86 + 0.1 * Math.sin(seconds * 11)));
    ctx.lineTo(x + u * 0.14, y - v * 0.46);
    ctx.fill();
  }),
};

let standing: readonly DriveStanding[] | null = null;

/** Everything that stands in Gullmoor, as the driver's view draws it; found once, the map never changes. */
export function tipStanding(): readonly DriveStanding[] {
  if (standing !== null) return standing;
  const out: DriveStanding[] = SCRAP.map(({ kind, box }) => ({ x: (box.c0 + box.c1 + 1) / 2, y: (box.r0 + box.r1 + 1) / 2, draw: SCRAP_VIEWS[kind] }));
  for (const part of ['tip', 'moor'] as const) {
    const { c0, r0, c1, r1 } = TIP_GROUND[part];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) if (tileAt(CITY_MAP, c, r) === 'M') out.push({ x: c + 0.5, y: r + 0.5, draw: dome(part === 'tip' ? RUBBISH : MOOR[hummockKindAt(c, r)], c * 53 + r * 17) });
    }
  }
  standing = out;
  return out;
}
