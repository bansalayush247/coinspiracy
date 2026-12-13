// Rain on the windscreen and the two wipers that clear it. The drops are the same every time, so pictures repeat.
import { cowlAt, type CockpitLayout, type Round } from './cockpitLayout.js';
import { css, linear, smooth, TRIM, type CabinLight, type Ctx } from './cockpitPaint.js';

interface Drop {
  x: number;
  y: number;
  size: number;
  /** Seconds until it lands; negative once it lies on the glass. */
  wait: number;
  /** How readily it runs, and how long a wet trail it has left. */
  slip: number;
  trail: number;
  /** Which of the drop pictures it is. */
  look: number;
}

const SWEEP_TIME = 0.78;
const REST_TIME = 0.5;
const CALM_REST = 3.4;
const REST_ANGLE = 0.035;
const SWING = 1.78;
const SPRITE = 56;
const LOOKS = 3;
const MAX_TRAIL = 46;

// A wiper's pivot at the foot of the glass, with the reach of its blade as `r`. Both rest pointing at the passenger.
function wipers(l: CockpitLayout): readonly [Round, Round] {
  const at = (x: number, r: number): Round => ({ x, y: cowlAt(l, x) - 3 * l.u, r });
  const glass = l.w - l.right.foot - l.left.foot;
  const reach = Math.min(glass * 0.46, (l.cowl - l.roof) * 0.74);
  const right = l.w - l.right.foot - glass * 0.1;
  return [at(right - glass * 0.46, reach * 0.94), at(right, reach)];
}

/** Rain on the glass: drops landing, creeping and being wiped away. */
export class Rain {
  readonly #drops: Drop[] = [];
  #seed = 7;
  #sprites: readonly HTMLCanvasElement[] | null = null;
  /** Seconds into the wipers' cycle; 0 while they rest. */
  #cycle = 0;
  #wet = 0;

