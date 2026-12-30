// Draws models from Blender: each lies on the graphics card once, with all its frames, and is drawn wherever it stands in
// colours, frames and bones of its own.
import type { Program } from './gl.js';
import { BONE_FLOATS, LOOK_BYTES, LOOK_FLOATS, MOST, MOVE_BYTES, bonesAtRest, type Sculpt } from './sculpt.js';
import type { V3 } from './types.js';

type Gl = WebGL2RenderingContext;

/** A model on the graphics card. */
export interface GpuSculpt {
  readonly box: Sculpt['box'];
}

/** A model standing somewhere. */
export interface Sculpted {
  readonly sculpt: GpuSculpt;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians, 0 facing east and turning south. */
  readonly heading: number;
  readonly scale: number;
  readonly alpha: number;
  /** Its slots' looks, as `looksOf` puts them. */
  readonly looks: Float32Array;
  /** The frame it is in, the one it is on its way to, and how far it is; its first if left out. */
  readonly frame?: V3;
  /** Its bones as `setBone` puts them; at rest if left out. */
  readonly bones?: Float32Array;
}

interface HeldLevel {
  readonly vao: WebGLVertexArrayObject;
  readonly buffers: readonly WebGLBuffer[];
  readonly vertices: number;
  readonly count: number;
  readonly solid: number;
}

// How many pixels tall a model is on the page when it goes down to each next level of detail.
const LEVEL_PIXELS = [170, 56] as const;
// How much sooner on a slow device.
const LOW_SOONER = 2.2;
const AT_REST = bonesAtRest();
const FIRST: V3 = [0, 0, 0];
// Where the shader reads each of a point's numbers.
const SPOTS = { at: 0, facing: 1, next: 2, nextFacing: 3, rest: 4, look: 5, share: 6 } as const;

/** A model's levels of detail, each with its points and triangles. */
export class HeldSculpt implements GpuSculpt {
  readonly box: Sculpt['box'];
  readonly #step: number;
  readonly #frames: number;
  readonly #levels: readonly HeldLevel[];

  constructor(gl: Gl, data: Sculpt, readonly epoch: number) {
    this.box = data.box;
    this.#step = data.step;
    this.#frames = data.frames;
    this.#levels = data.levels.map(({ vertices, moves, looks, indices, solid }) => {
      const vao = gl.createVertexArray();
      const buffers = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()] as const;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
      gl.bufferData(gl.ARRAY_BUFFER, looks, gl.STATIC_DRAW);
      gl.vertexAttribPointer(SPOTS.look, 4, gl.UNSIGNED_BYTE, false, LOOK_BYTES, 0);
      gl.vertexAttribPointer(SPOTS.share, 1, gl.UNSIGNED_BYTE, false, LOOK_BYTES, 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]);
      gl.bufferData(gl.ARRAY_BUFFER, moves, gl.STATIC_DRAW);
      gl.vertexAttribPointer(SPOTS.rest, 3, gl.SHORT, false, MOVE_BYTES, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[2]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      for (const spot of Object.values(SPOTS)) gl.enableVertexAttribArray(spot);
      return { vao, buffers, vertices, count: indices.length, solid };
    });
    gl.bindVertexArray(null);
  }

  /** The level of detail for a model that is so many pixels tall on the page. */
  levelFor(pixels: number, low: boolean): number {
    const seen = low ? pixels / LOW_SOONER : pixels;
    return Math.min(this.#levels.length - 1, LEVEL_PIXELS.filter((least) => seen < least).length);
  }

  /** Whether any of it is see-through. */
  get hasClear(): boolean {
    return this.#levels.some(({ count, solid }) => solid < count);
  }

  /** Tells a program where a model stands and how it is held, then draws its solid or its see-through part. */
  draw(gl: Gl, program: Program, thing: Sculpted, level: number, clear: boolean): void {
    const held = this.#levels[level];
    if (held === undefined) return;
    const [from, count] = clear ? [held.solid, held.count - held.solid] : [0, held.solid];
    if (count === 0) return;
    const [a, b, between] = thing.frame ?? FIRST;
    gl.uniform4f(program.at('uPlace'), thing.x, thing.y, thing.z, thing.scale);
    gl.uniform2f(program.at('uTurn'), Math.cos(thing.heading), Math.sin(thing.heading));
    gl.uniform2f(program.at('uStep'), this.#step, between);
    gl.uniform4fv(program.at('uBones[0]'), thing.bones ?? AT_REST, 0, MOST.bones * BONE_FLOATS);
    const looks = program.at('uLooks[0]');
    if (looks !== null) {
      gl.uniform4fv(looks, thing.looks, 0, MOST.slots * LOOK_FLOATS);
      gl.uniform1f(program.at('uShow'), thing.alpha);
    }
    gl.bindVertexArray(held.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, held.buffers[1] ?? null);
    for (const [spot, facing, frame] of [[SPOTS.at, SPOTS.facing, a], [SPOTS.next, SPOTS.nextFacing, b]] as const) {
      const start = (frame % this.#frames) * held.vertices * MOVE_BYTES;
      gl.vertexAttribPointer(spot, 3, gl.SHORT, false, MOVE_BYTES, start);
      gl.vertexAttribPointer(facing, 2, gl.BYTE, true, MOVE_BYTES, start + 6);
    }
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, from * 2);
  }

  delete(gl: Gl): void {
    for (const { vao, buffers } of this.#levels) {
      gl.deleteVertexArray(vao);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
    }
  }
}

/** Puts a bone of a set in its place: a turn and stretch by three columns, and where its own nought goes. */
export function setBone(bones: Float32Array, bone: number, x: V3, y: V3, z: V3, at: V3): void {
  bones.set([x[0], y[0], z[0], at[0], x[1], y[1], z[1], at[1], x[2], y[2], z[2], at[2]], bone * BONE_FLOATS);
}

/** How far from where it stands a model's box reaches over the ground, whichever way it is turned. */
export const reachOf = ({ x0, y0, x1, y1 }: Sculpt['box']): number => Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1)));
