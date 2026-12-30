// The inside of the car, drawn over the city: a room round the driver, with the dashboard and the windscreen in front and a
// wall with a window on each side. Clear canvases hang in it, and the page turns the whole room as the driver looks aside.
// What never moves is painted once for each window size, time of day and car; the rest is drawn every frame.
import { bonnetOutline, drawBonnetShine, paintBonnet } from './cockpitBonnet.js';
import { paintCabin, paintPillar } from './cockpitCabin.js';
import { drawCharm } from './cockpitCharms.js';
import { drawCompass } from './cockpitCompass.js';
import { drawDials, drawRadio, paintDials } from './cockpitDials.js';
import { drawSheen, Names } from './cockpitGlass.js';
import { Gps, paintGpsCase } from './cockpitGps.js';
import { cockpitLayout, type CockpitLayout } from './cockpitLayout.js';
import { CabinMotion } from './cockpitMotion.js';
import { lookFor } from './cockpitLooks.js';
import { cabinOf, type Cabin, type Ctx } from './cockpitPaint.js';
import { Rain } from './cockpitRain.js';
import { wheelPaint, type WheelPaint } from './cockpitRims.js';
import { drawShelf } from './cockpitShelf.js';
import { LAP, paintSideWall } from './cockpitSide.js';
import { drawWheel } from './cockpitWheel.js';
import { rectAfterTurn, roomFor, type Room, type Turned } from './look.js';
import type { CockpitState, Rect, Tag } from './types.js';

/** The page's own pieces the cabin is drawn on. */
export interface CabinSheets {
  /** Turns as one with the driver's head; the front and the two sides hang in it. */
  readonly room: HTMLElement;
  readonly front: HTMLCanvasElement;
  readonly left: HTMLCanvasElement;
  readonly right: HTMLCanvasElement;
  /** Names over the city, which stay with the city when the cabin goes by. */
  readonly names: HTMLCanvasElement;
}

// The sharpest the side walls are painted, in pixels to a CSS pixel: they are only seen in passing.
const WALL_PIXELS = { least: 1.25, most: 1.5 } as const;
// How far a side wall is turned from the front, in degrees: a little short of square, as a cabin widens toward the back.
const WALL_TURN = 84;
// How much of a pillar is left to see once the driver looks aside, and how far they have turned by then, in radians.
const PILLAR = { left: 0.2, from: 0.06, by: 0.3 } as const;

// A painted part of the cabin's front, kept at the screen's own resolution and laid down pixel for pixel.
class Layer {
  readonly #canvas = document.createElement('canvas');
  readonly #x: number;
  readonly #y: number;

  constructor(at: Rect, { sheet }: CockpitLayout, pixelRatio: number, paint: (ctx: Ctx) => void) {
    const [x, y] = [at.x - sheet.x0, at.y - sheet.y0];
    this.#x = Math.max(0, Math.floor(x * pixelRatio));
    this.#y = Math.max(0, Math.floor(y * pixelRatio));
    this.#canvas.width = Math.max(1, Math.ceil((x + at.w) * pixelRatio) - this.#x);
    this.#canvas.height = Math.max(1, Math.ceil((y + at.h) * pixelRatio) - this.#y);
    const ctx = this.#canvas.getContext('2d');
    if (ctx === null) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, -sheet.x0 * pixelRatio - this.#x, -sheet.y0 * pixelRatio - this.#y);
    paint(ctx);
  }

  draw(ctx: Ctx): void {
    ctx.drawImage(this.#canvas, this.#x, this.#y);
  }
}

// Everything that depends only on the window, the light and the car's paint.
interface Painted {
  readonly key: string;
  readonly cab: Cabin;
  readonly bonnet: Layer;
  readonly pillars: readonly Layer[];
  readonly cabin: readonly Layer[];
  readonly wheel: WheelPaint;
}

/** The view from the driver's seat, apart from the city itself. */
export class Cockpit {
  readonly #on: CabinSheets;
  readonly #ctx: Ctx | null;
  readonly #nameCtx: Ctx | null;
  readonly #calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  readonly #motion = new CabinMotion();
  readonly #rain = new Rain();
  readonly #names = new Names();
  readonly #gps = new Gps();
  #font = 'system-ui, sans-serif';
  #layout: CockpitLayout;
  #room: Room;
  #bonnet: Path2D;
  // Where the head was turned when the room was last turned with it, and whether any names are on show.
  #turn = NaN;
  #named = false;
  #pixelRatio = 1;
  #sized = false;
  #painted: Painted | null = null;
  // The car this ride is in, and how far the cabin had travelled when it began.
  #ride = { color: -1, from: 0 };

