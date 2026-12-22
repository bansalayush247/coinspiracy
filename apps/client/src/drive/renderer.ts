// Draws the city as the driver sees it, on the graphics card: the ground with its painted plan, every shape that stands
// on it, the sea, the sky by the hour, and the same again in the mirrors.
import { CLOUD_SHEET, Program, cloudTexture, colourTexture, finestSlant, grainTexture, gridTexture, openGl, paintClouds, paintGrain, paintSwell, pictureTexture, shoreTexture, swellTexture, type Painting } from './gl.js';
import { NEAR, Sharpness, lensFor, sighting, type Lens } from './lens.js';
import { paintRooms, roomTexture } from './roomSheets.js';
import {
  BOARD_FRAGMENT,
  BOARD_VERTEX,
  CLOUD_FRAGMENT,
  CLOUD_VERTEX,
  GROUND_FRAGMENT,
  MASK_FRAGMENT,
  MASK_VERTEX,
  SCENE_BLOCK,
  SCENE_FIELDS,
  SEA_FRAGMENT,
  SEA_VERTEX,
  SHAPE_FRAGMENT,
  SHAPE_VERTEX,
  SINK,
  SKY_FRAGMENT,
  SKY_VERTEX,
  UNITS,
  type SceneField,
} from './shaders.js';
import { GROUND_KINDS, VERTEX_BYTES, type Board, type Daylight, type DriveFrame, type DriveWorld, type FigurePose, type GpuMesh, type GpuPicture, type GroundPatch, type MeshData, type Mirror, type Placed } from './types.js';

type Gl = WebGL2RenderingContext;

// The sharpest a page is drawn, in pixels to a CSS pixel; more costs a lot and cannot be seen.
const MOST_PIXELS = 2;
// The mirrors beyond this many are left dark.
const MOST_MIRRORS = 4;
const MIRROR_HORIZON = 0.47;
const MIRROR_REACH = 55;
// Small details are left out where a tile is fewer pixels across than this.
const DETAIL_PIXELS = 62;
const DETAIL_REACH = { least: 10, most: 34 } as const;
// How far the headlamps are ahead of the driver's seat, and their light.
const LAMPS_AHEAD = 0.85;
const LAMP_LIGHT = [1.08, 1.02, 0.88] as const;
// How long the light takes to follow a change of hour or weather.
const LIGHT_EASES_S = 1.6;

const FIELD_FLOATS = 4;
const SCENE_FLOATS = SCENE_FIELDS.length * FIELD_FLOATS;
const placeOf = new Map<SceneField, number>(SCENE_FIELDS.map((name, i) => [name, i * FIELD_FLOATS]));
const at = (name: SceneField): number => placeOf.get(name) ?? 0;

/** The light of an hour: colours as 0xRRGGBB, the sun or the moon as the way round to it and its height in radians. */
interface Hour {
  readonly tint: number;
  readonly lamps: number;
  readonly haze: number;
  readonly clearFor: number;
  readonly warm: number;
  readonly warmth: number;
  readonly mid: number;
  readonly top: number;
  readonly round: number;
  readonly height: number;
  readonly glitter: number;
  readonly disc: number;
  readonly radius: number;
  /** How strongly it lights the walls that face it, over what their own colours already show. */
  readonly reach: number;
  readonly puff: number;
  readonly shade: number;
  readonly stars: number;
  /** What rain leaves of the colours, and the colours of its clouds from the horizon up. */
  readonly rain: { readonly tint: number; readonly lamps: number; readonly sky: readonly [number, number, number]; readonly puff: number; readonly shade: number };
}

const WEST = Math.PI - 0.35;
const HOURS: Readonly<Record<Daylight, Hour>> = {
  day: {
    tint: 0xffffff, lamps: 0, haze: 0xe3ecea, clearFor: 115, warm: 0xfff0cf, warmth: 0.75, mid: 0x9fcde6, top: 0x4a92ca,
    round: WEST, height: 0.26, glitter: 0.8, disc: 0xfff2cc, radius: 0.021, reach: 0.05, puff: 0xffffff, shade: 0xb4cbdd, stars: 0,
    rain: { tint: 0xd0d4e0, lamps: 0.3, sky: [0xb9c3c9, 0x97a5b0, 0x7d8c99], puff: 0xb9c4cc, shade: 0x8695a3 },
  },
  sunset: {
    tint: 0xffd5c6, lamps: 0.5, haze: 0xf0bfa2, clearFor: 100, warm: 0xffb465, warmth: 0.95, mid: 0xcf8f98, top: 0x51629b,
    round: WEST, height: 0.085, glitter: 1, disc: 0xffd9a0, radius: 0.03, reach: 0.25, puff: 0xffd9b8, shade: 0xa87a93, stars: 0,
    rain: { tint: 0xe6bfb6, lamps: 0.65, sky: [0xb59a98, 0x8f7f8c, 0x67657f], puff: 0xc2a3a0, shade: 0x7d7186 },
  },
  dusk: {
    tint: 0xa5a0d7, lamps: 1, haze: 0x7d749c, clearFor: 95, warm: 0xe58f78, warmth: 0.85, mid: 0x47518a, top: 0x1b2650,
    round: 0.62, height: 0.2, glitter: 0.5, disc: 0xe9edff, radius: 0.019, reach: 0.12, puff: 0x8d86b4, shade: 0x444a78, stars: 0.85,
    rain: { tint: 0x8d8dbd, lamps: 1, sky: [0x555876, 0x40455f, 0x2c314a], puff: 0x5d6080, shade: 0x383d57 },
  },
};

