// The graphics card's side of the car view: opening it, its programs and textures, and the patterns drawn once at the
// start (the grain of the ground, the swell of the sea, the clouds).
import { rng } from '../game/groundPaint.js';
import { GROUND_KINDS } from './types.js';

type Gl = WebGL2RenderingContext;

/** Opens a canvas for drawing in 3D, or returns null where the browser or the device cannot. */
export function openGl(canvas: HTMLCanvasElement): Gl | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' });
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

function smooth(gl: Gl, target: number, wrap: number, slant: number): void {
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
  const { none, water, planks, sand } = GROUND_KINDS;
  const [w, h] = [width * SHORE_CELLS, height * SHORE_CELLS];
  const kindOf = (cell: number): number => kinds[Math.floor(Math.floor(cell / w) / SHORE_CELLS) * width + Math.floor((cell % w) / SHORE_CELLS)] ?? none;
  // The nearest dry cell to each, or -1; handed on from neighbour to neighbour, once down the map and once back up.
  const nearest = new Int32Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = Math.floor(y / SHORE_CELLS) * width + Math.floor(x / SHORE_CELLS);
      const kind = kinds[tile] ?? none;
      const bits = coast?.[tile] ?? (kind === none || kind === water || kind === planks ? 0 : 0xffff);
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

const GRAIN_SIZE = 512;
/** The layer of grain for plastered walls; water, whose number this is, needs none of its own. */
export const PLASTER_LAYER = GROUND_KINDS.water;

type Random = () => number;

// A seamless square of greys, from 0 to 1, painted spot by spot around the middle one.
class Pattern {
  readonly tones = new Float32Array(GRAIN_SIZE * GRAIN_SIZE).fill(0.5);
  readonly #rand: Random;

  constructor(seed: number) {
    this.#rand = rng(seed);
  }

  // Lays a tone over an oval; a soft one fades from its middle to its rim.
  #oval(x: number, y: number, rx: number, ry: number, turn: number, tone: number, strength: number, soft = false): void {
    const { tones } = this;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const ux = 1 / (rx + 0.7) ** 2;
    const uy = 1 / (ry + 0.7) ** 2;
    const a = cos * cos * ux + sin * sin * uy;
    const b = cos * sin * (ux - uy);
    const d = sin * sin * ux + cos * cos * uy;
    const reach = Math.sqrt(a / (a * d - b * b));
    const thin = Math.min(rx, ry);
    for (let j = Math.ceil(y - reach - 0.5); j + 0.5 <= y + reach; j++) {
      const dy = j + 0.5 - y;
      const root = b * b * dy * dy - a * (d * dy * dy - 1);
      if (root <= 0) continue;
      const half = Math.sqrt(root) / a;
      const middle = x - (b * dy) / a;
      const row = (j & (GRAIN_SIZE - 1)) * GRAIN_SIZE;
      for (let i = Math.ceil(middle - half - 0.5); i + 0.5 <= middle + half; i++) {
        const dx = i + 0.5 - x;
        const u = (dx * cos + dy * sin) / rx;
        const v = (dy * cos - dx * sin) / ry;
        const off = Math.sqrt(u * u + v * v);
        const cover = soft ? Math.max(0, 1 - off) : Math.max(0, Math.min(1, (1 - off) * thin + 0.5));
        const at = row + (i & (GRAIN_SIZE - 1));
        const was = tones[at] ?? 0.5;
        tones[at] = was + (tone - was) * cover * strength;
      }
    }
  }

  #scatter(count: number, mark: (x: number, y: number, rand: Random) => void): this {
    for (let i = 0; i < count; i++) mark(this.#rand() * GRAIN_SIZE, this.#rand() * GRAIN_SIZE, this.#rand);
    return this;
  }

  /** Specks, as many light as dark. */
  specks(count: number, size: number, strength: number): this {
    return this.#scatter(count, (x, y, rand) => {
      const r = size * (0.4 + rand() * 0.4);
      this.#oval(x, y, r, r, 0, rand() > 0.5 ? 1 : 0, strength * (0.4 + rand() * 0.6));
    });
  }

  /** Stones lying on the ground, lit from the west like the rest of the city. */
  stones(count: number, least: number, most: number, strength: number): this {
    return this.#scatter(count, (x, y, rand) => {
      const rx = least + (most - least) * rand() * rand();
      const ry = rx * (0.6 + rand() * 0.35);
      const turn = rand() * Math.PI;
      this.#oval(x + rx * 0.4, y + rx * 0.15, rx * 1.1, ry * 1.1, turn, 0, 0.5 * strength);
      this.#oval(x, y, rx, ry, turn, 0.4 + rand() * 0.42, strength);
      this.#oval(x - rx * 0.28, y - rx * 0.08, rx * 0.5, ry * 0.5, turn, 1, 0.4 * strength);
    });
  }

  /** Soft patches, as many light as dark. */
  stains(count: number, least: number, most: number, strength: number): this {
    return this.#scatter(count, (x, y, rand) => {
      const r = least + (most - least) * rand();
      this.#oval(x, y, r, r * (0.6 + rand() * 0.4), rand() * Math.PI, rand() > 0.5 ? 1 : 0, strength, true);
    });
  }

  /** Blades of grass seen from above, all light or all dark. */
  blades(count: number, length: number, tone: number, strength: number): this {
    return this.#scatter(count, (x, y, rand) => {
      this.#oval(x, y, length * (0.5 + rand() * 0.5), 0.9 + rand() * 0.9, rand() * Math.PI, tone, strength * (0.5 + rand() * 0.5));
    });
  }
}

