// Gathers vertices and triangles into one block of memory the graphics card can take as it is.
import { GLIMPSES, type Glimpse } from '../game/solid.js';
import { VERTEX_BYTES, type MeshData } from './types.js';

/** Which of a mesh's three lists a triangle belongs to: solid, a small solid detail, or see-through. */
export type Layer = 'solid' | 'fine' | 'clear';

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

/** What walls and roofs are made of, by the number the shader knows each as. Room and shop are glass with a room behind it. */
export const MATERIALS = { brick: 1, boards: 2, ashlar: 3, concrete: 4, stucco: 5, planks: 6, tiles: 7, slates: 8, seams: 9, curtain: 10, room: 11, shop: 12 } as const;

/** A material is kept in the byte that otherwise says a vertex only shows after dark, this many steps apart. */
export const MATERIAL_STEP = 10;

/**
 * Traits for a surface of some material; these vertices keep their place in the room behind them instead of an offset.
 * Glass with a room behind it keeps the number of the kind of room in the byte that says how other things sway.
 */
export function packMaterial(material: keyof typeof MATERIALS, glow = 0, shine = 0, glimpse: Glimpse = 'home'): number {
  return (packTraits(glow, 0, 0, shine) | ((MATERIALS[material] * MATERIAL_STEP) << 8) | (GLIMPSES.indexOf(glimpse) << 16)) >>> 0;
}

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
  readonly #lists: Readonly<Record<Layer, IndexList>> = { solid: new IndexList(), fine: new IndexList(), clear: new IndexList() };
  #x0 = Infinity;
  #y0 = Infinity;
  #x1 = -Infinity;
  #y1 = -Infinity;
  #top = 0;

  /** How many vertices it holds so far. */
  get size(): number {
    return this.#count;
  }

  /** How many indices it holds so far, over all three lists. */
  get indices(): number {
    return this.#lists.solid.count + this.#lists.fine.count + this.#lists.clear.count;
  }

  /** Adds a vertex and returns its number: position and offset in tiles, how far it is drawn toward the eye, colour and traits. */
  vertex(x: number, y: number, z: number, across: number, up: number, toward: number, color: number, traits: number): number {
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
    const made = isMade(traits);
    const reach = made ? 0 : Math.abs(across);
    this.#x0 = Math.min(this.#x0, x - reach);
    this.#y0 = Math.min(this.#y0, y - reach);
    this.#x1 = Math.max(this.#x1, x + reach);
    this.#y1 = Math.max(this.#y1, y + reach);
    this.#top = Math.max(this.#top, made ? z : z + up);
    return this.#count++;
  }

  /** Adds a triangle between three vertices, to one of the mesh's lists. */
  triangle(a: number, b: number, c: number, layer: Layer = 'solid'): void {
    this.#lists[layer].push(a, b, c);
  }

  /** The finished mesh, or null if nothing was added. */
  finish(): MeshData | null {
    const { solid, fine, clear } = this.#lists;
    if (this.indices === 0) return null;
    const indices = new Uint32Array(this.indices);
    indices.set(solid.used, 0);
    indices.set(fine.used, solid.count);
    indices.set(clear.used, solid.count + fine.count);
    return {
      vertices: new Uint8Array(this.#floats.buffer.slice(0, this.#count * VERTEX_BYTES)),
      indices,
      solid: solid.count,
      fine: fine.count,
      clear: clear.count,
      box: { x0: this.#x0, y0: this.#y0, x1: this.#x1, y1: this.#y1, top: this.#top },
    };
  }
}
