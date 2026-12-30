// The pictures the sun's shadows are read from: how near to the sun everything lies, seen from it. What stands still is
// drawn once, finely round the eye and coarsely for the whole city, and cars and people again in every frame. A plan of
// how high everything stands is kept beside them, for the soft shade in corners, under eaves and down narrow streets.
import { LEAF_COVER } from './foliageShader.js';
import { Program } from './gl.js';
import { HeldSculpt, reachOf, type Sculpted } from './sculptPass.js';
import { SCULPT_CAST_FRAGMENT, SCULPT_CAST_VERTEX } from './sculptShader.js';
import { HEIGHT_PLAN, SUN_LAYERS, SUN_MAP, SUN_SPANS } from './sunShader.js';
import type { MeshData, Placed, V3 } from './types.js';

type Gl = WebGL2RenderingContext;

/** The light's own axes, each one tile long: across its picture, up it, and toward the sun. */
export interface SunAxes {
  readonly across: V3;
  readonly rise: V3;
  readonly toward: V3;
}

/** A mesh as shadows are drawn from it: its box, how many indices each of its lists has, and where its vertices are. */
export interface Caster {
  readonly box: MeshData['box'];
  readonly solid: number;
  readonly fine: number;
  readonly clear: number;
  readonly leaf: number;
  readonly vao: WebGLVertexArrayObject;
}

/** Something that moves and throws a shadow. */
export interface MovingCaster extends Placed {
  readonly mesh: Placed['mesh'] & Caster;
}

// How far ahead of the eye the fine picture has its middle, and how far that may be off before it is drawn again.
const LEAD = 7;
const STRAY = 5;
// Seconds the shadows take to come or go when the sun has jumped to another hour's place.
const FADE_S = 0.35;
// How far the fronts of things are pushed back from the sun, by their slant and in the picture's own steps.
const SETBACK = [1.4, 3] as const;
// Things less solid than this throw no shadow.
const SOLID = 0.35;
// Models throw theirs from the level of detail they have when this many pixels tall.
const CAST_PIXELS = 100;
const OVERHEAD: SunAxes = { across: [1, 0, 0], rise: [0, 1, 0], toward: [0, 0, 1] };

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The axes of the light of a sun that stands `round` the horizon, in radians from east over south, and `height` over it. */
export function sunAxes(round: number, height: number): SunAxes {
  const [c, s] = [Math.cos(round), Math.sin(round)];
  const [flat, up] = [Math.cos(height), Math.sin(height)];
  return { across: [-s, c, 0], rise: [-c * up, -s * up, flat], toward: [c * flat, s * flat, up] };
}

/** Where a place lies along the light's axes. */
export const alongSun = (axes: SunAxes, p: V3): V3 => [dot(axes.across, p), dot(axes.rise, p), dot(axes.toward, p)];

/** The middle of a picture as near to `middle` as its dots allow, so that they fall on the same spots wherever it is drawn. */
export function onDots(middle: V3, span: V3): V3 {
  const [across, up] = [span[0] / SUN_MAP, span[1] / SUN_MAP];
  return [Math.round(middle[0] / across) * across, Math.round(middle[1] / up) * up, middle[2]];
}

/** The middle of the whole city's picture, for a city of this many tiles, whose towers reach further up than anything goes down. */
export const cityMiddle = (axes: SunAxes, width: number, height: number): V3 => onDots(alongSun(axes, [width / 2, height / 2, HEIGHT_PLAN.high * 0.4]), SUN_SPANS.whole);

/** Whether anything in a box can throw a shadow into a picture with this middle and span. */
export function reaches(axes: SunAxes, middle: V3, span: V3, box: MeshData['box']): boolean {
  const ends = (axis: V3): readonly [number, number] => {
    let [least, most] = [0, 0];
    for (const [k, from, to] of [[axis[0], box.x0, box.x1], [axis[1], box.y0, box.y1], [axis[2], 0, box.top]] as const) {
      least += Math.min(k * from, k * to);
      most += Math.max(k * from, k * to);
    }
    return [least, most];
  };
  return ([[axes.across, 0], [axes.rise, 1]] as const).every(([axis, i]) => {
    const [least, most] = ends(axis);
    return most > middle[i] - span[i] / 2 && least < middle[i] + span[i] / 2;
  });
}

const CAST_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aOffset;
layout(location = 3) in vec4 aTraits;
uniform vec4 uPlace;
uniform vec3 uTurn;
uniform vec4 uPose;
uniform vec2 uShift;
// The light's axes, the picture's middle along them, and how much it takes in.
uniform mat3 uAxes;
uniform vec3 uMiddle;
uniform vec3 uSpan;
// Whether it is greenery, and how much of that is left out.
uniform vec2 uLeaves;
out vec2 vSpot;
flat out float vLayer;
out float vHigh;

