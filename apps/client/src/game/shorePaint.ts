import type { Vec2 } from '@byzantine-council/shared';
import { hex } from './groundPaint.js';
import { mix } from './palette.js';

export const BEACH_SAND = 0xecd39e;
export const BEACH_WET_SAND = 0xc69d6a;
export const BEACH_SWASH_SAND = 0xa37848;
export const BEACH_WATERLINE = 0xc4dec1;
export const BEACH_SHALLOWS = 0x56c0bc;
export const BEACH_MID_SEA = 0x2b7ba4;
export const BEACH_SEA = 0x1e5c86;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

export function beachShallowsOpacity(depth: number): number {
  return 0.92 * (1 - smooth(depth));
}

/** Subtle organic seabed depth ripple so coastal shallows never form uniform geometric halos. */
export function seabedRipple(x: number, y: number): number {
  return (
    0.16 * Math.sin(x * 0.43 + y * 0.31) +
    0.09 * Math.cos(x * 0.97 - y * 0.79) +
    0.05 * Math.sin((x + y) * 1.63)
  );
}

/** Sunlit caustic shimmer factor [0..1] in shallow coastal water. */
export function coastalCaustic(x: number, y: number): number {
  const a = Math.sin(x * 2.9 + y * 2.1) * Math.cos(x * 2.3 - y * 3.1);
  const b = Math.sin(x * 4.7 - y * 3.9 + 1.2);
  return clamp01((a + b * 0.5 + 0.3) * 0.5) ** 2;
}

/** Optical coastal water blend from clear sandy waterline -> turquoise shallows -> mid sea -> deep ocean. */
export function coastalWaterColor(depth: number, shallowSand: number, caustic = 0): number {
  const d = clamp01(depth);
  const base = d < 0.45 ? mix(BEACH_MID_SEA, BEACH_MID_SEA, d) : mix(BEACH_MID_SEA, BEACH_SEA, (d - 0.45) / 0.55);
  const s = clamp01(shallowSand);
  const turquoise = mix(base, BEACH_SHALLOWS, smooth(s * 1.15) * 0.88);
  const shelf = s > 0.62 ? smooth((s - 0.62) / 0.38) : 0;
  const sunlit = mix(turquoise, BEACH_WATERLINE, shelf * 0.62);
  return caustic > 0 && s > 0.2 ? mix(sunlit, 0xd8f5f0, caustic * s * 0.16) : sunlit;
}

