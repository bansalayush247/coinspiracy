// What a ferry under way does to the sea and the air round it: the wake it leaves along its course, the bow wave
// folding off its sides, spray at the bow, smoke from the funnel, and the gulls that follow it.
import type Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { P } from '../beach/beachArt.js';
import { SHIP_HULLS, type ShipHeading } from '../city/shipArt.js';
import { ART_SCALE } from '../game/iso.js';
import { HEADINGS } from './voyage.js';

type G = Phaser.GameObjects.Graphics;

const S = ART_SCALE;
const FOAM = 0xf4fbfb;
const PALE = 0xcdeeee;
// The funnel's top on the drawn ferry: tiles ahead of the middle, and height in art units.
const FUNNEL = { along: -0.73, z: 50 };
const GRAVITY = 80;
const SMOKE_EVERY = 0.045;
const WIND = { x: 0.42, y: -0.1 };
// The wake: how far the pale track behind the stern reaches in tiles, how often the ship leaves foam as it sails, and
// how fast the crests of the V run out sideways for each tile the ship moves ahead.
const TRACK = 8;
const FOAM_EVERY = 0.085;
const CREST_EVERY = 0.17;
const SPREAD = 0.31;

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  readonly near: boolean;
}

interface Foam {
  x: number;
  y: number;
  age: number;
  readonly vx: number;
  readonly vy: number;
  readonly life: number;
  readonly size: number;
  /** How steeply a crest slants off the course; 0 for a patch of foam. */
  readonly slant: number;
}

interface Puff {
  x: number;
  y: number;
  z: number;
  age: number;
  readonly life: number;
  readonly size: number;
}

/** The ferry's pose for one frame: its place in tiles, its heading and how fast it goes, 0 to 1. */
export interface ShipPose {
  readonly at: Vec2;
  readonly heading: ShipHeading;
  readonly speed: number;
  /** The side a quay or beach lies close along, 1 starboard or -1 port, where no wave runs out; 0 in open water. */
  readonly quay: -1 | 0 | 1;
}

/** The moving things round a ferry at sea, drawn under and over the ship; call `draw` every frame. */
export class ShipMotion {
  readonly #wake: G;
  readonly #under: G;
  readonly #over: G;
  readonly #length: number;
  readonly #beam: number;
  #path: Vec2[] = [];
  #foam: Foam[] = [];
  #foamAt = 0;
  #crestAt = 0;
  #drops: Drop[] = [];
  #puffs: Puff[] = [];
  #smokeIn = 0;

  constructor(scene: Phaser.Scene, readonly scale: number) {
    this.#length = SHIP_HULLS.ferry.length * scale;
    this.#beam = SHIP_HULLS.ferry.beam * scale;
    this.#wake = scene.add.graphics().setDepth(2);
    this.#under = scene.add.graphics().setDepth(2.1);
    this.#over = scene.add.graphics().setDepth(5);
  }

  /** Forgets the course so far, as when the ferry comes out of the mist on its next leg. */
  reset(): void {
    this.#path = [];
    this.#foam = [];
    this.#foamAt = 0;
    this.#crestAt = 0;
    this.#drops = [];
    this.#puffs = [];
  }

  /** Moves everything on by `dt` seconds to time `t` and draws it round the ship. */
  draw(pose: ShipPose, t: number, dt: number): void {
    const last = this.#path[0];
    const moved = last === undefined ? 0 : Math.hypot(pose.at.x - last.x, pose.at.y - last.y);
    if (last === undefined || moved > 0.01) this.#path.unshift(pose.at);
    this.#wake.clear();
    this.#track();
    this.#shedFoam(pose, moved, dt);
    this.#under.clear();
    this.#bowWave(pose, t);
    this.#over.clear();
    this.#spray(pose, dt);
    this.#smoke(pose, dt);
    this.#gulls(pose, t);
  }

