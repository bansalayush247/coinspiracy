// Gathers vertices and triangles into one block of memory the graphics card can take as it is.
import { GLIMPSES, type Glimpse } from '../game/solid.js';
import { VERTEX_BYTES, type MeshData } from './types.js';

/** Which of a mesh's lists a triangle belongs to: solid, a small solid detail, see-through, or cut out of the foliage sheet. */
export type Layer = 'solid' | 'fine' | 'clear' | 'leaf';

const WORDS = VERTEX_BYTES / 4;

/** A colour as the vertex stores it: 0xRRGGBB and an opacity from 0 to 1. */
export function packColor(color: number, alpha = 1): number {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  return (((color >> 16) & 255) | (color & 0xff00) | ((color & 255) << 16) | (a << 24)) >>> 0;
}

/** A vertex's traits, each from 0 to 1: stays lit after dark, only shows after dark, moves in the wind, mirrors the sky. */
export function packTraits(glow: number, halo = 0, sway = 0, shine = 0): number {
  const byte = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return (byte(glow) | (byte(halo) << 8) | (byte(sway) << 16) | (byte(shine) << 24)) >>> 0;
}

/**
 * What walls and roofs are made of, by the number the shader knows each as. Drips are the runs of dirt under a window, and
 * room and shop are glass with a room behind it.
 */
export const MATERIALS = { brick: 1, boards: 2, ashlar: 3, concrete: 4, stucco: 5, planks: 6, tiles: 7, slates: 8, seams: 9, curtain: 10, ribbed: 11, steel: 12, rust: 13, stone: 14, wood: 15, earth: 16, drips: 17, room: 18, shop: 19 } as const;

/** A material is kept in the byte that otherwise says a vertex only shows after dark, this many steps apart. */
export const MATERIAL_STEP = 10;

/** The steps in a full turn a wall's direction is kept in, in the byte that says how other things sway. */
export const WALL_TURNS = 240;
/** Every sheet of a material repeats a whole number of times in this many tiles, so that walls may be moved along by them. */
export const LAP_TILES = 30;
/** A building's number is kept this many tiles apart in the number that also says how far its courses are moved along. */
export const HOUSE_STEP = 32;

/**
 * Traits for a surface of some material. These vertices have no offset: glass keeps its place in the room behind it there,
 * drips their place across and down, and the rest `packHouse` and the height of the top of their wall. In place of sway,
 * glass with a room behind it says which kind of room, and the rest which way they face (see `packWay`).
 */
export function packMaterial(material: keyof typeof MATERIALS, glow = 0, shine = 0, extra: Glimpse | number = 0): number {
  const byte = typeof extra === 'number' ? extra : GLIMPSES.indexOf(extra);
  return (packTraits(glow, 0, 0, shine) | ((MATERIALS[material] * MATERIAL_STEP) << 8) | (byte << 16)) >>> 0;
}

/** Which way a wall faces, as a byte: nought would be one that does not say. */
export const packWay = (x: number, y: number): number => 1 + ((Math.round((Math.atan2(y, x) / (Math.PI * 2)) * WALL_TURNS) + WALL_TURNS) % WALL_TURNS);

/** The same for a flat wall: of the two ways it may be said to face always the same one, so that its courses never turn round. */
export const packWall = (x: number, y: number): number => (Math.hypot(x, y) < 1e-6 ? 0 : y > 1e-3 || (y > -1e-3 && x > 0) ? packWay(x, y) : packWay(-x, -y));

/** The way along a wall `packWay` tells of, as a unit vector: the way its courses are laid. */
export function alongWay(way: number): readonly [number, number] {
  const a = ((way - 1) / WALL_TURNS) * Math.PI * 2;
  return [-Math.sin(a), Math.cos(a)];
}

/** A building's number together with how many tiles the courses of one of its walls are moved along. */
export const packHouse = (house: number, along = 0): number => house * HOUSE_STEP + 1 + (((along % LAP_TILES) + LAP_TILES) % LAP_TILES);

// How far the wind may carry a leaf out of its mesh's box.
const LEAF_STRAY = 0.06;

const isMade = (traits: number): boolean => ((traits >>> 8) & 255) > 0 && ((traits >>> 8) & 255) < 255;

class IndexList {
  #at = new Uint32Array(1024);
  count = 0;

