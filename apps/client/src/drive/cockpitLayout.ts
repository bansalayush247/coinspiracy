// Where everything in the cabin sits on the page, for a wide window, a phone on its side and a phone held upright. Port
// Concord drives on the left, so the driver sits on the right: wheel and dials to the right of the middle, map and
// mirror to the left of it.
import { mostTurn, roomFor, spareFor } from './look.js';
import type { Rect } from './types.js';

/** A round part of the cabin: its middle and radius in CSS pixels. */
export interface Round {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** A windscreen pillar: where its inner edge meets the dashboard and the roof, and how thick it is at each end. */
export interface Pillar {
  readonly foot: number;
  readonly head: number;
  readonly footWidth: number;
  readonly headWidth: number;
}

/** The kind of page the cabin is fitted to. */
export type CabinShape = 'wide' | 'short' | 'tall';

/** Every fixed place in the cabin, in CSS pixels. */
export interface CockpitLayout {
  readonly w: number;
  readonly h: number;
  readonly shape: CabinShape;
  /** One drawing unit: 1 on a 1440 by 900 window, so line widths and lettering grow with the cabin. */
  readonly u: number;
  /** How far down the page the horizon lies, 0 to 1. */
  readonly horizon: number;
  /** The width of the view from one edge of the page to the other, in radians. */
  readonly fov: number;
  /** The sheet the front of the cabin is painted on, in the page's own places: past its edges is what a turned head brings into view. */
  readonly sheet: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  /** How long the cabin's side walls are, from the edges of that sheet to behind the driver. */
  readonly wall: number;
  /** Where the page's own driving buttons begin; nothing the driver reads may reach below this line. */
  readonly clear: number;
  /** The lower edge of the roof lining. */
  readonly roof: number;
  /** The front edge of the bonnet, where it stands highest. */
  readonly crest: number;
  /** The foot of the windscreen, at the middle of the page. */
  readonly cowl: number;
  /** The near edge of the dashboard's top, at the middle of the page. */
  readonly edge: number;
  readonly left: Pillar;
  readonly right: Pillar;
  readonly wheel: Round;
  /** The speedometer, then the rev counter. */
  readonly dials: readonly [Round, Round];
  readonly gps: Rect;
  readonly compass: Rect;
  /** The radio, where the dashboard has room for one. */
  readonly radio: Rect | null;
  /** Room on top of the dashboard for something to stand, left of the map. */
  readonly shelf: Rect | null;
  /** Round air vents in the dashboard. */
  readonly vents: readonly Round[];
  /** The mirrors' glass: the middle one first, then left and right where the page has room for them. */
  readonly mirrors: readonly Rect[];
}

// Everything of a layout but the room round it, which is worked out from the rest.
type Laid = Omit<CockpitLayout, 'fov' | 'sheet' | 'wall'>;

// How wide the view is, across a wide page and an upright one.
const FOV = { wide: (74 * Math.PI) / 180, tall: (54 * Math.PI) / 180 } as const;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// Room the drive bar takes in style.css: one row on the page's edge, or on an upright phone up to two rows above the
// corner buttons, since longer languages wrap.
const BAR = 78;
const STACKED_BAR = 184;

/** Which cabin suits a page of this size; the widths match the drive bar's own in style.css. */
export function cabinShape(w: number, h: number): CabinShape {
  if (w <= 760 && h >= w) return 'tall';
  return h < 520 ? 'short' : 'wide';
}

/** Lays the cabin out for a page of this size. */
export function cockpitLayout(w: number, h: number): CockpitLayout {
  const shape = cabinShape(w, h);
  const laid = shape === 'tall' ? tall(w, h, h - STACKED_BAR) : shape === 'wide' ? wide(w, h, h - BAR) : short(w, h, h - BAR);
  const fov = w > h ? FOV.wide : FOV.tall;
  // Rounded to four, so that the sheet's edges fall between two pixels on nearly every screen.
  const even = (v: number): number => Math.ceil(v / 4) * 4;
  const side = even(20 * laid.u);
  const room = roomFor(w, h, fov, laid.horizon);
  const more = spareFor(room, w / 2 + side) - 1;
  return {
    ...laid,
    fov,
    sheet: { x0: -side, y0: -even(h * laid.horizon * more), x1: w + side, y1: h + even(h * (1 - laid.horizon) * more) },
    wall: Math.ceil(room.far + (w / 2 + side) * Math.tan(mostTurn(fov) + fov / 2 - Math.PI / 2 + 0.08)),
  };
}

function wide(w: number, h: number, clear: number): Laid {
  const u = clamp(Math.min(w / 1440, h / 900), 0.6, 2);
  const mid = w / 2;
  const cowl = clear - 133 * u;
  const wheel = { x: mid + 244 * u, y: cowl + 175 * u, r: 190 * u };
  const side = { w: 112 * u, h: 68 * u, y: cowl - 148 * u };
  const foot = Math.max(0.118 * w, side.w + 40 * u);
  const pillar = { head: foot * 0.34, footWidth: 26 * u, headWidth: 36 * u };
  return {
    w, h, shape: 'wide', u, clear, cowl,
    horizon: 0.42,
    roof: 24 * u,
    crest: cowl - 54 * u,
    edge: cowl + 48 * u,
    left: { foot, ...pillar },
    right: { foot, ...pillar },
    wheel,
    dials: [{ x: wheel.x - 61 * u, y: cowl + 73 * u, r: 55 * u }, { x: wheel.x + 61 * u, y: cowl + 73 * u, r: 55 * u }],
    gps: { x: mid - 218 * u, y: cowl - 15 * u, w: 236 * u, h: 140 * u },
    compass: { x: mid - 150 * u, y: 8 * u, w: 300 * u, h: 28 * u },
    radio: { x: mid - 432 * u, y: cowl + 66 * u, w: 182 * u, h: 52 * u },
    shelf: { x: mid - 412 * u, y: cowl - 46 * u, w: 172 * u, h: 76 * u },
    vents: [{ x: mid - 486 * u, y: cowl + 92 * u, r: 30 * u }, { x: mid + 520 * u, y: cowl + 92 * u, r: 30 * u }],
    mirrors: [
      { x: mid - 404 * u, y: 34 * u, w: 226 * u, h: 64 * u },
      { x: 5 * u, y: side.y, w: side.w, h: side.h },
      { x: w - side.w - 5 * u, y: side.y, w: side.w, h: side.h },
    ],
  };
}

function short(w: number, h: number, clear: number): Laid {
  const u = clamp(Math.min(w / 844, h / 390) * 0.6, 0.48, 0.8);
  const k = u / 0.6;
  const mid = w / 2;
  const cowl = clear - 64 * k;
  const wheel = { x: mid + 150 * k, y: cowl + 93 * k, r: 97 * k };
  const side = { w: 70 * k, h: 42 * k, y: cowl - 78 * k };
  const foot = Math.max(0.112 * w, side.w + 24 * k);
  const pillar = { head: foot * 0.4, footWidth: 15 * k, headWidth: 21 * k };
  return {
    w, h, shape: 'short', u, clear, cowl,
    horizon: 0.36,
    roof: 11 * k,
    crest: cowl - 22 * k,
    edge: cowl + 22 * k,
    left: { foot, ...pillar },
    right: { foot, ...pillar },
    wheel,
    dials: [{ x: wheel.x - 29 * k, y: cowl + 35 * k, r: 26.5 * k }, { x: wheel.x + 29 * k, y: cowl + 35 * k, r: 26.5 * k }],
    gps: { x: mid - 118 * k, y: cowl - 22 * k, w: 136 * k, h: 82 * k },
    compass: { x: mid - 98 * k, y: 3 * k, w: 196 * k, h: 19 * k },
    radio: null,
    shelf: { x: mid - 222 * k, y: cowl - 27 * k, w: 93 * k, h: 41 * k },
    vents: [{ x: mid - 186 * k, y: cowl + 44 * k, r: 15 * k }, { x: mid + 300 * k, y: cowl + 44 * k, r: 15 * k }],
    mirrors: [
      { x: mid - 262 * k, y: 17 * k, w: 124 * k, h: 35 * k },
      { x: 3 * k, y: side.y, w: side.w, h: side.h },
      { x: w - side.w - 3 * k, y: side.y, w: side.w, h: side.h },
    ],
  };
}

function tall(w: number, h: number, clear: number): Laid {
  const u = clamp((Math.min(w, h * 0.56) / 390) * 0.66, 0.5, 1.1);
  const k = u / 0.66;
  const cowl = clear - 118 * k;
  const wheel = { x: w - 119 * k, y: cowl + 112 * k, r: 116 * k };
  const pillar = { foot: 12 * k, head: 1 * k, footWidth: 18 * k, headWidth: 20 * k };
  return {
    w, h, shape: 'tall', u, clear, cowl,
    horizon: 0.36,
    roof: 13 * k,
    crest: cowl - 25 * k,
    edge: cowl + 26 * k,
    left: pillar,
    right: pillar,
    wheel,
    dials: [{ x: wheel.x - 31 * k, y: cowl + 55 * k, r: 28 * k }, { x: wheel.x + 31 * k, y: cowl + 55 * k, r: 28 * k }],
    gps: { x: 8 * k, y: cowl + 4 * k, w: 140 * k, h: 104 * k },
    compass: { x: w / 2 - 92 * k, y: 4 * k, w: 184 * k, h: 20 * k },
    radio: null,
    shelf: null,
    vents: [],
    mirrors: [{ x: 16 * k, y: 52 * k, w: 118 * k, h: 37 * k }],
  };
}

/** The windscreen's foot at `x`: it bows forward in the middle, so it stands highest there. */
export function cowlAt(l: CockpitLayout, x: number): number {
  return l.cowl + bow(l, x) * 16 * l.u;
}

/** The near edge of the dashboard's top at `x`, a flatter bow than the windscreen's foot. */
export function edgeAt(l: CockpitLayout, x: number): number {
  return l.edge + bow(l, x) * 12 * l.u;
}

const bow = (l: CockpitLayout, x: number): number => ((x - l.w / 2) / (l.w / 2)) ** 2;

/** Left or right of the car. */
export type Side = -1 | 1;

/** Where a pillar's edges are at height `y`: `inner` toward the windscreen, `outer` toward the side window. */
export function pillarAt(l: CockpitLayout, side: Side, y: number): { readonly inner: number; readonly outer: number } {
  const p = side < 0 ? l.left : l.right;
  const foot = l.cowl + 18 * l.u;
  const t = (y - l.roof) / (foot - l.roof);
  const inner = p.head + (p.foot - p.head) * t;
  const outer = inner - (p.headWidth + (p.footWidth - p.headWidth) * t);
  return side < 0 ? { inner, outer } : { inner: l.w - inner, outer: l.w - outer };
}
