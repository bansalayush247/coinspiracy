// What a ferry under way does to the sea and the air round it: the churned wash astern, the waves its bow folds off to
// either side, spray at the stem, smoke from the funnel, and the gulls that follow it.
import type Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import { drawFlyingGull } from '../game/gullArt.js';
import { P } from '../beach/beachArt.js';
import { SHIP_HULLS, type ShipHeading } from '../city/shipArt.js';
import { FOAM_STAGES } from '../game/foamPaint.js';
import { ART_SCALE } from '../game/iso.js';
import { FoamPieces } from '../game/seaFoam.js';
import { HEADINGS } from './voyage.js';

type G = Phaser.GameObjects.Graphics;

const S = ART_SCALE;
// The funnel's top: tiles ahead of the middle, and height in art units.
const FUNNEL = { along: -0.7, z: 47 };
const GRAVITY = 80;
const WIND = { x: 0.42, y: -0.1 };
// Smoke: seconds between puffs, their width in world pixels at first and how many times wider they end, and their rise.
const SMOKE = { every: 0.075, wide: 40, grow: 4.8, alpha: 0.62, rise: 24, settle: 6, life: [1.7, 2.9], turn: 0.5, tint: 0xf1edea } as const;
// The wash: tiles the ship sails between patches, sizes as shares of the beam, seconds a patch lasts, and its strength.
const WASH = { every: 0.26, across: 1.05, spread: 0.9, life: [1, 2.7], alpha: 0.76, stage: 0.9 } as const;
// Water left pale by the air beaten into it, under and round the wash.
const HAZE = { every: 0.42, across: 1.35, spread: 1, life: [1.8, 3], alpha: 0.8, tint: 0xa4e0e4 } as const;
// The waves of the V: how fast they run out for each tile the ship moves ahead, and their size in tiles and world pixels.
const ARMS = { every: 0.3, pace: 0.31, long: 1.35, longer: 1.3, thick: 50, thicker: 30, life: [2, 3.2], alpha: 0.9, foamy: 0.55 } as const;
// The foam the bow turns over, which slides aft along the hull as the ship moves on.
const BOW = { gap: 0.3, reach: 0.8, across: 0.42, spread: 0.45, alpha: 0.95 } as const;
const SPRAY = { rate: 60, most: 70 } as const;
// The share of a patch's width that shows any foam to either side of its middle, and how far from a pier waves reach full height.
const SEEN = 0.4;
const LEE = 0.7;
// A ferry met at full speed has been sailing for a while: this many seconds of it are played through at once, in short steps.
const BEFORE = { seconds: 3.4, step: 0.08 } as const;

const hash = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
const between = ([from, to]: readonly [number, number]): number => from + (to - from) * Math.random();
const anyPick = (): number => Math.floor(Math.random() * 64);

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

interface Patch {
  readonly x: number;
  readonly y: number;
  age: number;
  readonly life: number;
  readonly size: number;
  readonly pick: number;
}

interface Wave {
  x: number;
  y: number;
  age: number;
  readonly vx: number;
  readonly vy: number;
  readonly life: number;
  /** Which way the crest lies on the water. */
  readonly lie: Vec2;
  /** 1 for the bow's own waves, less for the smaller ones off the stern. */
  readonly size: number;
  readonly pick: number;
}

interface Puff {
  x: number;
  y: number;
  z: number;
  age: number;
  readonly life: number;
  readonly size: number;
  readonly pick: number;
}

/** A pier's boards or a strip of beach, in tiles from the berth: no foam or wave may lie over it. */
export interface Shore {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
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
  readonly #wake: FoamPieces;
  readonly #bow: FoamPieces;
  readonly #plume: FoamPieces;
  readonly #under: G;
  readonly #over: G;
  readonly #length: number;
  readonly #beam: number;
  #shores: readonly Shore[] = [];
  #last: Vec2 | null = null;
  #pace = 0;
  #sailed = 0;
  #haze: Patch[] = [];
  #wash: Patch[] = [];
  #waves: Wave[] = [];
  #washIn = 0;
  #hazeIn = 0;
  #waveIn = 0;
  #drops: Drop[] = [];
  #puffs: Puff[] = [];
  #smokeIn = 0;

