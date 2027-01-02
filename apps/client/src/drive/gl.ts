// The graphics card's side of the car view: opening it, its programs and textures, and the patterns drawn once at the
// start (the swell of the sea).
import { rng } from '../game/groundPaint.js';
import { GROUND_KINDS } from './types.js';

type Gl = WebGL2RenderingContext;

/** Opens a canvas for drawing in 3D, `clear` if the page behind it is to show, or returns null where the browser or the device cannot. */
export function openGl(canvas: HTMLCanvasElement, clear = false): Gl | null {
  const gl = canvas.getContext('webgl2', { alpha: clear, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' });
  return gl === null || gl.isContextLost() ? null : gl;
}

/** A vertex and a fragment shader working together. The browser builds it in the background; `finish` it once `built`. */
export class Program {
  readonly #gl: Gl;
  readonly #program: WebGLProgram;
  readonly #shaders: readonly WebGLShader[];
  readonly #places = new Map<string, WebGLUniformLocation | null>();

  constructor(gl: Gl, vertex: string, fragment: string) {
    this.#gl = gl;
    this.#program = gl.createProgram();
    this.#shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const shader = gl.createShader(type);
      if (shader === null) throw new Error('no shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.#program, shader);
      return shader;
    });
    gl.linkProgram(this.#program);
  }

  /** Whether the browser is done with it. Asking never waits; a browser that cannot say is taken to be done. */
  get built(): boolean {
    const ext = this.#gl.getExtension('KHR_parallel_shader_compile');
    return ext === null || this.#gl.getProgramParameter(this.#program, ext.COMPLETION_STATUS_KHR) === true;
  }

  /** Tells it which of the shared numbers and which texture units it reads. Throws if it could not be built. */
  finish(block: string, units: Readonly<Record<string, number>>): void {
    const gl = this.#gl;
    if (gl.getProgramParameter(this.#program, gl.LINK_STATUS) !== true && !gl.isContextLost()) {
      throw new Error(['shader', gl.getProgramInfoLog(this.#program), ...this.#shaders.map((s) => gl.getShaderInfoLog(s))].join('\n'));
    }
    for (const shader of this.#shaders) gl.deleteShader(shader);
    const index = gl.getUniformBlockIndex(this.#program, block);
    if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(this.#program, index, 0);
    this.use();
    for (const [name, unit] of Object.entries(units)) gl.uniform1i(this.at(name), unit);
  }

  use(): void {
    this.#gl.useProgram(this.#program);
  }

  /** Where one of its own numbers is set; null, which sets nothing, if it has no such number. */
  at(name: string): WebGLUniformLocation | null {
    const known = this.#places.get(name);
    if (known !== undefined) return known;
    const place = this.#gl.getUniformLocation(this.#program, name);
    this.#places.set(name, place);
    return place;
  }

  delete(): void {
    this.#gl.deleteProgram(this.#program);
  }
}

// The setting from EXT_texture_filter_anisotropic.
const MAX_ANISOTROPY = 0x84fe;

/**
 * How finely the graphics card can keep pictures seen almost edge on, from 1 up to 16. Asking makes the browser wait
 * for the card, so ask once for each context, and again when a lost one is back, which also has to be told to allow it.
 */
export function finestSlant(gl: Gl): number {
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  return ext === null ? 1 : Math.min(16, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number);
}

/** Gives the texture that is bound smaller copies for the distance, and blends between them. */
export function smooth(gl: Gl, target: number, wrap: number, slant: number): void {
  gl.generateMipmap(target);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (slant > 1) gl.texParameterf(target, MAX_ANISOTROPY, slant);
}

/** A painted canvas as a texture, its first row on top, with smaller copies for the distance. */
export function pictureTexture(gl: Gl, canvas: HTMLCanvasElement, slant: number): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  smooth(gl, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, slant);
  return texture;
}

/** A grid of one or two numbers per cell, read cell by cell or blended between them. */
export function gridTexture(gl: Gl, cells: Uint8Array, width: number, height: number, channels: 1 | 2, blend: boolean): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, channels === 1 ? gl.R8 : gl.RG8, width, height, 0, channels === 1 ? gl.RED : gl.RG, gl.UNSIGNED_BYTE, cells);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, blend ? gl.LINEAR : gl.NEAREST);
  for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
  return texture;
}

/** The sea's colours as a texture to blend between, without smaller copies. */
export function colourTexture(gl: Gl, canvas: HTMLCanvasElement): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
  for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
  return texture;
}

// Shore distances are kept for this many tiles out, in cells this fine.
const SHORE_REACH = 3;
const SHORE_CELLS = 4;

/**
 * How far every spot of water is from the shore: for each quarter tile, the distance (255 at three tiles or more), then
 * how sandy that shore is. Decks on piles are no shore, since the sea runs under them. `coast` says which quarters of a
 * tile are dry where the waterline curves through it.
 */
export function shoreCells(kinds: Uint8Array, width: number, height: number, coast?: Uint16Array): Uint8Array {
  const { none, water, planks, crossPlanks, sand } = GROUND_KINDS;
  const [w, h] = [width * SHORE_CELLS, height * SHORE_CELLS];
  const kindOf = (cell: number): number => kinds[Math.floor(Math.floor(cell / w) / SHORE_CELLS) * width + Math.floor((cell % w) / SHORE_CELLS)] ?? none;
  // The nearest dry cell to each, or -1; handed on from neighbour to neighbour, once down the map and once back up.
  const nearest = new Int32Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = Math.floor(y / SHORE_CELLS) * width + Math.floor(x / SHORE_CELLS);
      const kind = kinds[tile] ?? none;
      const bits = coast?.[tile] ?? ([none, water, planks, crossPlanks].some((open) => open === kind) ? 0 : 0xffff);
      if ((bits >> ((y % SHORE_CELLS) * SHORE_CELLS + (x % SHORE_CELLS))) & 1) nearest[y * w + x] = y * w + x;
    }
  }
  const away = (x: number, y: number, land: number): number => (x - (land % w)) ** 2 + (y - Math.floor(land / w)) ** 2;
  const ask = (x: number, y: number, dx: number, dy: number): void => {
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
    const [theirs, mine] = [nearest[ny * w + nx] ?? -1, nearest[y * w + x] ?? -1];
    if (theirs >= 0 && (mine < 0 || away(x, y, theirs) < away(x, y, mine))) nearest[y * w + x] = theirs;
  };
  for (const way of [1, -1]) {
    for (let j = 0; j < h; j++) {
      const y = way === 1 ? j : h - 1 - j;
      for (let i = 0; i < w; i++) {
        const x = way === 1 ? i : w - 1 - i;
        for (const [dx, dy] of [[-way, 0], [-way, -way], [0, -way], [way, -way]] as const) ask(x, y, dx, dy);
      }
      for (let i = 0; i < w; i++) ask(way === 1 ? w - 1 - i : i, y, way, 0);
    }
  }
  const cells = new Uint8Array(w * h * 2);
  for (let at = 0; at < w * h; at++) {
    const land = nearest[at] ?? -1;
    const far = land < 0 ? SHORE_REACH : land === at ? 0 : Math.min(SHORE_REACH, (Math.sqrt(away(at % w, Math.floor(at / w), land)) - 0.5) / SHORE_CELLS);
    const kind = land < 0 ? none : kindOf(land);
    cells[at * 2] = Math.round((far / SHORE_REACH) * 255);
    cells[at * 2 + 1] = far < SHORE_REACH && (kind === sand || kind === water) ? 255 : 0;
  }
  return cells;
}

/** The shore distances as a texture. */
export function shoreTexture(gl: Gl, kinds: Uint8Array, width: number, height: number, coast?: Uint16Array): WebGLTexture {
  return gridTexture(gl, shoreCells(kinds, width, height, coast), width * SHORE_CELLS, height * SHORE_CELLS, 2, true);
}

/** A pattern being painted a little at a time, so that no frame has to wait for all of it. */
export type Painting = Generator<undefined, void>;

type Random = () => number;

const SWELL_SIZE = 256;
const WAVES = 24;
const WAVES_A_STEP = 8;

// Adds one round of soft random cloudiness, `cells` patches across, that repeats without a seam.
function addCloudiness(out: Float32Array, size: number, cells: number, weight: number, rand: Random): void {
  const knots = Float32Array.from({ length: cells * cells }, () => (rand() - 0.5) * weight);
  const left = new Uint16Array(size);
  const right = new Uint16Array(size);
  const part = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const u = (i / size) * cells;
    const t = u - Math.floor(u);
    left[i] = Math.floor(u);
    right[i] = (Math.floor(u) + 1) % cells;
    part[i] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < size; y++) {
    const top = (left[y] ?? 0) * cells;
    const low = (right[y] ?? 0) * cells;
    const fy = part[y] ?? 0;
    for (let x = 0; x < size; x++) {
      const l = left[x] ?? 0;
      const r = right[x] ?? 0;
      const fx = part[x] ?? 0;
      const above = (knots[top + l] ?? 0) * (1 - fx) + (knots[top + r] ?? 0) * fx;
      const below = (knots[low + l] ?? 0) * (1 - fx) + (knots[low + r] ?? 0) * fx;
      out[y * size + x] = (out[y * size + x] ?? 0) + above * (1 - fy) + below * fy;
    }
  }
}

/** Somewhere for a patch of open sea: flat until painted. */
export function swellTexture(gl: Gl, slant: number): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, Math.log2(SWELL_SIZE) + 1, gl.RGBA8, SWELL_SIZE, SWELL_SIZE);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SWELL_SIZE, SWELL_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(SWELL_SIZE * SWELL_SIZE * 4).fill(128));
  smooth(gl, gl.TEXTURE_2D, gl.REPEAT, Math.min(8, slant));
  return texture;
}

