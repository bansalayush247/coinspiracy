// How tall what stands in the city is, tile by tile, so that the eye behind someone on foot keeps out of it.
import { tileAt } from '@byzantine-council/shared';
import { CITY_BUILDINGS, CITY_HEIGHT, CITY_MAP, CITY_WIDTH, CONTAINER_STACKS } from '@byzantine-council/shared/city';
import { TALL } from '../game/iso.js';
import type { TopAt } from './walkCamera.js';

// Kinds nobody loses sight of anyone behind: open stalls and bare masts.
const SEEN_THROUGH = new Set<string>(['stall', 'radioMast', 'gatehouse']);
// One shipping container, in tiles.
const CONTAINER = 0.8;
// Roofs rise this much over the walls they stand on.
const ROOF = 0.4;

let tops: Float32Array | null = null;

function measure(): Float32Array {
  const high = new Float32Array(CITY_WIDTH * CITY_HEIGHT);
  const raise = ({ c0, r0, c1, r1 }: { readonly c0: number; readonly r0: number; readonly c1: number; readonly r1: number }, top: number): void => {
    for (let r = Math.max(0, r0); r <= Math.min(CITY_HEIGHT - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(CITY_WIDTH - 1, c1); c++) high[r * CITY_WIDTH + c] = Math.max(high[r * CITY_WIDTH + c] ?? 0, top);
    }
  };
  for (const b of CITY_BUILDINGS) if (!SEEN_THROUGH.has(b.kind)) raise(b.box, b.height / TALL + ROOF);
  for (const { box, tiers } of CONTAINER_STACKS) raise(box, tiers * CONTAINER);
  for (let r = 0; r < CITY_HEIGHT; r++) for (let c = 0; c < CITY_WIDTH; c++) if (tileAt(CITY_MAP, c, r) === 'C') raise({ c0: c, r0: r, c1: c, r1: r }, CONTAINER);
  return high;
}

/** How tall the city stands at a place, in tiles over the ground; 0 on the street. */
export const cityTop: TopAt = (x, y) => {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  if (c < 0 || r < 0 || c >= CITY_WIDTH || r >= CITY_HEIGHT) return 0;
  tops ??= measure();
  return tops[r * CITY_WIDTH + c] ?? 0;
};