  /** Where the wipers are in their sweep: 0 resting, 1 at the far end. */
  get sweep(): number {
    const t = Math.min(2, this.#cycle / SWEEP_TIME);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  /** Forgets the drops, for a window of another size. */
  clear(): void {
    this.#drops.length = 0;
  }

  /** Moves the rain on by `dt` seconds for a car going at `speed` tiles a second. */
  step(l: CockpitLayout, raining: boolean, speed: number, dt: number, calm: boolean): void {
    this.#wet = Math.max(0, Math.min(1, this.#wet + (raining ? dt * 1.6 : -dt * 0.5)));
    const before = this.sweep;
    if (raining || this.#cycle > 0) {
      const whole = SWEEP_TIME * 2 + (calm ? CALM_REST : REST_TIME);
      this.#cycle += dt;
      if (this.#cycle >= whole) this.#cycle = raining ? this.#cycle - whole : 0;
      if (!raining && this.#cycle >= SWEEP_TIME * 2) this.#cycle = 0;
    }
    if (this.#wet <= 0) return;
    const wanted = l.shape === 'wide' ? 190 : 100;
    while (this.#drops.length < wanted) this.#drops.push(this.#land(l, this.#random() * 1.4));
    const after = this.sweep;
    const [a, b] = wipers(l);
    for (let i = 0; i < this.#drops.length; i++) {
      const d = this.#drops[i];
      if (d === undefined) continue;
      d.wait -= dt;
      if (d.wait > 0) continue;
      const run = calm ? 0 : d.slip * dt;
      const wind = Math.min(1, Math.abs(speed) / 4);
      // Standing still the big drops run down; at speed the wind pushes them up and outward.
      const fall = run * (16 - 46 * wind) * l.u;
      d.y += fall;
      d.x += run * wind * (d.x - l.w / 2) * 0.11;
      d.trail = wind < 0.35 ? Math.min(MAX_TRAIL * l.u, d.trail + fall) : 0;
      if (before !== after && (wiped(d, a, before, after) || wiped(d, b, before, after))) this.#drops[i] = this.#land(l, 0.05 + this.#random() * 1.5);
      else if (d.y > l.cowl || d.y < l.roof || d.wait < -7) this.#drops[i] = this.#land(l, this.#random() * 0.8);
    }
  }

  /** Draws the drops lying on the glass, and the wet trails behind those that run. */
  drawDrops(ctx: Ctx): void {
    if (this.#wet <= 0) return;
    this.#sprites ??= Array.from({ length: LOOKS }, (_, i) => dropSprite(i));
    ctx.fillStyle = `rgba(232, 244, 252, ${0.17 * this.#wet})`;
    ctx.beginPath();
    for (const d of this.#drops) {
      if (d.wait > 0 || d.trail < d.size) continue;
      ctx.moveTo(d.x - d.size * 0.5, d.y);
      ctx.quadraticCurveTo(d.x - d.size * 0.18, d.y - d.trail * 0.6, d.x, d.y - d.trail - d.size);
      ctx.quadraticCurveTo(d.x + d.size * 0.18, d.y - d.trail * 0.6, d.x + d.size * 0.5, d.y);
    }
    ctx.fill();
    for (const d of this.#drops) {
      const sprite = this.#sprites[d.look];
      if (d.wait > 0 || sprite === undefined) continue;
      ctx.globalAlpha = Math.min(1, -d.wait * 5) * this.#wet;
      const tall = d.slip > 0 ? 1.24 : 1.04;
      ctx.drawImage(sprite, d.x - d.size, d.y - d.size * tall, d.size * 2, d.size * 2 * tall);
    }
    ctx.globalAlpha = 1;
  }

  /** Draws the wipers, lying along the foot of the glass or sweeping over it. */
  drawWipers(ctx: Ctx, l: CockpitLayout, light: CabinLight): void {
    for (const p of wipers(l)) wiper(ctx, p, l.u, light, Math.PI + REST_ANGLE + this.sweep * SWING);
  }

  #land(l: CockpitLayout, wait: number): Drop {
    const big = this.#random() ** 3;
    return {
      x: this.#random() * l.w,
      y: l.roof + this.#random() * (l.cowl - l.roof),
      size: (2.6 + big * 7.4) * Math.max(0.62, l.u),
      wait,
      slip: big > 0.25 ? 0.4 + big * 2.4 : 0,
      trail: 0,
      look: Math.min(LOOKS - 1, Math.floor(this.#random() * LOOKS)),
    };
  }

  #random(): number {
    this.#seed = (this.#seed * 16807) % 2147483647;
    return this.#seed / 2147483647;
  }
}

// Whether a blade passed over the drop between two points of its sweep.
function wiped(d: Drop, p: Round, before: number, after: number): boolean {
  const dx = d.x - p.x;
  const dy = d.y - p.y;
  const far = Math.hypot(dx, dy);
  if (far > p.r || far < p.r * 0.2) return false;
  const a = Math.atan2(dy, dx);
  const t = ((a < 0 ? a + Math.PI * 2 : a) - Math.PI - REST_ANGLE) / SWING;
  return t >= Math.min(before, after) - 0.02 && t <= Math.max(before, after) + 0.02;
}

function wiper(ctx: Ctx, p: Round, u: number, light: CabinLight, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const at = (along: number, side: number): readonly [number, number] => [p.x + c * along * p.r - s * side * u, p.y + s * along * p.r + c * side * u];
  const line = (from: readonly [number, number], to: readonly [number, number], width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * u;
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  line(at(0.2, 2.6), at(1, 2.6), 4.4, css(light.tone(0x0d0a11)));
  line(at(0.21, 1.2), at(0.99, 1.2), 1.1, css(light.sky, 0.42 * light.shine + 0.06));
  line(at(0, 0), at(0.58, 0), 5.4, css(light.tone(TRIM.rubber)));
  line(at(0.02, -1.4), at(0.56, -1.4), 1.2, css(light.sky, 0.3 * light.shine + 0.05));
  ctx.lineCap = 'butt';
  ctx.fillStyle = css(light.tone(0x2b2433));
  ctx.beginPath();
  ctx.arc(...at(0.58, 1), 4.2 * u, 0, Math.PI * 2);
  ctx.fill();
}

// One drop as it looks on glass: the world upside down in it, so dark above and bright below, with a small glint. No two
// pictures have quite the same outline.
function dropSprite(look: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE;
  canvas.height = SPRITE;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return canvas;
  const m = SPRITE / 2;
  const shape = new Path2D();
  smooth(shape, Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 - Math.PI / 2;
    const narrow = Math.sin(a) < 0 ? 0.82 : 0.96;
    const reach = (m - 4) * (1 + 0.07 * Math.sin(i * 2.1 + look * 2.7));
    return [m + Math.cos(a) * reach * narrow, m + Math.sin(a) * reach] as const;
  }), true);
  ctx.fillStyle = linear(ctx, 0, 4, 0, SPRITE - 4, [[0, 'rgba(26, 38, 56, 0.6)'], [0.42, 'rgba(140, 170, 194, 0.16)'], [0.78, 'rgba(224, 238, 246, 0.42)'], [1, 'rgba(250, 253, 255, 0.8)']]);
  ctx.fill(shape);
  ctx.strokeStyle = 'rgba(20, 30, 46, 0.34)';
  ctx.lineWidth = 1.6;
  ctx.stroke(shape);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(m - 7, m - 10, 4.4, 2.8, -0.7, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}
