// The map on the dashboard. It turns with the car, so a left on the map is a left on the wheel; the compass in the roof
// and the small N keep north. The city is painted once in 16-tile sheets at the screen's own resolution.
import { tileAt } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_MAP, districtAt } from '@byzantine-council/shared/city';
import { citySandAt } from '../city/cityBeach.js';
import { coastEdge, coastTileCorners, coastWater } from '../city/cityCoast.js';
import { isSeafrontDeck, seafrontBetween, seafrontColumn } from '../city/citySeafront.js';
import { mix } from '../game/palette.js';
import { css, fillShape, linear, outline, radial, TRIM, type Cabin, type Ctx, type Pt } from './cockpitPaint.js';
import { drawBadge, LANDMARKS } from './cockpitMarks.js';
import type { CockpitState, Rect } from './types.js';

const SHEET = 16;
// Sheets overlap by this many device pixels, so no seam shows between them when the map is turned.
const BLEED = 2;
const MAX_SHEETS = 36;
// How far down the screen the car sits, so more of the way ahead shows than of the way behind.
const CAR_AT = 0.64;

interface MapColors {
  readonly land: string;
  readonly park: string;
  readonly dirt: string;
  readonly sand: string;
  readonly water: string;
  readonly shore: string;
  readonly road: string;
  readonly kerb: string;
  readonly wood: string;
  readonly building: string;
  readonly wall: string;
  readonly landmark: string;
  readonly tree: string;
  readonly crate: string;
}

const DAY: MapColors = {
  land: '#eadfce', park: '#b9d498', dirt: '#d8c6a2', sand: '#f4e3b4', water: '#86c3df', shore: '#5fa3c4', road: '#ffffff', kerb: '#bfb1a0', wood: '#d7a978',
  building: '#d3c2ab', wall: '#b29f86', landmark: '#f0c97c', tree: '#7dab66', crate: '#c98f6c',
};
const NIGHT: MapColors = {
  land: '#2c2439', park: '#2d4634', dirt: '#3b3231', sand: '#4d4434', water: '#14324d', shore: '#24567a', road: '#857a97', kerb: '#191223', wood: '#6b4e3a',
  building: '#413654', wall: '#5a4c70', landmark: '#8a6530', tree: '#3f6b48', crate: '#6b4638',
};

const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);

// Planks with road at both ends are a bridge; the rest are piers and boardwalks.
function road(c: number, r: number): boolean {
  if (at(c, r) !== '=') return at(c, r) === ':';
  return [-1, 1].every((way) => {
    for (let i = 1; i <= 4; i++) {
      const t = at(c + way * i, r);
      if (t !== '=') return t === ':';
    }
    return false;
  });
}

// What lies on a tile seen from above. A street tree stands on its neighbours' ground, and the curved promenade on the
// bank behind it.
function groundColor(c: number, r: number, colors: MapColors): string {
  const t = isSeafrontDeck(c, r) ? at(c, (seafrontColumn(c)?.deck ?? r) - 2) : at(c, r);
  if (coastWater(t)) return colors.water;
  if (citySandAt(c, r, t)) return colors.sand;
  if (t === ',') return colors.park;
  if (t === 'T') return [at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)].includes(',') ? colors.park : colors.land;
  if (t === 'd' || t === 'M' || t === 'S') return colors.dirt;
  return t === '=' ? colors.wood : colors.land;
}