  /** Draws on canvases that lie over the city's and stay clear wherever the city should show. */
  constructor(on: CabinSheets) {
    this.#on = on;
    this.#ctx = on.front.getContext('2d');
    this.#nameCtx = on.names.getContext('2d');
    this.#layout = cockpitLayout(Math.max(1, on.names.clientWidth), Math.max(1, on.names.clientHeight));
    this.#room = roomOf(this.#layout);
    this.#bonnet = bonnetOutline(this.#layout);
  }

  /**
   * The mirrors that can be seen with the head turned by `turn`: where each one's glass is on the page now, and where it is
   * when the driver looks straight ahead.
   */
  mirrors(turn: number): readonly { readonly now: Turned; readonly ahead: Rect }[] {
    return this.#layout.mirrors.flatMap((ahead) => {
      const now = rectAfterTurn(this.#room, turn, ahead, this.#layout.w);
      return now === null ? [] : [{ now, ahead }];
    });
  }

  /** How wide the view is, in radians. */
  get fov(): number {
    return this.#layout.fov;
  }

  /** How far down the page the horizon should lie, 0 to 1. */
  get horizon(): number {
    return this.#layout.horizon;
  }

  /** Fits the cabin to a page of `w` by `h` CSS pixels on a screen with this many device pixels to each. */
  resize(w: number, h: number, pixelRatio: number): void {
    const l = this.#layout;
    if (l.w === w && l.h === h && this.#pixelRatio === pixelRatio && this.#sized) return;
    this.#sized = true;
    this.#pixelRatio = pixelRatio;
    this.#layout = cockpitLayout(w, h);
    this.#room = roomOf(this.#layout);
    this.#bonnet = bonnetOutline(this.#layout);
    this.#hang();
    this.#painted = null;
    this.#rain.clear();
    this.#names.clear();
    this.#font = getComputedStyle(this.#on.front).fontFamily || this.#font;
  }

  // Hangs the canvases in the room: the front as far off as the city is drawn for, and a wall from each of its edges.
  #hang(): void {
    const { w, h, sheet, wall } = this.#layout;
    const { room, front, left, right, names } = this.#on;
    const ratio = this.#pixelRatio;
    const tall = sheet.y1 - sheet.y0;
    const size = (canvas: HTMLCanvasElement, x: number, y: number, wide: number, high: number, pixels: number): void => {
      canvas.width = Math.round(wide * pixels);
      canvas.height = Math.round(high * pixels);
      Object.assign(canvas.style, { left: `${String(x)}px`, top: `${String(y)}px`, width: `${String(wide)}px`, height: `${String(high)}px` });
    };
    size(names, 0, 0, w, h, ratio);
    size(front, sheet.x0, sheet.y0, sheet.x1 - sheet.x0, tall, ratio);
    const coarse = wallPixels(ratio);
    size(left, sheet.x0 - wall, sheet.y0, wall + LAP, tall, coarse);
    size(right, sheet.x1 - LAP, sheet.y0, wall + LAP, tall, coarse);
    left.style.transformOrigin = `${String(wall)}px 50%`;
    left.style.transform = `rotateY(${String(WALL_TURN)}deg)`;
    right.style.transformOrigin = `${String(LAP)}px 50%`;
    right.style.transform = `rotateY(${String(-WALL_TURN)}deg)`;
    room.style.transformOrigin = `${String(this.#room.x)}px ${String(this.#room.y)}px`;
    this.#turn = NaN;
    this.#named = false;
  }