/** The light's own share of the shared numbers, for an hour and its weather. */
function lightOf(hour: Hour, raining: boolean): Float32Array {
  const out = new Float32Array(SCENE_FLOATS);
  const set = (name: SceneField, color: number, last: number): void => {
    out.set([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, last], at(name));
  };
  const { rain } = hour;
  set('uTint', raining ? rain.tint : hour.tint, raining ? rain.lamps : hour.lamps);
  set('uHaze', raining ? rain.sky[0] : hour.haze, raining ? 1.7 / hour.clearFor : 1 / hour.clearFor);
  set('uWarm', hour.warm, raining ? hour.warmth * 0.12 : hour.warmth);
  set('uMid', raining ? rain.sky[1] : hour.mid, raining ? 1 : 0);
  set('uTop', raining ? rain.sky[2] : hour.top, raining ? 1 : 0);
  const flat = Math.cos(hour.height);
  out.set([Math.cos(hour.round) * flat, Math.sin(hour.round) * flat, Math.sin(hour.height), raining ? 0 : hour.glitter], at('uSun'));
  set('uDisc', hour.disc, hour.radius);
  set('uPuff', raining ? rain.puff : hour.puff, 1);
  set('uShade', raining ? rain.shade : hour.shade, raining ? 0 : hour.stars);
  out[at('uPage') + 1] = raining ? 0 : hour.reach;
  return out;
}

const LIGHTS = new Map<string, Float32Array>();
function lightFor(daylight: Daylight, raining: boolean): Float32Array {
  const key = `${daylight}${raining ? ' rain' : ''}`;
  const light = LIGHTS.get(key) ?? lightOf(HOURS[daylight], raining);
  LIGHTS.set(key, light);
  return light;
}

// What the shape and ground programs read of each vertex: place, sticker corner and push, colour, traits.
const ATTRIBUTES = [[3, 0], [3, 12], [4, 24], [4, 28]] as const;

class HeldMesh implements GpuMesh {
  readonly box: MeshData['box'];
  readonly solid: number;
  readonly fine: number;
  readonly clear: number;
  readonly vao: WebGLVertexArrayObject;
  /** Whether there is water on it or beside it, once that has been looked up. */
  wet: boolean | null = null;
  readonly #buffers: readonly [WebGLBuffer, WebGLBuffer];

  constructor(gl: Gl, data: MeshData, readonly epoch: number) {
    this.box = data.box;
    this.solid = data.solid;
    this.fine = data.fine;
    this.clear = data.clear;
    this.vao = gl.createVertexArray();
    this.#buffers = [gl.createBuffer(), gl.createBuffer()];
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
    ATTRIBUTES.forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      const bytes = offset >= 24;
      gl.vertexAttribPointer(i, size, bytes ? gl.UNSIGNED_BYTE : gl.FLOAT, bytes, VERTEX_BYTES, offset);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.#buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  delete(gl: Gl): void {
    gl.deleteVertexArray(this.vao);
    for (const buffer of this.#buffers) gl.deleteBuffer(buffer);
  }
}

class HeldPicture implements GpuPicture {
  readonly width: number;
  readonly height: number;
  readonly texture: WebGLTexture;

  constructor(gl: Gl, canvas: HTMLCanvasElement, slant: number, readonly epoch: number) {
    this.width = canvas.width;
    this.height = canvas.height;
    this.texture = pictureTexture(gl, canvas, slant);
  }

  delete(gl: Gl): void {
    gl.deleteTexture(this.texture);
  }
}

const isFaded = (thing: Placed): boolean => thing.alpha < 0.995;

/** Things in view, nearest first, kept from frame to frame so that none of it is garbage. */
class Sighted<T> {
  readonly items: T[] = [];
  readonly far: number[] = [];

  clear(): void {
    this.items.length = 0;
    this.far.length = 0;
  }