// Paints the map from tile `c0`, `r0`, with one unit to the tile and a little more on every side.
function paintSheet(ctx: Ctx, c0: number, r0: number, colors: MapColors, pixel: number): void {
  const from = -1;
  const to = SHEET + 1;
  ctx.fillStyle = colors.water;
  ctx.fillRect(from, from, SHEET + 2, SHEET + 2);
  const eachTile = (draw: (c: number, r: number, t: string) => void): void => {
    for (let r = from; r < to; r++) for (let c = from; c < to; c++) draw(c, r, at(c0 + c, r0 + r));
  };
  eachTile((c, r, t) => {
    if (coastWater(t)) return;
    ctx.fillStyle = groundColor(c0 + c, r0 + r, colors);
    ctx.fillRect(c, r, 1, 1);
  });
  ctx.save();
  ctx.translate(-c0, -r0);
  const shore = new Path2D();
  eachTile((c, r, t) => {
    const x = c0 + c;
    const y = r0 + r;
    for (const k of coastTileCorners(x, y)) {
      ctx.fillStyle = k.water ? groundColor(k.dry.c, k.dry.r, colors) : colors.water;
      ctx.beginPath();
      ctx.moveTo(k.vertex.x, k.vertex.y);
      ctx.lineTo(k.from.x, k.from.y);
      ctx.quadraticCurveTo(k.vertex.x, k.vertex.y, k.to.x, k.to.y);
      ctx.closePath();
      ctx.fill();
      shore.moveTo(k.from.x, k.from.y);
      shore.quadraticCurveTo(k.vertex.x, k.vertex.y, k.to.x, k.to.y);
    }
    const wet = coastWater(t);
    for (const [upright, bx, by] of [[true, x - 1, y], [false, x, y - 1]] as const) {
      if (wet === coastWater(at(bx, by)) || isSeafrontDeck(x, y) || isSeafrontDeck(bx, by)) continue;
      const [a, b] = coastEdge(x, y, upright);
      shore.moveTo(a.x, a.y);
      shore.lineTo(b.x, b.y);
    }
  });
  promenade(ctx, c0 + from, c0 + to, colors, shore);
  ctx.strokeStyle = colors.shore;
  ctx.lineWidth = Math.max(0.16, 1.2 * pixel);
  ctx.lineCap = 'round';
  ctx.stroke(shore);
  ctx.restore();
  for (const [color, grow] of [[colors.kerb, 0.16], [colors.road, 0.02]] as const) {
    ctx.fillStyle = color;
    eachTile((c, r) => {
      if (road(c0 + c, r0 + r)) ctx.fillRect(c - grow, r - grow, 1 + grow * 2, 1 + grow * 2);
    });
  }
  eachTile((c, r, t) => {
    if (t !== 'T' && t !== 'C') return;
    ctx.fillStyle = t === 'T' ? colors.tree : colors.crate;
    ctx.beginPath();
    if (t === 'T') ctx.arc(c + 0.5, r + 0.5, 0.42, 0, Math.PI * 2);
    else ctx.rect(c + 0.06, r + 0.18, 0.9, 0.64);
    ctx.fill();
  });
  const marks = new Set(LANDMARKS.map((m) => m.kind));
  for (const b of CITY_BUILDINGS) {
    const x = b.box.c0 - c0;
    const y = b.box.r0 - r0;
    const w = b.box.c1 - b.box.c0 + 1;
    const h = b.box.r1 - b.box.r0 + 1;
    if (x > to || y > to || x + w < from || y + h < from) continue;
    ctx.beginPath();
    ctx.roundRect(x + 0.12, y + 0.12, w - 0.24, h - 0.24, 0.35);
    ctx.fillStyle = marks.has(b.kind) ? colors.landmark : colors.building;
    ctx.fill();
    ctx.strokeStyle = colors.wall;
    ctx.lineWidth = Math.max(0.12, 1 * pixel);
    ctx.stroke();
  }
}

// Saltmarket's boardwalk as it really curves round the bay, adding its sea edge to the shore.
function promenade(ctx: Ctx, from: number, to: number, colors: MapColors, shore: Path2D): void {
  const columns = seafrontBetween(from, to);
  const edge = columns.flatMap((col) => col.edge);
  const [first] = edge;
  if (first === undefined) return;
  // Sea over the corners of tiles that stick out past the curve, then the planks themselves.
  const strip = (color: string, far: readonly { readonly x: number; readonly y: number }[]): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const p of edge) ctx.lineTo(p.x, p.y);
    for (const p of [...far].reverse()) ctx.lineTo(p.x, p.y);
    ctx.fill();
  };
  strip(colors.water, edge.map(({ x, y }) => ({ x, y: y + 2 })));
  strip(colors.wood, columns.flatMap((col) => col.inner));
  shore.moveTo(first.x, first.y);
  for (const p of edge) shore.lineTo(p.x, p.y);
  for (const { bridge, inner } of columns) {
    if (!bridge) continue;
    inner.forEach((p, i) => {
      if (i === 0) shore.moveTo(p.x, p.y);
      else shore.lineTo(p.x, p.y);
    });
  }
}

/** The dashboard's map screen. */
export class Gps {
  readonly #sheets = new Map<number, HTMLCanvasElement>();
  #scale = 0;
  #night = false;