// What each kind of ground, and plaster, looks like close up, the commonest first.
const PATTERNS: readonly (readonly [layer: number, paint: (p: Pattern) => Pattern])[] = [
  [GROUND_KINDS.asphalt, (p) => p.specks(13000, 2.3, 0.5).stones(2400, 1.4, 3.6, 0.62)],
  [GROUND_KINDS.paving, (p) => p.stains(200, 8, 30, 0.06).specks(11000, 1.8, 0.3).stones(90, 1.5, 4, 0.4)],
  [PLASTER_LAYER, (p) => p.stains(800, 6, 18, 0.1).specks(5000, 1.7, 0.16)],
  [GROUND_KINDS.concrete, (p) => p.stains(160, 12, 40, 0.07).specks(12000, 1.8, 0.32).stones(300, 1, 2.8, 0.36)],
  [GROUND_KINDS.planks, (p) => p.stains(260, 6, 24, 0.12).specks(9000, 1.9, 0.3)],
  [GROUND_KINDS.grass, (p) => p.stains(110, 18, 50, 0.2).blades(3400, 15, 0, 0.36).blades(3400, 13, 1, 0.36)],
  [GROUND_KINDS.sand, (p) => p.stains(180, 10, 34, 0.08).specks(18000, 1.7, 0.38).stones(70, 1.5, 5, 0.5)],
  [GROUND_KINDS.dirt, (p) => p.stains(200, 8, 30, 0.12).specks(9000, 2.3, 0.38).stones(620, 2, 9, 0.62)],
];
const GRAIN_LAYERS = Object.keys(GROUND_KINDS).length;

/** Somewhere for the grain of every kind of ground: one layer per kind, plain grey, which changes nothing, until painted. */
export function grainTexture(gl: Gl, slant: number): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(GRAIN_SIZE) + 1, gl.R8, GRAIN_SIZE, GRAIN_SIZE, GRAIN_LAYERS);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, GRAIN_SIZE, GRAIN_SIZE, GRAIN_LAYERS, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(GRAIN_SIZE * GRAIN_SIZE * GRAIN_LAYERS).fill(128));
  smooth(gl, gl.TEXTURE_2D_ARRAY, gl.REPEAT, Math.min(8, slant));
  return texture;
}

/** Paints the grain into the texture that is bound, a kind at a time: seamless tiles that fade to plain in the distance. */
export function* paintGrain(gl: Gl): Painting {
  const bytes = new Uint8Array(GRAIN_SIZE * GRAIN_SIZE);
  for (const [layer, paint] of PATTERNS) {
    const { tones } = paint(new Pattern(layer + 101));
    // Centred on the middle grey, so that the pattern never makes the ground lighter or darker as a whole.
    const shift = 0.5 - tones.reduce((sum, v) => sum + v, 0) / tones.length;
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(((tones[i] ?? 0.5) + shift) * 255)));
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, GRAIN_SIZE, GRAIN_SIZE, 1, gl.RED, gl.UNSIGNED_BYTE, bytes);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    yield;
  }
}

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

/** How the clouds lie on their sheet: so many side by side and one above the other, and how far down each one's foot is. */
export const CLOUD_SHEET = { across: 2, down: 3, width: 448, height: 176, foot: 0.86 } as const;
/** How many of the sheet's pixels its outline takes to go from outside to inside. */
export const CLOUD_EDGE = 12;

type Ball = readonly [x: number, y: number, z: number, r: number];

