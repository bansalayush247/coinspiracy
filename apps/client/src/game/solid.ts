// Lets the city's drawings be kept in 3D. The art helpers project every point onto the screen; a solid pen is also told
// where each point stands in the world, so the car view replays the same buildings, cars and props in perspective.

/** A projected point: world pixels on the screen. */
export interface ScreenPt {
  readonly x: number;
  readonly y: number;
}

/** What a surface is made of, which the car view shows up close: plain paint unless said otherwise. */
export type Material =
  | 'paint' | 'glow' | 'glass' | 'metal'
  | 'brick' | 'boards' | 'ashlar' | 'concrete' | 'stucco' | 'planks' | 'tiles' | 'slates' | 'seams' | 'curtain'
  | 'ribbed' | 'steel' | 'rust' | 'stone' | 'wood' | 'earth'
  | 'room' | 'shop';

/**
 * What is seen through glass with a room behind it: somebody's home, a shop's plain shelves of goods, or a room of its
 * own for each trade and landmark that has one.
 */
export const GLIMPSES = ['home', 'goods', 'arcade', 'fishStalls', 'tailor', 'barber', 'hats', 'surf', 'cafe', 'electronics', 'ward', 'council'] as const;
/** One kind of room seen through a window. */
export type Glimpse = (typeof GLIMPSES)[number];

/** A surface's material, and for glass with a room behind it where that room starts and whether its light is on. */
export interface Finish {
  readonly made: Material;
  /** The room's left end along the wall and its floor, in tiles; whole tiles added to `cell` only make it another room. */
  readonly left?: number;
  readonly floor?: number;
  readonly cell?: number;
  /** Whether its light is on; with 'some', a run of rooms each makes up its own mind. */
  readonly lit?: boolean | 'some';
  /** What kind of room it is: a home behind 'room' glass and goods behind 'shop' glass unless said otherwise. */
  readonly glimpse?: Glimpse;
}

/** A side of an upright box. */
export type BoxSide = 'south' | 'east' | 'north' | 'west' | 'top' | 'under';

/** A place in the world: tiles east and south, art pixels up. */
export type Spot = readonly [x: number, y: number, z: number];

/** The shapes the art helpers hand to a solid pen whole. Ground distances are in tiles, heights in art pixels. */
export interface SolidShapes {
  /** An upright box from height `z0`, every side of it painted from `color`, with a lid in `top`. */
  box(x0: number, y0: number, x1: number, y1: number, z0: number, height: number, color: number, top: number): void;
  /** A filled outline whose points were projected by the art helpers. */
  face(color: number, pts: readonly ScreenPt[], alpha: number): void;
  /** An upright drum or cone, `foot` and `head` its radius at the bottom and top, closed by a lid unless `top` is null. */
  drum(x: number, y: number, z0: number, height: number, foot: number, head: number, color: number, top: number | null): void;
  /** A filled outline given by where it stands, kept exactly there. */
  sheet(color: number, pts: readonly Spot[], alpha: number, finish: Finish): void;
  /** A box like `box`, without the sides named in `hidden`, which nobody can see. */
  slab(from: Spot, to: Spot, color: number, top: number, finish: Finish, hidden: readonly BoxSide[]): void;
  /** A round tuft that faces the viewer: a flower, a bush, a bulb. */
  tuft(at: Spot, radius: number, color: number, finish: Finish): void;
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

let atHand: Material | null = null;

/** Runs `draw` with whatever solid things it draws made of `made`, unless they say otherwise; the city view looks the same. */
export function outOf<T>(made: Material, draw: () => T): T {
  const before = atHand;
  atHand = made;
  try {
    return draw();
  } finally {
    atHand = before;
  }
}

/** What solid things are being made of at the moment, or null if nobody said. */
export const madeNow = (): Material | null => atHand;

/** Called by the projection for each point, with where it stands: tiles east and south, art pixels up. */
export function tellWorldPoint(p: ScreenPt, x: number, y: number, z: number): void {
  if (witness !== null) witness(p, x, y, z);
}