  add(item: T, far: number): void {
    let i = this.items.length;
    this.items.push(item);
    this.far.push(far);
    for (; i > 0 && (this.far[i - 1] ?? 0) > far; i--) {
      this.items[i] = this.items[i - 1] ?? item;
      this.far[i] = this.far[i - 1] ?? far;
    }
    this.items[i] = item;
    this.far[i] = far;
  }
}

const SEA_RINGS = [0.3, 1, 2.5, 6, 14, 32, 75, 180, 500, 6000] as const;
const SEA_SPOKES = 48;
const BOARD_FLOATS = 5;
// A strip of triangles between a mirror's box and its glass: each corner of both, and the first again.
const MASK_POINTS = 10;
const CLOUD_FLOATS = 8;

// The sea's sheet, finer near the eye, around the spot under it.
function seaSheet(): { readonly points: Float32Array; readonly indices: Uint16Array } {
  const points = [0, 0];
  const indices: number[] = [];
  SEA_RINGS.forEach((far, ring) => {
    for (let i = 0; i < SEA_SPOKES; i++) {
      const a = (i / SEA_SPOKES) * Math.PI * 2;
      points.push(Math.cos(a) * far, Math.sin(a) * far);
      const next = (i + 1) % SEA_SPOKES;
      const outer = 1 + ring * SEA_SPOKES;
      const inner = outer - SEA_SPOKES;
      if (ring === 0) indices.push(0, outer + i, outer + next);
      else indices.push(inner + i, outer + i, outer + next, inner + i, outer + next, inner + next);
    }
  });
  return { points: new Float32Array(points), indices: new Uint16Array(indices) };
}

// Heaps of cloud all the way round: small hazy ones low down, then larger ones in front of them.
function cloudBank(): Float32Array {
  const out: number[] = [];
  const { across, down, width, height } = CLOUD_SHEET;
  const row = (count: number, half: number, middle: number, spread: number, drift: number, deep: number, from: number): void => {
    for (let i = 0; i < count; i++) {
      // Plain arithmetic scatters them, the same way on every device.
      const odd = (k: number): number => ((i * 0.618034 + from) * k) % 1;
      const round = ((i + 0.62 * odd(7.3)) / count) * Math.PI * 2 + from;
      const w = half * (0.72 + 0.56 * odd(3.7));
      const h = (w * height) / width;
      const y = middle + (odd(5.1) - 0.5) * spread;
      const kind = (i * 5 + Math.round(from * 10)) % (across * down);
      const [u0, v0] = [(kind % across) / across, Math.floor(kind / across) / down];
      const corner = (cx: number, cy: number): readonly number[] => [round, y, drift, deep, cx * w, cy * h, u0 + (0.5 + cx * 0.5) / across, v0 + (0.5 - cy * 0.5) / down];
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) out.push(...corner(cx, cy));
    }
  };
  row(11, 0.16, 0.06, 0.03, 0.0005, 0.45, 0.4);
  row(7, 0.26, 0.15, 0.06, 0.0009, 0.18, 1.7);
  row(4, 0.36, 0.29, 0.08, 0.0014, 0.03, 2.9);
  return new Float32Array(out);
}

/** Everything the renderer makes for itself: programs, patterns and its own sheets. Made again after a lost context. */
class Kit {
  readonly shape: Program;
  readonly ground: Program;
  readonly sea: Program;
  readonly sky: Program;
  readonly cloud: Program;
  readonly board: Program;
  readonly mask: Program;
  readonly scene: WebGLBuffer;
  readonly stride: number;
  /** How finely the card keeps pictures seen almost edge on, as the road is. */
  readonly slant: number;
  readonly seaVao: WebGLVertexArrayObject;
  readonly seaCount: number;
  readonly cloudVao: WebGLVertexArrayObject;
  readonly cloudCount: number;
  readonly boardVao: WebGLVertexArrayObject;
  readonly boardBuffer: WebGLBuffer;
  readonly maskVao: WebGLVertexArrayObject;
  readonly maskBuffer: WebGLBuffer;
  readonly bareVao: WebGLVertexArrayObject;
  readonly #gl: Gl;
  readonly #buffers: WebGLBuffer[] = [];
  readonly #textures: WebGLTexture[] = [];
  readonly #chores: { readonly unit: number; readonly painting: Painting }[] = [];
  #ready = false;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.slant = finestSlant(gl);
    this.shape = new Program(gl, SHAPE_VERTEX, SHAPE_FRAGMENT);
    this.ground = new Program(gl, SHAPE_VERTEX, GROUND_FRAGMENT);
    this.sea = new Program(gl, SEA_VERTEX, SEA_FRAGMENT);
    this.sky = new Program(gl, SKY_VERTEX, SKY_FRAGMENT);
    this.cloud = new Program(gl, CLOUD_VERTEX, CLOUD_FRAGMENT);
    this.board = new Program(gl, BOARD_VERTEX, BOARD_FRAGMENT);
    this.mask = new Program(gl, MASK_VERTEX, MASK_FRAGMENT);

    const sheet = seaSheet();
    this.seaVao = this.#sheet([[2, 0]], 8, sheet.points);
    this.seaCount = sheet.indices.length;
    const indices = gl.createBuffer();
    this.#buffers.push(indices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sheet.indices, gl.STATIC_DRAW);
    const clouds = cloudBank();
    this.cloudVao = this.#sheet([[4, 0], [4, 16]], CLOUD_FLOATS * 4, clouds);
    this.cloudCount = clouds.length / CLOUD_FLOATS;
    this.boardVao = this.#sheet([[3, 0], [2, 12]], BOARD_FLOATS * 4, new Float32Array(BOARD_FLOATS * 4));
    this.boardBuffer = this.#buffers.at(-1) ?? gl.createBuffer();
    this.maskVao = this.#sheet([[2, 0]], 8, new Float32Array(MASK_POINTS * 2));
    this.maskBuffer = this.#buffers.at(-1) ?? gl.createBuffer();
    this.bareVao = gl.createVertexArray();
    gl.bindVertexArray(null);