// A heap of cloud: balls along a flat foot, with smaller ones growing out of their upper and near sides.
function cloudBalls(rand: Random, w: number, h: number): Ball[] {
  const balls: Ball[] = [];
  const grow = (x: number, y: number, z: number, r: number, times: number): void => {
    balls.push([x, y, z, r]);
    if (times === 0 || r < 4) return;
    const count = times === 2 ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const round = Math.PI * (0.96 + (1.08 * (i + rand())) / count);
      const near = rand() * 0.92;
      const out = r * (0.74 + rand() * 0.14);
      const flat = Math.sqrt(1 - near * near) * out;
      grow(x + Math.cos(round) * flat, y + Math.sin(round) * flat, z + near * out, r * (0.34 + rand() * 0.2), times - 1);
    }
  };
  const foot = h * CLOUD_SHEET.foot;
  const peak = 0.36 + rand() * 0.28;
  const count = 6;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5 + (rand() - 0.5) * 0.5) / count;
    const tall = Math.max(0.16, Math.exp(-(((t - peak) / 0.2) ** 2)) * (0.8 + rand() * 0.3));
    const r = h * (0.085 + 0.19 * tall);
    const x = w * (0.1 + 0.8 * t);
    grow(x, foot - r * 0.5, 0, r, 2);
    if (tall > 0.55) grow(x + (rand() - 0.5) * r, foot - r * 1.45, -r * 0.2, r * 0.84, 2);
  }
  return balls;
}

// Averages each number with its neighbours up to `reach` away, along rows (`step` 1) or down columns (`step` w).
function soften(from: Float32Array, to: Float32Array, w: number, h: number, reach: number, step: number): void {
  const along = step === 1 ? w : h;
  const lines = step === 1 ? h : w;
  const between = step === 1 ? w : 1;
  for (let l = 0; l < lines; l++) {
    const start = l * between;
    const value = (i: number): number => from[start + Math.max(0, Math.min(along - 1, i)) * step] ?? 0;
    let sum = 0;
    for (let i = -reach; i <= reach; i++) sum += value(i);
    for (let i = 0; i < along; i++) {
      to[start + i * step] = sum / (2 * reach + 1);
      sum += value(i + reach + 1) - value(i - reach);
    }
  }
}

/** Somewhere for a sheet of different clouds: clear sky until painted. */
export function cloudTexture(gl: Gl): WebGLTexture {
  const { across, down, width, height } = CLOUD_SHEET;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width * across, height * down, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(width * across * height * down * 4));
  smooth(gl, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, 1);
  return texture;
}

/**
 * Paints the clouds, one at a time. Red is how lit each spot is by a sun on the left and green by one on the right, so
 * that the sky can mix the two; alpha is how far inside the outline it is, so that the edge stays sharp at any size.
 */
export function* paintClouds(gl: Gl): Painting {
  const { across, down, width: w, height: h } = CLOUD_SHEET;
  const bulge = new Float32Array(w * h);
  const spare = new Float32Array(w * h);
  const inside = new Float32Array(w * h);
  const bytes = new Uint8ClampedArray(w * h * 4);
  for (let n = 0; n < across * down; n++) {
    bulge.fill(0);
    inside.fill(-CLOUD_EDGE);
    for (const [x, y, z, r] of cloudBalls(rng(n * 31 + 5), w, h)) {
      const reach = r + CLOUD_EDGE / 2;
      for (let j = Math.max(0, Math.ceil(y - reach)); j <= Math.min(h - 1, y + reach); j++) {
        for (let i = Math.max(0, Math.ceil(x - reach)); i <= Math.min(w - 1, x + reach); i++) {
          const off = (i - x) * (i - x) + (j - y) * (j - y);
          const at = j * w + i;
          inside[at] = Math.max(inside[at] ?? 0, r - Math.sqrt(off));
          if (off < r * r) bulge[at] = Math.max(bulge[at] ?? 0, z + Math.sqrt(r * r - off));
        }
      }
    }
    for (let round = 0; round < 2; round++) {
      soften(bulge, spare, w, h, 2, 1);
      soften(spare, bulge, w, h, 2, w);
    }
    for (let j = 0, at = 0; j < h; j++) {
      const high = Math.max(0, 1 - j / (h * CLOUD_SHEET.foot));
      for (let i = 0; i < w; i++, at++) {
        const sx = ((bulge[at + 1] ?? 0) - (bulge[at - 1] ?? 0)) / 2;
        const sy = ((bulge[at + w] ?? 0) - (bulge[at - w] ?? 0)) / 2;
        // The sun stands high to one side, behind the viewer; the sky lights the tops a little more than the feet.
        const up = sy * 0.72 + 0.48;
        const long = Math.sqrt(sx * sx + sy * sy + 1) / 0.62;
        const sky = 0.2 + 0.24 * high;
        bytes[at * 4] = ((up + sx * 0.5) / long + sky) * 255;
        bytes[at * 4 + 1] = ((up - sx * 0.5) / long + sky) * 255;
        bytes[at * 4 + 3] = 127.5 + ((inside[at] ?? 0) / CLOUD_EDGE) * 255;
      }
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (n % across) * w, Math.floor(n / across) * h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(bytes.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    yield;
  }
}
