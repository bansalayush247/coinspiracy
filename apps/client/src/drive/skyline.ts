// What turns and wheels over the city in the car view: the blades of Gullmoor's wind turbines and the gulls on the warm
// air above the tip, on the same paths and at the same pace as in the city view.
import { SCRAP } from '@byzantine-council/shared/city';
import { WHEELING, wheelingAt } from '../city/gulls.js';
import { TURBINE, drawTurbineRotor } from '../city/scrapyardArt.js';
import { drawFlyingGull } from '../game/gullArt.js';
import { ART_SCALE, TALL } from '../game/iso.js';
import { MeshWriter } from './mesh.js';
import { buildSolid } from './solidBuild.js';
import { SolidPen } from './solidPen.js';
import type { GpuMesh, MeshData, Placed } from './types.js';

/** Where the shapes are sent to be drawn. */
export interface SkylineHost {
  mesh(data: MeshData): GpuMesh;
  free(mesh: GpuMesh): void;
}

// Farther off than this, in tiles, the blades and the birds are too small to see.
const REACH = 90;
// The wing beats a gull is drawn at between fully down and fully up.
const BEATS = 12;
// With less motion asked for everything holds still at this moment.
const STILL_AT = 8;

/** Keeps the turbines turning and the gulls wheeling, adding them to each frame. */
export class Skyline {
  readonly #host: SkylineHost;
  readonly #turbines = SCRAP.filter((s) => s.kind === 'turbine').map(({ box }, i) => ({ c: box.c0, r: box.r0, phase: i * 1.1, mesh: null as GpuMesh | null }));
  readonly #gulls = new Map<string, GpuMesh>();

  constructor(host: SkylineHost) {
    this.#host = host;
  }

  /** Adds what can be seen from `x`, `y` to this frame; `calm` holds it all still. */
  add(out: Placed[], x: number, y: number, seconds: number, calm: boolean): void {
    const now = calm ? STILL_AT : seconds;
    for (const turbine of this.#turbines) {
      const { c, r, phase } = turbine;
      if (turbine.mesh !== null) this.#host.free(turbine.mesh);
      turbine.mesh = null;
      if (Math.hypot(c - x, r - y) > REACH) continue;
      const mesh = new MeshWriter();
      const pen = new SolidPen().draw((g) => { drawTurbineRotor(g, c, r, phase + now * TURBINE.speed * Math.PI * 2); });
      buildSolid(mesh, pen.shapes, { x: -c, y: -r, z: 0 });
      const data = mesh.finish();
      if (data === null) continue;
      turbine.mesh = this.#host.mesh(data);
      out.push({ mesh: turbine.mesh, x: c, y: r, z: 0, heading: 0, scale: 1, alpha: 1 });
    }
    for (let i = 0; i < WHEELING; i++) {
      const gull = wheelingAt(i, now);
      if (Math.hypot(gull.x - x, gull.y - y) > REACH) continue;
      // Flying toward screen right in the city view is flying north-east; from here that may be the other way.
      const facing = (gull.x - x) * -gull.facing - (gull.y - y) * gull.facing >= 0 ? 1 : -1;
      const beat = Math.round(((gull.beat + 1) / 2) * BEATS);
      const mesh = this.#gull(beat, facing);
      if (mesh !== null) out.push({ mesh, x: gull.x, y: gull.y, z: gull.z / TALL, heading: 0, scale: gull.size / 13.5, alpha: 1 });
    }
  }

  #gull(beat: number, facing: 1 | -1): GpuMesh | null {
    const key = `${String(beat)} ${String(facing)}`;
    const made = this.#gulls.get(key);
    if (made !== undefined) return made;
    const out = new MeshWriter();
    buildSolid(out, new SolidPen().draw((g) => { drawFlyingGull(g, 0, 0, 13.5 * ART_SCALE, (beat / BEATS) * 2 - 1, facing); }).shapes, { x: 0, y: 0, z: 0 });
    const data = out.finish();
    if (data === null) return null;
    const mesh = this.#host.mesh(data);
    this.#gulls.set(key, mesh);
    return mesh;
  }
}
