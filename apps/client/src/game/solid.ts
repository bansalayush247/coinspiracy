// Lets the city's drawings be kept in 3D. The art helpers project every point onto the screen; a solid pen is also told
// where each point stands in the world, so the car view replays the same buildings, cars and props in perspective.

/** A projected point: world pixels on the screen. */
export interface ScreenPt {
  readonly x: number;
  readonly y: number;
}

/** The shapes the art helpers hand to a solid pen whole. Ground distances are in tiles, heights in art pixels. */
export interface SolidShapes {
  /** An upright box from height `z0`, every side of it painted from `color`, with a lid in `top`. */
  box(x0: number, y0: number, x1: number, y1: number, z0: number, height: number, color: number, top: number): void;
  /** A filled outline whose points were projected by the art helpers. */
  face(color: number, pts: readonly ScreenPt[], alpha: number): void;
  /** An upright drum or cone, `foot` and `head` its radius at the bottom and top, closed by a lid unless `top` is null. */
  drum(x: number, y: number, z0: number, height: number, foot: number, head: number, color: number, top: number | null): void;
}

/** The 3D side of a drawing target, or null for one that only knows the screen, such as a Phaser graphics object. */
export function solidOf(g: object): SolidShapes | null {
  return (g as { readonly solid?: SolidShapes }).solid ?? null;
}

type Witness = (p: ScreenPt, x: number, y: number, z: number) => void;
let witness: Witness | null = null;

/** Runs `draw` with `seen` told the world position behind every point projected meanwhile. */
export function withWorldPoints(seen: Witness, draw: () => void): void {
  const before = witness;
  witness = seen;
  try {
    draw();
  } finally {
    witness = before;
  }
}

/** Called by the projection for each point, with where it stands: tiles east and south, art pixels up. */
export function tellWorldPoint(p: ScreenPt, x: number, y: number, z: number): void {
  if (witness !== null) witness(p, x, y, z);
}
