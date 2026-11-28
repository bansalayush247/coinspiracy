import { tileAt, type Box, type Vec2 } from '@byzantine-council/shared';
import { CITY_MAP, CITY_SHALLOWS_ISLETS } from '@byzantine-council/shared/city';

export { BEACH_SAND as CITY_SAND, BEACH_WET_SAND as CITY_WET_SAND } from '../game/shorePaint.js';

const at = (c: number, r: number): string => tileAt(CITY_MAP, c, r);

/** The dry beaches on the Shallows islets. The Saltmarket promenade blends sand into its surrounding ground. */
export function citySandAt(c: number, r: number, tile = at(c, r)): boolean {
  return (tile === '.' || tile === ',' || tile === 'T') && isShallowsBeach(c, r);
}

export function isShallowsBeach(c: number, r: number): boolean {
  return c < 40 && r >= 90 && CITY_SHALLOWS_ISLETS.some((b) => c >= b.c0 && c <= b.c1 && r >= b.r0 && r <= b.r1);
}

export interface ShallowsBeach {
  readonly box: Box;
  readonly shore: readonly Vec2[];
}

// Organic curved outlines for each Shallows islet: keeps all standable points dry while swelling
// asymmetrically into natural sandy bays, spits, and smooth coves, meeting bridges squarely.
export const SHALLOWS_BEACHES: readonly ShallowsBeach[] = CITY_SHALLOWS_ISLETS.map((box, index) => ({
  box,
  shore: shorePoints(box, index),
}));

function nearPlanks(x: number, y: number): boolean {
  for (const dy of [-0.6, 0.6]) {
    for (const dx of [-0.6, 0.6]) {
      if (at(Math.floor(x + dx), Math.floor(y + dy)) === '=') return true;
    }
  }
  return false;
}

// Closed Catmull-Rom spline smoothing so corners flow organically without boxy facets.
function catmullClosed(pts: readonly Vec2[], subdivisions = 4): Vec2[] {
  const n = pts.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    if (!p0 || !p1 || !p2 || !p3) continue;
    for (let k = 0; k < subdivisions; k++) {
      const t = k / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

function shorePoints({ c0, r0, c1, r1 }: Box, index: number): readonly Vec2[] {
  const x0 = c0;
  const y0 = r0;
  const x1 = c1 + 1;
  const y1 = r1 + 1;
  const corners: readonly Vec2[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  // Compact corner rounding keeps all legal walkable tiles dry while flowing smoothly into lobes.
  const cornerPull = [0.34, 0.28, 0.36, 0.3];
  const control: Vec2[] = [];

  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    if (!a || !b) continue;
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    // Outward normal into the water (clockwise winding in screen/tile coords: (dy, -dx)).
    const nx = dy;
    const ny = -dx;
    const total = Math.hypot(b.x - a.x, b.y - a.y);
    const pA = nearPlanks(a.x, a.y) ? 0.24 : (cornerPull[(i + index) % 4] ?? 0.32);
    const pB = nearPlanks(b.x, b.y) ? 0.24 : (cornerPull[(i + 1 + index) % 4] ?? 0.32);
    const span = Math.max(1, total - pA - pB);
    const steps = Math.max(4, Math.ceil(span * 1.6));

    // Asymmetric outward sandy lobes along each exposed edge; flattens smoothly at bridge landings.
    const belly = [0.54, 0.42, 0.64, 0.48][(i + index) % 4] ?? 0.48;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = a.x + dx * (pA + span * t);
      const y = a.y + dy * (pA + span * t);
      const bridgeMask = nearPlanks(x, y) ? 0 : 1;
      const arch = Math.sin(t * Math.PI);
      const wave =
        belly * arch +
        0.16 * Math.sin(t * 2.4 * Math.PI + index * 1.9 + i * 1.1) * arch +
        0.08 * Math.cos(t * 4.2 * Math.PI + i * 2.3) * arch * arch;
      const push = bridgeMask * Math.max(0.02, wave);
      control.push({ x: x + nx * push, y: y + ny * push });
    }
  }
  return catmullClosed(control, 3);
}

/** Minimum signed-ish distance from `(x, y)` to any Shallows beach outline (0 when inside). */
export function shallowsShoreDistance(x: number, y: number): number {
  let best = 99;
  for (const { box, shore } of SHALLOWS_BEACHES) {
    if (x < box.c0 - 5 || x > box.c1 + 6 || y < box.r0 - 5 || y > box.r1 + 6) continue;
    // Quick inside test via ray cast.
    let inside = false;
    for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
      const pi = shore[i];
      const pj = shore[j];
      if (!pi || !pj) continue;
      if ((pi.y > y) !== (pj.y > y) && x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y || 1e-9) + pi.x) {
        inside = !inside;
      }
      // Segment distance.
      const sx = pj.x - pi.x;
      const sy = pj.y - pi.y;
      const l2 = sx * sx + sy * sy || 1;
      const u = Math.max(0, Math.min(1, ((x - pi.x) * sx + (y - pi.y) * sy) / l2));
      const d = Math.hypot(x - (pi.x + u * sx), y - (pi.y + u * sy));
      if (d < best) best = d;
    }
    if (inside) return 0;
  }
  return best;
}
