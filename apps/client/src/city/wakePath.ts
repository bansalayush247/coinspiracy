// Where a ship's wake lies: the path it sailed, marked from the stern back to where the wake has faded.
import type { Vec2 } from '@byzantine-council/shared';

/** Wake geometry, in tiles: how closely the path is kept, how long a wake is per tile of hull, and how fast the V opens. */
export const WAKE = {
  step: 0.1,
  perHull: 0.9,
  minLength: 1.4,
  spread: 0.354,
  frameMs: 33,
} as const;

/** A spot on the sea that a wake passes over: it stays put, with the same `id`, while the ship sails on. */
export interface WakeMark {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** The direction back along the path. */
  readonly dx: number;
  readonly dy: number;
  /** How far behind the stern it lies by now; a little below 0 while still under the hull. */
  readonly behind: number;
}

/** How long the wake behind a hull of `length` tiles is. */
export function wakeLength(length: number): number {
  return Math.max(WAKE.minLength, length * WAKE.perHull);
}

/**
 * The marks about `gap` tiles apart along the path, from `under` tiles ahead of the stern back to the end of the wake.
 * `path` starts at the ship's centre and runs back through where it has been, newest first.
 */
export function wakeMarks(path: readonly Vec2[], length: number, gap: number, under = 0): WakeMark[] {
  const stern = length / 2;
  const end = wakeLength(length);
  const out: WakeMark[] = [];
  let arc = 0;
  for (let i = 0; i < path.length - 1 && arc - stern <= end; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (a === undefined || b === undefined) continue;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg < 1e-6) continue;
    const dx = (b.x - a.x) / seg;
    const dy = (b.y - a.y) / seg;
    // Marks lie where x + y passes a whole number of gaps, so they never depend on where the ship is by now.
    const from = (a.x + a.y) / gap;
    const to = (b.x + b.y) / gap;
    const ids: number[] = [];
    for (let id = Math.floor(Math.min(from, to)) + 1; id <= Math.max(from, to); id++) ids.push(id);
    if (to < from) ids.reverse();
    for (const id of ids) {
      const t = (id - from) / (to - from);
      const behind = arc + seg * t - stern;
      if (behind >= -under && behind <= end) out.push({ id, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx, dy, behind });
    }
    arc += seg;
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