void main() {
  vec3 at = aAt * uPlace.w;
  at = vec3(at.x * uTurn.x - at.y * uTurn.y, at.x * uTurn.y + at.y * uTurn.x, at.z) + uPlace.xyz;
  bool made = aTraits.y > 0.01 && aTraits.y < 0.95;
  if (uLeaves.x == 0.0 && !made) {
    // Flat figures turn to the sun as they do to the eye.
    vec2 way = -uAxes[2].xy / max(length(uAxes[2].xy), 1e-4);
    vec2 held = mat2(uPose.xy, uPose.zw) * aOffset.xy + (aAt == vec3(0.0) ? uShift : vec2(0.0));
    at.xy += vec2(-way.y, way.x) * held.x * uPlace.w;
    at.z += held.y * uPlace.w;
  }
  vec3 q = (vec3(dot(at, uAxes[0]), dot(at, uAxes[1]), dot(at, uAxes[2])) - uMiddle) / uSpan;
  // Whatever lies nearer to the sun than the picture reaches still throws its shadow.
  gl_Position = vec4(q.xy * 2.0, clamp(-q.z * 2.0, -1.0, 1.0), 1.0);
  if (uLeaves.x > 0.0 && fract(aOffset.z) > uLeaves.y) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  vSpot = aOffset.xy;
  vLayer = floor(aOffset.z);
  vHigh = at.z * ${String(1 / HEIGHT_PLAN.high)};
}
`;

const CAST_FRAGMENT = `#version 300 es
precision mediump float;
in float vHigh;
out vec4 oHigh;

void main() {
  oHigh = vec4(vHigh);
}
`;

const CAST_LEAVES = `#version 300 es
precision highp float;
precision highp sampler2DArray;
${LEAF_COVER}
in vec2 vSpot;
flat in float vLayer;
in float vHigh;
out vec4 oHigh;

