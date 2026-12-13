// Which close-up pictures of the ground a car wants around it, and how many of them are worth keeping.

/** A square of tiles, from its north-west corner. */
export interface Square {
  readonly c0: number;
  readonly r0: number;
  readonly size: number;
}

/** A kind of close-up picture: the tiles it covers a side, its sharpness, how far ahead and behind it is wanted, and how many are kept. */
export interface Grade {
  readonly size: number;
  /** Pixels to a tile. */
  readonly px: number;
  readonly ahead: number;
  readonly behind: number;
  readonly keep: number;
}

/**
 * How the ground is painted on a strong and on a small device: pixels to a tile of the plain picture of the whole city,
 * then the two close-up grades. The road's paint is laid out in hundredths of a tile, so the sharp ones put its edges
 * right between two pixels. More are kept than a car can want at once, so there is always one to spare.
 */
export const GROUND_GRADES: Readonly<Record<'high' | 'low', { readonly whole: number; readonly wide: Grade; readonly sharp: Grade }>> = {
  high: { whole: 16, wide: { size: 8, px: 64, ahead: 26, behind: 7, keep: 30 }, sharp: { size: 4, px: 200, ahead: 8.5, behind: 1.5, keep: 20 } },
  low: { whole: 8, wide: { size: 8, px: 32, ahead: 20, behind: 5, keep: 22 }, sharp: { size: 4, px: 100, ahead: 6.5, behind: 1.5, keep: 15 } },
};

/** How many tiles a square is from a point; nought inside it. */
export const distance = ({ c0, r0, size }: Square, x: number, y: number): number => Math.hypot(Math.max(c0 - x, 0, x - c0 - size), Math.max(r0 - y, 0, y - r0 - size));

/** Whether a square of ground lies close enough to a car at `x`, `y` to want this grade of picture. */
export function wanted(square: Square, { ahead, behind }: Grade, x: number, y: number, heading: number): boolean {
  const away = distance(square, x, y);
  if (away <= behind) return true;
  if (away > ahead) return false;
  const { c0, r0, size } = square;
  // The wedge ahead takes in what the windscreen shows and what a turn of the wheel soon brings into it.
  const [ax, ay] = [Math.cos(heading), Math.sin(heading)];
  return [[c0, r0], [c0 + size, r0], [c0 + size, r0 + size], [c0, r0 + size]].some(([cx = 0, cy = 0]) => (cx - x) * ax + (cy - y) * ay > 0.75 * Math.abs((cy - y) * ax - (cx - x) * ay));
}