    this.scene = gl.createBuffer();
    const align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT) as number;
    this.stride = Math.ceil((SCENE_FLOATS * 4) / align) * align;

    for (const [unit, make, paint] of [[UNITS.uSwell, swellTexture, paintSwell], [UNITS.uGrain, grainTexture, paintGrain], [UNITS.uClouds, cloudTexture, paintClouds], [UNITS.uRooms, roomTexture, paintRooms]] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      this.#textures.push(make(gl, this.slant));
      this.#chores.push({ unit, painting: paint(gl) });
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DITHER);
  }

  get #programs(): readonly Program[] {
    return [this.shape, this.ground, this.sea, this.sky, this.cloud, this.board, this.mask];
  }

  /** Whether it can draw; the browser takes a moment to build the programs. Throws if it cannot build them. */
  get ready(): boolean {
    if (this.#ready || !this.#programs.every((program) => program.built)) return this.#ready;
    for (const program of this.#programs) program.finish(SCENE_BLOCK, UNITS);
    this.#ready = true;
    return true;
  }

  /** Paints a little more of the patterns; true once they are all done. */
  tend(): boolean {
    const gl = this.#gl;
    const [chore] = this.#chores;
    if (chore === undefined) return true;
    gl.activeTexture(gl.TEXTURE0 + chore.unit);
    if (chore.painting.next().done === true) this.#chores.shift();
    gl.activeTexture(gl.TEXTURE0);
    return this.#chores.length === 0;
  }

  #sheet(parts: readonly (readonly [size: number, offset: number])[], stride: number, points: Float32Array): WebGLVertexArrayObject {
    const gl = this.#gl;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    this.#buffers.push(buffer);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    parts.forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    });
    return vao;
  }

  delete(): void {
    const gl = this.#gl;
    for (const program of this.#programs) program.delete();
    for (const buffer of [...this.#buffers, this.scene]) gl.deleteBuffer(buffer);
    for (const texture of this.#textures) gl.deleteTexture(texture);
    for (const vao of [this.seaVao, this.cloudVao, this.boardVao, this.maskVao, this.bareVao]) gl.deleteVertexArray(vao);
  }
}

/**
 * The car view's renderer. Give it the world once, hand it meshes and pictures as they are built, and call `draw` every
 * frame. A mesh or picture is of no more use once the browser has taken the graphics card away: make them again when
 * `onRestored` is called. Until then drawing does nothing.
 */
export class DriveRenderer {
  /** Called when the browser takes the graphics card away. */
  onLost: (() => void) | null = null;
  /** Called when it is back and meshes and pictures can be made again; the world is remembered. */
  onRestored: (() => void) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #gl: Gl;
  #kit: Kit | null;
  #epoch = 0;
  readonly #held = new Set<HeldMesh | HeldPicture>();
  #world: DriveWorld | null = null;
  #map: readonly WebGLTexture[] = [];

  #cssW = 1;
  #cssH = 1;
  #ratio = 1;
  readonly #sharpness = new Sharpness();
  #drawnAt = -Infinity;

  readonly #light = new Float32Array(SCENE_FLOATS);
  #scene: Float32Array;
  readonly #city = new Sighted<HeldMesh>();
  readonly #things = new Sighted<Placed>();
  readonly #ground = new Sighted<GroundPatch>();
  readonly #boards = new Sighted<Board>();
  #boardPoints = new Float32Array(BOARD_FLOATS * 4 * 32);
  readonly #maskPoints = new Float32Array(MASK_POINTS * 2);

  readonly #lost = (e: Event): void => {
    // Without this the browser never gives it back.
    e.preventDefault();
    this.#kit = null;
    this.#held.clear();
    this.#map = [];
    this.#epoch++;
    this.onLost?.();
  };

  readonly #restored = (): void => {
    try {
      this.#kit = new Kit(this.#gl);
    } catch (error) {
      reportError(error);
      return;
    }
    if (this.#world !== null) this.world(this.#world);
    this.onRestored?.();
  };

  private constructor(canvas: HTMLCanvasElement, gl: Gl) {
    this.#canvas = canvas;
    this.#gl = gl;
    this.#kit = new Kit(gl);
    this.#scene = new Float32Array((this.#kit.stride / 4) * (1 + MOST_MIRRORS));
    canvas.addEventListener('webglcontextlost', this.#lost);
    canvas.addEventListener('webglcontextrestored', this.#restored);
  }

  /** Starts drawing on a canvas, or returns null where the browser or the device cannot draw in 3D. */
  static create(canvas: HTMLCanvasElement): DriveRenderer | null {
    const gl = openGl(canvas);
    if (gl === null) return null;
    try {
      return new DriveRenderer(canvas, gl);
    } catch (error) {
      reportError(error);
      return null;
    }
  }

  /** Takes what never changes while driving. Call it before the first `draw`. */
  world(w: DriveWorld): void {
    const gl = this.#gl;
    this.#world = w;
    for (const texture of this.#map) gl.deleteTexture(texture);
    const kinds = [UNITS.uKinds, (): WebGLTexture => gridTexture(gl, w.kinds, w.width, w.height, 1, false)] as const;
    const sea = [UNITS.uSea, (): WebGLTexture => colourTexture(gl, w.sea)] as const;
    const shore = [UNITS.uShore, (): WebGLTexture => shoreTexture(gl, w.kinds, w.width, w.height, w.coast)] as const;
    this.#map = [kinds, sea, shore].map(([unit, make]) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      return make();
    });
    gl.activeTexture(gl.TEXTURE0);
    for (const held of this.#held) if (held instanceof HeldMesh) held.wet = null;
  }

  /**
   * Fits the picture to the canvas's size on the page, in CSS pixels, and the screen's pixels to each of them. It sets
   * the canvas's own width and height as it draws, so nobody else should.
   */
  resize(cssW: number, cssH: number, pixelRatio: number): void {
    this.#cssW = Math.max(1, cssW);
    this.#cssH = Math.max(1, cssH);
    this.#ratio = Math.max(0.5, Math.min(MOST_PIXELS, pixelRatio));
  }

  /** Hands a mesh to the graphics card. */
  mesh(data: MeshData): GpuMesh {
    const held = new HeldMesh(this.#gl, data, this.#epoch);
    this.#held.add(held);
    return held;
  }

  /** Hands a painted canvas to the graphics card; the canvas itself is not needed afterwards. */
  picture(canvas: HTMLCanvasElement): GpuPicture {
    const held = new HeldPicture(this.#gl, canvas, this.#kit?.slant ?? 1, this.#epoch);
    this.#held.add(held);
    return held;
  }

  /** Lets go of a mesh or a picture. */
  free(x: GpuMesh | GpuPicture): void {
    if ((x instanceof HeldMesh || x instanceof HeldPicture) && this.#held.delete(x)) x.delete(this.#gl);
  }

  /**
   * Does a few milliseconds of the work put off at the start and returns true once there is none left. `draw` does it
   * too, so this only helps to have it done before the view is first shown.
   */
  prepare(): boolean {
    const kit = this.#kit;
    if (kit === null || this.#gl.isContextLost() || !this.#isReady(kit)) return false;
    return kit.tend();
  }

  /** Draws one frame, mirrors and all. */
  draw(frame: DriveFrame): void {
    const gl = this.#gl;
    const kit = this.#kit;
    if (kit === null || this.#map.length === 0 || gl.isContextLost()) return;
    const now = performance.now();
    const gap = now - this.#drawnAt;
    this.#drawnAt = now;
    const ready = this.#isReady(kit);
    const settled = ready && kit.tend();
    this.#fit(settled ? this.#sharpness.frame(gap) : this.#sharpness.share);
    this.#follow(lightFor(frame.daylight, frame.raining), settled, gap / 1000);
    if (!ready) {
      const haze = at('uHaze');
      gl.clearColor(this.#light[haze] ?? 0, this.#light[haze + 1] ?? 0, this.#light[haze + 2] ?? 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    const pixels = this.#canvas.width / this.#cssW;
    const mirrors = Math.min(frame.mirrors.length, MOST_MIRRORS);
    const main = lensFor(frame.eye, frame.fov, frame.horizon, this.#cssW, this.#cssH);
    const lenses: Lens[] = [main];
    this.#tell(kit, 0, frame, main, (this.#canvas.width / 2) * main.across);
    for (let i = 0; i < mirrors; i++) {
      const mirror = frame.mirrors[i];
      if (mirror === undefined) break;
      const { glass } = mirror;
      const lens = lensFor(mirror.eye, mirror.fov, MIRROR_HORIZON, Math.max(1, glass.w), Math.max(1, glass.h), true);
      lenses.push(lens);
      this.#tell(kit, i + 1, frame, lens, ((glass.w * pixels) / 2) * Math.abs(lens.across));
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, kit.scene);
    gl.bufferData(gl.UNIFORM_BUFFER, this.#scene, gl.STREAM_DRAW);

    const reach = Math.max(DETAIL_REACH.least, Math.min(DETAIL_REACH.most, ((this.#canvas.width / 2) * main.across) / DETAIL_PIXELS));
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.#pass(kit, 0, frame, main, Infinity, reach, null);
    gl.enable(gl.SCISSOR_TEST);
    for (let i = 0; i < mirrors; i++) {
      const mirror = frame.mirrors[i];
      const lens = lenses[i + 1];
      if (mirror === undefined || lens === undefined || mirror.glass.w < 1 || mirror.glass.h < 1) continue;
      const { glass } = mirror;
      const [x, y, w, h] = [glass.x * pixels, gl.drawingBufferHeight - (glass.y + glass.h) * pixels, glass.w * pixels, glass.h * pixels].map(Math.round) as [number, number, number, number];
      gl.viewport(x, y, w, h);
      gl.scissor(x, y, w, h);
      this.#pass(kit, i + 1, frame, lens, MIRROR_REACH, 0, mirror);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  }

  /** Lets go of everything. The canvas can be given to `create` again. */
  destroy(): void {
    this.#canvas.removeEventListener('webglcontextlost', this.#lost);
    this.#canvas.removeEventListener('webglcontextrestored', this.#restored);
    this.onLost = null;
    this.onRestored = null;
    for (const held of this.#held) held.delete(this.#gl);
    this.#held.clear();
    for (const texture of this.#map) this.#gl.deleteTexture(texture);
    this.#map = [];
    this.#kit?.delete();
    this.#kit = null;
  }

  #fit(share: number): void {
    const scale = Math.max(Math.min(this.#ratio, 0.75), this.#ratio * share);
    const w = Math.max(1, Math.round(this.#cssW * scale));
    const h = Math.max(1, Math.round(this.#cssH * scale));
    if (this.#canvas.width !== w) this.#canvas.width = w;
    if (this.#canvas.height !== h) this.#canvas.height = h;
  }

  // Whether the programs are there to draw with. If they cannot be built, the owner is told as if the card were gone.
  #isReady(kit: Kit): boolean {
    try {
      return kit.ready;
    } catch (error) {
      reportError(error);
      this.#kit = null;
      this.onLost?.();
      return false;
    }
  }

  // Eases the light toward the hour's, or takes it at once on the first frame and after a pause. Clouds fade in when painted.
  #follow(to: Float32Array, cloudy: boolean, seconds: number): void {
    const share = seconds < 1 ? 1 - Math.exp(-seconds / LIGHT_EASES_S) : 1;
    const light = this.#light;
    const clouds = at('uPuff') + 3;
    for (let i = 0; i < light.length; i++) light[i] = (light[i] ?? 0) + ((i === clouds && !cloudy ? 0 : (to[i] ?? 0)) - (light[i] ?? 0)) * share;
  }

  // Writes down the shared numbers for one way of looking.
  #tell(kit: Kit, view: number, frame: DriveFrame, lens: Lens, perTangent: number): void {
    const start = (kit.stride / 4) * view;
    const scene = this.#scene;
    scene.set(this.#light, start);
    const set = (name: SceneField, a: number, b: number, c: number, d: number): void => {
      const i = start + at(name);
      scene[i] = a;
      scene[i + 1] = b;
      scene[i + 2] = c;
      scene[i + 3] = d;
    };
    const { eye } = frame;
    const [cos, sin] = [Math.cos(frame.heading), Math.sin(frame.heading)];
    const lamps = this.#light[at('uTint') + 3] ?? 0;
    set('uEye', lens.x, lens.y, lens.z, frame.seconds);
    set('uAhead', lens.aheadX, lens.aheadY, lens.cosRoll, lens.sinRoll);
    set('uLens', lens.across, lens.up, lens.shift, frame.near ?? NEAR);
    set('uLamp', eye.x + cos * LAMPS_AHEAD, eye.y + sin * LAMPS_AHEAD, cos, sin);
    set('uBeam', ...LAMP_LIGHT, frame.headlights ? 0.15 + lamps * 1.2 : 0);
    const world = this.#world;
    if (world !== null) set('uMap', world.width, world.height, 1 / world.sea.width, 1 / world.sea.height);
    set('uPage', perTangent, this.#light[at('uPage') + 1] ?? 0, 0, 0);
  }

  // Finds what one way of looking has in view, nearest first.
  #look(frame: DriveFrame, lens: Lens, reach: number): void {
    const epoch = this.#epoch;
    this.#city.clear();
    this.#things.clear();
    this.#ground.clear();
    this.#boards.clear();
    const seen = (box: MeshData['box']): number => sighting(lens, box.x0, box.y0, box.x1, box.y1, box.top);
    for (const mesh of frame.city) {
      if (!(mesh instanceof HeldMesh) || mesh.epoch !== epoch) continue;
      const far = seen(mesh.box);
      if (far < reach) this.#city.add(mesh, far);
    }
    for (const thing of frame.things) {
      const { mesh, x, y, z, scale } = thing;
      if (!(mesh instanceof HeldMesh) || mesh.epoch !== epoch || thing.alpha <= 0) continue;
      const { x0, y0, x1, y1, top } = mesh.box;
      const round = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1))) * scale;
      const far = sighting(lens, x - round, y - round, x + round, y + round, z + top * scale);
      if (far < reach) this.#things.add(thing, far);
    }
    for (const patch of frame.ground) {
      if (!(patch.mesh instanceof HeldMesh) || patch.mesh.epoch !== epoch || !(patch.picture instanceof HeldPicture) || patch.picture.epoch !== epoch) continue;
      const far = seen(patch.mesh.box);
      if (far < reach) this.#ground.add(patch, far);
    }
    for (const board of frame.boards) {
      if (!(board.picture instanceof HeldPicture) || board.picture.epoch !== epoch) continue;
      const [a, b, c, d] = board.corners;
      // Its back is never seen. It faces the way its top edge turned into its left edge points.
      const [rx, ry, rz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [dx, dy, dz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const faces = (ry * dz - rz * dy) * (lens.x - a[0]) + (rz * dx - rx * dz) * (lens.y - a[1]) + (rx * dy - ry * dx) * (lens.z - a[2]);
      if (faces <= 0) continue;
      const far = sighting(lens, Math.min(a[0], b[0], c[0], d[0]), Math.min(a[1], b[1], c[1], d[1]), Math.max(a[0], b[0], c[0], d[0]), Math.max(a[1], b[1], c[1], d[1]), Math.max(a[2], b[2]));
      if (far < reach) this.#boards.add(board, far);
    }
  }

  // Whether a piece of ground has water on it or beside it, over which its picture is see-through.
  #isWet(mesh: HeldMesh): boolean {
    const world = this.#world;
    if (mesh.wet !== null || world === null) return mesh.wet ?? true;
    const { none, water } = GROUND_KINDS;
    const { x0, y0, x1, y1 } = mesh.box;
    mesh.wet = false;
    for (let r = Math.floor(y0) - 1; r <= y1 && !mesh.wet; r++) {
      for (let c = Math.floor(x0) - 1; c <= x1 && !mesh.wet; c++) {
        const kind = c < 0 || r < 0 || c >= world.width || r >= world.height ? none : world.kinds[r * world.width + c];
        mesh.wet = kind === none || kind === water;
      }
    }
    return mesh.wet;
  }

  // Closes off what lies in a mirror's box but outside its glass, so that the picture already there stays.
  #closeOff(kit: Kit, { glass, corners }: Mirror): void {
    if (corners === null) return;
    const gl = this.#gl;
    const at = this.#maskPoints;
    for (let i = 0; i < MASK_POINTS / 2; i++) {
      const [x, y] = corners[i % 4] ?? [0, 0];
      const [outX, outY] = [i % 4 === 1 || i % 4 === 2 ? 1 : -1, i % 4 < 2 ? 1 : -1];
      // A pixel and a half wider than the glass, whose edge is under the mirror's frame.
      at.set([outX * 1.1, outY * 1.1, ((x - glass.x) / glass.w) * 2 - 1 + (outX * 3) / glass.w, 1 - ((y - glass.y) / glass.h) * 2 + (outY * 3) / glass.h], i * 4);
    }
    kit.mask.use();
    gl.bindVertexArray(kit.maskVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, kit.maskBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, at, gl.STREAM_DRAW);
    gl.colorMask(false, false, false, false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, MASK_POINTS);
    gl.colorMask(true, true, true, true);
  }

  #pass(kit: Kit, view: number, frame: DriveFrame, lens: Lens, reach: number, details: number, mirror: Mirror | null): void {
    const gl = this.#gl;
    gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, kit.scene, view * kit.stride, SCENE_FLOATS * 4);
    this.#look(frame, lens, reach);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    // The sky covers all that nothing else does, so a mirror that hangs aslant need not be cleared of colour first.
    gl.clear(mirror === null || mirror.corners === null ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.DEPTH_BUFFER_BIT);
    if (mirror !== null) this.#closeOff(kit, mirror);

    const show = this.#shapes(kit);
    show(1, 0);
    this.#stand(kit, null);
    for (const mesh of this.#city.items) this.#run(mesh, 0, mesh.solid);
    this.#eachThing(kit, (mesh) => { this.#run(mesh, 0, mesh.solid); });
    if (details > 0) {
      // Their own edges thin them out in the distance, so that nothing pops in or out.
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      show(1, details);
      this.#stand(kit, null);
      this.#city.items.forEach((mesh, i) => {
        if ((this.#city.far[i] ?? 0) < details) this.#run(mesh, mesh.solid, mesh.fine);
      });
      this.#eachThing(kit, (mesh, far) => { if (far < details) this.#run(mesh, mesh.solid, mesh.fine); });
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }

    this.#groundPass(kit, 0.98, 2, false);
    kit.sea.use();
    gl.bindVertexArray(kit.seaVao);
    gl.drawElements(gl.TRIANGLES, kit.seaCount, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.BLEND);
    this.#groundPass(kit, 0.04, 0.98, true);

    gl.depthMask(false);
    gl.disable(gl.BLEND);
    kit.sky.use();
    gl.bindVertexArray(kit.bareVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    kit.cloud.use();
    gl.bindVertexArray(kit.cloudVao);
    gl.drawArrays(gl.TRIANGLES, 0, kit.cloudCount);

    gl.depthMask(true);
    this.#boardPass(kit);
    this.#fadedPass(kit);
    gl.depthMask(false);
    this.#clearPass(kit);
    gl.depthMask(true);
  }

  #shapes(kit: Kit): (solid: number, details: number) => void {
    kit.shape.use();
    const place = kit.shape.at('uShow');
    return (solid, details) => { this.#gl.uniform2f(place, solid, details); };
  }

  // Where the next shapes stand: their own place, or the world's for null.
  #stand(kit: Kit, thing: Placed | null): void {
    const gl = this.#gl;
    if (thing === null) {
      gl.uniform4f(kit.shape.at('uPlace'), 0, 0, 0, 1);
      gl.uniform3f(kit.shape.at('uTurn'), 1, 0, 0);
      this.#hold(kit, null);
      return;
    }
    gl.uniform4f(kit.shape.at('uPlace'), thing.x, thing.y, thing.z, thing.scale);
    gl.uniform3f(kit.shape.at('uTurn'), Math.cos(thing.heading), Math.sin(thing.heading), 0);
    this.#hold(kit, thing.pose ?? null);
  }

  // How the flat figures of the next shapes are held; null for as they were made.
  #hold(kit: Kit, pose: FigurePose | null): void {
    const gl = this.#gl;
    if (pose === null) {
      gl.uniform4f(kit.shape.at('uPose'), 1, 0, 0, 1);
      gl.uniform2f(kit.shape.at('uShift'), 0, 0);
      return;
    }
    const [c, s] = [Math.cos(pose.lean), Math.sin(pose.lean)];
    gl.uniform4f(kit.shape.at('uPose'), c * pose.wide, -s * pose.wide, s * pose.tall, c * pose.tall);
    gl.uniform2f(kit.shape.at('uShift'), pose.across, pose.up);
  }

  #run(mesh: HeldMesh, from: number, count: number): void {
    if (count === 0) return;
    const gl = this.#gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
  }

  // Runs something for every car, person and ship that is not half faded.
  #eachThing(kit: Kit, run: (mesh: HeldMesh, far: number) => void): void {
    this.#things.items.forEach((thing, i) => {
      if (isFaded(thing) || !(thing.mesh instanceof HeldMesh)) return;
      this.#stand(kit, thing);
      run(thing.mesh, this.#things.far[i] ?? 0);
    });
  }

  // The ground's opaque parts first, so the sea is only worked out where it shows; then the soft edges over it.
  #groundPass(kit: Kit, from: number, upTo: number, edges: boolean): void {
    const gl = this.#gl;
    kit.ground.use();
    gl.uniform4f(kit.ground.at('uPlace'), 0, 0, 0, 1);
    gl.uniform3f(kit.ground.at('uTurn'), 1, 0, SINK.ground);
    gl.uniform2f(kit.ground.at('uKeep'), from, upTo);
    for (const patch of this.#ground.items) {
      const { mesh, picture } = patch;
      if (!(mesh instanceof HeldMesh) || !(picture instanceof HeldPicture)) continue;
      const solid = mesh.solid + mesh.fine;
      if (edges && mesh.clear === 0 && !this.#isWet(mesh)) continue;
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      gl.uniform3f(kit.ground.at('uPatch'), patch.x0, patch.y0, 1 / patch.size);
      this.#run(mesh, 0, solid);
      if (!edges || mesh.clear === 0) continue;
      gl.depthMask(false);
      gl.uniform2f(kit.ground.at('uKeep'), 0.004, 2);
      this.#run(mesh, solid, mesh.clear);
      gl.uniform2f(kit.ground.at('uKeep'), from, upTo);
      gl.depthMask(true);
    }
  }

  #boardPass(kit: Kit): void {
    const gl = this.#gl;
    const boards = this.#boards.items;
    if (boards.length === 0) return;
    const floats = boards.length * 4 * BOARD_FLOATS;
    if (this.#boardPoints.length < floats) this.#boardPoints = new Float32Array(floats * 2);
    const points = this.#boardPoints;
    let i = 0;
    for (const board of boards) {
      board.corners.forEach((corner, k) => {
        points[i++] = corner[0];
        points[i++] = corner[1];
        points[i++] = corner[2];
        points[i++] = k === 1 || k === 2 ? 1 : 0;
        points[i++] = k < 2 ? 0 : 1;
      });
    }
    kit.board.use();
    gl.bindVertexArray(kit.boardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, kit.boardBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STREAM_DRAW, 0, floats);
    for (let b = boards.length - 1; b >= 0; b--) {
      const picture = boards[b]?.picture;
      if (!(picture instanceof HeldPicture)) continue;
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      gl.drawArrays(gl.TRIANGLE_FAN, b * 4, 4);
    }
  }

  // Things half faded in or out: first only how near they are, then their colours once, so their far sides stay hidden.
  #fadedPass(kit: Kit): void {
    if (!this.#things.items.some(isFaded)) return;
    const gl = this.#gl;
    const show = this.#shapes(kit);
    this.#things.items.forEach((thing) => {
      if (!isFaded(thing) || !(thing.mesh instanceof HeldMesh)) return;
      this.#stand(kit, thing);
      show(thing.alpha, 0);
      const solid = thing.mesh.solid + thing.mesh.fine;
      gl.colorMask(false, false, false, false);
      this.#run(thing.mesh, 0, solid);
      gl.colorMask(true, true, true, true);
      this.#run(thing.mesh, 0, solid);
    });
  }

  // See-through shapes, furthest first.
  #clearPass(kit: Kit): void {
    const show = this.#shapes(kit);
    show(1, 0);
    this.#stand(kit, null);
    for (let i = this.#city.items.length - 1; i >= 0; i--) {
      const mesh = this.#city.items[i];
      if (mesh !== undefined) this.#run(mesh, mesh.solid + mesh.fine, mesh.clear);
    }
    for (let i = this.#things.items.length - 1; i >= 0; i--) {
      const thing = this.#things.items[i];
      if (thing === undefined || !(thing.mesh instanceof HeldMesh) || thing.mesh.clear === 0) continue;
      this.#stand(kit, thing);
      show(thing.alpha, 0);
      this.#run(thing.mesh, thing.mesh.solid + thing.mesh.fine, thing.mesh.clear);
    }
  }
}
