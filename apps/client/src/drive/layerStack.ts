// Pictures of one size that lie on top of each other in one texture. Until they have come from the network something
// simpler stands in for each; then they are handed over one at a time, so that no frame waits.
import type { Painting } from './gl.js';

type Gl = WebGL2RenderingContext;

/** What a stack is made of. */
export interface StackPlan {
  readonly layers: number;
  /** The width and height of every picture, and of what stands in for it, in pixels. */
  readonly size: readonly [number, number];
  readonly standInSize: readonly [number, number];
  /** What stands in for a layer: four bytes a pixel. */
  readonly standIn: (layer: number) => Uint8Array<ArrayBuffer>;
  /** Fetches the pictures, in the order of their layers. */
  readonly fetch: (signal: AbortSignal) => Promise<readonly ImageBitmap[]>;
  /** Sets how the texture that is bound is read; asked again once its pictures are in. */
  readonly finish: (gl: Gl, standsIn: boolean) => void;
}

/** A stack's texture; it belongs on its own texture unit, which has to be the active one when it is made and for `tend`. */
export class LayerStack {
  readonly #gl: Gl;
  readonly #plan: StackPlan;
  #texture: WebGLTexture;
  #next: WebGLTexture | null = null;
  #painting: Painting | null;
  readonly #stop = new AbortController();

  constructor(gl: Gl, plan: StackPlan) {
    this.#gl = gl;
    this.#plan = plan;
    this.#texture = this.#room(plan.standInSize);
    const [wide, high] = plan.standInSize;
    for (let layer = 0; layer < plan.layers; layer++) {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, wide, high, 1, gl.RGBA, gl.UNSIGNED_BYTE, plan.standIn(layer));
    }
    plan.finish(gl, true);
    this.#painting = this.#lay();
  }

  /** Whether every picture is in its place, or none will come. */
  get settled(): boolean {
    return this.#painting === null;
  }

  /** Hands over a little more of the pictures that have come. */
  tend(): void {
    if (this.#painting?.next().done === true) this.#painting = null;
  }

  // An empty texture with room for every layer, which it leaves bound.
  #room([wide, high]: readonly [number, number]): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(wide, high))) + 1, gl.RGBA8, wide, high, this.#plan.layers);
    return texture;
  }

  *#lay(): Painting {
    const gl = this.#gl;
    const { size, fetch, finish } = this.#plan;
    const got: { pictures: readonly ImageBitmap[] | null; failed: boolean } = { pictures: null, failed: false };
    void fetch(this.#stop.signal).then(
      (all) => {
        if (this.#stop.signal.aborted) for (const picture of all) picture.close();
        else got.pictures = all;
      },
      // What stands in for them stays until the view is opened again.
      () => { got.failed = true; },
    );
    while (got.pictures === null) {
      if (got.failed) return;
      yield;
    }
    const next = this.#room(size);
    this.#next = next;
    for (const [layer, picture] of got.pictures.entries()) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, next);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, ...size, 1, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      picture.close();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.#texture);
      yield;
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, next);
    finish(gl, false);
    gl.deleteTexture(this.#texture);
    this.#texture = next;
    this.#next = null;
  }

  /** Lets go of it. */
  delete(): void {
    this.#stop.abort();
    this.#painting = null;
    this.#gl.deleteTexture(this.#texture);
    this.#gl.deleteTexture(this.#next);
  }
}
