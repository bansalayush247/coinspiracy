// The Reef Docks on the move: the container crane working its ship, the forklift under it, the co-op's boats riding at
// their moorings, channel buoys, gulls on every bollard, steam from the cannery and the lighthouse turning over. Drawn on
// each screen alone; nothing here touches the game state.
import Phaser from 'phaser';
import type { Vec2 } from '@byzantine-council/shared';
import type { Box } from '@byzantine-council/shared';
import { BERTH, BOATS, CITY_BUILDINGS, CONTAINER_STACKS, DOCK_CAFE, DOCK_GEAR, JETTIES, MOORINGS, type DockGear, type Mooring } from '@byzantine-council/shared/city';
import type { ShipSeen } from '../drive/around.js';
import { audio } from '../audio/engine.js';
import { P } from '../game/isoShapes.js';
import { rng } from '../game/groundPaint.js';
import { drawFlyingGull, drawStandingGull } from '../game/gullArt.js';
import { ART_SCALE, TILE_H } from '../game/iso.js';
import { quality } from '../game/quality.js';
import { BOX, stackTop } from './containerArt.js';
import { drawForklift } from './coopArt.js';
import { FORKLIFT, forkliftAt, gantryAt } from './gantryCycle.js';
import { Flock, type Gull, type Perch } from './gulls.js';
import { lampOnScreen, lighthouseGallery } from './lighthouseArt.js';
import { quayFixtures } from './quayArt.js';
import { TALL, at, drum, rod, slab, type G, type V3 } from './scrapShapes.js';
import { makeShip } from './shipPictures.js';
import { CRANE_LEGS, SHIP, craneLamp, drawCraneBox, drawCraneLeg, drawCraneTop, drawCraneTrolley, mooringLine } from './terminalArt.js';

type DepthOf = (x: number, y: number) => number;

const S = ART_SCALE;
const GULLS = { high: 20, low: 8, night: 6 } as const;
// Over everything that stands on the ground.
const SKY_DEPTH = 900_000;
// Steam and lamps are redrawn this often, in milliseconds.
const HAZE_MS = 40;
// The fewest milliseconds between two bursts of calling.
const CALL_GAP_MS = 7_000;
// Everything that moves in the docks, in world pixels, with the crane's mast and the lighthouse.
const BOUNDS = new Phaser.Geom.Rectangle(P(1, 80).x, P(1, 32).y - 620, P(46, 32).x - P(1, 80).x, P(46, 80).y - P(1, 32).y + 700);
const STEP = TILE_H / 2;

/** How much larger than the ships out at sea the co-op's boats are drawn. */
export const BOAT_SCALE = 1.44;
/** Each of Nell's boats by its place along the jetties: which way round its paint and gear come out. */
export const BOAT_LOOKS = [26, 9, 14, 6, 1, 12] as const;

// Moors one of the co-op’s boats, with her name on her bow, about her own middle.
const makeMooredBoat = (scene: Phaser.Scene, which: number, heading: Mooring['heading']): Phaser.GameObjects.Container =>
  makeShip(scene, 'fishing', BOAT_LOOKS[which] ?? which, heading, 'far', boatName(which)).g.setScale(BOAT_SCALE);

const boatName = (which: number): string => (BOATS[which]?.label ?? '').toUpperCase();

const gearOf = (kind: DockGear['kind']): readonly DockGear[] => DOCK_GEAR.filter((s) => s.kind === kind);
const frontDepth = ({ c1, r1 }: { readonly c1: number; readonly r1: number }): number => (c1 + r1 + 2) * STEP;
const SHIP_DEPTH = frontDepth(BERTH);