/** Continuous world-space wind ripples, mineral sand grain, shells, and occasional shore pebbles. */
export function paintBeachSandDetails(ctx: CanvasRenderingContext2D, c: number, r: number, rand: () => number): void {
  // World-space wind ripples crossing tile seams seamlessly along a gentle coastal breeze.
  for (let i = 0; i < 4; i++) {
    const x = c + rand() * 0.82;
    const y = r + 0.12 + i * 0.22 + (rand() - 0.5) * 0.08;
    const len = 0.24 + rand() * 0.38;
    const phase = x * 2.3 + y * 3.1;
    const bend = 0.032 * Math.sin(phase);
    const tilt = 0.045;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,248,225,0.22)' : 'rgba(155,112,62,0.13)';
    ctx.lineWidth = 0.016;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + tilt * 0.5 + bend, x + len, y + tilt);
    ctx.stroke();
  }
  // Multi-scale mineral grain: warm quartz highlights and subtle ochre/basalt flecks.
  for (let i = 0; i < 54; i++) {
    const pick = rand();
    ctx.fillStyle = pick > 0.58 ? 'rgba(255,249,232,0.34)' : pick > 0.16 ? 'rgba(156,112,66,0.16)' : 'rgba(105,78,56,0.14)';
    const sz = pick > 0.88 ? 0.02 : 0.013;
    ctx.fillRect(c + rand(), r + rand(), sz, sz);
  }
  // Occasional small shell or smooth rounded pebble with a tiny contact shadow.
  const roll = rand();
  if (roll < 0.09) {
    const sx = c + 0.15 + rand() * 0.7;
    const sy = r + 0.15 + rand() * 0.7;
    const angle = rand() * Math.PI * 2;
    ctx.fillStyle = 'rgba(110,76,48,0.18)';
    ctx.beginPath();
    ctx.ellipse(sx + 0.015, sy + 0.01, 0.04, 0.026, angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ['#f8ead8', '#efd0bc', '#e8d8c4'][Math.floor(rand() * 3)] ?? '#f8ead8';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 0.036, 0.024, angle, 0, Math.PI * 2);
    ctx.fill();
  } else if (roll > 0.94) {
    const px = c + 0.15 + rand() * 0.7;
    const py = r + 0.15 + rand() * 0.7;
    ctx.fillStyle = 'rgba(95,74,58,0.22)';
    ctx.beginPath();
    ctx.ellipse(px + 0.012, py + 0.008, 0.045, 0.03, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9f9486';
    ctx.beginPath();
    ctx.ellipse(px, py, 0.04, 0.026, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Directional coastal wave swells, sunlit crests, trough shadows, and occasional specular glints. */
export function paintCoastalWaterTile(
  ctx: CanvasRenderingContext2D,
  c: number,
  r: number,
  rand: () => number,
  shallowness = 0,
): void {
  ctx.lineCap = 'round';
  const count = shallowness > 0.3 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    if (rand() > 0.72) continue;
    const y = r + 0.16 + rand() * 0.68;
    const x = c + rand() * 0.45;
    const len = 0.34 + rand() * 0.42;
    const drop = len * 0.14;
    const crestAlpha = (0.14 + shallowness * 0.16) * (0.7 + rand() * 0.5);
    // Subtle dark trough shadow just under the swell crest.
    ctx.strokeStyle = `rgba(10,36,64,${String(0.11 + (1 - shallowness) * 0.07)})`;
    ctx.lineWidth = 0.026;
    ctx.beginPath();
    ctx.moveTo(x + 0.02, y + 0.045);
    ctx.quadraticCurveTo(x + len * 0.5, y + drop * 0.5 - 0.02, x + len + 0.02, y + drop + 0.045);
    ctx.stroke();
    // Sunlit ripple crest.
    ctx.strokeStyle = `rgba(226,248,255,${String(crestAlpha)})`;
    ctx.lineWidth = 0.018 + rand() * 0.012;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + drop * 0.5 - 0.055, x + len, y + drop);
    ctx.stroke();
  }
  if (rand() < 0.14 + shallowness * 0.18) {
    ctx.fillStyle = `rgba(245,253,255,${String(0.28 + shallowness * 0.25)})`;
    ctx.beginPath();
    ctx.ellipse(c + 0.1 + rand() * 0.8, r + 0.1 + rand() * 0.8, 0.028, 0.013, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface SwashOptions {
  /** Closed polygon vs open polyline along a beach coast. */
  readonly closed: boolean;
  /** Outward (toward water) normal sign for open paths, or automatic signed area for closed polygons. */
  readonly outwardSign?: 1 | -1;
  /** Return true to suppress foam/swash across bridges or timber landings. */
  readonly skipAt?: (x: number, y: number) => boolean;
  /** Optional width scale (e.g. calmer inside sheltered coves). */
  readonly exposure?: (nx: number, ny: number, x: number, y: number) => number;
  /** False where an animated surf layer draws the foam, so the ground keeps only the sand. */
  readonly staticFoam?: boolean;
}

/** A point on a shoreline with its outward (seaward) normal, arc length, exposure to the swell and whether surf is suppressed there. */
export interface ShoreSample {
  readonly x: number;
  readonly y: number;
  readonly nx: number;
  readonly ny: number;
  readonly s: number;
  readonly skip: boolean;
  readonly exp: number;
}

/** Resamples a shoreline to about 0.16-tile steps with seaward normals; shared by the painted swash and the animated surf. */
export function sampleShore(pts: readonly Vec2[], opts: SwashOptions): ShoreSample[] {
  const n = pts.length;
  if (n < 2) return [];
  let winding = opts.outwardSign ?? 1;
  if (opts.closed) {
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (!a || !b) continue;
      area2 += a.x * b.y - b.x * a.y;
    }
    winding = area2 >= 0 ? 1 : -1;
  }
  const samples: ShoreSample[] = [];
  let arc = 0;
  const limit = opts.closed ? n : n - 1;
  for (let i = 0; i < limit; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const steps = Math.max(1, Math.ceil(len / 0.16));
    const nx = (dy / len) * winding;
    const ny = (-dx / len) * winding;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const x = a.x + dx * t;
      const y = a.y + dy * t;
      const skip = opts.skipAt?.(x, y) ?? false;
      const exp = opts.exposure ? opts.exposure(nx, ny, x, y) : 0.72 + 0.28 * clamp01((nx * -0.35 + ny * 0.85 + 1) * 0.5);
      samples.push({ x, y, nx, ny, s: arc + len * t, skip, exp });
    }
    arc += len;
  }
  const lastPt = pts[n - 1];
  if (!opts.closed && lastPt) {
    const prev = samples[samples.length - 1];
    const nx = prev?.nx ?? 0;
    const ny = prev?.ny ?? 1;
    samples.push({ x: lastPt.x, y: lastPt.y, nx, ny, s: arc, skip: opts.skipAt?.(lastPt.x, lastPt.y) ?? false, exp: opts.exposure ? opts.exposure(nx, ny, lastPt.x, lastPt.y) : 0.8 });
  }
  return samples;
}

/**
 * Paints realistic layered coastal swash along a shoreline polyline:
 * darkened wet sand fading inland, high-tide shell/wrack flecks, broken scalloped lacy surf,
 * and a delicate receding foam watermark.
 */
export function paintCoastalSwash(
  ctx: CanvasRenderingContext2D,
  pts: readonly Vec2[],
  opts: SwashOptions,
): void {
  const samples = sampleShore(pts, opts);
  if (samples.length < 3) return;

  // 1. Variable-width wet sand band clipped inside the beach polygon (when closed) or softly feathered inward.
  const buildSwashRibbon = (inwardDepth: (p: (typeof samples)[number]) => number, outwardDepth = 0): Path2D => {
    const path = new Path2D();
    const outer: Vec2[] = [];
    const inner: Vec2[] = [];
    for (const p of samples) {
      const inD = inwardDepth(p);
      const outD = outwardDepth;
      outer.push({ x: p.x + p.nx * outD, y: p.y + p.ny * outD });
      inner.push({ x: p.x - p.nx * inD, y: p.y - p.ny * inD });
    }
    const first = outer[0];
    if (!first) return path;
    path.moveTo(first.x, first.y);
    for (const pt of outer.slice(1)) path.lineTo(pt.x, pt.y);
    if (opts.closed) {
      path.closePath();
      const innerRev = [...inner].reverse();
      const innerFirst = innerRev[0];
      if (innerFirst) {
        path.moveTo(innerFirst.x, innerFirst.y);
        for (const pt of innerRev.slice(1)) path.lineTo(pt.x, pt.y);
        path.closePath();
      }
    } else {
      for (let i = inner.length - 1; i >= 0; i--) {
        const pt = inner[i];
        if (pt) path.lineTo(pt.x, pt.y);
      }
      path.closePath();
    }
    return path;
  };

  const swashWobble = (p: (typeof samples)[number]): number =>
    0.72 + 0.28 * Math.sin(p.s * 1.15 + p.x * 0.4) + 0.14 * Math.cos(p.s * 2.6 - p.y * 0.5);

  ctx.save();
  if (opts.closed) {
    // Keep wet sand cleanly inside the island polygon.
    const poly = new Path2D();
    const firstPt = pts[0];
    if (firstPt) {
      poly.moveTo(firstPt.x, firstPt.y);
      for (const pt of pts.slice(1)) poly.lineTo(pt.x, pt.y);
      poly.closePath();
      ctx.clip(poly);
    }
  }
  // Many faint, ever-narrower layers add up to a smooth gradient: damp sand darkens towards the water without any hard band.
  const fill = opts.closed ? 'evenodd' : 'nonzero';
  const WET_LAYERS = 12;
  for (let k = 0; k < WET_LAYERS; k++) {
    const reach = 1 - k / WET_LAYERS;
    const ribbon = buildSwashRibbon((p) => (p.skip ? 0.04 * reach : (0.62 + 0.36 * p.exp) * swashWobble(p) * reach), 0.05);
    ctx.fillStyle = hex(k < WET_LAYERS - 4 ? BEACH_WET_SAND : BEACH_SWASH_SAND, k < WET_LAYERS - 4 ? 0.075 : 0.1);
    ctx.fill(ribbon, fill);
  }
  // A glassy film of water on the lowest sand catches the sky.
  const sheen = buildSwashRibbon((p) => (p.skip ? 0 : (0.07 + 0.05 * p.exp) * swashWobble(p)), 0.03);
  ctx.fillStyle = hex(0xd9eef0, 0.16);
  ctx.fill(sheen, fill);
  ctx.restore();

  // 2. Subtle tide-line wrack & shell grit flecks along the upper swash curve.
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i];
    if (!p || p.skip) continue;
    const h = Math.abs(Math.sin(p.s * 19.3 + p.x * 7.1));
    if (h < 0.48) continue;
    const d = (0.28 + 0.22 * p.exp) * swashWobble(p) * (0.7 + 0.3 * h);
    ctx.fillStyle = h > 0.82 ? 'rgba(255,244,224,0.34)' : 'rgba(116,88,58,0.22)';
    ctx.beginPath();
    ctx.ellipse(p.x - p.nx * d, p.y - p.ny * d, 0.022 + h * 0.014, 0.012, Math.atan2(p.nx, -p.ny), 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Multi-layered broken scalloped surf foam — never a solid uniform outline.
  if (opts.staticFoam === false) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strokeRibbon = (
    offsetFn: (p: (typeof samples)[number]) => number,
    activeFn: (p: (typeof samples)[number]) => number,
    baseWidth: number,
    color: number,
    baseAlpha: number,
  ): void => {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (!a || !b || a.skip || b.skip) continue;
      const strength = Math.min(activeFn(a), activeFn(b));
      if (strength <= 0.08) continue;
      const oa = offsetFn(a);
      const ob = offsetFn(b);
      ctx.strokeStyle = hex(color, baseAlpha * strength);
      ctx.lineWidth = baseWidth * (0.45 + 0.75 * strength);
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * oa, a.y + a.ny * oa);
      ctx.lineTo(b.x + b.nx * ob, b.y + b.ny * ob);
      ctx.stroke();
    }
  };

  // Primary breaking swash edge: scalloped outward/inward wave lobes with gentle organic gaps.
  strokeRibbon(
    (p) => 0.03 + 0.04 * Math.sin(p.s * 2.1 + 0.7) + 0.02 * Math.cos(p.s * 4.9),
    (p) => clamp01((Math.sin(p.s * 0.95 + 0.4) + 0.55 * Math.cos(p.s * 2.35) + 0.85) * 0.55) * p.exp,
    0.056,
    0xfafefe,
    0.72,
  );
  // Crisp inner foam crest highlights on exposed beaches.
  strokeRibbon(
    (p) => -0.02 + 0.03 * Math.sin(p.s * 2.1 + 0.7),
    (p) => clamp01((Math.sin(p.s * 1.15 - 0.8) + 0.25) * 0.7) * p.exp,
    0.026,
    0xffffff,
    0.84,
  );
  // Receding thin foam watermark higher up the wet sand.
  strokeRibbon(
    (p) => -((0.18 + 0.14 * p.exp) * swashWobble(p)),
    (p) => clamp01((Math.cos(p.s * 1.35 + 1.1) + 0.35) * 0.6) * p.exp,
    0.022,
    0xf2fbfc,
    0.34,
  );
  // Subtle offshore breaker line over the shallow sandbar.
  strokeRibbon(
    (p) => 0.26 + 0.08 * Math.sin(p.s * 1.4 - 0.5),
    (p) => clamp01((Math.sin(p.s * 0.72 + 2.1) - 0.05) * 0.8) * p.exp,
    0.028,
    0xe2f7f7,
    0.26,
  );

  // Frothy seafoam bubbles clustered around breaking crests.
  for (const p of samples) {
    if (p.skip) continue;
    const crest = Math.sin(p.s * 0.95 + 0.4) + 0.55 * Math.cos(p.s * 2.35);
    if (crest < 0.15) continue;
    const jit = Math.sin(p.s * 31.7 + p.x * 13.3);
    if (Math.abs(jit) < 0.45) continue;
    const off = 0.02 + jit * 0.09;
    ctx.fillStyle = `rgba(255,255,255,${String(0.28 + 0.24 * p.exp)})`;
    ctx.beginPath();
    ctx.arc(p.x + p.nx * off, p.y + p.ny * off, 0.015 + Math.abs(jit) * 0.022, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