  push(a: number, b: number, c: number): void {
    if (this.count + 3 > this.#at.length) {
      const next = new Uint32Array(this.#at.length * 2);
      next.set(this.#at);
      this.#at = next;
    }
    this.#at[this.count++] = a;
    this.#at[this.count++] = b;
    this.#at[this.count++] = c;
  }

  get used(): Uint32Array {
    return this.#at.subarray(0, this.count);
  }
}

/** Builds a mesh a vertex and a triangle at a time. */
export class MeshWriter {
  #floats = new Float32Array(WORDS * 1024);
  #words = new Uint32Array(this.#floats.buffer);
  #count = 0;
  readonly #lists: Readonly<Record<Layer, IndexList>> = { solid: new IndexList(), fine: new IndexList(), clear: new IndexList(), leaf: new IndexList() };
  #x0 = Infinity;
  #y0 = Infinity;
  #x1 = -Infinity;
  #y1 = -Infinity;
  #top = 0;

  /** How many vertices it holds so far. */
  get size(): number {
    return this.#count;
  }

  /** How many indices it holds so far, over all its lists. */
  get indices(): number {
    const { solid, fine, clear, leaf } = this.#lists;
    return solid.count + fine.count + clear.count + leaf.count;
  }

  /** Adds a vertex and returns its number: position and offset in tiles, how far it is drawn toward the eye, colour and traits. */
  vertex(x: number, y: number, z: number, across: number, up: number, toward: number, color: number, traits: number): number {
    const made = isMade(traits);
    return this.#put(x, y, z, across, up, toward, color, traits, made ? 0 : Math.abs(across), made ? 0 : up);
  }

  /**
   * Adds a vertex of greenery and returns its number: position in tiles, spot and layer on the foliage sheet, colour and
   * traits as `packLeaf` makes them. Only the `leaf` list may use it.
   */
  leaf(x: number, y: number, z: number, u: number, v: number, layer: number, color: number, traits: number): number {
    return this.#put(x, y, z, u, v, layer, color, traits, LEAF_STRAY, LEAF_STRAY);
  }

  #put(x: number, y: number, z: number, across: number, up: number, toward: number, color: number, traits: number, reach: number, rise: number): number {
    const at = this.#count * WORDS;
    if (at + WORDS > this.#floats.length) {
      const next = new Float32Array(this.#floats.length * 2);
      next.set(this.#floats);
      this.#floats = next;
      this.#words = new Uint32Array(next.buffer);
    }
    const f = this.#floats;
    f[at] = x;
    f[at + 1] = y;
    f[at + 2] = z;
    f[at + 3] = across;
    f[at + 4] = up;
    f[at + 5] = toward;
    this.#words[at + 6] = color;
    this.#words[at + 7] = traits;
    this.#x0 = Math.min(this.#x0, x - reach);
    this.#y0 = Math.min(this.#y0, y - reach);
    this.#x1 = Math.max(this.#x1, x + reach);
    this.#y1 = Math.max(this.#y1, y + reach);
    this.#top = Math.max(this.#top, z + rise);
    return this.#count++;
  }

  /** Moves every vertex added since it held `from` of them over the ground. Its box is kept, so `to` may only bring them in. */
  press(from: number, to: (x: number, y: number) => readonly [x: number, y: number]): void {
    const f = this.#floats;
    for (let at = from * WORDS; at < this.#count * WORDS; at += WORDS) [f[at], f[at + 1]] = to(f[at] ?? 0, f[at + 1] ?? 0);
  }

  /** Adds a triangle between three vertices, to one of the mesh's lists. */
  triangle(a: number, b: number, c: number, layer: Layer = 'solid'): void {
    this.#lists[layer].push(a, b, c);
  }

  /** The finished mesh, or null if nothing was added. */
  finish(): MeshData | null {
    const { solid, fine, clear, leaf } = this.#lists;
    if (this.indices === 0) return null;
    const indices = new Uint32Array(this.indices);
    indices.set(solid.used, 0);
    indices.set(fine.used, solid.count);
    indices.set(clear.used, solid.count + fine.count);
    indices.set(leaf.used, solid.count + fine.count + clear.count);
    return {
      vertices: new Uint8Array(this.#floats.buffer.slice(0, this.#count * VERTEX_BYTES)),
      indices,
      solid: solid.count,
      fine: fine.count,
      clear: clear.count,
      leaf: leaf.count,
      box: { x0: this.#x0, y0: this.#y0, x1: this.#x1, y1: this.#y1, top: this.#top },
    };
  }
}