  // A spot in the ship's own frame, `u` tiles ahead of its middle and `v` to one side, in world pixels.
  #spot(pose: ShipPose, u: number, v: number, z = 0): { x: number; y: number } {
    const d = HEADINGS[pose.heading];
    return P(pose.at.x + d.x * u - d.y * v, pose.at.y + d.y * u + d.x * v, z);
  }

  // The pale, churned track the propellers leave, widening and sinking back into the sea behind the stern.
  #track(): void {
    const g = this.#wake;
    const stern = this.#length * 0.47;
    const from = { arc: 0, x: 0, y: 0, nx: 0, ny: 0, set: false };
    let arc = 0;
    for (let i = 1; i < this.#path.length; i++) {
      const a = this.#path[i - 1];
      const b = this.#path[i];
      if (a === undefined || b === undefined) continue;
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      arc += seg;
      if (arc < stern) continue;
      if (arc > stern + TRACK) {
        this.#path.length = i + 1;
        break;
      }
      if (seg === 0) continue;
      const nx = -(b.y - a.y) / seg;
      const ny = (b.x - a.x) / seg;
      if (!from.set) Object.assign(from, { arc, x: b.x, y: b.y, nx, ny, set: true });
      if (arc - from.arc < 0.16) continue;
      const k0 = (from.arc - stern) / TRACK;
      const k1 = (arc - stern) / TRACK;
      for (const [share, alpha] of [[1, 0.1], [0.72, 0.12], [0.42, 0.16]] as const) {
        const w0 = this.#beam * share * (0.36 + 0.3 * Math.sqrt(k0));
        const w1 = this.#beam * share * (0.36 + 0.3 * Math.sqrt(k1));
        const p = P(from.x + from.nx * w0, from.y + from.ny * w0);
        const q = P(from.x - from.nx * w0, from.y - from.ny * w0);
        const r = P(b.x - nx * w1, b.y - ny * w1);
        const s = P(b.x + nx * w1, b.y + ny * w1);
        g.fillStyle(PALE, alpha * (1 - k0) ** 1.4);
        g.fillTriangle(p.x, p.y, q.x, q.y, r.x, r.y);
        g.fillTriangle(p.x, p.y, r.x, r.y, s.x, s.y);
      }
      Object.assign(from, { arc, x: b.x, y: b.y, nx, ny });
    }
  }

  // Foam left on the water as the ship moves ahead: boiling patches behind the stern, and a ladder of small crests off
  // each side that run outward as they fade, which is what draws the V.
  #shedFoam(pose: ShipPose, moved: number, dt: number): void {
    const d = HEADINGS[pose.heading];
    const leave = (u: number, v: number, out: number, life: number, size: number, slant: number): void => {
      this.#foam.push({ x: pose.at.x + d.x * u - d.y * v, y: pose.at.y + d.y * u + d.x * v, age: 0, vx: -d.y * out, vy: d.x * out, life, size, slant });
    };
    this.#foamAt += dt > 0 ? moved : 0;
    this.#crestAt += dt > 0 ? moved : 0;
    while (this.#foamAt > FOAM_EVERY) {
      this.#foamAt -= FOAM_EVERY;
      for (let i = 0; i < 5; i++) {
        const v = (Math.random() + Math.random() - 1) * this.#beam * 0.46;
        leave(-this.#length * 0.48 - Math.random() * 0.2, v, v * 0.16, 0.8 + Math.random() * 2.1, 1.2 + Math.random() ** 2 * 4, 0);
      }
    }
    while (this.#crestAt > CREST_EVERY) {
      this.#crestAt -= CREST_EVERY;
      const pace = (dt > 0 ? moved / dt : 0) * SPREAD;
      for (const side of [-1, 1]) {
        if (side === pose.quay) continue;
        leave(this.#length * (0.18 + Math.random() * 0.05), side * this.#beam * (0.52 + Math.random() * 0.1), side * pace * (0.9 + Math.random() * 0.2), 1.6 + Math.random() * 1.3, 0.5 + Math.random() * 0.75, side * (0.4 + Math.random() * 0.4));
        leave(-this.#length * (0.44 + Math.random() * 0.05), side * this.#beam * 0.42, side * pace * (0.75 + Math.random() * 0.2), 1 + Math.random(), 0.3 + Math.random() * 0.4, side * (0.4 + Math.random() * 0.4));
      }
    }
    const g = this.#wake;
    for (const foam of this.#foam) {
      foam.age += dt;
      const k = foam.age / foam.life;
      if (k >= 1) continue;
      foam.x += foam.vx * dt;
      foam.y += foam.vy * dt;
      const at = P(foam.x, foam.y);
      if (foam.slant === 0) {
        g.fillStyle(0xffffff, 0.42 * (1 - k) ** 1.4);
        g.fillEllipse(at.x, at.y, foam.size * S * 2 * (1 + k * 1.3), foam.size * S * (1 + k * 1.3), 16);
        continue;
      }
      // Each crest lies at a steeper slant than the V's arm, so the arm reads as a row of waves and not as a line.
      const half = (0.24 + 0.34 * k) * foam.size;
      const turn = foam.slant;
      const a = P(foam.x + (d.x + d.y * turn) * half, foam.y + (d.y - d.x * turn) * half);
      const b = P(foam.x - (d.x + d.y * turn) * half, foam.y - (d.y - d.x * turn) * half);
      const fade = Math.min(1, k * 7) * (1 - k) ** 1.2;
      blade(g, a, b, 5.5 * S * foam.size, PALE, 0.3 * fade);
      blade(g, a, b, 2.4 * S * foam.size, FOAM, 0.6 * fade);
    }
    this.#foam = this.#foam.filter((foam) => foam.age < foam.life);
  }

  // The wave the bow pushes aside: a bright ridge that leaves the stem, runs aft along the hull and melts away.
  #bowWave(pose: ShipPose, t: number): void {
    const g = this.#under;
    const { speed } = pose;
    if (speed < 0.05) return;
    const bow = this.#length * 0.47;
    const steps = 40;
    const reach = this.#length * 0.82;
    const ridge = (k: number): number => this.#beam * (0.05 + 0.56 * Math.min(1, k * 2.7) ** 0.6 + 0.16 * k);
    const wide = (k: number): number => this.#beam * 0.17 * Math.sin(Math.min(1, 0.1 + k * 0.9) * Math.PI) * (0.85 + 0.15 * Math.sin(k * 23 - t * 6));
    for (const side of [-1, 1]) {
      for (let i = 0; i < steps; i++) {
        const k0 = i / steps;
        const k1 = (i + 1) / steps;
        const fade = speed * (1 - k0) ** 1.1;
        for (const [inner, outer, color, alpha] of [[-0.9, 1.7, PALE, 0.2], [-0.2, 1, FOAM, 0.62]] as const) {
          const a = this.#spot(pose, bow - k0 * reach, side * (ridge(k0) + wide(k0) * inner));
          const b = this.#spot(pose, bow - k1 * reach, side * (ridge(k1) + wide(k1) * inner));
          const c = this.#spot(pose, bow - k1 * reach, side * (ridge(k1) + wide(k1) * outer));
          const e = this.#spot(pose, bow - k0 * reach, side * (ridge(k0) + wide(k0) * outer));
          g.fillStyle(color, alpha * fade);
          g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
          g.fillTriangle(a.x, a.y, c.x, c.y, e.x, e.y);
        }
      }
    }
  }

  // Fine drops thrown outward where the bow cuts the water; the far side's fall behind the hull.
  #spray(pose: ShipPose, dt: number): void {
    const d = HEADINGS[pose.heading];
    if (dt > 0 && pose.speed > 0.35) {
      const wanted = pose.speed * 75 * dt;
      for (let i = 0; i < Math.floor(wanted + Math.random()) && this.#drops.length < 90; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = Math.random() ** 1.6 * 0.2;
        const u = this.#length * (0.48 - back);
        const v = side * this.#beam * (0.1 + back * 2);
        const out = side * (0.5 + Math.random() * 0.8);
        const on = 0.3 + Math.random() * 0.9;
        const x = -d.y * side;
        const y = d.x * side;
        this.#drops.push({
          x: pose.at.x + d.x * u - d.y * v,
          y: pose.at.y + d.y * u + d.x * v,
          z: 1,
          vx: d.x * on - d.y * out,
          vy: d.y * on + d.x * out,
          vz: (7 + Math.random() * 15) * pose.speed,
          size: 0.45 + Math.random() * 0.65,
          near: x + y > 0,
        });
      }
    }
    for (const drop of this.#drops) {
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.z += drop.vz * dt;
      drop.vz -= GRAVITY * dt;
    }
    this.#drops = this.#drops.filter((drop) => drop.z > 0);
    for (const drop of this.#drops) {
      const at = P(drop.x, drop.y, drop.z);
      const g = drop.near ? this.#over : this.#under;
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(at.x, at.y, drop.size * S);
    }
  }

  // Thin smoke leaving the funnel, carried off by the wind and left behind by the ship.
  #smoke(pose: ShipPose, dt: number): void {
    const d = HEADINGS[pose.heading];
    this.#smokeIn -= dt;
    if (dt > 0 && this.#smokeIn <= 0) {
      this.#smokeIn = SMOKE_EVERY;
      const u = FUNNEL.along * this.scale;
      this.#puffs.push({ x: pose.at.x + d.x * u + (Math.random() - 0.5) * 0.1, y: pose.at.y + d.y * u + (Math.random() - 0.5) * 0.1, z: FUNNEL.z * this.scale + Math.random() * 3, age: 0, life: 1.4 + Math.random() * 1.1, size: 2.6 + Math.random() * 2.4 });
    }
    for (const puff of this.#puffs) {
      puff.age += dt;
      puff.x += WIND.x * dt;
      puff.y += WIND.y * dt;
      puff.z += (20 - puff.age * 5) * dt;
    }
    this.#puffs = this.#puffs.filter((puff) => puff.age < puff.life);
    for (const puff of this.#puffs) {
      const k = puff.age / puff.life;
      const at = P(puff.x, puff.y, puff.z);
      this.#over.fillStyle(0xe9e6e4, 0.17 * Math.min(1, k * 8) * (1 - k) ** 1.2);
      this.#over.fillCircle(at.x, at.y, puff.size * S * (1 + k * 3.2));
    }
  }

  // Three gulls riding the air above the stern: long glides, then a few beats of the wings.
  #gulls(pose: ShipPose, t: number): void {
    for (let i = 0; i < 3; i++) {
      const a = t * (0.34 + i * 0.07) + i * 2.3;
      const at = this.#spot(pose, -this.#length * 0.5 + Math.cos(a) * (2.6 + i * 0.8), Math.sin(a) * (2.3 + i * 0.7), 96 + i * 20 + Math.sin(t * 0.9 + i) * 8);
      const beat = Math.sin(t * 0.7 + i * 1.9) > 0.1 ? Math.sin(t * 11 + i) * 0.75 : 0.28;
      drawGull(this.#over, at.x, at.y, (11 - i) * S, beat, -Math.sin(a) >= 0 ? 1 : -1);
    }
  }
}