// Everywhere a gull may settle: bollards and pile heads, stacks and roofs, the ship's boxes, the fish and the open quay.
function perches(depthOf: DepthOf): Perch[] {
  const out: Perch[] = [];
  const add = ([x, y, z]: V3, on?: number): void => {
    out.push({ x, y, z: z * TALL, ...(on === undefined ? {} : { on }) });
  };
  for (const { x, y, high } of quayFixtures()) if (high > 0.35 && high < 0.7) add([x, y, high === 0.4 ? 0.28 : 0.45], depthOf(x, y));
  for (const [i, { box, tiers }] of CONTAINER_STACKS.entries()) if (i % 2 === 0) add([box.c0 + 0.7, box.r0 + 0.54, stackTop(tiers)], frontDepth(box));
  for (const x of [10, 16.4, 17.2]) add([x, SHIP.y - 0.4, SHIP.hatch + 2 * BOX.high], SHIP_DEPTH);
  for (const s of gearOf('yacht')) add([s.box.c0 + 0.8, s.box.r0 + 1, 1.5], frontDepth(s.box));
  for (const s of gearOf('fish')) add([s.box.c0 + 0.32, s.box.r0 + 0.3, 0.46], frontDepth(s.box));
  for (const [x, y] of [[24.4, 53.4], [26.3, 59.5], [24.6, 68.4], [20.4, 76.6], [8.4, 49], [12.6, 59.2], [18.5, 69], [25.4, 40.6]] as const) add([x, y, 0]);
  const { box, height } = DOCK_CAFE;
  for (const dx of [1.1, 2.8]) add([box.c0 + dx, box.r0 + 1.4, (height + 5) / TALL], frontDepth(box));
  const light = CITY_BUILDINGS.find((b) => b.kind === 'lighthouse');
  if (light !== undefined) add(lighthouseGallery(light.box), frontDepth(light.box));
  return out;
}

interface Bird {
  readonly g: G;
  // What it was last drawn as, so a gull standing still is not redrawn.
  look: string;
}

interface Floater {
  readonly g: G | Phaser.GameObjects.Container;
  readonly x: number;
  readonly y: number;
  readonly phase: number;
  readonly sway: number;
}

// A channel buoy afloat: a drum with a lattice and a lamp, red or green, in a ring of foam.
function drawBuoy(g: G, color: number): void {
  const foam = P(0, 0);
  g.fillStyle(0xe9f6f4, 0.4);
  g.fillEllipse(foam.x, foam.y, 46 * S, 22 * S);
  drum(g, 0, 0, 0, 0.3, 0.16, color, color);
  drum(g, 0, 0, 0.16, 0.3, 0.05, color, color, 0.24);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    rod(g, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.2], [Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.86], 1.5, color);
  }
  drum(g, 0, 0, 0.84, 0.1, 0.18, color, color, color === 0x3f9266 ? 0.02 : 0.1);
  const lamp = at(0, 0, 1.08);
  g.fillStyle(0xfff0c0, 0.9);
  g.fillCircle(lamp.x, lamp.y, 2.2 * S);
}

// The round mooring buoys boats pick up out in the basin.
function drawMooringBuoy(g: G, color: number): void {
  const foam = P(0, 0);
  g.fillStyle(0xe9f6f4, 0.4);
  g.fillEllipse(foam.x, foam.y, 26 * S, 12 * S);
  drum(g, 0, 0, 0, 0.1, 0.08, color, color, 0.16);
  drum(g, 0, 0, 0.08, 0.16, 0.06, 0xf4efe4);
  drum(g, 0, 0, 0.14, 0.16, 0.08, color, color, 0.08);
  rod(g, [0, 0, 0.2], [0, 0, 0.32], 1.6, 0x4a4e55);
}

/** The buoys out in the basin: where each floats, in tiles, its colour, and whether it marks the channel. */
export const AFLOAT = [
  { x: 4.5, y: 44.6, color: 0xcf4a44, big: true }, { x: 4.2, y: 55.4, color: 0x3f9266, big: true }, { x: 4.6, y: 65.2, color: 0xcf4a44, big: true },
  { x: 10.2, y: 51.8, color: 0xe8823c, big: false }, { x: 13.4, y: 65.9, color: 0xe8823c, big: false }, { x: 18.6, y: 65.4, color: 0xf0c65a, big: false }, { x: 12.2, y: 72.2, color: 0xe8823c, big: false },
] as const;

/** Draws one of the buoys in `AFLOAT` around its own middle. */
export function drawAfloat(g: G, which: number): void {
  const buoy = AFLOAT[which];
  if (buoy === undefined) return;
  if (buoy.big) drawBuoy(g, buoy.color);
  else drawMooringBuoy(g, buoy.color);
}