  /** Draws the map round the car, with other cars, landmarks and the district it is in and heading for. */
  draw(ctx: Ctx, screen: Rect, u: number, state: CockpitState, cab: Cabin, font: string, pixelRatio: number): void {
    const { x, y, w, h } = screen;
    const night = cab.night > 0.6;
    const zoom = Math.max(4.4, w / 34);
    this.#prepare(Math.ceil(zoom * pixelRatio), night);
    const cx = x + w / 2;
    const cy = y + h * CAR_AT;
    const turn = -state.heading - Math.PI / 2;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const place = (wx: number, wy: number): readonly [number, number] => {
      const dx = (wx - state.x) * zoom;
      const dy = (wy - state.y) * zoom;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7 * u);
    ctx.clip();
    ctx.fillStyle = (night ? NIGHT : DAY).water;
    ctx.fillRect(x, y, w, h);

    const reach = Math.hypot(w / 2, Math.max(h * CAR_AT, h * (1 - CAR_AT))) / zoom;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(turn);
    const c1 = Math.floor((state.x + reach) / SHEET);
    const r1 = Math.floor((state.y + reach) / SHEET);
    const bleed = BLEED / this.#scale;
    for (let r = Math.floor((state.y - reach) / SHEET); r <= r1; r++) {
      for (let c = Math.floor((state.x - reach) / SHEET); c <= c1; c++) {
        const sheet = this.#sheet(c, r);
        const size = (sheet.width / this.#scale) * zoom;
        ctx.drawImage(sheet, (c * SHEET - bleed - state.x) * zoom, (r * SHEET - bleed - state.y) * zoom, size, size);
      }
    }
    ctx.restore();

    cone(ctx, cx, cy, h * 0.62, night);
    for (const car of state.cars) {
      const [px, py] = place(car.x, car.y);
      if (px < x - 8 || px > x + w + 8 || py < y - 8 || py > y + h + 8) continue;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.2, 3.4 * u), 0, Math.PI * 2);
      ctx.fillStyle = css(night ? 0xff9c6e : 0x3d4f7d);
      ctx.fill();
      ctx.strokeStyle = css(night ? TRIM.ink : 0xffffff);
      ctx.lineWidth = Math.max(0.9, 1.4 * u);
      ctx.stroke();
    }
    const badge = Math.max(5.4, 8 * u);
    for (const mark of LANDMARKS) {
      const [px, py] = place(mark.x, mark.y);
      if (px > x - badge && px < x + w + badge && py > y - badge && py < y + h + badge) drawBadge(ctx, mark, px, py, badge);
    }
    arrow(ctx, cx, cy, Math.max(6.5, 9.5 * u), night);
    banner(ctx, screen, u, state, font);
    north(ctx, x + 15 * u, y + h - 15 * u, Math.max(6.5, 9.5 * u), turn, font);
    // A window's reflection slants over the glass.
    fillShape(ctx, css(cab.sky, 0.11 * cab.shine), [[x + w * 0.5, y], [x + w * 0.74, y], [x + w * 0.42, y + h], [x + w * 0.18, y + h]]);
    ctx.restore();
  }

  // Whole device pixels to the tile, so neighbouring tiles meet without a hairline between them.
  #prepare(scale: number, night: boolean): void {
    if (scale === this.#scale && night === this.#night) return;
    this.#sheets.clear();
    this.#scale = scale;
    this.#night = night;
  }

  #sheet(c: number, r: number): HTMLCanvasElement {
    const key = (r + 64) * 256 + c + 64;
    const kept = this.#sheets.get(key);
    if (kept !== undefined) return kept;
    const canvas = document.createElement('canvas');
    const size = SHEET * this.#scale + BLEED * 2;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx !== null) {
      ctx.setTransform(this.#scale, 0, 0, this.#scale, BLEED, BLEED);
      paintSheet(ctx, c * SHEET, r * SHEET, this.#night ? NIGHT : DAY, 1 / this.#scale);
    }
    const [oldest] = this.#sheets.keys();
    if (this.#sheets.size >= MAX_SHEETS && oldest !== undefined) this.#sheets.delete(oldest);
    this.#sheets.set(key, canvas);
    return canvas;
  }
}

// What the driver can see from here, fanning out ahead.
function cone(ctx: Ctx, x: number, y: number, r: number, night: boolean): void {
  const color = night ? TRIM.gold : 0xff7a4a;
  ctx.fillStyle = radial(ctx, x, y, r, [[0, css(color, 0.3)], [1, css(color, 0)]]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, r, -Math.PI / 2 - 0.64, -Math.PI / 2 + 0.64);
  ctx.closePath();
  ctx.fill();
}

