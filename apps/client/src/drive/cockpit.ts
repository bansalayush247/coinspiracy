// The inside of the car, drawn over the city: a clear canvas with the cabin round its edges. What never moves is painted
// once for each window size, time of day and car, whose cabins are all different; the rest is drawn every frame at the screen's own resolution.
import { bonnetOutline, drawBonnetShine, paintBonnet } from './cockpitBonnet.js';
import { paintCabin } from './cockpitCabin.js';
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
import { drawWheel } from './cockpitWheel.js';
import type { CockpitState, Rect } from './types.js';

// A painted part of the cabin, kept at the screen's own resolution and laid down pixel for pixel.
class Layer {
  readonly #canvas = document.createElement('canvas');
  readonly #x: number;
  readonly #y: number;

  constructor(at: Rect, pixelRatio: number, paint: (ctx: Ctx) => void) {
    this.#x = Math.max(0, Math.floor(at.x * pixelRatio));
    this.#y = Math.max(0, Math.floor(at.y * pixelRatio));
    this.#canvas.width = Math.max(1, Math.ceil((at.x + at.w) * pixelRatio) - this.#x);
    this.#canvas.height = Math.max(1, Math.ceil((at.y + at.h) * pixelRatio) - this.#y);
    const ctx = this.#canvas.getContext('2d');
    if (ctx === null) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, -this.#x, -this.#y);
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
  readonly cabin: readonly Layer[];
  readonly wheel: WheelPaint;
}

/** The view from the driver's seat, apart from the city itself. */
export class Cockpit {
  readonly #canvas: HTMLCanvasElement;
  readonly #ctx: Ctx | null;
  readonly #calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  readonly #motion = new CabinMotion();
  readonly #rain = new Rain();
  readonly #names = new Names();
  readonly #gps = new Gps();
  #font = 'system-ui, sans-serif';
  #layout: CockpitLayout;
  #bonnet: Path2D;
  #pixelRatio = 1;
  #sized = false;
  #painted: Painted | null = null;
  // The car this ride is in, and how far the cabin had travelled when it began.
  #ride = { color: -1, from: 0 };

  /** Draws on `canvas`, which lies over the city's and stays clear wherever the city should show. */
  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#layout = cockpitLayout(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
    this.#bonnet = bonnetOutline(this.#layout);
  }

  /** Where the mirrors' glass is, in CSS pixels: the middle one, then left and right where there is room for them. */
  get mirrors(): readonly Rect[] {
    return this.#layout.mirrors;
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
    this.#canvas.width = Math.round(w * pixelRatio);
    this.#canvas.height = Math.round(h * pixelRatio);
    this.#layout = cockpitLayout(w, h);
    this.#bonnet = bonnetOutline(this.#layout);
    this.#painted = null;
    this.#rain.clear();
    this.#names.clear();
    this.#font = getComputedStyle(this.#canvas).fontFamily || this.#font;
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
    if (this.#ride.color !== state.carColor) this.#ride = { color: state.carColor, from: motion.travelled };
    const { cab, bonnet, cabin, wheel } = this.#paint(ctx, state);

    const unit = (size: number): void => {
      ctx.setTransform(size, 0, 0, size, 0, 0);
    };
    unit(1);
    ctx.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    bonnet.draw(ctx);
    unit(ratio);
    drawBonnetShine(ctx, l, this.#bonnet, motion.travelled, cab);
    drawSheen(ctx, l, cab);
    this.#rain.drawDrops(ctx);
    this.#rain.drawWipers(ctx, l, cab);
    this.#names.draw(ctx, l, this.#font, state.tags);
    for (const m of l.mirrors) ctx.clearRect(m.x, m.y, m.w, m.h);
    unit(1);
    for (const layer of cabin) layer.draw(ctx);
    unit(ratio);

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
    drawWheel(ctx, l, cab, wheel, motion.wheel, motion.grip, rumble, state.robe);
  }

  #paint(ctx: Ctx, { daylight, raining, carColor }: CockpitState): Painted {
    const key = `${daylight} ${String(raining)} ${carColor}`;
    if (this.#painted?.key === key) return this.#painted;
    const l = this.#layout;
    const { u, w, h } = l;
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
    const layer = (at: Rect): Layer => new Layer(at, this.#pixelRatio, paint);
    this.#painted = {
      key,
      cab,
      bonnet: new Layer({ x: 0, y: l.crest - 30 * u, w, h: l.cowl - l.crest + 64 * u }, this.#pixelRatio, (c) => {
        paintBonnet(c, l, this.#bonnet, carColor, cab);
      }),
      cabin: [
        layer({ x: 0, y: 0, w, h: top }),
        layer({ x: 0, ...side, w: l.left.foot + 12 * u }),
        layer({ x: w - l.right.foot - 12 * u, ...side, w: l.right.foot + 12 * u }),
        layer({ x: 0, y: bottom, w, h: h - bottom }),
      ],
      wheel: wheelPaint(ctx, l.wheel.r, cab),
    };
    return this.#painted;
  }
}