  constructor(scene: Phaser.Scene, readonly scale: number) {
    this.#length = SHIP_HULLS.ferry.length * scale;
    this.#beam = SHIP_HULLS.ferry.beam * scale;
    const pieces = (depth: number): FoamPieces => {
      const made = new FoamPieces(scene);
      scene.add.existing(made.root.setDepth(depth));
      return made;
    };
    this.#wake = pieces(2);
    this.#bow = pieces(2.1);
    this.#under = scene.add.graphics().setDepth(2.2);
    this.#plume = pieces(4.9);
    this.#over = scene.add.graphics().setDepth(5);
  }

  /** Forgets the course so far, as when the ferry comes out of the mist on its next leg, off these `shores`. A
   * ferry already doing `pace` tiles a second then has the wake and smoke of its last few seconds behind it. */
  reset(shores: readonly Shore[], pace = 0): void {
    this.#pace = pace;
    this.#shores = shores;
    this.#last = null;
    this.#haze = [];
    this.#wash = [];
    this.#waves = [];
    this.#washIn = 0;
    this.#hazeIn = 0;
    this.#waveIn = 0;
    this.#drops = [];
    this.#puffs = [];
  }

  /** Moves everything on by `dt` seconds to time `t` and draws it round the ship. */
  draw(pose: ShipPose, t: number, dt: number): void {
    if (this.#last === null && dt > 0 && this.#pace > 0) {
      const { x, y } = HEADINGS[pose.heading];
      for (let ago: number = BEFORE.seconds; ago > 0; ago -= BEFORE.step) {
        this.#sail({ ...pose, at: { x: pose.at.x - x * ago * this.#pace, y: pose.at.y - y * ago * this.#pace } }, BEFORE.step);
      }
    }
    this.#sail(pose, dt);
    this.#layWake();
    this.#bowWave(pose);
    this.#laySmoke();
    this.#under.clear();
    this.#over.clear();
    this.#spray(pose, dt);
    this.#gulls(pose, t);
  }

  // Moves the wake and the smoke on by `dt` seconds, with the ship now at `pose`.
  #sail(pose: ShipPose, dt: number): void {
    const moved = this.#last === null || dt <= 0 ? 0 : Math.hypot(pose.at.x - this.#last.x, pose.at.y - this.#last.y);
    this.#last = pose.at;
    this.#sailed += moved;
    this.#leaveWash(pose, moved);
    this.#leaveWaves(pose, moved, dt);
    this.#smoke(pose, dt);
    for (const w of this.#waves) {
      w.x += w.vx * dt;
      w.y += w.vy * dt;
    }
    for (const list of [this.#haze, this.#wash, this.#waves]) for (const item of list) item.age += dt;
    this.#haze = this.#haze.filter((p) => p.age < p.life);
    this.#wash = this.#wash.filter((p) => p.age < p.life);
    this.#waves = this.#waves.filter((w) => w.age < w.life);
  }

  // A spot in the ship's own frame, `u` tiles ahead of its middle and `v` to one side, in tiles.
  #beside(pose: ShipPose, u: number, v: number): Vec2 {
    const d = HEADINGS[pose.heading];
    return { x: pose.at.x + d.x * u - d.y * v, y: pose.at.y + d.y * u + d.x * v };
  }

  // How far a spot on the water lies from the nearest shore, in tiles; 0 on the shore itself.
  #room(at: Vec2): number {
    return Math.min(...this.#shores.map(({ left, top, right, bottom }) => Math.hypot(Math.max(left - at.x, 0, at.x - right), Math.max(top - at.y, 0, at.y - bottom))));
  }