void main() {
  if (leafOn(vSpot, vLayer).a < 0.5) discard;
  oHigh = vec4(vHigh);
}
`;

/** One of the pictures, and which meshes are in it already, with or without their leaves. */
interface Sheet {
  readonly layer: number;
  readonly span: V3;
  readonly leaves: number;
  readonly fine: boolean;
  middle: V3 | null;
  readonly drawn: Map<Caster, boolean>;
}

const sheet = (layer: number, span: V3, leaves: number, fine: boolean): Sheet => ({ layer, span, leaves, fine, middle: null, drawn: new Map() });

/** What the shaders are told of the shadows in a frame. */
export interface SunState {
  readonly axes: SunAxes;
  readonly nearby: V3;
  readonly whole: V3;
  /** How much of them shows, from 0 to 1. */
  readonly share: number;
}

/** Draws the shadows' pictures, which lie on texture units of their own. */
export class SunShadows {
  readonly #gl: Gl;
  readonly #solid: Program;
  readonly #leaf: Program;
  readonly #sculpt: Program;
  readonly #map: WebGLTexture;
  readonly #plan: WebGLTexture;
  readonly #targets: readonly WebGLFramebuffer[];
  readonly #overhead: WebGLFramebuffer;
  readonly #size: readonly [number, number];
  readonly #unit: number;
  readonly #nearby = sheet(SUN_LAYERS.nearby, SUN_SPANS.nearby, 1, true);
  readonly #whole = sheet(SUN_LAYERS.whole, SUN_SPANS.whole, 0.6, false);
  readonly #heights: Sheet;
  #axes: SunAxes | null = null;
  #share = 0;
  // Whether the live picture is anything but a copy of the one of what stands still.
  #moved = true;
  #ready = false;

  /** `width` and `height` are the city's, in tiles; `units` the texture units its two pictures are read from. */
  constructor(gl: Gl, width: number, height: number, units: { readonly sun: number; readonly heights: number }) {
    this.#gl = gl;
    this.#unit = gl.TEXTURE0 + units.heights;
    this.#solid = new Program(gl, CAST_VERTEX, CAST_FRAGMENT);
    this.#leaf = new Program(gl, CAST_VERTEX, CAST_LEAVES);
    this.#sculpt = new Program(gl, SCULPT_CAST_VERTEX, SCULPT_CAST_FRAGMENT);
    this.#heights = sheet(0, [width, height, HEIGHT_PLAN.high * 2], 1, false);
    this.#heights.middle = [width / 2, height / 2, 0];
    this.#size = [width * HEIGHT_PLAN.px, height * HEIGHT_PLAN.px];

    gl.activeTexture(gl.TEXTURE0 + units.sun);
    this.#map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.#map);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, SUN_MAP, SUN_MAP, Object.keys(SUN_LAYERS).length);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, gl.LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, way, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.#targets = Object.values(SUN_LAYERS).map((layer) => {
      const target = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.#map, 0, layer);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      return target;
    });

    gl.activeTexture(this.#unit);
    this.#plan = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#plan);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(...this.#size))) + 1, gl.R8, ...this.#size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
    this.#overhead = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#overhead);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#plan, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Whether its programs are built, once told which texture units they read. Throws if the browser cannot build them. */
  isReady(block: string, units: Readonly<Record<string, number>>): boolean {
    const programs = [this.#solid, this.#leaf, this.#sculpt];
    if (this.#ready || !programs.every((program) => program.built)) return this.#ready;
    for (const program of programs) program.finish(block, units);
    this.#ready = true;
    return true;
  }

  /**
   * Draws whatever is new, for an eye that looks along `heading`. `sun` is null while it throws no shadows. `leafy` says
   * whether the leaves can be drawn yet; until then trees throw none. Leaves the page's own target bound.
   */
  follow(eye: { readonly x: number; readonly y: number; readonly heading: number }, city: readonly Caster[], things: Iterable<MovingCaster>, models: Iterable<Sculpted>, sun: SunAxes | null, leafy: boolean, seconds: number): void {
    const gl = this.#gl;
    gl.disable(gl.BLEND);
    this.#plot(city, leafy);
    if (sun !== null) this.#shine(eye, city, things, models, sun, leafy, seconds);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** What the shaders are to know, or null while there are no shadows to show. */
  get state(): SunState | null {
    const [axes, nearby, whole] = [this.#axes, this.#nearby.middle, this.#whole.middle];
    return axes === null || nearby === null || whole === null || this.#share <= 0 ? null : { axes, nearby, whole, share: this.#share };
  }

  delete(): void {
    const gl = this.#gl;
    this.#solid.delete();
    this.#leaf.delete();
    this.#sculpt.delete();
    for (const target of [...this.#targets, this.#overhead]) gl.deleteFramebuffer(target);
    gl.deleteTexture(this.#map);
    gl.deleteTexture(this.#plan);
  }

  // Adds what is new to the plan of heights, where the highest at every spot stays.
  #plot(city: readonly Caster[], leafy: boolean): void {
    const plan = this.#heights;
    if (!this.#lacks(plan, city, leafy)) return;
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#overhead);
    gl.viewport(0, 0, ...this.#size);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.#add(plan, OVERHEAD, city, leafy);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(this.#unit);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }

  #shine(eye: { readonly x: number; readonly y: number; readonly heading: number }, city: readonly Caster[], things: Iterable<MovingCaster>, models: Iterable<Sculpted>, sun: SunAxes, leafy: boolean, seconds: number): void {
    const gl = this.#gl;
    // The old hour's shadows go before the new one's come.
    const jumped = this.#axes !== sun;
    this.#share = Math.max(0, Math.min(1, this.#share + ((jumped ? -1 : 1) * Math.min(seconds, 0.1)) / FADE_S));
    if (jumped && this.#share <= 0) {
      this.#axes = sun;
      this.#nearby.middle = null;
      this.#whole.middle = null;
    }
    const axes = this.#axes;
    if (axes === null) return;
    gl.viewport(0, 0, SUN_MAP, SUN_MAP);
    gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(...SETBACK);

    const plan = this.#heights.span;
    if (this.#whole.middle === null) this.#begin(this.#whole, cityMiddle(axes, plan[0], plan[1]));
    const wanted = alongSun(axes, [eye.x + Math.cos(eye.heading) * LEAD, eye.y + Math.sin(eye.heading) * LEAD, 0]);
    const held = this.#nearby.middle;
    if (held === null || Math.hypot(wanted[0] - held[0], wanted[1] - held[1]) > STRAY) this.#begin(this.#nearby, onDots(wanted, this.#nearby.span));
    for (const one of [this.#whole, this.#nearby]) {
      if (!this.#lacks(one, city, leafy)) continue;
      this.#moved = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#targets[one.layer] ?? null);
      this.#add(one, axes, city, leafy);
    }
    this.#move(axes, things, models);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  // Empties a picture and gives it a new middle.
  #begin(one: Sheet, middle: V3): void {
    const gl = this.#gl;
    one.middle = middle;
    one.drawn.clear();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#targets[one.layer] ?? null);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }

  #lacks(one: Sheet, city: readonly Caster[], leafy: boolean): boolean {
    return city.some((mesh) => one.drawn.get(mesh) !== leafy && one.drawn.get(mesh) !== true);
  }

  // Draws into a picture whichever meshes, or leaves of theirs, it does not have yet. Nothing in it is ever taken away.
  #add(one: Sheet, axes: SunAxes, city: readonly Caster[], leafy: boolean): void {
    const { middle } = one;
    if (middle === null) return;
    const [walls, leaves]: [Caster[], Caster[]] = [[], []];
    for (const mesh of city) {
      const had = one.drawn.get(mesh);
      if (had === true || had === leafy) continue;
      one.drawn.set(mesh, leafy);
      if (!reaches(axes, middle, one.span, mesh.box)) continue;
      if (had === undefined) walls.push(mesh);
      if (leafy && mesh.leaf > 0) leaves.push(mesh);
    }
    if (walls.length > 0) {
      this.#aim(this.#solid, axes, middle, one.span);
      this.#stand(this.#solid, null);
      for (const mesh of walls) this.#run(mesh, 0, mesh.solid + (one.fine ? mesh.fine : 0));
    }
    if (leaves.length > 0) {
      this.#aim(this.#leaf, axes, middle, one.span);
      this.#stand(this.#leaf, null);
      this.#gl.uniform2f(this.#leaf.at('uLeaves'), 1, one.leaves);
      for (const mesh of leaves) this.#run(mesh, mesh.solid + mesh.fine + mesh.clear, mesh.leaf);
    }
  }

  // Draws everything that moves near the eye, where it is now, into a copy of the picture of what stands there.
  #move(axes: SunAxes, things: Iterable<MovingCaster>, models: Iterable<Sculpted>): void {
    const { middle, span } = this.#nearby;
    if (middle === null) return;
    const gl = this.#gl;
    let begun = false;
    const begin = (): void => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.#targets[SUN_LAYERS.nearby] ?? null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#targets[SUN_LAYERS.live] ?? null);
      gl.blitFramebuffer(0, 0, SUN_MAP, SUN_MAP, 0, 0, SUN_MAP, SUN_MAP, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    };
    for (const thing of things) {
      const { mesh, x, y, z, scale, alpha } = thing;
      if (alpha < SOLID) continue;
      const { x0, y0, x1, y1, top } = mesh.box;
      const round = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1))) * scale;
      if (!reaches(axes, middle, span, { x0: x - round, y0: y - round, x1: x + round, y1: y + round, top: z + top * scale })) continue;
      if (!begun) {
        begin();
        begun = true;
        this.#aim(this.#solid, axes, middle, span);
      }
      this.#stand(this.#solid, thing);
      this.#run(mesh, 0, mesh.solid + mesh.fine);
    }
    let aimed = false;
    for (const thing of models) {
      const { sculpt, x, y, z, scale, alpha } = thing;
      if (alpha < SOLID || !(sculpt instanceof HeldSculpt)) continue;
      const round = reachOf(sculpt.box) * scale;
      if (!reaches(axes, middle, span, { x0: x - round, y0: y - round, x1: x + round, y1: y + round, top: z + sculpt.box.top * scale })) continue;
      if (!begun) begin();
      begun = true;
      if (!aimed) this.#aim(this.#sculpt, axes, middle, span);
      aimed = true;
      sculpt.draw(gl, this.#sculpt, thing, sculpt.levelFor(CAST_PIXELS, false), false);
    }
    if (!begun && this.#moved) begin();
    this.#moved = begun;
  }

  #aim(program: Program, { across, rise, toward }: SunAxes, middle: V3, span: V3): void {
    const gl = this.#gl;
    program.use();
    gl.uniformMatrix3fv(program.at('uAxes'), false, [...across, ...rise, ...toward]);
    gl.uniform3f(program.at('uMiddle'), ...middle);
    gl.uniform3f(program.at('uSpan'), ...span);
    gl.uniform2f(program.at('uLeaves'), 0, 1);
  }

  #stand(program: Program, thing: MovingCaster | null): void {
    const gl = this.#gl;
    gl.uniform4f(program.at('uPlace'), thing?.x ?? 0, thing?.y ?? 0, thing?.z ?? 0, thing?.scale ?? 1);
    gl.uniform3f(program.at('uTurn'), Math.cos(thing?.heading ?? 0), Math.sin(thing?.heading ?? 0), 0);
    const { lean, wide, tall, across, up } = thing?.pose ?? { lean: 0, wide: 1, tall: 1, across: 0, up: 0 };
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    gl.uniform4f(program.at('uPose'), c * wide, -s * wide, s * tall, c * tall);
    gl.uniform2f(program.at('uShift'), across, up);
  }

  #run(mesh: Caster, from: number, count: number): void {
    if (count === 0) return;
    const gl = this.#gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
  }
}