/** Paints a seamless patch of open sea: its slopes east and south, its height, and soft cloudiness for skies and puddles. */
export function* paintSwell(gl: Gl): Painting {
  const size = SWELL_SIZE;
  const rand = rng(77);
  const rise = new Float32Array(size * size);
  const east = new Float32Array(size * size);
  const south = new Float32Array(size * size);
  const sinX = new Float32Array(size);
  const cosX = new Float32Array(size);
  for (let w = 0; w < WAVES; w++) {
    const around = 2 + (w / WAVES) ** 1.5 * 15;
    const way = 0.25 + (rand() - 0.5) * 2.1;
    // Whole waves only, so that the patch repeats.
    const kx = Math.round(Math.cos(way) * around);
    const ky = Math.round(Math.sin(way) * around);
    const tall = 1 / Math.max(1, Math.hypot(kx, ky)) ** 1.1;
    const phase = rand() * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const angle = (kx * x * Math.PI * 2) / size + phase;
      sinX[x] = Math.sin(angle) * tall;
      cosX[x] = Math.cos(angle) * tall;
    }
    for (let y = 0; y < size; y++) {
      const sinY = Math.sin((ky * y * Math.PI * 2) / size);
      const cosY = Math.cos((ky * y * Math.PI * 2) / size);
      for (let x = 0, at = y * size; x < size; x++, at++) {
        const sx = sinX[x] ?? 0;
        const cx = cosX[x] ?? 0;
        const slope = cx * cosY - sx * sinY;
        rise[at] = (rise[at] ?? 0) + sx * cosY + cx * sinY;
        east[at] = (east[at] ?? 0) + slope * kx;
        south[at] = (south[at] ?? 0) + slope * ky;
      }
    }
    if (w % WAVES_A_STEP === WAVES_A_STEP - 1) yield;
  }
  const soft = new Float32Array(size * size).fill(0.5);
  for (let cells = 4, weight = 0.62; cells <= 64; cells *= 2, weight *= 0.55) addCloudiness(soft, size, cells, weight, rand);
  yield;
  const most = (list: Float32Array): number => list.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);
  const steep = Math.max(most(east), most(south));
  const high = most(rise);
  const cells = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    cells[i * 4] = 127.5 + ((east[i] ?? 0) / steep) * 127.5;
    cells[i * 4 + 1] = 127.5 + ((south[i] ?? 0) / steep) * 127.5;
    cells[i * 4 + 2] = 127.5 + ((rise[i] ?? 0) / high) * 127.5;
    cells[i * 4 + 3] = (soft[i] ?? 0) * 255;
  }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(cells.buffer));
  gl.generateMipmap(gl.TEXTURE_2D);
}
