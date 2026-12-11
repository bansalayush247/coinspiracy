// Where a ship's wake lies: the path it sailed, sampled from the stern back to where the wake has faded.
import type { Vec2 } from '@byzantine-council/shared';

/** Wake geometry, in tiles: sample spacing, how long a wake is per tile of hull, and how fast the V opens. */
export const WAKE = {
  step: 0.1,
  perHull: 0.9,
  minLength: 1.4,
  spread: 0.354,
  frameMs: 33,
} as const;

/** One point of a wake: where it lies, the direction back along the path, and its distance behind the stern. */
export interface WakePoint {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly behind: number;
}

/** How long the wake behind a hull of `length` tiles is. */
export function wakeLength(length: number): number {
  return Math.max(WAKE.minLength, length * WAKE.perHull);
}

/**
 * Points every WAKE.step tiles along the path from the stern back to the end of the wake. `path` starts at the
 * ship's centre and runs back through where it has been, newest first.
 */
export function wakePoints(path: readonly Vec2[], length: number): WakePoint[] {
  const stern = length / 2;
  const end = stern + wakeLength(length);
  const out: WakePoint[] = [];
  let arc = 0;
  let next = stern;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (a === undefined || b === undefined) continue;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg < 1e-6) continue;
    const dx = (b.x - a.x) / seg;
    const dy = (b.y - a.y) / seg;
    while (next <= arc + seg && next <= end) {
      const t = (next - arc) / seg;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx, dy, behind: next - stern });
      next += WAKE.step;
    }
    arc += seg;
    if (next > end) break;
  }
  return out;
}

/** Keeps a ship's path: adds its new position once it has moved a step, and drops what lies past the wake's end. */
export function extendPath(path: Vec2[], pos: Vec2, length: number): void {
  const head = path[0];
  if (head !== undefined && Math.hypot(pos.x - head.x, pos.y - head.y) < WAKE.step) return;
  path.unshift({ x: pos.x, y: pos.y });
  const keep = Math.ceil((length / 2 + wakeLength(length)) / WAKE.step) + 3;
  if (path.length > keep) path.length = keep;
}