/** The two lines that hold a boat to the nearest of the jetties, west and east: where each leaves her side and where it is made fast. */
export function mooringEnds({ x, y }: Mooring, jetties: readonly Box[]): readonly { readonly boat: V3; readonly jetty: V3 }[] {
  const edges = jetties.flatMap(({ r0, r1 }) => [r0 + 0.06, r1 + 0.94]);
  const edge = edges.reduce((best, e) => (Math.abs(e - y) < Math.abs(best - y) ? e : best), edges[0] ?? y);
  return [-1, 1].map((dx) => ({ boat: [x + dx * 0.96, y + Math.sign(edge - y) * 0.24, 0.34], jetty: [x + dx * 1.5, edge, 0.14] }));
}

/** Draws the two lines that hold a boat to the nearest of the jetties. */
export function drawMooringLines(g: G, mooring: Mooring, jetties: readonly Box[]): void {
  for (const { boat, jetty } of mooringEnds(mooring, jetties)) mooringLine(g, boat, jetty, 0.9);
}

/** Everything that moves in the Reef Docks; `night` keeps it quiet for a story. Call `update` every frame on the street. */
export class DockLife {
  readonly #flock: Flock;
  readonly #birds: readonly Bird[];
  readonly #legs: readonly G[];
  readonly #top: G;
  readonly #trolley: G;
  readonly #boxes: readonly [G, G];
  readonly #forklift: G;
  readonly #pallet: G;
  readonly #buoys: readonly Floater[];
  // Moored once the docks first come near, so their pictures are not asked for before.
  #boats: readonly Floater[] = [];
  readonly #haze: G;
  readonly #lamps: G;
  readonly #all: readonly G[];
  #shown = true;
  #hazeAt = -Infinity;
  #callAt = 0;
  #craneLook = '';
  #liftLook = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly depthOf: DepthOf,
    private readonly reduced: boolean,
    private readonly night: boolean,
  ) {
    const all: G[] = [];
    const add = (depth: number): G => {
      const g = new Phaser.GameObjects.Graphics(scene).setDepth(depth);
      layer.add(g);
      all.push(g);
      return g;
    };
    const spots = perches(depthOf);
    // With less motion asked for, gulls keep off the ground, where nobody's walking has to move them.
    const usable = reduced ? spots.filter((p) => p.on !== undefined && p.z > 30) : spots;
    this.#flock = new Flock(usable, night ? GULLS.night : quality.current === 'low' ? GULLS.low : GULLS.high, rng(1871));
    this.#birds = this.#flock.gulls.map(() => ({ g: add(0), look: '' }));
    this.#legs = CRANE_LEGS.map((leg) => {
      const g = add(0);
      drawCraneLeg(g, 0, leg);
      return g;
    });
    this.#top = add(SHIP_DEPTH + 1);
    drawCraneTop(this.#top, 0);
    this.#trolley = add(SHIP_DEPTH + 0.9);
    this.#boxes = [add(0), add(0)];
    this.#forklift = add(0);
    this.#pallet = add(0);
    this.#buoys = AFLOAT.map(({ x, y, big }, i) => {
      const g = add(depthOf(x, y));
      drawAfloat(g, i);
      return { g, x, y, phase: i * 2.3 + 1, sway: big ? 1.8 : 1.2 };
    });
    // The boats' lines lie still on the water's edge; the boats ride up and down against them.
    const lines = add(-1.1);
    for (const mooring of MOORINGS) drawMooringLines(lines, mooring, JETTIES);
    this.#lamps = add(SKY_DEPTH - 1);
    this.#haze = add(SKY_DEPTH);
    this.#all = all;
  }

  /** Adds the co-op's boats to the list for the view from the driver's seat. */
  seen(ships: ShipSeen[]): void {
    for (const [i, { x, y, heading }] of MOORINGS.entries()) ships.push({ kind: 'fishing', seed: BOAT_LOOKS[i] ?? i, x, y, heading: heading === 'e' ? 0 : Math.PI, scale: BOAT_SCALE, name: boatName(i) });
  }

  /** One frame with `people` walking about and `view` on screen, in world pixels. */
  update(time: number, delta: number, people: readonly Vec2[], view: Phaser.Geom.Rectangle): void {
    const near = Phaser.Geom.Intersects.RectangleToRectangle(view, BOUNDS);
    if (near !== this.#shown) {
      this.#shown = near;
      for (const g of this.#all) g.setVisible(near);
      for (const { g } of this.#boats) g.setVisible(near);
    }
    if (!near) return;
    if (this.#boats.length === 0) this.#boats = this.#moor();
    const seconds = this.reduced ? 8 : time / 1000;
    const scared = this.reduced ? 0 : this.#flock.update(Math.min(delta, 50) / 1000, people);
    if (scared > 0 && time > this.#callAt) {
      this.#callAt = time + CALL_GAP_MS;
      audio.play('gull');
    }
    for (const [i, gull] of this.#flock.gulls.entries()) this.#drawBird(this.#birds[i], gull, seconds + i, view);
    const still = this.night || this.reduced;
    this.#workCrane(still ? 0 : seconds);
    this.#driveForklift(still ? 0 : seconds);
    for (const { g, x, y, phase, sway } of [...this.#boats, ...this.#buoys]) {
      const p = P(x, y);
      const bob = this.reduced ? 0 : Math.sin(seconds * 1.5 + phase) * sway * S;
      g.setPosition(p.x, p.y + bob).setAngle(this.reduced ? 0 : Math.sin(seconds * 1.1 + phase * 1.7) * 0.5 * sway);
    }
    if (time - this.#hazeAt < HAZE_MS) return;
    this.#hazeAt = time;
    this.#drawHaze(seconds);
  }

  destroy(): void {
    for (const g of this.#all) g.destroy();
    for (const { g } of this.#boats) g.destroy();
  }

  #moor(): readonly Floater[] {
    return MOORINGS.map(({ x, y, heading }, i) => {
      const g = makeMooredBoat(this.scene, i, heading).setDepth(this.depthOf(x, y));
      this.layer.add(g);
      return { g, x, y, phase: i * 1.4, sway: 1.1 };
    });
  }

  #drawBird(bird: Bird | undefined, gull: Gull, seconds: number, view: Phaser.Geom.Rectangle): void {
    if (bird === undefined) return;
    const { g } = bird;
    const p = P(gull.x, gull.y, gull.z);
    const shown = p.x > view.x - 80 && p.x < view.right + 80 && p.y > view.y - 80 && p.y < view.bottom + 80;
    g.setVisible(shown);
    if (!shown) return;
    const flying = gull.mood === 'fly';
    const on = flying ? undefined : this.#flock.perchOf(gull).on;
    g.setPosition(p.x, p.y).setDepth(on === undefined ? this.depthOf(gull.x, gull.y) + (flying ? 20 : 0) : on + 0.3);
    const bow = gull.mood === 'peck' ? Math.round((0.5 + 0.5 * Math.sin(seconds * 9)) * 6) / 6 : 0;
    const look = flying ? '' : `${String(gull.facing)}:${String(bow)}`;
    if (!flying && look === bird.look) return;
    bird.look = look;
    g.clear();
    if (flying) {
      drawFlyingGull(g, 0, -8 * S, 15 * S, gull.wings, gull.facing);
      return;
    }
    if (gull.z === 0) {
      g.fillStyle(0x24183c, 0.18);
      g.fillEllipse(3 * S, 0.6 * S, 20 * S, 6 * S);
    }
    drawStandingGull(g, gull.facing, bow);
  }

  // The crane's own shape never changes, so it is drawn once and slid along its rails; only its ropes and boxes are redrawn.
  #workCrane(seconds: number): void {
    const moment = gantryAt(seconds);
    const { x, trolley, spreader, held, boxes } = moment;
    const look = `${x.toFixed(3)}:${trolley.toFixed(3)}:${spreader.toFixed(3)}:${String(held)}`;
    if (look === this.#craneLook) return;
    this.#craneLook = look;
    const slide = P(x, 0);
    for (const [i, g] of this.#legs.entries()) {
      const leg = CRANE_LEGS[i];
      // A leg on the near side of the portal stands in front of a box level with it.
      if (leg !== undefined) g.setPosition(slide.x, slide.y).setDepth((x + leg.dx + leg.y + (leg.dx > 0 ? 0.6 : 0)) * STEP);
    }
    this.#top.setPosition(slide.x, slide.y);
    drawCraneTrolley(this.#trolley.clear(), moment);
    // Over the water a box passes in front of everything aboard; ashore it sorts by its front corner, among the crane's legs.
    const ashore = (px: number, py: number): number => (px + 1 + py + BOX.wide / 2) * STEP;
    this.#trolley.setDepth(trolley > 41 ? SHIP_DEPTH + 0.9 : ashore(x, trolley) + 0.4);
    for (const [i, box] of boxes.entries()) {
      const g = this.#boxes[i];
      if (g === undefined) continue;
      drawCraneBox(g.clear(), [box.x, box.y, box.z], i === 0 ? 0 : 1);
      g.setDepth(box.y > 41 ? SHIP_DEPTH + 0.5 + i * 0.01 : ashore(box.x, box.y) + 0.2);
    }
  }

  #driveForklift(seconds: number): void {
    const { x, forks, pallet } = forkliftAt(seconds);
    const look = `${x.toFixed(3)}:${forks.toFixed(3)}:${String(pallet)}`;
    if (look === this.#liftLook) return;
    this.#liftLook = look;
    const y = FORKLIFT.lane;
    const load = (g: G, middle: V3): void => {
      slab(g, { at: middle, size: [0.5, 0.5, 0.08] }, 0xa98254);
      for (const [dx, dy, dz, color] of [[-0.12, -0.12, 0, 0xd8c8a0], [0.12, -0.1, 0, 0xc9b68c], [-0.1, 0.13, 0, 0xc2a878], [0.13, 0.12, 0, 0xd8c8a0], [0.02, 0.02, 0.17, 0xcdb98e]] as const) slab(g, { at: [middle[0] + dx, middle[1] + dy, middle[2] + 0.08 + dz], size: [0.22, 0.2, 0.17], yaw: dx }, color);
    };
    drawForklift(this.#forklift.clear(), { x, y, dir: 1, forks }, pallet === null ? (middle) => { load(this.#forklift, middle); } : undefined);
    this.#forklift.setDepth((x + y) * STEP);
    this.#pallet.clear();
    if (pallet === null) return;
    load(this.#pallet, [pallet, y, 0]);
    this.#pallet.setDepth((pallet + y) * STEP);
  }

  #drawHaze(seconds: number): void {
    const haze = this.#haze.clear();
    const cannery = CITY_BUILDINGS.find((b) => b.seed === 4);
    const puffs = 8;
    if (cannery !== undefined && !this.night) {
      const { box, height } = cannery;
      const from = at(box.c0 + 0.55, box.r0 + 0.55, (height - 22) / TALL + 2.16);
      for (let i = puffs - 1; i >= 0; i--) {
        const age = (seconds * 0.1 + i / puffs) % 1;
        const drift = age * age * 46 + Math.sin(seconds * 0.8 + i * 2) * 4 * age;
        haze.fillStyle(0xf2eeea, 0.3 * (1 - age) ** 1.3 * Math.min(1, age * 9));
        haze.fillCircle(from.x + drift * S, from.y - age * 64 * S, (4 + age * 14) * S);
      }
    }
    const lamps = this.#lamps.clear();
    const { x } = gantryAt(this.night || this.reduced ? 0 : seconds);
    const mast = craneLamp(x);
    const on = this.reduced || seconds % 2 < 0.8;
    lamps.fillStyle(on ? 0xff6a54 : 0x7a342c, 1);
    lamps.fillCircle(mast.x, mast.y, 2.6 * S);
    if (on) {
      lamps.fillStyle(0xff6a54, 0.2);
      lamps.fillCircle(mast.x, mast.y, 9 * S);
    }
    const light = CITY_BUILDINGS.find((b) => b.kind === 'lighthouse');
    if (light === undefined) return;
    // The lens comes round every six seconds and looks straight at the town once each time.
    const p = lampOnScreen(light.box);
    const turn = this.reduced ? 0.4 : 0.5 + 0.5 * Math.cos((seconds / 6) * Math.PI * 2);
    for (const [k, alpha] of [[30, 0.1], [58, 0.05]] as const) {
      lamps.fillStyle(0xffeeb8, alpha + turn ** 8 * 0.16);
      lamps.fillCircle(p.x, p.y, k * (1 + turn ** 8 * 0.5) * S);
    }
  }
}
