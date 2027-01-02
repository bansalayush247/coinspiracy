// A guardian as the street sees them, on their own: the same models, the same colours and the same light by day, drawn
// small beside whatever is being picked for them. It has a graphics context of its own, let go of when it is closed.
import { Figures, PERSON, type Watch } from './figure.js';
import { Program, openGl } from './gl.js';
import { AXES, SCENE_FLOATS, at, lightFor } from './hours.js';
import { NEAR, lensFor } from './lens.js';
import type { PersonLook } from './movers.js';
import type { Sculpt } from './sculpt.js';
import { HeldSculpt, type GpuSculpt, type Sculpted } from './sculptPass.js';
import { SCULPT_FRAGMENT, SCULPT_VERTEX } from './sculptShader.js';
import { SCENE_BLOCK, UNITS } from './shaders.js';
import { SculptShelf } from './shelf.js';

/** How much of somebody is looked at. */
export type Focus = 'face' | 'bust' | 'whole';

/** The height that is looked at and how much of it shows, in a person's own units, which are about a metre. */
const FRAMES: Readonly<Record<Focus, { readonly middle: number; readonly tall: number }>> = {
  face: { middle: 1.69, tall: 0.62 },
  bust: { middle: 1.48, tall: 1.25 },
  whole: { middle: 1.02, tall: 2.35 },
};
// How far off they are looked at from, in tiles: far enough that no nose looks large.
const AWAY = 1.9;
// They stand turned to the sun, but not straight into it, so that one side of the face is a little darker.
const FACING = Math.atan2(AXES.day.toward[1], AXES.day.toward[0]) + 0.6;
// How finely it is drawn, in pixels to a CSS pixel: it is small, and hems and hair speckle when drawn any coarser.
const SHARP = 2;
// How fast it closes in on another part of them, as a share closed in a second.
const CLOSES_IN = 6;

/** What shows of somebody seen from `turn` radians round: a face only from the front, for from the side a hood would fill the picture. */
export function framed(focus: Focus, turn: number): { readonly middle: number; readonly tall: number } {
  const near = FRAMES[focus];
  if (focus !== 'face') return near;
  const aside = Math.min(1, 1 - Math.cos(turn));
  return { middle: near.middle + (FRAMES.bust.middle - near.middle) * aside, tall: near.tall + (FRAMES.bust.tall - near.tall) * aside };
}

/** Somebody to draw: what they wear, and who they are, which their face goes by. */
export interface Sitter {
  readonly look: PersonLook;
  readonly self: string;
}

