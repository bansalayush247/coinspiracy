// Gullmoor's own layout on top of the city grid: what each of its blocks is, the big scrap that stands on them, and the
// salvage shop. The map is built from it and every client draws from it, so what looks solid is solid.
import type { Box } from '../isletMap.js';

/** Gullmoor's four blocks: the working tip, the old north tip gone back to moor, the breaker's yard and the gatehouse lot. */
export const TIP_PARTS = ['tip', 'moor', 'yard', 'gate'] as const;
/** One of Gullmoor's four blocks. */
export type TipPart = (typeof TIP_PARTS)[number];

/** The ground of each block inside its pavement, as inclusive tile bounds. */
export const TIP_GROUND: Readonly<Record<TipPart, Box>> = Object.freeze({
  tip: { c0: 9, r0: 17, c1: 28, r1: 28 },
  moor: { c0: 11, r0: 3, c1: 28, r1: 12 },
  yard: { c0: 33, r0: 3, c1: 44, r1: 12 },
  gate: { c0: 34, r0: 18, c1: 42, r1: 26 },
});

/** Which of Gullmoor's blocks a tile lies in; null on its streets and pavements. */
export function tipPartAt(c: number, r: number): TipPart | null {
  return TIP_PARTS.find((part) => c >= TIP_GROUND[part].c0 && c <= TIP_GROUND[part].c1 && r >= TIP_GROUND[part].r0 && r <= TIP_GROUND[part].r1) ?? null;
}

/** The big things standing on Gullmoor's ground, each filling its own tiles. */
export const SCRAP_KINDS = ['aerial', 'turbine', 'crane', 'baler', 'bus', 'boat', 'wrecks', 'tyres', 'bales', 'brazier'] as const;
/** A kind of big scrap. */
export type ScrapKind = (typeof SCRAP_KINDS)[number];

/** One piece of big scrap and the tiles it fills; nobody walks through it. */
export interface Scrap {
  readonly kind: ScrapKind;
  readonly box: Box;
}

const scrap = (kind: ScrapKind, c0: number, r0: number, cols = 1, rows = 1): Scrap => Object.freeze({ kind, box: Object.freeze({ c0, r0, c1: c0 + cols - 1, r1: r0 + rows - 1 }) });

/** Everything big on Gullmoor's ground: the aerial and a turbine on the north tip, the rest in the breaker's yard. */
export const SCRAP: readonly Scrap[] = Object.freeze([
  scrap('aerial', 12, 3),
  scrap('turbine', 28, 3),
  scrap('boat', 36, 3, 4, 2),
  scrap('turbine', 42, 3),
  scrap('crane', 37, 6, 2, 2),
  scrap('wrecks', 35, 8, 2, 1),
  scrap('baler', 39, 8, 2, 2),
  scrap('bus', 35, 10, 4, 1),
  scrap('brazier', 40, 11),
  scrap('tyres', 35, 12),
  scrap('bales', 36, 12),
  scrap('wrecks', 37, 12, 2, 1),
  scrap('bales', 39, 12),
  scrap('wrecks', 43, 12, 2, 1),
]);

/** The breaker's yard shop. Its number picks its trade, second-hand robes, and follows every other building's. */
export const SALVAGE_SHOP = Object.freeze({ box: Object.freeze({ c0: 41, r0: 5, c1: 44, r1: 7 }), height: 78, seed: 100 });
