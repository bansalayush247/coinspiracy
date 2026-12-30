// The timing of one wave on the beach: a quick run up the sand, then a slower slide back.

/** Wave timing and reach, in seconds and tiles, and the flecks of foam to each step along the shore. */
export const SURF = {
  period: 6.4,
  uprush: 0.3,
  reach: 0.24,
  reachSwing: 0.2,
  sweep: 0.05,
  breakerFrom: 1.25,
  flecks: 7,
  frameMs: 33,
} as const;

/** How far up the sand the water is, 0 (back at the shoreline) to 1 (furthest run-up), at a point in the wave cycle. */
export function runUp(u: number): number {
  const k = u - Math.floor(u);
  if (k < SURF.uprush) {
    const t = k / SURF.uprush;
    return 1 - (1 - t) * (1 - t);
  }
  const t = (k - SURF.uprush) / (1 - SURF.uprush);
  return 1 - t * t * (3 - 2 * t);
}

/** True while the wave is still climbing the beach at this point in its cycle. */
export function rising(u: number): boolean {
  return u - Math.floor(u) < SURF.uprush;
}