/** Draws one guardian on a canvas for as long as it is open. */
export class Likeness {
  /** Called once, when they are first there to be seen. */
  onReady: () => void = () => undefined;
  readonly #canvas: HTMLCanvasElement;
  readonly #gl: WebGL2RenderingContext;
  readonly #program: Program;
  readonly #scene: WebGLBuffer;
  readonly #held: HeldSculpt[] = [];
  readonly #shelf: SculptShelf;
  readonly #figures: Figures;
  readonly #who = {};
  readonly #calm: boolean;
  #sitter: Sitter;
  #frame: { middle: number; tall: number };
  #focus: Focus = 'bust';
  #turn = 0;
  #toFront = false;
  #finished = false;
  #ready = false;
  #raf = 0;
  #last = 0;

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, sitter: Sitter, calm: boolean) {
    this.#canvas = canvas;
    this.#gl = gl;
    this.#sitter = sitter;
    this.#calm = calm;
    this.#frame = { ...FRAMES[this.#focus] };
    this.#program = new Program(gl, SCULPT_VERTEX, SCULPT_FRAGMENT);
    this.#scene = gl.createBuffer();
    this.#shelf = new SculptShelf({ sculpt: (data: Sculpt): GpuSculpt => {
      const held = new HeldSculpt(gl, data, 0);
      this.#held.push(held);
      return held;
    } });
    this.#figures = new Figures(this.#shelf);
    this.#raf = requestAnimationFrame(this.#draw);
  }

  /** Starts drawing somebody, or returns null where the browser or the device cannot. `calm` leaves out needless movement. */
  static open(canvas: HTMLCanvasElement, sitter: Sitter, calm: boolean): Likeness | null {
    const gl = openGl(canvas, true);
    return gl === null ? null : new Likeness(canvas, gl, sitter, calm);
  }

  /** Dresses them anew, or draws somebody else. */
  show(sitter: Sitter): void {
    this.#sitter = sitter;
  }

  /** Closes in on a part of them, or draws back. For their face they turn to the front again. */
  focus(on: Focus): void {
    this.#focus = on;
    this.#toFront = on === 'face';
  }

  /** Looks at them from further round, in radians. */
  turn(by: number): void {
    this.#toFront = false;
    this.#turn += by;
  }

  /** Stops drawing and gives the graphics card back all it was lent. */
  close(): void {
    cancelAnimationFrame(this.#raf);
    this.#shelf.close();
    const gl = this.#gl;
    for (const held of this.#held.splice(0)) held.delete(gl);
    gl.deleteBuffer(this.#scene);
    this.#program.delete();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  readonly #draw = (now: number): void => {
    this.#raf = requestAnimationFrame(this.#draw);
    const gl = this.#gl;
    if (gl.isContextLost() || !this.#program.built) return;
    if (!this.#finished) {
      this.#program.finish(SCENE_BLOCK, UNITS);
      this.#finished = true;
    }
    const seconds = now / 1000;
    const [w, h] = this.#fit();
    if (w === 0 || h === 0) return;
    this.#closeIn(this.#ready ? Math.min(0.1, seconds - this.#last) : 1);
    this.#last = seconds;

    // They face the same way, into the light, wherever they are looked at from.
    const front = { x: Math.cos(FACING) * AWAY, y: Math.sin(FACING) * AWAY, heading: FACING + Math.PI };
    const watch: Watch = { eye: front, seconds, floor: 0, solid: 1, calm: this.#calm };
    const things: Sculpted[] = [];
    const { look, self } = this.#sitter;
    const here = this.#figures.add(things, { who: this.#who, x: 0, y: 0, look, self, hop: 0, down: false, name: null, accent: '', showing: true }, watch);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!here) return;

    this.#light(w, h, seconds);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.#program.use();
    for (const clear of [false, true]) {
      if (clear) gl.enable(gl.BLEND);
      else gl.disable(gl.BLEND);
      gl.depthMask(!clear);
      for (const thing of things) if (thing.sculpt instanceof HeldSculpt) thing.sculpt.draw(gl, this.#program, thing, 0, clear);
    }
    gl.depthMask(true);
    if (this.#ready) return;
    this.#ready = true;
    this.onReady();
  };

  // Keeps the canvas the size of its place on the page, and says how many pixels that is.
  #fit(): readonly [number, number] {
    const { clientWidth, clientHeight } = this.#canvas;
    const size = [Math.round(clientWidth * SHARP), Math.round(clientHeight * SHARP)] as const;
    if (this.#canvas.width !== size[0]) this.#canvas.width = size[0];
    if (this.#canvas.height !== size[1]) this.#canvas.height = size[1];
    return size;
  }

  #closeIn(dt: number): void {
    const to = framed(this.#focus, this.#turn);
    const k = this.#calm || !this.#ready ? 1 : 1 - Math.exp(-CLOSES_IN * dt);
    if (this.#toFront) this.#turn += (Math.round(this.#turn / (2 * Math.PI)) * 2 * Math.PI - this.#turn) * k;
    this.#frame.middle += (to.middle - this.#frame.middle) * k;
    this.#frame.tall += (to.tall - this.#frame.tall) * k;
  }

  // Tells the shader the hour and the way they are looked at: level with what is looked at, and with no shadow thrown on them.
  #light(w: number, h: number, seconds: number): void {
    const { middle, tall } = this.#frame;
    const round = FACING + this.#turn;
    const eye = { x: Math.cos(round) * AWAY, y: Math.sin(round) * AWAY, z: middle * PERSON, heading: round + Math.PI, roll: 0 };
    const lens = lensFor(eye, 2 * Math.atan(((tall * PERSON) / 2 / AWAY) * (w / h)), 0.5, w, h);
    const light = lightFor('day', false);
    const scene = new Float32Array(SCENE_FLOATS);
    scene.set(light);
    scene.set([lens.x, lens.y, lens.z, seconds], at('uEye'));
    scene.set([lens.aheadX, lens.aheadY, 1, 0], at('uAhead'));
    scene.set([lens.across, lens.up, lens.shift, NEAR], at('uLens'));
    scene.set([w / 2 / lens.side, light[at('uPage') + 1] ?? 0, 0, 0], at('uPage'));
    scene.set([1, 1, 1, 1], at('uMap'));
    scene.set([...AXES.day.across, 0], at('uSunAcross'));
    scene.set([...AXES.day.rise, 0], at('uSunRise'));
    scene.set([...AXES.day.toward, 0], at('uSunToward'));
    scene[at('uSunless') + 3] = 0;
    scene[at('uHaze') + 3] = 0;
    const gl = this.#gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.#scene);
    gl.bufferData(gl.UNIFORM_BUFFER, scene, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.#scene);
  }
}