  // Turns the room round the driver's eyes. Facing ahead it lies flat on the page, pixel for pixel.
  #face(turn: number): void {
    if (turn === this.#turn) return;
    this.#turn = turn;
    const { room, left, right } = this.#on;
    const far = `${String(this.#room.far)}px`;
    room.style.transform = turn === 0 ? 'none' : `perspective(${far}) translateZ(${far}) rotateY(${String(turn)}rad) translateZ(-${far})`;
    left.style.visibility = turn < 0 ? 'visible' : 'hidden';
    right.style.visibility = turn > 0 ? 'visible' : 'hidden';
  }

  /** Draws the cabin for this frame. */
  draw(state: CockpitState): void {
    const ctx = this.#ctx;
    if (ctx === null) return;
    const l = this.#layout;
    const ratio = this.#pixelRatio;
    const calm = this.#calm.matches;
    const motion = this.#motion;
    motion.step(state, calm);
    this.#rain.step(l, state.raining, state.speed, motion.dt, calm);
    if (this.#ride.color !== state.carColor) {
      this.#ride = { color: state.carColor, from: motion.travelled };
      motion.straighten();
    }
    const { cab, bonnet, pillars, cabin, wheel } = this.#paint(ctx, state);
    this.#face(state.turn);
    this.#drawNames(state);

    const raw = (): void => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    const unit = (): void => {
      ctx.setTransform(ratio, 0, 0, ratio, -l.sheet.x0 * ratio, -l.sheet.y0 * ratio);
    };
    raw();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    bonnet.draw(ctx);
    unit();
    drawBonnetShine(ctx, l, this.#bonnet, motion.travelled, cab);
    drawSheen(ctx, l, cab);
    this.#rain.drawDrops(ctx);
    this.#rain.drawWipers(ctx, l, cab);
    // A pillar turns see-through as it passes in front of what the driver turns to look at.
    raw();
    const aside = Math.max(0, Math.min(1, (Math.abs(state.turn) - PILLAR.from) / PILLAR.by));
    ctx.globalAlpha = 1 - (1 - PILLAR.left) * aside * aside * (3 - 2 * aside);
    for (const layer of pillars) layer.draw(ctx);
    ctx.globalAlpha = 1;
    unit();
    for (const m of l.mirrors) ctx.clearRect(m.x, m.y, m.w, m.h);
    raw();
    for (const layer of cabin) layer.draw(ctx);
    unit();

    drawCompass(ctx, l, cab, this.#font, state.x, state.y, state.heading);
    const seconds = calm ? 0.4 : state.seconds;
    drawShelf(ctx, l, cab, { seconds, swing: motion.swing, revs: motion.revs, kmh: motion.kmh, heading: state.heading, ridden: Math.abs(motion.travelled - this.#ride.from), font: this.#font });
    drawCharm(ctx, l, cab, motion.swing, seconds);
    this.#gps.draw(ctx, l.gps, l.u, state, cab, this.#font, ratio);
    drawRadio(ctx, l, cab, state.radio, seconds);
    drawDials(ctx, l, cab, this.#font, {
      kmh: motion.kmh,
      figure: Math.round(motion.reading(state.speed)),
      revs: motion.revs,
      gear: state.speed > 0.15 ? 'D' : state.speed < -0.15 ? 'R' : 'P',
      headlights: state.headlights,
      signal: motion.signal,
      signalLit: calm || Math.floor(state.seconds * 2.8) % 2 === 0,
      travelled: calm ? 0 : motion.travelled,
    });
    const rumble = calm ? 0 : Math.sin(state.seconds * 47) * Math.min(1, Math.abs(state.speed) / 4) * 0.5 * l.u;
    drawWheel(ctx, l, cab, wheel, motion.wheel, motion.grip, rumble, state.robe, state.skin);
  }

  /** Draws only what floats over the street, for somebody on foot: names, and whatever `more` adds to them. */
  drawAfoot(tags: readonly Tag[], more: (ctx: CanvasRenderingContext2D, font: string) => void): void {
    const ctx = this.#nameCtx;
    if (ctx === null) return;
    // Whatever was added has to be wiped off the next time, names or none.
    this.#named = true;
    this.#drawNames({ tags });
    more(ctx, this.#font);
    this.#named = true;
  }

  // Names lie on a canvas of their own under the cabin, which is only touched while there are any.
  #drawNames({ tags }: Pick<CockpitState, 'tags'>): void {
    const ctx = this.#nameCtx;
    if (ctx === null || (tags.length === 0 && !this.#named)) return;
    const ratio = this.#pixelRatio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.#layout.w, this.#layout.h);
    this.#names.draw(ctx, this.#layout, this.#font, tags);
    this.#named = tags.length > 0;
  }

  // Paints both side walls: the left one runs back to the left, so it is painted the other way round.
  #paintWalls(carColor: number, cab: Cabin): void {
    const l = this.#layout;
    const pixels = wallPixels(this.#pixelRatio);
    for (const [canvas, side] of [[this.#on.left, -1], [this.#on.right, 1]] as const) {
      const ctx = canvas.getContext('2d');
      if (ctx === null) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(side * pixels, 0, 0, pixels, (side < 0 ? l.wall : LAP) * pixels, -l.sheet.y0 * pixels);
      paintSideWall(ctx, l, side, carColor, cab);
    }
  }

  #paint(ctx: Ctx, { daylight, raining, carColor }: CockpitState): Painted {
    const key = `${daylight} ${String(raining)} ${carColor}`;
    if (this.#painted?.key === key) return this.#painted;
    const l = this.#layout;
    const { u, sheet } = l;
    const wide = sheet.x1 - sheet.x0;
    const cab = cabinOf(lookFor(carColor), carColor, daylight, raining);
    const paint = (c: Ctx): void => {
      paintCabin(c, l, carColor, cab);
      paintGpsCase(c, l.gps, u, cab);
      paintDials(c, l, cab, this.#font);
    };
    const [middle] = l.mirrors;
    const top = Math.max(l.roof + 62 * u, l.compass.y + l.compass.h + 20 * u, middle === undefined ? 0 : middle.y + middle.h + 20 * u);
    const bottom = Math.min(l.gps.y - 28 * u, l.dials[0].y - l.dials[0].r - 44 * u, l.cowl - 46 * u);
    const side = { y: top, h: bottom - top };
    const edge = { left: l.left.foot + 12 * u - sheet.x0, right: l.right.foot + 12 * u + sheet.x1 - l.w };
    const layer = (at: Rect, what = paint): Layer => new Layer(at, l, this.#pixelRatio, what);
    this.#paintWalls(carColor, cab);
    this.#painted = {
      key,
      cab,
      bonnet: layer({ x: sheet.x0, y: l.crest - 30 * u, w: wide, h: l.cowl - l.crest + 100 * u }, (c) => {
        paintBonnet(c, l, this.#bonnet, carColor, cab);
      }),
      pillars: ([[-1, sheet.x0, edge.left], [1, sheet.x1 - edge.right, edge.right]] as const).map(([which, x, w]) => layer({ x, y: sheet.y0, w: w + 40 * u, h: l.cowl + 40 * u - sheet.y0 }, (c) => {
        paintPillar(c, l, which, cab);
      })),
      cabin: [
        layer({ x: sheet.x0, y: sheet.y0, w: wide, h: top - sheet.y0 }),
        layer({ x: sheet.x0, ...side, w: edge.left }),
        layer({ x: sheet.x1 - edge.right, ...side, w: edge.right }),
        layer({ x: sheet.x0, y: bottom, w: wide, h: sheet.y1 - bottom }),
      ],
      wheel: wheelPaint(ctx, l.wheel.r, cab),
    };
    return this.#painted;
  }
}

const roomOf = ({ w, h, fov, horizon }: CockpitLayout): Room => roomFor(w, h, fov, horizon);
const wallPixels = (pixelRatio: number): number => Math.max(WALL_PIXELS.least, Math.min(WALL_PIXELS.most, pixelRatio));