// The car itself: an arrowhead with a light edge and a soft shadow.
function arrow(ctx: Ctx, x: number, y: number, s: number, night: boolean): void {
  const tip: Pt = [x, y - s * 1.1];
  const right: Pt = [x + s * 0.8, y + s * 0.82];
  const notch: Pt = [x, y + s * 0.42];
  const left: Pt = [x - s * 0.8, y + s * 0.82];
  ctx.lineJoin = 'round';
  for (const [drop, width, color] of [[0.12, 0.62, css(TRIM.ink, 0.35)], [0, 0.42, css(night ? TRIM.ink : 0xffffff)]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = s * width;
    ctx.beginPath();
    outline(ctx, [tip, right, notch, left].map(([px, py]) => [px, py + s * drop] as const));
    ctx.stroke();
  }
  ctx.lineJoin = 'miter';
  fillShape(ctx, css(night ? TRIM.gold : 0xf0553a), [tip, right, notch, left]);
  fillShape(ctx, css(night ? TRIM.brass : 0xc23a24), [tip, right, notch]);
}

// The district's name, and the next one along when the road ahead leads out of it.
function banner(ctx: Ctx, { x, y, w }: Rect, u: number, state: CockpitState, font: string): void {
  const height = Math.max(14, 21 * u);
  ctx.fillStyle = css(TRIM.ink, 0.86);
  ctx.fillRect(x, y, w, height);
  const here = districtAt(state)?.name ?? '';
  const ahead = districtAt({ x: state.x + Math.cos(state.heading) * 15, y: state.y + Math.sin(state.heading) * 15 })?.name ?? here;
  const size = Math.max(9, 12.5 * u);
  const pad = 9 * u;
  const mid = y + height / 2 + 0.5;
  ctx.font = `700 ${size}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const leaving = ahead !== here && ahead !== '';
  const needed = ctx.measureText(here).width + ctx.measureText(ahead).width + size * 1.4 + pad * 2;
  if (!leaving || needed <= w) {
    ctx.fillStyle = css(TRIM.cream);
    ctx.fillText(here, x + pad, mid, w - pad * 2);
  }
  if (!leaving) return;
  const room = needed <= w ? ctx.measureText(ahead).width : Math.min(ctx.measureText(ahead).width, w - pad * 2 - size * 1.2);
  const left = needed <= w ? x + w - pad - room : x + pad + size * 1.2;
  ctx.fillStyle = css(TRIM.gold);
  ctx.fillText(ahead, left, mid, room);
  const ax = left - size * 0.72;
  fillShape(ctx, css(TRIM.gold), [
    [ax, mid - size * 0.5], [ax + size * 0.42, mid - size * 0.02], [ax + size * 0.14, mid - size * 0.02], [ax + size * 0.14, mid + size * 0.42],
    [ax - size * 0.14, mid + size * 0.42], [ax - size * 0.14, mid - size * 0.02], [ax - size * 0.42, mid - size * 0.02],
  ]);
}

function north(ctx: Ctx, x: number, y: number, r: number, turn: number, font: string): void {
  ctx.fillStyle = css(TRIM.ink, 0.86);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // Map north is up the page before the map is turned.
  const a = turn - Math.PI / 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  fillShape(ctx, css(TRIM.coral), [[x + c * r * 1.5, y + s * r * 1.5], [x + c * r * 0.9 - s * r * 0.5, y + s * r * 0.9 + c * r * 0.5], [x + c * r * 0.9 + s * r * 0.5, y + s * r * 0.9 - c * r * 0.5]]);
  ctx.font = `800 ${r * 1.15}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = css(TRIM.cream);
  ctx.fillText('N', x, y + r * 0.06);
}

/** Paints the map screen's case, standing on the dashboard. */
export function paintGpsCase(ctx: Ctx, screen: Rect, u: number, cab: Cabin): void {
  const { x, y, w, h } = screen;
  const rim = 6 * u;
  ctx.save();
  ctx.shadowColor = css(TRIM.ink, 0.65);
  ctx.shadowBlur = 18 * u;
  ctx.shadowOffsetY = 7 * u;
  ctx.fillStyle = linear(ctx, 0, y - rim, 0, y + h + rim, [[0, css(cab.tone(mix(cab.trim.coverLit, 0x2b2233, 0.3)))], [0.06, css(cab.tone(mix(cab.trim.cover, 0x1c1722, 0.45)))], [1, css(cab.tone(mix(cab.trim.coverDark, 0x100c14, 0.5)))]]);
  ctx.beginPath();
  ctx.roundRect(x - rim, y - rim, w + rim * 2, h + rim * 2, 12 * u);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = css(cab.tone(cab.trim.metal), 0.85);
  ctx.lineWidth = 1.3 * u;
  ctx.beginPath();
  ctx.roundRect(x - 2 * u, y - 2 * u, w + 4 * u, h + 4 * u, 8.5 * u);
  ctx.stroke();
}