  // The water the propellers churn up: patches left where the stern passes, under the hull at first so none pops up.
  #leaveWash(pose: ShipPose, moved: number): void {
    this.#washIn += moved;
    this.#hazeIn += moved;
    for (; this.#washIn > WASH.every; this.#washIn -= WASH.every) {
      const aside = (Math.random() + Math.random() - 1) * this.#beam * 0.3;
      const at = this.#beside(pose, -this.#length * 0.42 - Math.random() * 0.15, aside);
      this.#wash.push({ ...at, age: 0, life: between(WASH.life), size: this.#beam * WASH.across * (0.75 + Math.random() * 0.45), pick: anyPick() });
    }
    for (; this.#hazeIn > HAZE.every; this.#hazeIn -= HAZE.every) {
      this.#haze.push({ ...this.#beside(pose, -this.#length * 0.36, 0), age: 0, life: between(HAZE.life), size: this.#beam * HAZE.across, pick: anyPick() });
    }
  }

  // The waves that run out from the bow and, smaller, from the stern: seen together they draw the V behind the ship.
  #leaveWaves(pose: ShipPose, moved: number, dt: number): void {
    const d = HEADINGS[pose.heading];
    this.#waveIn += moved;
    for (; this.#waveIn > ARMS.every; this.#waveIn -= ARMS.every) {
      const pace = (dt > 0 ? moved / dt : 0) * ARMS.pace;
      for (const side of [-1, 1]) {
        if (side === pose.quay) continue;
        for (const [u, v, size] of [[0.2, 0.42, 1], [-0.42, 0.3, 0.6]] as const) {
          const out = side * pace * (0.92 + Math.random() * 0.16);
          const slant = -side * ARMS.pace * (1.05 + Math.random() * 0.5);
          this.#waves.push({
            ...this.#beside(pose, this.#length * (u + Math.random() * 0.04), side * this.#beam * v),
            age: 0,
            vx: -d.y * out,
            vy: d.x * out,
            life: between(ARMS.life) * (0.5 + 0.5 * size),
            lie: { x: d.x - d.y * slant, y: d.y + d.x * slant },
            size: size * (0.85 + Math.random() * 0.3),
            pick: anyPick(),
          });
        }
      }
    }
  }

  #layWake(): void {
    const pieces = this.#wake;
    pieces.clear();
    for (const p of this.#haze) {
      const k = p.age / p.life;
      pieces.patch('smoke', p.pick, p, Math.min(p.size * (1 + HAZE.spread * k), this.#room(p) / SEEN), HAZE.alpha * Math.min(1, k * 8) * (1 - k) ** 1.2, 0, HAZE.tint);
    }
    for (const w of this.#waves) {
      const k = w.age / w.life;
      const alpha = ARMS.alpha * Math.min(1, k * 5, this.#room(w) / LEE) * (1 - k) ** 0.9;
      const long = (ARMS.long + ARMS.longer * k) * w.size;
      const thick = (ARMS.thick + ARMS.thicker * k) * w.size;
      // The crest stops breaking as the wave runs out: its foam fades off the smooth wave under it.
      const foamy = Math.max(0, 1 - k / ARMS.foamy);
      pieces.wave('ripple', w.pick & ~1, w, w.lie, long, thick, alpha * (1 - foamy));
      pieces.wave('crest', w.pick & ~1, w, w.lie, long, thick, alpha * foamy);
    }
    for (const p of this.#wash) {
      const k = p.age / p.life;
      const wide = Math.min(p.size * (1 + WASH.spread * k), this.#room(p) / SEEN);
      pieces.patch('wash', p.pick, p, wide, WASH.alpha * (1 - k) ** 0.9, WASH.stage + k * (FOAM_STAGES - WASH.stage));
    }
  }

  // The wave the bow turns over: foam thickest at the stem, left behind on the water while the hull slides past it.
  #bowWave(pose: ShipPose): void {
    const pieces = this.#bow;
    pieces.clear();
    const { speed } = pose;
    if (speed < 0.05) return;
    const reach = this.#length * BOW.reach;
    const first = Math.floor(this.#sailed / BOW.gap);
    for (const side of [-1, 1]) {
      for (let i = 0; i * BOW.gap < reach; i++) {
        const id = first - i;
        const back = this.#sailed - id * BOW.gap;
        const k = back / reach;
        if (k >= 1) continue;
        const ridge = this.#beam * (0.06 + 0.45 * Math.min(1, k * 2.6) ** 0.6 + 0.14 * k);
        const jitter = 0.85 + 0.3 * hash(id * 3.7 + side);
        const at = this.#beside(pose, this.#length * 0.46 - back, side * ridge * (0.94 + 0.12 * hash(id + side * 0.3)));
        const size = this.#beam * (BOW.across + BOW.spread * k) * (0.5 + 0.5 * Math.min(1, k * 8)) * jitter;
        pieces.patch('wash', Math.floor(hash(id * 1.9 + side) * 64), at, size, BOW.alpha * speed * Math.min(1, k * 14) * (1 - k) ** 0.9, k * 3.4);
      }
    }
  }

  // Fine drops thrown outward where the bow cuts the water; the far side's fall behind the hull.
  #spray(pose: ShipPose, dt: number): void {
    const d = HEADINGS[pose.heading];
    if (dt > 0 && pose.speed > 0.35) {
      const wanted = pose.speed * SPRAY.rate * dt;
      for (let i = 0; i < Math.floor(wanted + Math.random()) && this.#drops.length < SPRAY.most; i++) {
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
          size: 0.25 + Math.random() ** 2 * 0.5,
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
      g.fillStyle(0xffffff, 0.3 + drop.size * 0.7);
      g.fillCircle(at.x, at.y, drop.size * S);
    }
  }

  // Smoke leaving the funnel, carried off by the wind and left behind by the ship, wider and thinner as it goes.
  #smoke(pose: ShipPose, dt: number): void {
    const d = HEADINGS[pose.heading];
    this.#smokeIn -= dt;
    if (dt > 0 && this.#smokeIn <= 0) {
      this.#smokeIn = SMOKE.every;
      const u = FUNNEL.along * this.scale;
      this.#puffs.push({ x: pose.at.x + d.x * u, y: pose.at.y + d.y * u, z: FUNNEL.z * this.scale + Math.random() * 3, age: 0, life: between(SMOKE.life), size: SMOKE.wide * (0.8 + Math.random() * 0.4), pick: anyPick() });
    }
    this.#puffs = this.#puffs.filter((puff) => puff.age + dt < puff.life);
    for (const puff of this.#puffs) {
      puff.age += dt;
      puff.x += WIND.x * dt;
      puff.y += WIND.y * dt;
      puff.z += (SMOKE.rise - puff.age * SMOKE.settle) * dt;
    }
  }

  #laySmoke(): void {
    const pieces = this.#plume;
    pieces.clear();
    for (const puff of this.#puffs) {
      const k = puff.age / puff.life;
      const at = P(puff.x, puff.y, puff.z);
      const wide = puff.size * (1 + (SMOKE.grow - 1) * k ** 0.8);
      const turn = (hash(puff.pick) - 0.5) * 2 * SMOKE.turn * (1 + k);
      pieces.lay('smoke', puff.pick, at.x, at.y, { w: wide, h: wide, alpha: SMOKE.alpha * Math.min(1, k * 40) * (1 - k) ** 1.5, turn, tint: SMOKE.tint });
    }
  }

  // Three gulls riding the air above the stern: long glides, then a few beats of the wings.
  #gulls(pose: ShipPose, t: number): void {
    for (let i = 0; i < 3; i++) {
      const a = t * (0.34 + i * 0.07) + i * 2.3;
      const over = this.#beside(pose, -this.#length * 0.5 + Math.cos(a) * (2.6 + i * 0.8), Math.sin(a) * (2.3 + i * 0.7));
      const at = P(over.x, over.y, 96 + i * 20 + Math.sin(t * 0.9 + i) * 8);
      const beat = Math.sin(t * 0.7 + i * 1.9) > 0.1 ? Math.sin(t * 11 + i) * 0.75 : 0.28;
      drawFlyingGull(this.#over, at.x, at.y, (11 - i) * S, beat, -Math.sin(a) >= 0 ? 1 : -1);
    }
  }
}