// A thin wave crest from `a` to `b`, widest in the middle and pointed at both ends.
function blade(g: G, a: { x: number; y: number }, b: { x: number; y: number }, thick: number, color: number, alpha: number): void {
  if (alpha < 0.01) return;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / len) * thick * 0.5;
  const ny = ((b.x - a.x) / len) * thick * 0.5;
  const at = (k: number, w: number): { x: number; y: number } => ({ x: a.x + (b.x - a.x) * k + nx * w, y: a.y + (b.y - a.y) * k + ny * w });
  g.fillStyle(color, alpha);
  const rim = [at(0.3, 0.85), at(0.6, 1), at(1, 0), at(0.6, -0.5), at(0.3, -0.4)];
  for (let i = 0; i < rim.length - 1; i++) {
    const p = rim[i];
    const q = rim[i + 1];
    if (p !== undefined && q !== undefined) g.fillTriangle(a.x, a.y, p.x, p.y, q.x, q.y);
  }
}

// One gull with wings `span` pixels long each, raised by `beat` (-1 down, 1 up), facing `dir`.
function drawGull(g: G, x: number, y: number, span: number, beat: number, dir: number): void {
  for (const side of [-1, 1]) {
    const elbow = { x: x + side * span * 0.46, y: y - span * (0.16 + beat * 0.34) };
    const tip = { x: x + side * span, y: y - span * (0.02 + beat * 0.5) };
    const root = span * 0.15;
    g.fillStyle(side === dir ? 0xf6f4ee : 0xdde3e8, 1);
    g.fillTriangle(x, y - root, elbow.x, elbow.y - root * 0.5, elbow.x, elbow.y + root);
    g.fillTriangle(x, y - root, elbow.x, elbow.y + root, x, y + root);
    g.fillTriangle(elbow.x, elbow.y - root * 0.5, tip.x, tip.y, elbow.x, elbow.y + root);
    g.fillStyle(0x4b5560, 1);
    g.fillTriangle(tip.x, tip.y, tip.x - side * span * 0.17, tip.y - span * 0.03 + beat * span * 0.08, tip.x - side * span * 0.17, tip.y + span * 0.06 + beat * span * 0.08);
  }
  g.fillStyle(0xfaf8f2, 1);
  g.fillEllipse(x + dir * span * 0.06, y, span * 0.5, span * 0.2, 12);
  g.fillStyle(0xf0a640, 1);
  g.fillTriangle(x + dir * span * 0.3, y - span * 0.04, x + dir * span * 0.3, y + span * 0.05, x + dir * span * 0.42, y + span * 0.02);
}
