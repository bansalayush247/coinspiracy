// What the parts of the car view hand each other: shapes ready for the graphics card, the eye they are seen from, the
// things in view, and what the cockpit shows around them. World positions are in tiles: east, south and up.

import type { Corners } from './look.js';
import type { Sculpted } from './sculptPass.js';

/** A point in tiles: east, south and up. */
export type V3 = readonly [number, number, number];

/** A rectangle on the page in CSS pixels, from its top left corner. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Bytes one vertex takes: position (3 floats, tiles), offset (3 floats), colour (4 bytes, red green blue alpha) and
 * traits (4 bytes). The offset is a sticker's corner, in tiles to the viewer's right and up from its position, then how
 * far the vertex is drawn toward the eye so that it wins over what it lies on. The traits are glow (stays lit after
 * dark), halo (only seen after dark), sway (moves in the wind) and shine (mirrors the sky, like glass or car paint).
 */
export const VERTEX_BYTES = 32;

/** A shape ready for the graphics card: its triangles run solid first, then fine details, then see-through ones, then greenery. */
export interface MeshData {
  readonly vertices: Uint8Array;
  readonly indices: Uint32Array;
  /** How many indices are solid shapes, always drawn. */
  readonly solid: number;
  /** How many more are solid details too small to see from far off. */
  readonly fine: number;
  /** How many more are see-through, drawn last and in order, without hiding what comes after. */
  readonly clear: number;
  /** How many more are greenery, cut out of the foliage sheet; their vertices are laid out by `MeshWriter.leaf`. */
  readonly leaf: number;
  /** The ground it covers and how high it reaches, for leaving it out when it is out of view. */
  readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly top: number };
}

/** A mesh held by the graphics card. */
export interface GpuMesh {
  readonly box: MeshData['box'];
}

/** A picture held by the graphics card, with smaller copies of it for the distance. */
export interface GpuPicture {
  readonly width: number;
  readonly height: number;
}

/** What lies on a tile, for the real slabs, asphalt or turf the ground is given up close; the boards of planks run east, those of cross planks south. */
export const GROUND_KINDS = { none: 0, paving: 1, asphalt: 2, planks: 3, grass: 4, sand: 5, dirt: 6, water: 7, concrete: 8, crossPlanks: 9 } as const;

/** How far below the pavement's foot the sea lies, in tiles. */
export const SEA_LEVEL = -0.29;
/** How far the pavement stands over the road, in tiles. */
export const KERB_RISE = 0.077;

/** What never changes while driving: the size of the map, what lies on each tile, and the sea's colour over it. */
export interface DriveWorld {
  readonly width: number;
  readonly height: number;
  /** One of `GROUND_KINDS` per tile, row by row. */
  readonly kinds: Uint8Array;
  /** Where the coast curves through a tile: 16 bits for each, set where a quarter tile is dry, row by row. Left out, a tile is all land or all water. */
  readonly coast?: Uint16Array;
  /** The sea's colour, one pixel per tile with a one-tile border, to be smoothed between. */
  readonly sea: HTMLCanvasElement;
}

/** A piece of ground: its shape, and the picture laid over it, which covers `size` tiles from `x0`, `y0`. */
export interface GroundPatch {
  readonly mesh: GpuMesh;
  readonly picture: GpuPicture;
  readonly x0: number;
  readonly y0: number;
  readonly size: number;
}

/** How the flat figure of a person is held: leaning over by so many radians, to the viewer's right above nought, stretched, and moved in tiles of its own. */
export interface FigurePose {
  readonly lean: number;
  readonly wide: number;
  readonly tall: number;
  readonly across: number;
  readonly up: number;
}

/** A mesh standing somewhere of its own: a car, someone on foot, a ship. */
export interface Placed {
  readonly mesh: GpuMesh;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians, 0 facing east and turning south. */
  readonly heading: number;
  readonly scale: number;
  readonly alpha: number;
  /** Left out, figures in it stand as they were made. */
  readonly pose?: FigurePose;
}

/** A painted board on a wall: its corners clockwise from the top left as you read it. */
export interface Board {
  readonly picture: GpuPicture;
  readonly corners: readonly [V3, V3, V3, V3];
}

/** The light over the city. */
export type Daylight = 'day' | 'sunset' | 'dusk';

/** Where the driver looks from. */
export interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians, 0 facing east and turning south. */
  readonly heading: number;
  /** Radians the car leans: positive tips the horizon's right end down. */
  readonly roll: number;
}

/** One frame of the world through the windscreen. */
export interface DriveFrame {
  readonly eye: Eye;
  /** The width of the view in radians. */
  readonly fov: number;
  /** How far down the screen the horizon lies, 0 to 1. */
  readonly horizon: number;
  /** How near the eye things are still drawn, in tiles; as near as in a car if left out. */
  readonly near?: number;
  readonly seconds: number;
  readonly daylight: Daylight;
  readonly raining: boolean;
  readonly headlights: boolean;
  readonly ground: readonly GroundPatch[];
  readonly city: readonly GpuMesh[];
  readonly things: readonly Placed[];
  /** Models from Blender: people, what they wear, and cars. */
  readonly sculpts: readonly Sculpted[];
  readonly boards: readonly Board[];
  /** The way the car points, which its headlamps follow wherever the driver looks. */
  readonly heading: number;
  readonly mirrors: readonly Mirror[];
}

/** A mirror, with the eye and the width of view it shows the street behind with. */
export interface Mirror {
  /** The upright box round its glass on the page. */
  readonly glass: Rect;
  /** Where the glass itself has its corners when it hangs aslant in that box; null while it fills it. */
  readonly corners: Corners | null;
  readonly eye: Eye;
  readonly fov: number;
}

/** A name floating over a landmark or a player, already placed on the page. */
export interface Tag {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly accent: string;
  readonly alpha: number;
}

/** What the cockpit shows this frame. */
export interface CockpitState {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  /** Tiles a second; negative in reverse. */
  readonly speed: number;
  /** -1 hard left to 1 hard right. */
  readonly steer: number;
  readonly throttle: number;
  readonly carColor: number;
  /** The driver's robe, for the sleeves on the wheel. */
  readonly robe: { readonly lit: number; readonly shadow: number; readonly highlight: number };
  /** The colour of the driver's hands. */
  readonly skin: number;
  readonly headlights: boolean;
  readonly radio: boolean;
  readonly daylight: Daylight;
  readonly raining: boolean;
  readonly seconds: number;
  /** How far the driver's head is turned, in radians: left below nought, right above. */
  readonly turn: number;
  /** Other cars nearby, for the GPS. */
  readonly cars: readonly { readonly x: number; readonly y: number }[];
  readonly tags: readonly Tag[];
}
